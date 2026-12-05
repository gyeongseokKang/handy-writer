import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { LEGACY_REVISE_RULES } from "../shared/ai-prompt";
import { LEGACY_STARTER_TEMPLATES } from "../shared/templates";
import { REVISE_RULES_PATH } from "./ai/rules";
import { seedLegacyDefaults } from "./legacy-defaults";
import { listTemplates, TEMPLATE_DIR } from "./templates-fs";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "handy-writer-legacy-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("seedLegacyDefaults", () => {
  it("예전 기본 템플릿과 퇴고 기준을 파일로 옮긴다", async () => {
    await seedLegacyDefaults(root);
    expect((await listTemplates(root)).map((t) => t.id).sort()).toEqual(LEGACY_STARTER_TEMPLATES.map((t) => t.id).sort());
    expect(await readFile(join(root, REVISE_RULES_PATH), "utf8")).toBe(LEGACY_REVISE_RULES);
  });

  it("이미 있는 템플릿과 퇴고 룰은 덮어쓰지 않는다", async () => {
    await mkdir(join(root, TEMPLATE_DIR), { recursive: true });
    await writeFile(join(root, TEMPLATE_DIR, "tip.md"), "---\nname: 나만의 Tip\n---\n내 프롬프트");
    await writeFile(join(root, REVISE_RULES_PATH), "- 내 기준");

    await seedLegacyDefaults(root);
    expect((await listTemplates(root)).find((t) => t.id === "tip")).toMatchObject({ name: "나만의 Tip", prompt: "내 프롬프트" });
    expect(await readFile(join(root, REVISE_RULES_PATH), "utf8")).toBe("- 내 기준");
  });
});
