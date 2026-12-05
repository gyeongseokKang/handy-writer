import { DEFAULT_LOCALE, detectLocale, isLocale, LOCALES, type Locale } from "@shared/i18n/locales";
import { translate, type TranslateParams } from "@shared/i18n/translate";
import { create } from "zustand";

const KEY = "handy-writer:locale";

/** 운영체제 언어 목록에서 고른 언어 (설정창에서 '시스템 언어 따르기 (English)'처럼 보여 줄 때도 쓴다) */
export const systemLocale = () => detectLocale(typeof navigator === "undefined" ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]);

/** 저장해 둔 언어. 없으면(처음이거나 '시스템 언어 따르기'를 골랐으면) null */
function savedLocale(): Locale | null {
  try {
    const saved = localStorage.getItem(KEY);
    if (isLocale(saved)) return saved;
  } catch {
    // 저장소를 못 읽어도 시스템 언어로 시작한다.
  }
  return null;
}

function applyHtmlLang(locale: Locale) {
  if (typeof document !== "undefined") document.documentElement.lang = LOCALES.find((l) => l.id === locale)?.html ?? DEFAULT_LOCALE;
}

interface LocaleState {
  locale: Locale;
  /** 운영체제 언어를 따르는지 (직접 고른 언어가 없을 때) */
  followSystem: boolean;
  /** 언어를 고른다. "system"이면 고른 언어를 지우고 운영체제 언어를 따른다. */
  setLocale: (locale: Locale | "system") => void;
}

export const useLocaleStore = create<LocaleState>((set) => {
  const saved = savedLocale();
  const locale = saved ?? systemLocale();
  applyHtmlLang(locale);
  return {
    locale,
    followSystem: saved === null,
    setLocale: (next) => {
      const locale = next === "system" ? systemLocale() : next;
      try {
        if (next === "system") localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, next);
      } catch {
        // 기억하지 못해도 이번 실행에는 바뀐 언어로 보여 준다.
      }
      applyHtmlLang(locale);
      set({ locale, followSystem: next === "system" });
    },
  };
});

/**
 * 한국어 원문을 지금 언어로 바꾼다. 컴포넌트 안에서는 useT()를 써야 언어를 바꿀 때 화면이 다시 그려진다.
 * 스토어·이벤트 처리기처럼 그 시점의 언어로 한 번 만들면 되는 곳에서만 이 함수를 쓴다.
 */
export function t(source: string, params?: TranslateParams): string {
  return translate(useLocaleStore.getState().locale, source, params);
}

/** 컴포넌트용 번역 함수. 언어가 바뀌면 이 훅을 쓰는 컴포넌트가 다시 그려진다. */
export function useT() {
  const locale = useLocaleStore((s) => s.locale);
  return (source: string, params?: TranslateParams) => translate(locale, source, params);
}

/** 한국어 글에만 맞춰진 도구(맞춤법·문장 다듬기·AI 맞춤법 교정)를 쓸 수 있는지. 화면 언어가 한국어일 때만 켠다. */
export const isKoreanTools = (locale: Locale) => locale === "ko";

/** 컴포넌트용: 한국어 글 전용 도구를 보여 줄지 */
export function useKoreanTools() {
  return useLocaleStore((s) => isKoreanTools(s.locale));
}

/** 스토어·이벤트 처리기용 */
export const koreanToolsOn = () => isKoreanTools(useLocaleStore.getState().locale);

/** 날짜·숫자를 지금 언어로 꾸밀 때 Intl에 넘기는 언어 태그 (예: "ko-KR"). toLocaleString("ko-KR") 같은 곳에 쓴다. */
export function intlLocale(): string {
  const locale = useLocaleStore.getState().locale;
  return LOCALES.find((l) => l.id === locale)?.intl ?? "en-US";
}
