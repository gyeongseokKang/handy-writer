import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { parseTemplate, serializeTemplate, slugifyTemplateId, type Template } from "../shared/templates";
import { resolveInside } from "./notes-fs";

/** 템플릿 파일은 작업 폴더 안에 있어서 git으로 글과 함께 관리된다. */
export const TEMPLATE_DIR = ".handy-writer/templates";

const dirOf = (root: string) => resolveInside(root, TEMPLATE_DIR);

/** `id`가 파일 이름으로 안전한지 (경로 조각이 섞이면 거부한다) */
function assertSafeId(id: string) {
  if (!id || id !== slugifyTemplateId(id) || id.startsWith(".")) throw new Error(`올바르지 않은 템플릿 이름이에요: ${id}`);
}

/** 작업 폴더의 템플릿 파일을 모두 읽는다. */
export async function listTemplates(root: string): Promise<Template[]> {
  const dir = dirOf(root);
  const files = await readdir(dir).catch(() => [] as string[]);

  const templates: Template[] = [];
  for (const file of files) {
    if (!file.endsWith(".md") || file.startsWith(".")) continue;
    const raw = await readFile(join(dir, file), "utf8").catch(() => null);
    if (raw !== null) templates.push(parseTemplate(file.slice(0, -3), raw));
  }
  return templates.sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

async function exists(path: string) {
  return stat(path).then(() => true, () => false);
}

export async function saveTemplate(root: string, input: Template): Promise<Template> {
  const name = input.name.trim();
  if (!name) throw new Error("템플릿 이름을 입력해 주세요.");
  if (!input.prompt.trim()) throw new Error("사전 프롬프트를 입력해 주세요.");

  const dir = dirOf(root);
  await mkdir(dir, { recursive: true });

  let id = input.id;
  if (id) {
    assertSafeId(id);
  } else {
    // 새 템플릿: 이름으로 파일 이름을 만들고, 겹치면 번호를 붙인다.
    const base = slugifyTemplateId(name) || "템플릿";
    id = base;
    for (let i = 1; (await exists(join(dir, `${id}.md`))); i++) id = `${base} ${i}`;
  }

  const clean: Template = { ...input, id, name };
  await writeFile(join(dir, `${id}.md`), serializeTemplate(clean), "utf8");
  return parseTemplate(id, serializeTemplate(clean));
}

export async function removeTemplate(root: string, id: string) {
  assertSafeId(id);
  await rm(join(dirOf(root), `${id}.md`), { force: true });
}
