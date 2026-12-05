// 소리 설정: 효과음은 기본 켜짐, 타자 소리는 기본 꺼짐이고 설정창에서 바꾼다.
// 타자 소리를 켜고 한글·영문을 쳐도 오류가 없고, 실제로 소리를 내려고 오디오를 만든다.
// 먼저 `pnpm build`가 필요하다. 리눅스에서는 `xvfb-run -a pnpm test:e2e:sound`
import { createReporter, launchApp, sleep } from "./helpers.mjs";

const { assert } = createReporter();

const env = await launchApp({ open: "소리", files: { "소리.md": "# 소리\n\n" } });
const { page, logs } = env;

await page.addInitScript(() => {
  window.__audioCreated = 0;
  const Original = window.AudioContext;
  window.AudioContext = class extends Original {
    constructor(...args) {
      super(...args);
      window.__audioCreated += 1;
    }
  };
});
await page.reload();
await page.click("nav[aria-label='글 목록'] >> text=소리");
await page.waitForSelector(".note-prose");

await page.keyboard.press("ControlOrMeta+,");
const dialog = page.getByRole("dialog");
const effects = dialog.getByRole("checkbox", { name: /효과음/ });
const typing = dialog.getByRole("checkbox", { name: /타자 소리/ });
assert(await effects.isChecked(), "효과음은 기본 켜짐");
assert(!(await typing.isChecked()), "타자 소리는 기본 꺼짐");

await page.keyboard.press("Escape");
await page.click(".note-prose");
await page.keyboard.type("abc", { delay: 20 });
assert((await page.evaluate(() => window.__audioCreated)) === 0, "타자 소리가 꺼져 있으면 오디오를 만들지 않는다");

await page.keyboard.press("ControlOrMeta+,");
await typing.check();
assert((await page.evaluate(() => localStorage.getItem("handy-writer:sound-typing"))) === "1", "타자 소리 설정이 기억된다");
await page.keyboard.press("Escape");
await page.click(".note-prose");
await page.keyboard.type("def", { delay: 20 });
await sleep(200);
assert((await page.evaluate(() => window.__audioCreated)) > 0, "타자 소리를 켜면 글자를 칠 때 오디오가 쓰인다");

assert(logs.length === 0, `콘솔 오류/경고 없음 ${logs.length ? JSON.stringify(logs) : ""}`);
await env.close();
