import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { LEGACY_REVISE_RULES } from "../shared/ai-prompt";
import { LEGACY_STARTER_TEMPLATES, serializeTemplate } from "../shared/templates";
import { REVISE_RULES_PATH } from "./ai/rules";
import { resolveInside } from "./notes-fs";
import { TEMPLATE_DIR } from "./templates-fs";

const exists = (path: string) => stat(path).then(() => true, () => false);

/**
 * 예전 버전은 템플릿 4개와 퇴고 기준을 코드에 내장해 두고, 파일이 없으면 그것을 보여 줬다.
 * 지금은 내장하지 않으므로, 업데이트 전부터 쓰던 작업 폴더에는 그 값을 파일로 옮겨 계속 쓸 수 있게 한다.
 * 이미 있는 파일은 건드리지 않는다.
 */
export async function seedLegacyDefaults(root: string) {
  const dir = resolveInside(root, TEMPLATE_DIR);
  await mkdir(dir, { recursive: true });
  for (const template of LEGACY_STARTER_TEMPLATES) {
    const file = join(dir, `${template.id}.md`);
    if (!(await exists(file))) await writeFile(file, serializeTemplate(template), "utf8");
  }

  const rulesFile = resolveInside(root, REVISE_RULES_PATH);
  const current = await readFile(rulesFile, "utf8").catch(() => "");
  if (!current.trim()) await writeFile(rulesFile, LEGACY_REVISE_RULES, "utf8");
}
