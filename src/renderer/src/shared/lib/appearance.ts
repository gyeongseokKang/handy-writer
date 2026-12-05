import { create } from "zustand";

import { api } from "@/shared/api/handy-api";

/** 화면 색: 시스템 설정을 따르거나, 밝게·어둡게 고정한다. */
export type Theme = "system" | "light" | "dark";
export const THEMES: Theme[] = ["system", "light", "dark"];

/** 글 본문 글꼴 */
export type EditorFont = "sans" | "serif" | "mono";
export const EDITOR_FONTS: EditorFont[] = ["sans", "serif", "mono"];

export const DEFAULT_EDITOR_FONT_SIZE = 16;
export const MIN_EDITOR_FONT_SIZE = 12;
export const MAX_EDITOR_FONT_SIZE = 28;

export const DEFAULT_LINE_HEIGHT = 1.8;
export const MIN_LINE_HEIGHT = 1.3;
export const MAX_LINE_HEIGHT = 2.4;

/** 메뉴·패널 같은 화면 전체의 크기(%). 글 본문 글자 크기와는 따로 정한다. */
export const UI_SCALES = [90, 100, 110, 125] as const;
export type UiScale = (typeof UI_SCALES)[number];
export const DEFAULT_UI_SCALE: UiScale = 100;

const THEME_KEY = "handy-writer:theme";
const FONT_SIZE_KEY = "handy-writer:editor-font-size";
const FONT_KEY = "handy-writer:editor-font";
const LINE_HEIGHT_KEY = "handy-writer:editor-line-height";
const UI_SCALE_KEY = "handy-writer:ui-scale";

const FONT_STACK: Record<EditorFont, string> = {
  sans: "var(--font-sans)",
  serif: '"Noto Serif KR", "Nanum Myeongjo", "AppleMyungjo", "Batang", "Songti SC", "Hiragino Mincho ProN", Georgia, serif',
  mono: 'ui-monospace, "D2Coding", SFMono-Regular, Menlo, Consolas, monospace',
};

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 저장하지 못해도 이번 실행에서는 그대로 쓴다.
  }
}

function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // 지우지 못해도 이번 실행에서는 처음 값으로 쓴다.
  }
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function readNumber(key: string, fallback: number, min: number, max: number) {
  const raw = read(key);
  const value = Number(raw);
  return raw === null || Number.isNaN(value) ? fallback : clamp(value, min, max);
}

const pick = <T extends string>(value: string | null, options: readonly T[], fallback: T): T => (options.includes(value as T) ? (value as T) : fallback);

function readUiScale(): UiScale {
  const value = Number(read(UI_SCALE_KEY));
  return (UI_SCALES as readonly number[]).includes(value) ? (value as UiScale) : DEFAULT_UI_SCALE;
}

const darkQuery = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null);

/** 지금 실제로 어두운 화면인지 (시스템을 따를 때는 운영체제 설정으로 정한다) */
export const resolveDark = (theme: Theme, systemDark: boolean) => theme === "dark" || (theme === "system" && systemDark);

interface AppearanceState {
  theme: Theme;
  editorFontSize: number;
  editorFont: EditorFont;
  lineHeight: number;
  uiScale: UiScale;
  setTheme: (theme: Theme) => void;
  setEditorFontSize: (size: number) => void;
  setEditorFont: (font: EditorFont) => void;
  setLineHeight: (lineHeight: number) => void;
  setUiScale: (scale: UiScale) => void;
  /** 글꼴·글자 크기·줄 간격·화면 크기를 처음 값으로 */
  resetTypography: () => void;
}

export const useAppearance = create<AppearanceState>((set) => ({
  theme: pick(read(THEME_KEY), THEMES, "system"),
  editorFontSize: readNumber(FONT_SIZE_KEY, DEFAULT_EDITOR_FONT_SIZE, MIN_EDITOR_FONT_SIZE, MAX_EDITOR_FONT_SIZE),
  editorFont: pick(read(FONT_KEY), EDITOR_FONTS, "sans"),
  lineHeight: readNumber(LINE_HEIGHT_KEY, DEFAULT_LINE_HEIGHT, MIN_LINE_HEIGHT, MAX_LINE_HEIGHT),
  uiScale: readUiScale(),
  setTheme: (theme) => {
    save(THEME_KEY, theme);
    set({ theme });
  },
  setEditorFontSize: (size) => {
    const editorFontSize = clamp(Math.round(size), MIN_EDITOR_FONT_SIZE, MAX_EDITOR_FONT_SIZE);
    save(FONT_SIZE_KEY, String(editorFontSize));
    set({ editorFontSize });
  },
  setEditorFont: (editorFont) => {
    save(FONT_KEY, editorFont);
    set({ editorFont });
  },
  setLineHeight: (value) => {
    const lineHeight = Math.round(clamp(value, MIN_LINE_HEIGHT, MAX_LINE_HEIGHT) * 10) / 10;
    save(LINE_HEIGHT_KEY, String(lineHeight));
    set({ lineHeight });
  },
  setUiScale: (uiScale) => {
    save(UI_SCALE_KEY, String(uiScale));
    set({ uiScale });
  },
  resetTypography: () => {
    for (const key of [FONT_SIZE_KEY, FONT_KEY, LINE_HEIGHT_KEY, UI_SCALE_KEY]) remove(key);
    set({ editorFontSize: DEFAULT_EDITOR_FONT_SIZE, editorFont: "sans", lineHeight: DEFAULT_LINE_HEIGHT, uiScale: DEFAULT_UI_SCALE });
  },
}));

function apply(state: AppearanceState, systemDark: boolean) {
  const root = document.documentElement;
  const dark = resolveDark(state.theme, systemDark);
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  root.style.fontSize = state.uiScale === DEFAULT_UI_SCALE ? "" : `${state.uiScale}%`;
  root.style.setProperty("--editor-font-size", `${state.editorFontSize}px`);
  root.style.setProperty("--editor-line-height", String(state.lineHeight));
  root.style.setProperty("--editor-font", FONT_STACK[state.editorFont]);
}

/** 화면 설정을 문서에 입히고, 바뀔 때마다(운영체제의 밝기 설정 포함) 다시 입힌다. 멈추는 함수를 돌려준다. */
export function startAppearanceSync() {
  const query = darkQuery();
  let lastTheme: Theme | null = null;
  const run = () => {
    const state = useAppearance.getState();
    apply(state, query?.matches ?? false);
    // 창 테두리·스크롤바·기본 메뉴 같은 운영체제 쪽 색도 맞춘다.
    if (state.theme !== lastTheme) {
      lastTheme = state.theme;
      api.app.setTheme(state.theme).catch(() => {});
    }
  };
  run();
  const unsubscribe = useAppearance.subscribe(run);
  query?.addEventListener("change", run);
  return () => {
    unsubscribe();
    query?.removeEventListener("change", run);
  };
}
