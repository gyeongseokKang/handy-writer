// 화면 언어가 한국어가 아니면 한국어 글 전용 도구(맞춤법 탭·밑줄·AI 맞춤법 교정·설정 항목)가 사라지고,
// 한국어로 돌아오면 다시 나오는지 실제 앱에서 확인한다.
// 먼저 `pnpm build`가 필요하다. 리눅스에서는 `xvfb-run -a pnpm test:e2e:korean-tools`
import { createReporter, launchApp, sleep } from "./helpers.mjs";

const { assert } = createReporter();

const env = await launchApp({ open: "맞춤법", files: { "맞춤법.md": "# 맞춤법\n\n어제 그 일이 됬다고 들었다.\n" } });
const { page, logs } = env;

await page.evaluate(() => localStorage.setItem("handy-writer:spellcheck-online", "false"));
await page.reload();
await page.click("nav[aria-label='글 목록'] >> text=맞춤법");
await page.waitForSelector(".note-prose .spell-error");
const tabs = page.getByRole("tablist", { name: "패널 보기" });
assert((await tabs.getByRole("tab", { name: /맞춤법/ }).count()) === 1, "한국어에서는 맞춤법 탭이 있다");

await page.evaluate(() => localStorage.setItem("handy-writer:locale", "en"));
await page.reload();
await page.click("nav[aria-label='Note list'] >> text=맞춤법");
await page.waitForSelector(".note-prose");
await sleep(600);
assert((await page.locator(".note-prose .spell-error").count()) === 0, "영어 화면에서는 맞춤법 밑줄이 없다");
const enTabs = page.getByRole("tablist", { name: "Panel view" });
assert((await enTabs.getByRole("tab").count()) === 3, "영어 화면에서는 패널 탭이 3개다 (맞춤법 탭 없음)");
await enTabs.getByRole("tab", { name: "AI" }).click();
assert((await page.getByRole("button", { name: "Spelling check" }).count()) === 0, "AI 패널에 맞춤법 교정 버튼이 없다");
assert((await page.getByRole("button", { name: "Revise" }).count()) > 0, "퇴고 같은 일반 기능은 그대로 있다");

await page.evaluate(() => localStorage.setItem("handy-writer:locale", "ko"));
await page.reload();
await page.click("nav[aria-label='글 목록'] >> text=맞춤법");
await page.waitForSelector(".note-prose .spell-error");
assert((await page.getByRole("tablist", { name: "패널 보기" }).getByRole("tab", { name: /맞춤법/ }).count()) === 1, "한국어로 돌아오면 맞춤법 탭과 밑줄이 다시 나온다");

assert(logs.length === 0, `콘솔 오류/경고 없음 ${logs.length ? JSON.stringify(logs) : ""}`);
await env.close();
