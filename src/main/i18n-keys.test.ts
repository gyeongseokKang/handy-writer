import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { MESSAGES } from "../shared/i18n/messages";
import { common } from "../shared/i18n/messages/common";
import { ai } from "../shared/i18n/messages/ai";
import { editor } from "../shared/i18n/messages/editor";
import { misc } from "../shared/i18n/messages/misc";
import { shell } from "../shared/i18n/messages/shell";

/** 번역 키(한국어 원문)가 코드와 번역 파일 사이에서 어긋나지 않는지 검사한다. */

const ROOTS = [join(import.meta.dirname, "..", "renderer", "src"), join(import.meta.dirname, "..", "shared")];
const LANGS = ["en", "ja", "zh"] as const;

function sources(dir: string): { file: string; text: string }[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "messages" || name === "assets" ? [] : sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [{ file: path, text: readFileSync(path, "utf8") }] : [];
  });
}

const files = ROOTS.flatMap(sources);
const all = files.map((f) => f.text).join("\n");

/** t("...") 호출의 첫 인자 글자열 */
function usedKeys() {
  const keys: { key: string; file: string; dynamic: boolean }[] = [];
  const call = /(?<![\w.$])t\(\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
  for (const { file, text } of files) {
    for (const match of text.matchAll(call)) {
      const raw = match[2] ?? "";
      const dynamic = match[1] === "`" && raw.includes("${");
      keys.push({ key: raw.replace(/\\(["'`\\])/g, "$1").replace(/\\n/g, "\n"), file, dynamic });
    }
  }
  return keys;
}

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

describe("번역 키", () => {
  const used = usedKeys();

  it("t()에는 ${} 가 든 글자열을 넘기지 않는다 (자리는 {이름}과 params로)", () => {
    expect(used.filter((u) => u.dynamic).map((u) => `${u.file}: ${u.key}`)).toEqual([]);
  });

  it("코드에서 t()로 쓰는 모든 문구가 모든 언어 번역에 있다", () => {
    const missing = LANGS.flatMap((lang) => [...new Set(used.filter((u) => !u.dynamic).map((u) => u.key))].filter((key) => !(key in MESSAGES[lang])).map((key) => `${lang}: ${key}`));
    expect(missing).toEqual([]);
  });

  it("모든 언어가 같은 키를 갖고, {자리}가 원문과 같다", () => {
    const base = Object.keys(MESSAGES.en).sort();
    for (const lang of LANGS) {
      expect(Object.keys(MESSAGES[lang]).sort(), `${lang} 키 목록이 en과 같아야 해요`).toEqual(base);
      for (const key of base) {
        expect(placeholders(MESSAGES[lang][key] ?? ""), `${lang}: ${key}`).toBe(placeholders(key));
        expect((MESSAGES[lang][key] ?? "").trim(), `${lang}: ${key} 번역이 비어 있어요`).not.toBe("");
      }
    }
  });

  it("번역 파일에 있는 문구는 코드 어딘가에 남아 있다 (고치고 남은 낡은 번역을 찾는다)", () => {
    // 여러 줄 문구는 코드에 `\n`으로 적혀 있거나 템플릿 글자열에 줄바꿈 그대로 있다. 따옴표는 `\"`일 수 있다.
    const forms = (key: string) => [key, key.replace(/\n/g, "\\n"), key.replace(/"/g, '\\"'), key.replace(/\n/g, "\\n").replace(/"/g, '\\"'), key.replace(/::\w+$/, "")];
    const stale = Object.keys(MESSAGES.en).filter((key) => !forms(key).some((form) => all.includes(form)));
    expect(stale).toEqual([]);
  });

  it("같은 한국어를 여러 번역 파일이 다르게 번역하지 않는다 (뜻이 다르면 `키::문맥`으로 나눈다)", () => {
    const groups = { common, shell, editor, ai, misc } as const;
    const conflicts: string[] = [];
    for (const lang of LANGS) {
      const seen = new Map<string, { value: string; group: string }>();
      for (const [name, group] of Object.entries(groups)) {
        for (const [key, value] of Object.entries(group[lang])) {
          const before = seen.get(key);
          if (before && before.value !== value) conflicts.push(`${lang}: ${key} — ${before.group}: ${before.value} / ${name}: ${value}`);
          else seen.set(key, { value, group: name });
        }
      }
    }
    expect(conflicts).toEqual([]);
  });
});
