import { lowlight } from "./lowlight";

/**
 * 내보낼 코드에 문법 색을 입힌다. 에디터에서는 장식(decoration)으로 색을 그려서 getHTML()에는 색이 없으므로,
 * 에디터와 같은 규칙(언어를 알면 그 언어로, 모르면 자동 감지)으로 다시 칠해서 `<span style="color:…">`로 넣는다.
 * 스타일을 직접 넣어 두면 PDF, HTML 파일, 블로그·메일에 붙여넣기 어디서나 색이 남는다.
 */

interface HastText {
  type: "text";
  value: string;
}
interface HastElement {
  type: "element";
  properties?: { className?: string[] };
  children: HastNode[];
}
type HastNode = HastText | HastElement | { type: string };

/** 밝은 문서(흰 종이)에 맞춘 색 (GitHub 밝은 테마와 비슷) */
const COLORS = {
  comment: "#6a737d",
  keyword: "#d73a49",
  string: "#032f62",
  number: "#005cc5",
  title: "#6f42c1",
  type: "#e36209",
  attr: "#005cc5",
  tag: "#22863a",
  added: "#22863a",
  deleted: "#b31d28",
} as const;

export interface TokenStyle {
  color?: string;
  background?: string;
  italic?: boolean;
  bold?: boolean;
}

/** hljs 클래스 목록에서 색을 정한다 (예: ["hljs-title", "class_"]) */
export function tokenStyle(classes: string[]): TokenStyle {
  const names = new Set(classes.map((name) => name.replace(/^hljs-/, "")));
  const has = (...list: string[]) => list.some((name) => names.has(name));
  const style: TokenStyle = {};
  if (has("comment", "quote", "meta")) Object.assign(style, { color: COLORS.comment, italic: true });
  else if (has("keyword", "selector-tag", "literal", "doctag")) style.color = COLORS.keyword;
  else if (has("string", "regexp", "template-variable")) style.color = COLORS.string;
  else if (has("number", "symbol", "bullet")) style.color = COLORS.number;
  else if (has("title") && has("class_")) style.color = COLORS.type;
  else if (has("title", "section")) style.color = COLORS.title;
  else if (has("type", "built_in", "params")) style.color = COLORS.type;
  else if (has("attr", "attribute", "property", "selector-class", "selector-id")) style.color = COLORS.attr;
  else if (has("name", "tag", "selector-pseudo")) style.color = COLORS.tag;
  else if (has("addition")) Object.assign(style, { color: COLORS.added, background: "#f0fff4" });
  else if (has("deletion")) Object.assign(style, { color: COLORS.deleted, background: "#ffeef0" });
  if (has("emphasis")) style.italic = true;
  if (has("strong")) style.bold = true;
  return style;
}

/** 칠한 코드의 한 조각 */
export interface CodeToken extends TokenStyle {
  text: string;
}

function flatten(nodes: HastNode[], inherited: TokenStyle, out: CodeToken[]) {
  for (const node of nodes) {
    if (node.type === "text") out.push({ text: (node as HastText).value, ...inherited });
    else if (node.type === "element") {
      const element = node as HastElement;
      flatten(element.children, { ...inherited, ...tokenStyle(element.properties?.className ?? []) }, out);
    }
  }
}

/** 코드를 문법 색 조각들로 나눈다. 언어를 알면 그 언어로, 모르면 자동 감지한다 (에디터와 같다). */
export function highlightTokens(code: string, language: string | null): CodeToken[] {
  const tree = language && lowlight.registered(language) ? lowlight.highlight(language, code) : lowlight.highlightAuto(code);
  const out: CodeToken[] = [];
  flatten(tree.children as HastNode[], {}, out);
  return out;
}

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function styleAttr(token: TokenStyle) {
  const css = [token.color && `color:${token.color}`, token.background && `background:${token.background}`, token.italic && "font-style:italic", token.bold && "font-weight:600"].filter(Boolean).join(";");
  return css ? ` style="${css}"` : "";
}

/** 문법 색을 입힌 코드의 HTML (`<pre><code>` 안에 넣는다) */
export function highlightCodeHtml(code: string, language: string | null): string {
  return highlightTokens(code, language)
    .map((token) => (styleAttr(token) ? `<span${styleAttr(token)}>${escapeHtml(token.text)}</span>` : escapeHtml(token.text)))
    .join("");
}

/** 칠한 조각들을 줄 단위로 나눈다 (Word처럼 줄마다 따로 담는 곳에서 쓴다). */
export function splitTokenLines(tokens: CodeToken[]): CodeToken[][] {
  const lines: CodeToken[][] = [[]];
  for (const token of tokens) {
    const parts = token.text.split("\n");
    parts.forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines[lines.length - 1]!.push({ ...token, text: part });
    });
  }
  return lines;
}
