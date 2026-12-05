// 설정창: 사이드바 톱니바퀴로 열고, 테마·글꼴·글자 크기·줄 간격·언어·AI 연결을 한곳에서 바꾼다.
// 먼저 `pnpm build`가 필요하다. 리눅스에서는 `xvfb-run -a pnpm test:e2e:settings`
import { createReporter, launchApp, sleep } from "./helpers.mjs";

const { assert } = createReporter();

const env = await launchApp({ open: "글꼴", files: { "글꼴.md": "# 글꼴\n\n본문 문단입니다.\n" } });
const { page, logs } = env;
const paragraph = page.locator(".note-prose p").first();
const style = (prop) => paragraph.evaluate((el, p) => getComputedStyle(el)[p], prop);

// 사이드바의 톱니바퀴로 연다.
await page.getByRole("button", { name: "설정", exact: true }).click();
const dialog = page.getByRole("dialog", { name: "설정" });
await dialog.waitFor();
assert(true, "사이드바 톱니바퀴로 설정창을 연다");

// 왼쪽 분류를 누르면 그 칸으로 가고 표시된다.
await dialog.getByRole("button", { name: "AI 연결" }).click();
await sleep(200);
assert((await dialog.getByRole("button", { name: "AI 연결" }).getAttribute("aria-current")) === "true", "분류를 누르면 그 칸이 표시된다");
assert(await dialog.getByRole("radio", { name: "Claude Code (내 컴퓨터)" }).isVisible(), "설정창에서 AI 연결 방식을 고른다");
await dialog.getByRole("status").filter({ hasText: "연결됨" }).waitFor({ timeout: 10000 });
assert(true, "설정창을 열면 AI 연결 상태를 확인해 보여 준다");

// 테마
await dialog.getByRole("radio", { name: "어둡게" }).click();
assert(await page.evaluate(() => document.documentElement.classList.contains("dark")), "어둡게를 고르면 어두운 화면이 된다");
await dialog.getByRole("radio", { name: "밝게" }).click();
assert(!(await page.evaluate(() => document.documentElement.classList.contains("dark"))), "밝게를 고르면 밝은 화면이 된다");

// 글자 크기·줄 간격·글꼴
assert((await style("fontSize")) === "16px", "본문 글자 크기는 처음에 16px");
await dialog.getByRole("button", { name: "글자 크게" }).click();
await dialog.getByRole("button", { name: "글자 크게" }).click();
assert((await style("fontSize")) === "18px", "글자 크게를 누르면 본문 글자가 커진다");
await dialog.getByLabel("줄 간격").fill("2.2");
assert(Math.abs(parseFloat(await style("lineHeight")) - 18 * 2.2) < 0.5, "줄 간격을 바꾸면 본문 줄 간격이 바뀐다");
await dialog.getByLabel("글꼴").selectOption("mono");
assert((await style("fontFamily")).includes("monospace"), "글꼴을 고정폭으로 바꾼다");
await dialog.getByRole("radio", { name: "110%" }).click();
assert((await page.evaluate(() => document.documentElement.style.fontSize)) === "110%", "화면 크기를 키운다");

// 다시 열어도 기억한다.
await page.reload();
await page.waitForSelector(".note-prose");
assert((await style("fontSize")) === "18px", "글자 크기를 기억한다");
assert((await page.evaluate(() => document.documentElement.style.fontSize)) === "110%", "화면 크기를 기억한다");

// 기본으로 되돌리기
await page.keyboard.press("ControlOrMeta+,");
await dialog.getByRole("button", { name: "글꼴·크기·너비를 기본으로" }).click();
assert((await style("fontSize")) === "16px" && (await page.evaluate(() => document.documentElement.style.fontSize)) === "", "기본으로 되돌린다");

// 언어: 시스템 언어 따르기를 고르면 저장한 언어를 지운다.
const language = dialog.getByLabel("언어");
await language.selectOption("en");
await page.getByRole("dialog", { name: "Settings" }).waitFor();
await page.getByRole("dialog", { name: "Settings" }).getByLabel("Language").selectOption("ko");
await dialog.waitFor();
await language.selectOption("system");
assert((await page.evaluate(() => localStorage.getItem("handy-writer:locale"))) === null, "시스템 언어 따르기를 고르면 고른 언어를 지운다");
await page.keyboard.press("Escape");

// 사이드바를 접으면 왼쪽 줄 아래의 톱니바퀴로 연다.
await page.keyboard.press("ControlOrMeta+Alt+BracketLeft");
await page.getByRole("button", { name: /Settings|설정/ }).first().click();
await page.getByRole("dialog").waitFor();
assert(true, "사이드바를 접어도 톱니바퀴로 설정창을 연다");

assert(logs.length === 0, `콘솔 오류/경고 없음 ${logs.length ? JSON.stringify(logs) : ""}`);
await env.close();
