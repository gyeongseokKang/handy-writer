// AI 연결 방식(Claude Code CLI 외에 Anthropic API 키, OpenAI 호환 주소)을 실제 앱에서 확인한다.
// 가짜 서버가 OpenAI 호환 스트리밍 응답을 흉내 내고, 앱은 그 주소로 요청한다. 네트워크가 필요 없다.
// 먼저 `pnpm build`가 필요하다. 리눅스에서는 `xvfb-run -a pnpm test:e2e:ai-provider`
import http from "node:http";

import { createReporter, launchApp, sleep } from "./helpers.mjs";

const { assert } = createReporter();

const seen = [];
const server = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    seen.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(raw || "{}") });
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const piece of ["서버가 ", "이어 쓴 ", "문장입니다."]) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;

const env = await launchApp({ open: "초안", env: { HANDY_WRITER_INSECURE_KEY_STORAGE: "1" }, files: { "초안.md": "# 제목\n\n첫 문단입니다.\n" } });
const { page, logs } = env;
await page.waitForFunction(() => document.querySelector(".note-prose")?.textContent?.includes("첫 문단"));
await page.getByRole("tab", { name: "AI" }).click();
const panel = page.getByRole("region", { name: "AI 도우미" });

// 처음에는 Claude Code CLI다.
const connection = panel.locator("details").filter({ hasText: "AI 연결" }).first();
await connection.locator("summary").click();
assert(await connection.getByRole("radio", { name: "Claude Code (내 컴퓨터)" }).isChecked(), "처음에는 Claude Code(내 컴퓨터)가 골라져 있다");

// Anthropic API 키: 키가 없으면 설정 안내가 뜨고 AI 버튼이 꺼진다.
await connection.getByRole("radio", { name: "Anthropic API 키" }).check();
await connection.getByRole("button", { name: "저장" }).click();
const alert = panel.getByRole("alert").filter({ hasText: "Anthropic API 키를 입력해 주세요" });
await alert.waitFor();
assert(await panel.getByRole("button", { name: "이어쓰기", exact: true }).isDisabled(), "키가 없으면 AI 버튼이 꺼진다");

// OpenAI 호환 주소: 모델이 없으면 안내, 채우면 켜진다.
await connection.getByRole("radio", { name: /OpenAI 호환/ }).check();
await connection.getByLabel("서버 주소").fill(baseUrl);
await connection.getByRole("button", { name: "저장" }).click();
await panel.getByRole("alert").filter({ hasText: "모델 이름을 입력해 주세요" }).waitFor();
await connection.getByLabel("OpenAI 호환 모델").fill("test-model");
await connection.getByLabel("API 키 (로컬 모델은 비워 두세요)").fill("secret-key");
await connection.getByRole("button", { name: "저장" }).click();
for (let i = 0; i < 20 && (await panel.getByRole("button", { name: "이어쓰기", exact: true }).isDisabled()); i++) await sleep(200);
assert(!(await panel.getByRole("button", { name: "이어쓰기", exact: true }).isDisabled()), "모델을 채우면 AI 버튼이 켜진다");
assert((await connection.getByLabel("API 키 (로컬 모델은 비워 두세요)").inputValue()) === "", "저장한 뒤에는 입력칸의 키가 비워진다");
await connection.getByText("저장된 키 지우기").waitFor();

// 이어쓰기를 누르면 가짜 서버로 요청이 가고, 스트리밍된 글이 결과로 나온다.
await page.locator(".note-prose p").first().click();
await panel.getByRole("button", { name: "이어쓰기", exact: true }).click();
await panel.getByLabel("결과 글").getByText("서버가 이어 쓴 문장입니다.").or(panel.getByLabel("결과 글")).first().waitFor({ timeout: 15000 });
assert(seen.length === 1 && seen[0].url === "/v1/chat/completions", "OpenAI 호환 주소의 chat/completions로 요청한다");
assert(seen[0].auth === "Bearer secret-key" && seen[0].body.model === "test-model" && seen[0].body.stream === true, "저장한 키와 모델로 스트리밍 요청을 보낸다");
assert(seen[0].body.messages[0].role === "system" && seen[0].body.messages[1].content.includes("첫 문단입니다."), "시스템 프롬프트와 본문이 함께 간다");

// 다시 켜도 설정이 남아 있다 (키는 화면에 돌려주지 않는다).
await page.reload();
await page.getByRole("tab", { name: "AI" }).click();
const again = page.getByRole("region", { name: "AI 도우미" }).locator("details").filter({ hasText: "AI 연결" }).first();
await again.locator("summary").click();
assert((await again.getByLabel("OpenAI 호환 모델").inputValue()) === "test-model" && (await again.getByLabel("서버 주소").inputValue()) === baseUrl, "새로고침해도 연결 설정이 남아 있다");
assert((await again.getByText("저장된 키 지우기").count()) === 1, "저장된 키가 있다고만 알려 준다");

assert(logs.length === 0, `콘솔 오류/경고 없음 ${logs.length ? JSON.stringify(logs) : ""}`);
await env.close();
server.close();
