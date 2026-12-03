import { create } from "zustand";

/** AI 요청을 보낼 때 에디터에서 읽어 온 값. 적용할 때 원문이 그대로인지 확인하는 데도 쓴다. */
export interface EditorContext {
  noteName: string;
  hasSelection: boolean;
  /** 선택한 글(마크다운). 선택이 없으면 본문 전체 */
  text: string;
  /** 선택 시작(또는 커서) 앞까지의 글(마크다운) */
  before: string;
  /** 커서가 있는 문단에서 커서 뒤에 남은 글(마크다운, 없으면 빈 문자열) */
  after: string;
  /** 요청할 때의 커서 자리 (선택이 있으면 그 시작). from은 선택이 없으면 본문 전체의 시작이라 따로 둔다. */
  cursor: number;
  from: number;
  to: number;
}

/** 글에 들어 있는 이미지·영상 등 임베드 하나 (패널에서 라벨과 크기를 고친다) */
export interface EmbedItem {
  uid: string;
  target: string;
  label: string;
  width: number | null;
  height: number | null;
  syntax: "wiki" | "markdown";
}

export type EmbedPatch = Partial<Pick<EmbedItem, "label" | "width" | "height" | "target">>;

/** 템플릿 블록의 속성 (글에는 콜아웃 + 메타데이터 주석으로 저장된다) */
export interface TemplateBlockAttrs {
  templateId: string;
  style: string;
  title: string;
  inputs: Record<string, string>;
  extra: string;
  web: boolean;
  scope: "selection" | "paragraph" | "section" | "note" | "none";
}

export type ApplyResult = "ok" | "changed";

/** 목차에 보여줄 제목 하나 */
export interface HeadingItem {
  level: number;
  text: string;
  /** 문서 안에서 제목 노드의 위치 */
  pos: number;
}

export interface SpellRange {
  from: number;
  to: number;
}

export interface EditorBridge {
  getContext: () => EditorContext;
  /** 요청할 때의 범위를 새 마크다운으로 바꾼다. 그사이 그 부분이 바뀌었으면 건드리지 않고 "changed"를 돌려준다. */
  replace: (context: EditorContext, markdown: string) => ApplyResult;
  /** 요청할 때의 커서 자리에 이어 붙인다 (문단 안이면 그 문단에 계속 쓴다). 그사이 앞 글이 바뀌었으면 "changed" */
  appendAtCursor: (context: EditorContext, markdown: string) => ApplyResult;
  /** 지금 커서가 있는 블록 바로 아래에 새 블록으로 넣는다. */
  insertBelowCursor: (markdown: string) => void;
  listEmbeds: () => EmbedItem[];
  updateEmbed: (uid: string, patch: EmbedPatch) => boolean;
  removeEmbed: (uid: string) => boolean;
  /** 해당 임베드를 선택하고 그 위치로 스크롤한다. */
  focusEmbed: (uid: string) => boolean;
  /** 대상 이름들을 임베드로 삽입한다. pos가 없으면 커서 위치에 넣는다. */
  insertEmbeds: (targets: string[], pos?: number) => void;
  /** 커서(또는 선택한 블록)의 이미지들을 한 줄로 나란히 놓는다 (라벨 캡션도 만든다). 놓을 이미지가 없으면 false */
  arrangeImages: () => boolean;
  /** 나란히 놓인 이미지를 하나씩 위아래로 푼다. 나란히 놓인 이미지가 아니면 false */
  splitImageRow: () => boolean;
  /** 템플릿이 참고할 본문 (선택한 글, 현재 문단, 현재 섹션, 글 전체). 이미 있는 템플릿 블록은 뺀다. */
  getTemplateContext: (scope: TemplateBlockAttrs["scope"]) => string;
  /** 선택한 글 (없으면 빈 문자열) */
  getSelectionText: () => string;
  /** 지금 커서가 있는 블록 아래에 템플릿 블록을 넣고 uid를 돌려준다. */
  insertTemplateBlock: (attrs: TemplateBlockAttrs, markdown: string) => string;
  getTemplateBlock: (uid: string) => { attrs: TemplateBlockAttrs; markdown: string } | null;
  /** 블록의 속성과 내용을 새로 바꾼다 (다시 생성). 없는 uid면 false */
  replaceTemplateBlock: (uid: string, attrs: TemplateBlockAttrs, markdown: string) => boolean;
  /** 글에 있는 제목(#, ##, …)을 순서대로 */
  listHeadings: () => HeadingItem[];
  /** 지금 커서가 속한 제목의 위치 (커서 위에 제목이 없으면 null) */
  currentHeadingPos: () => number | null;
  /** 스크롤한 화면 맨 위쪽에 걸친 제목의 위치 (그보다 위에 제목이 없으면 null) */
  headingInViewPos: () => number | null;
  /** 해당 제목으로 커서를 옮기고 화면 맨 위로 스크롤한다. */
  focusHeading: (pos: number) => boolean;
  /** 글에서 처음 나오는 단어를 선택하고 그 위치로 스크롤한다. 없으면 false */
  findAndSelect: (term: string) => boolean;
  /** 맞춤법 항목을 강조하고 화면 가운데로 스크롤한다. null이면 강조를 지운다. */
  revealSpell: (range: SpellRange | null) => void;
  /** 그 자리의 글이 아직 `text`이면 `replacement`로 바꾼다. 그사이 바뀌었으면 false */
  applySpell: (range: SpellRange, text: string, replacement: string) => boolean;
  /** 그 자리의 항목만 건너뛴다 (같은 낱말의 다른 자리는 그대로 표시한다). */
  skipSpell: (range: SpellRange) => void;
  /** frontmatter의 tags에 태그를 더하고 저장한다. */
  addTags: (tags: string[]) => void;
  /** 지금 글의 frontmatter (`---` 포함, 없으면 빈 문자열) */
  getFrontmatter: () => string;
  /** frontmatter를 통째로 바꾸고 저장한다. */
  setFrontmatter: (next: string) => void;
  /** 저장 안 된 내용을 지금 저장한다. */
  flush: () => Promise<void>;
  /** 지금 에디터의 본문 글 (저장 전 내용 포함) */
  getBodyText: () => string;
}

interface EditorBridgeState {
  bridge: EditorBridge | null;
  /** 가운데 에디터 글의 frontmatter. 리뷰 패널처럼 frontmatter를 보여 주는 곳이 따라 그린다. */
  frontmatter: string;
  setBridge: (bridge: EditorBridge | null) => void;
  setFrontmatter: (frontmatter: string) => void;
}

/** 에디터(features/editor)와 AI 패널(features/ai)이 서로를 몰라도 되도록 사이에 두는 연결점 */
export const useEditorBridge = create<EditorBridgeState>((set) => ({
  bridge: null,
  frontmatter: "",
  setBridge: (bridge) => set({ bridge }),
  setFrontmatter: (frontmatter) => set({ frontmatter }),
}));
