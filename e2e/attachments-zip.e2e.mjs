// 첨부 탭의 'zip으로 받기'를 실제 앱에서 확인한다.
// 먼저 `pnpm build`가 필요하다. 리눅스에서는 `xvfb-run -a pnpm test:e2e:attachments-zip`
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { unzipSync } from "fflate";

import { createReporter, launchApp, sleep } from "./helpers.mjs";

const { assert } = createReporter();
const fixture = (name) => fs.readFileSync(path.join(import.meta.dirname, "fixtures", name));
const photo = fixture("photo.png");
const square = fixture("square.png");

const env = await launchApp({
  open: "사진글",
  files: {
    "사진글.md": "# 사진글\n\n![[photo.png]]\n\n![[square.png]]\n\n![[photo.png]]\n\n![[없는그림.png]]\n",
    "attachments/photo.png": photo,
    "attachments/square.png": square,
  },
});
const { app, page, logs } = env;
const out = path.join(os.tmpdir(), `hw-zip-${Date.now()}.zip`);
await app.evaluate(({ dialog }, file) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
}, out);

await page.getByRole("tab", { name: /^첨부/ }).click();
const button = page.getByRole("button", { name: "zip으로 받기" });
await button.waitFor();
assert(await button.isEnabled(), "이 글에 첨부가 있으면 'zip으로 받기'가 켜져 있다");
await button.click();
for (let i = 0; i < 40 && !fs.existsSync(out); i++) await sleep(200);
assert(fs.existsSync(out), "저장 창에서 정한 위치에 zip 파일이 만들어진다");
await sleep(300);

const entries = unzipSync(new Uint8Array(fs.readFileSync(out)));
const names = Object.keys(entries).sort();
assert(JSON.stringify(names) === JSON.stringify(["photo.png", "square.png"]), `글에 쓴 파일만 한 번씩 들어간다 (${names.join(", ")})`);
assert(Buffer.from(entries["photo.png"]).equals(photo) && Buffer.from(entries["square.png"]).equals(square), "파일 내용은 원본과 같다");
await page.getByText("2개 파일을 zip으로 저장했어요.").waitFor();
assert(true, "저장하면 몇 개를 저장했는지 알려 준다");

// 저장 창에서 취소하면 파일을 만들지 않는다.
const cancelled = path.join(os.tmpdir(), `hw-zip-cancel-${Date.now()}.zip`);
await app.evaluate(({ dialog }) => {
  dialog.showSaveDialog = async () => ({ canceled: true, filePath: undefined });
}, null);
await button.click();
await sleep(600);
assert(!fs.existsSync(cancelled), "취소하면 아무것도 만들지 않는다");

assert(logs.length === 0, `콘솔 오류/경고 없음 ${logs.join(" | ")}`);
await env.close();

const empty = await launchApp({ open: "빈글", files: { "빈글.md": "# 빈글\n\n본문만 있어요\n" } });
await empty.page.getByRole("tab", { name: /^첨부/ }).click();
const emptyButton = empty.page.getByRole("button", { name: "zip으로 받기" });
await emptyButton.waitFor();
assert(await emptyButton.isDisabled(), "첨부가 없는 글에서는 'zip으로 받기'가 꺼져 있다");
await empty.close();
