export type UpdateState =
  | { status: "unsupported"; reason: string }
  | { status: "idle" }
  | { status: "checking" }
  | { status: "none" }
  | { status: "downloading"; version: string; percent: number }
  | { status: "ready"; version: string }
  | { status: "error"; message: string };

/** 번역 함수 (renderer의 useT()가 돌려주는 모양) */
export type UpdateTranslate = (source: string, params?: Record<string, string | number>) => string;

export const UPDATE_LABEL = (state: UpdateState, t: UpdateTranslate): string => {
  switch (state.status) {
    case "checking":
      return t("업데이트 확인 중…");
    case "none":
      return t("최신 버전이에요");
    case "downloading":
      return t("새 버전 {version} 받는 중 {percent}%", { version: state.version, percent: Math.round(state.percent) });
    case "ready":
      return t("새 버전 {version} 준비됨", { version: state.version });
    case "error":
      return t("업데이트 확인 실패: {message}", { message: state.message });
    case "unsupported":
      return state.reason;
    default:
      return "";
  }
};
