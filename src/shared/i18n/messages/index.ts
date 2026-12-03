import type { Locale } from "../locales";
import { ai } from "./ai";
import { common } from "./common";
import { editor } from "./editor";
import { misc } from "./misc";
import { shell } from "./shell";

/** 번역 묶음: 한국어 원문 → 번역. 화면마다 파일을 나눠 두고 여기서 합친다. */
export type MessageGroup = Record<Exclude<Locale, "ko">, Record<string, string>>;

const GROUPS: MessageGroup[] = [common, shell, editor, ai, misc];

export const MESSAGES: Record<Exclude<Locale, "ko">, Record<string, string>> = {
  en: Object.assign({}, ...GROUPS.map((g) => g.en)),
  ja: Object.assign({}, ...GROUPS.map((g) => g.ja)),
  zh: Object.assign({}, ...GROUPS.map((g) => g.zh)),
};
