/** 앱이 지원하는 화면 언어. ko가 원문이고, 나머지는 번역 파일(messages/)에서 찾는다. */
export type Locale = "ko" | "en" | "ja" | "zh";

export const LOCALES: { id: Locale; label: string; html: string; intl: string }[] = [
  { id: "ko", label: "한국어", html: "ko", intl: "ko-KR" },
  { id: "en", label: "English", html: "en", intl: "en-US" },
  { id: "ja", label: "日本語", html: "ja", intl: "ja-JP" },
  { id: "zh", label: "简体中文", html: "zh-CN", intl: "zh-CN" },
];

export const DEFAULT_LOCALE: Locale = "en";

export const isLocale = (value: unknown): value is Locale => LOCALES.some((l) => l.id === value);

/** 시스템 언어 목록(navigator.languages)에서 지원하는 첫 언어를 고른다. 지원하지 않으면 영어. */
export function detectLocale(languages: readonly string[] = []): Locale {
  for (const language of languages) {
    const base = language.toLowerCase().split("-")[0];
    if (isLocale(base)) return base;
  }
  return DEFAULT_LOCALE;
}
