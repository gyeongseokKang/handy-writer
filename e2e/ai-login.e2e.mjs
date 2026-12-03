// claude에 로그인되어 있지 않을 때 AI 탭이 버튼 하나로 로그인하게 하는지 확인한다. 가짜 claude CLI를 쓴다.
// 먼저 `pnpm build`가 필요하다. 리눅스에서는 `xvfb-run -a pnpm test:e2e:ai-login`
import { createReporter, launchApp, sleep } from "./helpers.mjs";

const { assert, ok } = createReporter();

// ── 로그인 안내와 버튼 ──
const env = await launchApp({ open: undefined, files: { "초안.md": "# 제목\n\n본문\n" }, env: { FAKE_CLAUDE_LOGGED_OUT: "1" } });
const { page, logs, aiCalls } = env;

await page.getByRole("tab", { name: "AI" }).click();
const alert = page.getByRole("alert").filter({ hasText: "로그인되어 있지 않아요" });
await alert.waitFor();
assert((await alert.getByRole("button", { name: "Claude 계정으로 로그인" }).count()) === 1, "Claude 계정으로 로그인하는 버튼이 있다");
assert((await alert.getByRole("button", { name: /Console/ }).count()) === 1, "API 사용량 계정(Console)으로 로그인하는 버튼이 있다");
assert((await alert.getByRole("button", { name: "다시 확인" }).count()) === 1, "다시 확인 버튼이 있다");
await alert.getByText("터미널에서 직접 로그인하려면").click();
const text = await alert.innerText();
assert(text.includes("/login") && text.includes("claude"), "터미널 방법(claude 실행 후 /login)은 접어서 안내한다");
assert(await page.getByRole("button", { name: "맞춤법 교정", exact: true }).isDisabled(), "로그인 전에는 AI 버튼이 꺼져 있다");

// 버튼을 누르면 claude auth login을 실행하고, 주소를 보여 주고, 끝나면 AI를 쓸 수 있다.
await alert.getByRole("button", { name: "Claude 계정으로 로그인" }).click();
await alert.getByText("브라우저에서 로그인을 마쳐 주세요").waitFor();
await alert.getByText("https://claude.ai/oauth/authorize?code=fake-login").waitFor();
assert(true, "로그인하는 동안 안내와 로그인 주소(복사·열기)가 보인다");
assert((await alert.getByRole("button", { name: "취소" }).count()) === 1, "로그인 중에는 취소할 수 있다");
await alert.waitFor({ state: "detached" });
for (let i = 0; i < 20 && (await page.getByRole("button", { name: "맞춤법 교정", exact: true }).isDisabled()); i++) await sleep(200);
assert(!(await page.getByRole("button", { name: "맞춤법 교정", exact: true }).isDisabled()), "로그인이 끝나면 안내가 사라지고 AI 버튼이 켜진다");
const login = aiCalls().find((call) => call.args[0] === "auth" && call.args[1] === "login");
assert(login && login.args.includes("--claudeai") && !login.args.includes("--console"), `claude auth login --claudeai로 실행한다 (${login?.args.join(" ")})`);
ok("로그인 버튼 확인");
assert(logs.length === 0, `콘솔 오류/경고 없음 ${logs.join(" | ")}`);
await env.close();

// ── Console 계정으로 로그인, 취소 ──
const consoleEnv = await launchApp({ open: undefined, files: { "초안.md": "# 제목\n" }, env: { FAKE_CLAUDE_LOGGED_OUT: "1", FAKE_CLAUDE_LOGIN_HANG: "1" } });
await consoleEnv.page.getByRole("tab", { name: "AI" }).click();
const notice = consoleEnv.page.getByRole("alert").filter({ hasText: "로그인되어 있지 않아요" });
await notice.getByRole("button", { name: /Console/ }).click();
await notice.getByText("https://claude.ai/oauth/authorize?code=fake-login").waitFor();
const consoleCall = consoleEnv.aiCalls().find((call) => call.args[1] === "login");
assert(consoleCall?.args.includes("--console"), `Console 버튼은 --console로 실행한다 (${consoleCall?.args.join(" ")})`);
await notice.getByRole("button", { name: "취소" }).click();
await notice.getByRole("button", { name: "Claude 계정으로 로그인" }).waitFor();
assert(true, "취소하면 처음 버튼으로 돌아간다");
assert(consoleEnv.logs.length === 0, `콘솔 오류/경고 없음 ${consoleEnv.logs.join(" | ")}`);
await consoleEnv.close();

// ── 로그인 실패 ──
const failEnv = await launchApp({ open: undefined, files: { "초안.md": "# 제목\n" }, env: { FAKE_CLAUDE_LOGGED_OUT: "1", FAKE_CLAUDE_LOGIN_FAIL: "1" } });
await failEnv.page.getByRole("tab", { name: "AI" }).click();
const failNotice = failEnv.page.getByRole("alert").filter({ hasText: "로그인되어 있지 않아요" });
await failNotice.getByRole("button", { name: "Claude 계정으로 로그인" }).click();
await failNotice.getByText(/로그인을 마치지 못했어요.*access_denied/).waitFor();
assert((await failNotice.getByRole("button", { name: "Claude 계정으로 로그인" }).count()) === 1, "실패하면 이유를 보여 주고 다시 누를 수 있다");
await failEnv.close();
