import type { Locale } from "./locales";
import { MESSAGES } from "./messages";

export type TranslateParams = Record<string, string | number>;

/**
 * 한국어 원문을 키로 번역을 찾는다 (ko는 원문 그대로, 번역이 없으면 원문으로 보여 준다).
 * `{이름}` 자리는 params로 채운다: translate("en", "{count}개 남았어요", { count: 3 })
 */
export function translate(locale: Locale, source: string, params?: TranslateParams): string {
  // 같은 한국어가 문맥에 따라 다르게 번역돼야 하면 `바꾸기::replace`처럼 뒤에 `::문맥`을 붙인다. 한국어로는 문맥을 뺀 원문이 보인다.
  const text = (locale === "ko" ? undefined : MESSAGES[locale][source]) ?? source.replace(/::\w+$/, "");
  return params ? text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in params ? String(params[key]) : whole)) : text;
}
