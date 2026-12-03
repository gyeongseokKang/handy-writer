// 이미지 자르기(첨부 패널 → 자르기)를 실제 앱에서 확인한다.
// 먼저 `pnpm build`가 필요하다. 리눅스에서는 `xvfb-run -a pnpm test:e2e:crop`
import fs from "node:fs";
import path from "node:path";

import { createReporter, launchApp, OUT, sleep } from "./helpers.mjs";

const { assert } = createReporter();
const photo = fs.readFileSync(path.join(import.meta.dirname, "fixtures", "photo.png")); // 120×80

const env = await launchApp({ open: "그림글", files: { "그림글.md": "# 그림글\n\n앞 글\n\n![[photo.png]]\n\n뒷 글\n", "attachments/photo.png": photo } });
const { page, ws, logs } = env;
const note = () => fs.readFileSync(path.join(ws, "그림글.md"), "utf8");
const waitFor = async (test) => {
  for (let i = 0; i < 40; i++) {
    if (test()) return true;
    await sleep(200);
  }
  return false;
};
const pngSize = (file) => {
  const d = fs.readFileSync(file);
  return [d.readUInt32BE(16), d.readUInt32BE(20)];
};

// 첨부 탭에서 그림을 펼치고 자르기를 연다.
await page.locator(".note-prose img.embed-media").click();
const item = page.locator("li[data-embed-uid]").first();
await item.waitFor();
const crop = item.getByRole("button", { name: "자르기" });
await crop.waitFor();
assert(true, "첨부 패널의 그림에 '자르기' 버튼이 있다");
await crop.click();
const dialog = page.getByRole("dialog", { name: "이미지 자르기" });
await dialog.waitFor();
const size = dialog.getByTestId("crop-size");
await page.waitForFunction(() => /\d+×\d+px/.test(document.querySelector('[data-testid="crop-size"]')?.textContent ?? ""));
assert(/96×64px/.test((await size.textContent()) ?? ""), `처음에는 가운데 80%가 골라져 있다 (${await size.textContent()})`);

// 비율 1:1을 고르면 영역이 정사각형이 된다.
await dialog.getByRole("button", { name: "1:1" }).click();
await sleep(150);
const square = ((await size.textContent()) ?? "").match(/(\d+)×(\d+)px/);
assert(square && square[1] === square[2], `1:1을 고르면 정사각형이 된다 (${square?.[0]})`);

// 손잡이를 끌어 영역을 줄인다 (비율은 유지).
const handle = dialog.locator('[data-crop-handle="se"]');
const box = await handle.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box.x - 60, box.y - 60, { steps: 6 });
await page.mouse.up();
const dragged = ((await size.textContent()) ?? "").match(/(\d+)×(\d+)px/);
assert(dragged && dragged[1] === dragged[2] && Number(dragged[1]) < Number(square[1]), `모서리를 끌면 비율을 지킨 채 작아진다 (${dragged?.[0]})`);
await page.screenshot({ path: path.join(OUT, "crop-dialog.png") });

// 자유 비율로 바꾸고 자른다.
await dialog.getByRole("button", { name: "자유" }).click();
const expected = ((await size.textContent()) ?? "").match(/(\d+)×(\d+)px/);
await dialog.getByRole("button", { name: "자르기" }).click();
await dialog.waitFor({ state: "detached" });
const cropped = path.join(ws, "attachments", "photo-crop.png");
assert(await waitFor(() => fs.existsSync(cropped)), "잘라서 새 파일(photo-crop.png)로 저장한다");
const [w, h] = pngSize(cropped);
assert(`${w}×${h}` === expected[0].replace("px", ""), `고른 크기대로 잘린다 (${w}×${h})`);
assert(fs.existsSync(path.join(ws, "attachments", "photo.png")) && pngSize(path.join(ws, "attachments", "photo.png")).join("×") === "120×80", "원본 파일은 그대로 남는다");
assert(await waitFor(() => note().includes("![[photo-crop.png]]") && !note().includes("![[photo.png]]")), "글의 그림이 잘린 새 파일로 바뀐다");
assert((await page.locator(".note-prose img.embed-media").count()) === 1, "글에는 그림이 그대로 하나다");

// 되돌리기 (알림의 버튼)
await page.getByRole("button", { name: "되돌리기" }).click();
assert(await waitFor(() => note().includes("![[photo.png]]") && !note().includes("photo-crop")), "되돌리기를 누르면 원본 그림으로 돌아간다");

// 취소하면 아무것도 만들지 않는다. 그리고 다시 열 수 있다.
await item.getByRole("button", { name: "자르기" }).click();
await dialog.waitFor();
await dialog.getByRole("button", { name: "취소" }).click();
await dialog.waitFor({ state: "detached" });
await sleep(300);
assert(!fs.existsSync(path.join(ws, "attachments", "photo-crop 1.png")), "취소하면 새 파일을 만들지 않는다");

assert(logs.length === 0, `콘솔 오류/경고 없음 ${logs.join(" | ")}`);
await env.close();
