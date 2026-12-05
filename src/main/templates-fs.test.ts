import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Template } from "../shared/templates";
import { listTemplates, removeTemplate, saveTemplate, TEMPLATE_DIR } from "./templates-fs";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "handy-writer-tpl-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const draft = (over: Partial<Template> = {}): Template => ({
  id: "",
  name: "새 템플릿",
  description: "",
  style: "info",
  title: "",
  context: "paragraph",
  web: false,
  referencesOnly: false,
  fields: [{ key: "term", label: "용어", type: "text", required: true, placeholder: "", options: [], default: "" }],
  prompt: "{{term}}을 설명하세요.",
  ...over,
});

describe("listTemplates", () => {
  it("파일이 없으면 템플릿도 없다", async () => {
    expect(await listTemplates(root)).toEqual([]);
  });

  it("템플릿 파일만 읽고 이름순으로 돌려준다", async () => {
    await mkdir(join(root, TEMPLATE_DIR), { recursive: true });
    await writeFile(join(root, TEMPLATE_DIR, "내 템플릿.md"), "---\nname: 내 템플릿\nstyle: warning\n---\n프롬프트");
    await writeFile(join(root, TEMPLATE_DIR, "가나.md"), "---\nname: 가나\n---\n프롬프트");
    await writeFile(join(root, TEMPLATE_DIR, "메모.txt"), "무시");

    const list = await listTemplates(root);
    expect(list.map((t) => t.id)).toEqual(["가나", "내 템플릿"]);
    expect(list[1]).toMatchObject({ name: "내 템플릿", style: "warning" });
  });
});

describe("saveTemplate / removeTemplate", () => {
  it("새 템플릿은 이름으로 파일을 만들고, 이름이 겹치면 번호를 붙인다", async () => {
    const first = await saveTemplate(root, draft());
    const second = await saveTemplate(root, draft());
    expect([first.id, second.id]).toEqual(["새 템플릿", "새 템플릿 1"]);
    expect(await readFile(join(root, TEMPLATE_DIR, "새 템플릿.md"), "utf8")).toContain("{{term}}을 설명하세요.");
    expect((await listTemplates(root)).some((t) => t.id === "새 템플릿 1")).toBe(true);
  });

  it("id가 있으면 그 파일을 고치고, 지우면 파일이 사라진다", async () => {
    const mine = await saveTemplate(root, draft());
    const saved = await saveTemplate(root, { ...mine, prompt: "고친 프롬프트" });
    expect(saved).toMatchObject({ id: mine.id, prompt: "고친 프롬프트" });
    expect((await listTemplates(root)).map((t) => t.prompt)).toEqual(["고친 프롬프트"]);

    await removeTemplate(root, mine.id);
    expect(await listTemplates(root)).toEqual([]);
    await expect(removeTemplate(root, "없던 것")).resolves.toBeUndefined();
  });

  it("이름과 프롬프트가 비어 있으면 거부한다", async () => {
    await expect(saveTemplate(root, draft({ name: "  " }))).rejects.toThrow("이름");
    await expect(saveTemplate(root, draft({ prompt: " " }))).rejects.toThrow("프롬프트");
  });

  it("경로 조각이 섞인 id는 거부해서 작업 폴더 밖에 쓰지 못한다", async () => {
    await expect(saveTemplate(root, draft({ id: "../../밖" }))).rejects.toThrow("올바르지 않은");
    await expect(saveTemplate(root, draft({ id: "a/b" }))).rejects.toThrow("올바르지 않은");
    await expect(removeTemplate(root, "../x")).rejects.toThrow("올바르지 않은");
  });
});
