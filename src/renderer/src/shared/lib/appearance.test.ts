import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shared/api/handy-api", () => ({ api: { app: { setTheme: async () => {} } } }));

const { DEFAULT_EDITOR_FONT_SIZE, DEFAULT_LINE_HEIGHT, MAX_EDITOR_FONT_SIZE, MAX_LINE_HEIGHT, MIN_EDITOR_FONT_SIZE, MIN_LINE_HEIGHT, resolveDark, useAppearance } = await import("./appearance");

describe("resolveDark", () => {
  it("시스템을 따를 때는 운영체제 설정대로, 고르면 그대로 쓴다", () => {
    expect(resolveDark("system", true)).toBe(true);
    expect(resolveDark("system", false)).toBe(false);
    expect(resolveDark("dark", false)).toBe(true);
    expect(resolveDark("light", true)).toBe(false);
  });
});

describe("useAppearance", () => {
  beforeEach(() => useAppearance.getState().resetTypography());

  it("글자 크기는 범위 안의 정수로 맞춘다", () => {
    const { setEditorFontSize } = useAppearance.getState();
    setEditorFontSize(18.6);
    expect(useAppearance.getState().editorFontSize).toBe(19);
    setEditorFontSize(4);
    expect(useAppearance.getState().editorFontSize).toBe(MIN_EDITOR_FONT_SIZE);
    setEditorFontSize(99);
    expect(useAppearance.getState().editorFontSize).toBe(MAX_EDITOR_FONT_SIZE);
  });

  it("줄 간격은 범위 안에서 0.1 단위로 맞춘다", () => {
    const { setLineHeight } = useAppearance.getState();
    setLineHeight(1.94);
    expect(useAppearance.getState().lineHeight).toBe(1.9);
    setLineHeight(0.5);
    expect(useAppearance.getState().lineHeight).toBe(MIN_LINE_HEIGHT);
    setLineHeight(9);
    expect(useAppearance.getState().lineHeight).toBe(MAX_LINE_HEIGHT);
  });

  it("기본으로 되돌리면 글꼴·크기·줄 간격·화면 크기가 처음 값이 되고 테마는 그대로다", () => {
    const state = useAppearance.getState();
    state.setTheme("dark");
    state.setEditorFont("serif");
    state.setEditorFontSize(22);
    state.setLineHeight(2.2);
    state.setUiScale(125);
    useAppearance.getState().resetTypography();
    expect(useAppearance.getState()).toMatchObject({ theme: "dark", editorFont: "sans", editorFontSize: DEFAULT_EDITOR_FONT_SIZE, lineHeight: DEFAULT_LINE_HEIGHT, uiScale: 100 });
  });
});
