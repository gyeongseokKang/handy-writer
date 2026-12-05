import type { DraftBrief } from "./draft";
import type { DraftSource } from "./draft-sources";

export type AiTask = "polish" | "proofread" | "revise" | "continue" | "custom" | "template" | "outline" | "draft";

export interface AiReference {
  name: string;
  content: string;
}

export interface AiRequest {
  /** 렌더러가 만든 실행 ID. 결과 이벤트를 이 ID로 구분한다. */
  runId: string;
  task: AiTask;
  /** 글쓰기 룰(`.handy-writer/rules.md`) 내용 */
  rules: string;
  /** revise: 퇴고 룰(`.handy-writer/revise-rules.md`). 메인 프로세스가 파일에서 읽어 채운다 */
  reviseRules?: string;
  /** revise: 이 글에만 적용하는 퇴고 룰 (글 속성 revise_rules) */
  noteReviseRules?: string;
  /** revise: text가 글 전체가 아니라 고른 부분들을 `<part n="…">`로 감싼 것인지 */
  partial?: boolean;
  /** 현재 글의 이름 */
  noteName: string;
  /** 다듬거나 교정할 대상 (continue에서는 쓰지 않는다) */
  text: string;
  /** continue: 커서 앞까지의 글 */
  before: string;
  /** continue: 커서가 있는 문단에서 커서 뒤에 이미 있는 글 (없으면 비어 있다) */
  after?: string;
  /** custom: 사용자의 지시, template: 추가 요청 */
  instruction: string;
  /** template: 입력값이 채워진 사전 프롬프트 */
  templatePrompt: string;
  /** template: 웹 검색(WebSearch, WebFetch)을 허용할지. 다른 작업에서는 항상 꺼진다. */
  web: boolean;
  /** template: 본문과 참고 글에 있는 내용만 쓰게 할지 (웹 검색은 꺼진다) */
  groundedOnly: boolean;
  references: AiReference[];
  /** outline, draft: 초안 기본정보 */
  brief?: DraftBrief;
  /** draft: 초안의 뼈대가 될 목차 (마크다운) */
  outline?: string;
  /** outline, draft: 유튜브 자막과 프로젝트 폴더 같은 자료 */
  sources?: DraftSource[];
}

/** AI를 어디에 연결할지: 컴퓨터의 Claude Code CLI / Anthropic API 키 / OpenAI 호환 주소(Ollama, LM Studio, OpenAI 등) */
export type AiProvider = "claude-cli" | "anthropic" | "openai";

export const AI_PROVIDERS: AiProvider[] = ["claude-cli", "anthropic", "openai"];

export const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-5-5";
/** Ollama의 기본 주소 */
export const DEFAULT_OPENAI_BASE_URL = "http://localhost:11434/v1";

/** 키를 뺀 연결 설정. 키는 따로 암호화해서 저장하고 화면으로 돌려보내지 않는다. */
export interface AiSettings {
  provider: AiProvider;
  anthropicModel: string;
  openaiBaseUrl: string;
  openaiModel: string;
  /** 저장된 키가 있는지 (값은 알려 주지 않는다) */
  hasAnthropicKey: boolean;
  hasOpenaiKey: boolean;
  /** 키를 안전하게 암호화해 저장할 수 있는 컴퓨터인지 */
  canStoreKeys: boolean;
}

/** 저장할 설정. 키는 `undefined`면 그대로 두고, 빈 문자열이면 지운다. */
export interface AiSettingsInput {
  provider: AiProvider;
  anthropicModel: string;
  openaiBaseUrl: string;
  openaiModel: string;
  anthropicKey?: string;
  openaiKey?: string;
}

export interface AiStatus {
  /** 지금 연결된 곳 */
  provider?: AiProvider;
  available: boolean;
  version?: string;
  path?: string;
  /** 사용할 수 없을 때 이유 */
  reason?: string;
  /** 사용할 수 없는 까닭: 설치되지 않음 / 로그인 안 됨 / 그 밖의 실행 오류 */
  problem?: "missing" | "login" | "error" | "setup";
}

export type AiEvent =
  | { runId: string; type: "delta"; text: string }
  /** 웹 검색 같은 도구를 쓰는 동안 보여줄 상태 ("웹 검색 중…") */
  | { runId: string; type: "status"; text: string }
  /** 도구를 쓰기 전의 중간 발화를 지우라는 신호 (새 응답 턴이 시작됐다) */
  | { runId: string; type: "reset" }
  | { runId: string; type: "done"; text: string }
  | { runId: string; type: "error"; message: string };

/** 앱 안에서 Claude Code에 로그인하는 방법: Claude 구독 계정, 또는 API 사용량으로 과금되는 Anthropic Console 계정 */
export type AiLoginKind = "claudeai" | "console";

export type AiLoginEvent =
  /** 브라우저에서 열 로그인 주소 (브라우저가 저절로 열리지 않을 때를 위해 화면에도 보여 준다) */
  | { type: "url"; url: string }
  | { type: "done" }
  | { type: "error"; message: string };
