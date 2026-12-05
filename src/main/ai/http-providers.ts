import { SYSTEM_PROMPT } from "../../shared/ai-prompt";

const IDLE_TIMEOUT_MS = 2 * 60_000;
const MAX_RUN_MS = 20 * 60_000;
const MAX_OUTPUT_TOKENS = 16_000;

export interface HttpRunOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  prompt: string;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  /** 테스트에서 가짜 fetch를 넣는다. */
  fetchImpl?: typeof fetch;
}

/** SSE 응답 본문에서 `data:` 줄의 값을 하나씩 꺼낸다. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index: number;
    while ((index = buffer.search(/\r?\n\r?\n/)) !== -1) {
      const event = buffer.slice(0, index);
      buffer = buffer.slice(index).replace(/^\r?\n\r?\n/, "");
      const data = event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
      if (data) yield data;
    }
  }
  const rest = buffer.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
  if (rest) yield rest;
}

/** 서버가 돌려준 오류 본문에서 사람이 읽을 문장을 뽑는다. */
export function apiErrorMessage(status: number, body: string): string {
  let detail = body.trim().slice(0, 400);
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
    const message = typeof parsed.error === "string" ? parsed.error : parsed.error?.message ?? parsed.message;
    if (message) detail = message;
  } catch {
    // JSON이 아니면 본문 앞부분을 그대로 쓴다.
  }
  const hint = status === 401 || status === 403 ? " 키가 올바른지 확인해 주세요." : status === 404 ? " 주소나 모델 이름을 확인해 주세요." : status === 429 ? " 잠시 뒤에 다시 해 보세요." : "";
  return `AI 서버가 오류를 돌려줬어요 (${status}): ${detail}${hint}`;
}

/** 응답이 없는 시간과 전체 시간을 재면서 스트리밍 요청을 보낸다. 끝나면 모은 글을 돌려준다. */
async function stream(
  { signal, onDelta, fetchImpl = fetch }: Pick<HttpRunOptions, "signal" | "onDelta" | "fetchImpl">,
  url: string,
  init: RequestInit,
  pick: (data: string) => string,
): Promise<string> {
  const controller = new AbortController();
  let reason = "";
  const stop = (message: string) => {
    reason = message;
    controller.abort();
  };
  const onAbort = () => stop("취소했어요.");
  if (signal.aborted) throw new Error("취소했어요.");
  signal.addEventListener("abort", onAbort);
  let idle = setTimeout(() => stop("2분 동안 AI의 응답이 없어서 중단했어요. 다시 해 보거나, 글이 길면 필요한 부분만 골라 주세요."), IDLE_TIMEOUT_MS);
  const cap = setTimeout(() => stop("20분이 넘게 걸려서 중단했어요. 글이 길면 필요한 부분만 골라 나눠서 해 주세요."), MAX_RUN_MS);
  const alive = () => {
    clearTimeout(idle);
    idle = setTimeout(() => stop("2분 동안 AI의 응답이 없어서 중단했어요. 다시 해 보거나, 글이 길면 필요한 부분만 골라 주세요."), IDLE_TIMEOUT_MS);
  };

  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal });
    if (!response.ok) throw new Error(apiErrorMessage(response.status, await response.text().catch(() => "")));
    if (!response.body) throw new Error("AI 서버가 빈 응답을 보냈어요.");
    let text = "";
    for await (const data of sseData(response.body)) {
      alive();
      if (data === "[DONE]") break;
      const piece = pick(data);
      if (piece) {
        text += piece;
        onDelta(piece);
      }
    }
    if (!text.trim()) throw new Error("AI가 빈 결과를 돌려줬어요. 모델 이름을 확인해 보세요.");
    return text;
  } catch (error) {
    if (reason) throw new Error(reason);
    if (error instanceof TypeError) throw new Error(`AI 서버에 연결하지 못했어요: ${(error.cause as Error | undefined)?.message ?? error.message}`);
    throw error;
  } finally {
    clearTimeout(idle);
    clearTimeout(cap);
    signal.removeEventListener("abort", onAbort);
  }
}

/** Anthropic Messages API (스트리밍) */
export function runAnthropicApi(options: HttpRunOptions): Promise<string> {
  const { baseUrl, apiKey, model, prompt } = options;
  return stream(
    options,
    `${baseUrl.replace(/\/+$/, "")}/v1/messages`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, max_tokens: MAX_OUTPUT_TOKENS, stream: true, system: SYSTEM_PROMPT, messages: [{ role: "user", content: prompt }] }),
    },
    (data) => {
      try {
        const event = JSON.parse(data) as { type?: string; delta?: { type?: string; text?: string }; error?: { message?: string } };
        if (event.type === "error") throw new Error(event.error?.message ?? "AI 요청이 실패했어요.");
        return event.type === "content_block_delta" && event.delta?.type === "text_delta" ? (event.delta.text ?? "") : "";
      } catch (error) {
        if (error instanceof SyntaxError) return "";
        throw error;
      }
    },
  );
}

/** OpenAI 호환 Chat Completions (스트리밍): Ollama, LM Studio, OpenAI 등. 키는 비워도 된다. */
export function runOpenAiCompatible(options: HttpRunOptions): Promise<string> {
  const { baseUrl, apiKey, model, prompt } = options;
  return stream(
    options,
    `${baseUrl.replace(/\/+$/, "")}/chat/completions`,
    {
      method: "POST",
      headers: { "content-type": "application/json", ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify({ model, stream: true, messages: [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: prompt }] }),
    },
    (data) => {
      try {
        const event = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string | null } }>; error?: { message?: string } };
        if (event.error) throw new Error(event.error.message ?? "AI 요청이 실패했어요.");
        return event.choices?.[0]?.delta?.content ?? "";
      } catch (error) {
        if (error instanceof SyntaxError) return "";
        throw error;
      }
    },
  );
}
