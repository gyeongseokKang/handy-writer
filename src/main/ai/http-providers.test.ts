import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import { apiErrorMessage, runAnthropicApi, runOpenAiCompatible, sseData } from "./http-providers";

let server: Server | null = null;
afterEach(() => new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())));

interface Seen { url: string; headers: Record<string, string | string[] | undefined>; body: Record<string, unknown> }

/** 요청을 기록하고 `respond`가 준 SSE 줄들을 돌려주는 가짜 서버. 주소를 돌려준다. */
async function serve(respond: (seen: Seen) => { status?: number; lines?: string[]; json?: unknown }, seen: Seen[] = []) {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const record: Seen = { url: req.url ?? "", headers: req.headers, body: JSON.parse(raw || "{}") as Record<string, unknown> };
      seen.push(record);
      const out = respond(record);
      if (out.json !== undefined) {
        res.writeHead(out.status ?? 200, { "content-type": "application/json" });
        return res.end(JSON.stringify(out.json));
      }
      res.writeHead(out.status ?? 200, { "content-type": "text/event-stream" });
      for (const line of out.lines ?? []) res.write(`${line}\n\n`);
      res.end();
    });
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
}

const base = { apiKey: "k", model: "m", prompt: "안녕", signal: new AbortController().signal };

describe("sseData", () => {
  it("이벤트가 조각나서 와도 data 줄을 하나씩 꺼낸다", async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("data: 첫째\n\nda"));
        controller.enqueue(encoder.encode("ta: 둘째\r\n\r\nevent: x\ndata: 셋째"));
        controller.close();
      },
    });
    const out: string[] = [];
    for await (const data of sseData(body)) out.push(data);
    expect(out).toEqual(["첫째", "둘째", "셋째"]);
  });
});

describe("apiErrorMessage", () => {
  it("서버 오류 문장을 꺼내고 상태에 맞는 안내를 덧붙인다", () => {
    expect(apiErrorMessage(401, JSON.stringify({ error: { message: "invalid x-api-key" } }))).toContain("invalid x-api-key");
    expect(apiErrorMessage(401, "{}")).toContain("키가 올바른지");
    expect(apiErrorMessage(404, "not found")).toContain("모델 이름");
    expect(apiErrorMessage(500, "boom")).toContain("boom");
  });
});

describe("runAnthropicApi", () => {
  it("키와 시스템 프롬프트를 보내고 text_delta를 이어 붙인다", async () => {
    const seen: Seen[] = [];
    const baseUrl = await serve(() => ({
      lines: [
        'event: message_start\ndata: {"type":"message_start"}',
        'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"안녕"}}',
        'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"하세요"}}',
        'event: message_stop\ndata: {"type":"message_stop"}',
      ],
    }), seen);
    const deltas: string[] = [];
    const text = await runAnthropicApi({ ...base, baseUrl, onDelta: (d) => deltas.push(d) });
    expect(text).toBe("안녕하세요");
    expect(deltas).toEqual(["안녕", "하세요"]);
    expect(seen[0]?.url).toBe("/v1/messages");
    expect(seen[0]?.headers["x-api-key"]).toBe("k");
    expect(seen[0]?.body).toMatchObject({ model: "m", stream: true, messages: [{ role: "user", content: "안녕" }] });
    expect(String(seen[0]?.body["system"])).toContain("글쓰기");
  });

  it("오류 응답은 읽을 수 있는 문장으로 던진다", async () => {
    const baseUrl = await serve(() => ({ status: 401, json: { error: { message: "invalid x-api-key" } } }));
    await expect(runAnthropicApi({ ...base, baseUrl, onDelta: () => {} })).rejects.toThrow(/401.*invalid x-api-key.*키가 올바른지/);
  });
});

describe("runOpenAiCompatible", () => {
  it("키가 있으면 Bearer로 보내고 delta.content를 이어 붙인다", async () => {
    const seen: Seen[] = [];
    const baseUrl = await serve(() => ({
      lines: ['data: {"choices":[{"delta":{"role":"assistant"}}]}', 'data: {"choices":[{"delta":{"content":"가"}}]}', 'data: {"choices":[{"delta":{"content":"나"}}]}', "data: [DONE]"],
    }), seen);
    const text = await runOpenAiCompatible({ ...base, baseUrl: `${baseUrl}/v1`, onDelta: () => {} });
    expect(text).toBe("가나");
    expect(seen[0]?.url).toBe("/v1/chat/completions");
    expect(seen[0]?.headers["authorization"]).toBe("Bearer k");
    expect((seen[0]?.body["messages"] as Array<{ role: string }>).map((m) => m.role)).toEqual(["system", "user"]);
  });

  it("키가 비어 있으면 인증 헤더를 보내지 않는다 (Ollama 등)", async () => {
    const seen: Seen[] = [];
    const baseUrl = await serve(() => ({ lines: ['data: {"choices":[{"delta":{"content":"네"}}]}', "data: [DONE]"] }), seen);
    await runOpenAiCompatible({ ...base, apiKey: "", baseUrl, onDelta: () => {} });
    expect(seen[0]?.headers["authorization"]).toBeUndefined();
  });

  it("결과가 비면 모델 이름을 확인하라고 알린다", async () => {
    const baseUrl = await serve(() => ({ lines: ["data: [DONE]"] }));
    await expect(runOpenAiCompatible({ ...base, baseUrl, onDelta: () => {} })).rejects.toThrow("빈 결과");
  });

  it("서버에 연결하지 못하면 그렇게 알린다", async () => {
    await expect(runOpenAiCompatible({ ...base, baseUrl: "http://127.0.0.1:1", onDelta: () => {} })).rejects.toThrow("연결하지 못했어요");
  });

  it("취소하면 취소했다고 던진다", async () => {
    const baseUrl = await serve(() => ({ lines: [] }));
    const controller = new AbortController();
    controller.abort();
    await expect(runOpenAiCompatible({ ...base, baseUrl, signal: controller.signal, onDelta: () => {} })).rejects.toThrow("취소");
  });
});
