import type { DocBlock, DocCodeToken, DocImage, DocInline, DocModel, DocText } from "@shared/docx-model";

/** A4 본문 폭에 들어가는 그림 최대 너비 (px, 96dpi 기준) */
export const MAX_IMAGE_WIDTH = 600;

type Marks = Omit<DocText, "type" | "text">;

const SAFE_LINK = /^(https?:|mailto:)/i;

interface Walker {
  blocks: DocBlock[];
  footnotes: Record<number, DocInline[]>;
  /** 각주 이름(화면 번호) → Word 각주 번호 */
  footnoteIds: Map<string, number>;
  images: DocImage[];
  nextList: number;
}

function footnoteId(walker: Walker, label: string) {
  let id = walker.footnoteIds.get(label);
  if (id === undefined) {
    id = walker.footnoteIds.size + 1;
    walker.footnoteIds.set(label, id);
  }
  return id;
}

/** 문단 안의 글자, 서식, 링크, 그림, 각주 표시를 차례로 모은다. */
function inlines(walker: Walker, node: Node, marks: Marks = {}, out: DocInline[] = []): DocInline[] {
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = (child.textContent ?? "").replace(/\s+/g, " ");
      if (text) out.push({ type: "text", text, ...marks });
      continue;
    }
    if (!(child instanceof HTMLElement)) continue;
    const tag = child.tagName.toLowerCase();
    if (tag === "br") out.push({ type: "break" });
    else if (tag === "img") {
      const image: DocImage = {
        type: "image",
        src: child.getAttribute("src") ?? "",
        width: Number(child.getAttribute("width")) || 0,
        height: Number(child.getAttribute("height")) || 0,
        alt: child.getAttribute("alt") ?? "",
      };
      // 나란히 놓은 묶음 안의 그림은 화면처럼 한 칸 너비에 맞춘다.
      const cols = Number(/--cols:\s*(\d+)/.exec(child.parentElement?.closest(".image-row")?.getAttribute("style") ?? "")?.[1]);
      if (cols >= 2) image.cols = cols;
      if (image.src) {
        walker.images.push(image);
        out.push(image);
      }
    } else if (tag === "sup" && child.classList.contains("footnote-ref")) {
      out.push({ type: "footnote", id: footnoteId(walker, child.dataset["footnote"] ?? child.textContent ?? "") });
    } else if (tag === "strong" || tag === "b") inlines(walker, child, { ...marks, bold: true }, out);
    else if (tag === "em" || tag === "i") inlines(walker, child, { ...marks, italic: true }, out);
    else if (tag === "s" || tag === "del" || tag === "strike") inlines(walker, child, { ...marks, strike: true }, out);
    else if (tag === "code") inlines(walker, child, { ...marks, code: true }, out);
    else if (tag === "a") {
      const href = child.getAttribute("href") ?? "";
      inlines(walker, child, SAFE_LINK.test(href) ? { ...marks, link: href } : marks, out);
    } else if (tag === "input") {
      // 할 일 체크 상자는 목록 항목에서 따로 다룬다.
    } else inlines(walker, child, marks, out);
  }
  return out;
}

/** 앞뒤 공백을 걷어 낸다 (HTML 줄바꿈이 글자로 남지 않게). */
function trim(items: DocInline[]) {
  const first = items[0];
  if (first?.type === "text") first.text = first.text.trimStart();
  const last = items.at(-1);
  if (last?.type === "text") last.text = last.text.trimEnd();
  return items.filter((item) => item.type !== "text" || item.text);
}

function list(walker: Walker, el: HTMLElement, level: number, quote: number) {
  const ordered = el.tagName === "OL" ? walker.nextList++ : null;
  const task = el.dataset["type"] === "taskList";
  for (const li of el.children) {
    if (!(li instanceof HTMLElement) || li.tagName !== "LI") continue;
    const checked = task ? li.dataset["checked"] === "true" : null;
    // 항목의 첫 문단은 목록 줄로, 그 뒤의 하위 목록과 문단은 한 단계 안쪽으로.
    const content = task ? (li.querySelector(":scope > div") ?? li) : li;
    let first = true;
    for (const child of content.childNodes) {
      if (child instanceof HTMLElement && (child.tagName === "UL" || child.tagName === "OL")) {
        list(walker, child, level + 1, quote);
        continue;
      }
      if (child instanceof HTMLElement && child.tagName === "LABEL") continue;
      const children = trim(child instanceof HTMLElement && child.tagName === "P" ? inlines(walker, child) : inlines(walker, wrap(child)));
      if (children.length === 0) continue;
      if (first) walker.blocks.push({ type: "list-item", ordered, level, checked, children, ...(quote ? { quote } : {}) });
      else walker.blocks.push({ type: "list-item", ordered: null, level: level + 1, checked: null, children, ...(quote ? { quote } : {}) });
      first = false;
    }
  }
}

/** 문법 색 `<span style="color:…">`가 든 코드블록을 줄별 조각으로 읽는다. 색이 하나도 없으면 undefined */
function codeLines(pre: HTMLElement): DocCodeToken[][] | undefined {
  const tokens: DocCodeToken[] = [];
  let colored = false;
  const visit = (node: Node, inherited: Omit<DocCodeToken, "text">) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.textContent) tokens.push({ text: node.textContent, ...inherited });
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    const style = { ...inherited };
    const color = /^#[0-9a-f]{6}$/i.exec(node.style.color ? rgbToHex(node.style.color) : "")?.[0];
    if (color) {
      style.color = color.slice(1);
      colored = true;
    }
    if (node.style.fontStyle === "italic") style.italic = true;
    if (node.style.fontWeight === "600" || node.style.fontWeight === "bold") style.bold = true;
    node.childNodes.forEach((child) => visit(child, style));
  };
  pre.childNodes.forEach((child) => visit(child, {}));
  if (!colored) return undefined;
  const lines: DocCodeToken[][] = [[]];
  for (const token of tokens) {
    token.text.split("\n").forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines[lines.length - 1]!.push({ ...token, text: part });
    });
  }
  // 끝의 빈 줄 하나는 코드가 아니라 줄바꿈이다.
  if (lines.length > 1 && lines.at(-1)!.length === 0) lines.pop();
  return lines;
}

/** `rgb(1, 2, 3)`이나 `#rgb`를 `#rrggbb`로 */
function rgbToHex(value: string): string {
  const rgb = /^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/.exec(value);
  if (rgb) return `#${[rgb[1], rgb[2], rgb[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
  return value;
}

function wrap(node: ChildNode) {
  const span = document.createElement("span");
  span.append(node.cloneNode(true));
  return span;
}

function paragraph(walker: Walker, el: Node, quote: number, role?: "caption" | "callout-title") {
  const children = trim(inlines(walker, el));
  if (children.length === 0) return;
  walker.blocks.push({ type: "paragraph", children, ...(quote ? { quote } : {}), ...(role ? { role } : {}) });
}

function blocks(walker: Walker, parent: Element, quote = 0) {
  for (const node of parent.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.textContent?.trim()) paragraph(walker, wrap(node), quote);
      continue;
    }
    if (!(node instanceof HTMLElement)) continue;
    const tag = node.tagName.toLowerCase();
    const heading = /^h([1-6])$/.exec(tag);
    if (heading) {
      const children = trim(inlines(walker, node));
      if (children.length > 0) walker.blocks.push({ type: "heading", level: Number(heading[1]) as 1, children });
    } else if (tag === "p") paragraph(walker, node, quote, node.classList.contains("caption") ? "caption" : undefined);
    else if (tag === "ul" || tag === "ol") list(walker, node, 0, quote);
    else if (tag === "pre") {
      const lines = codeLines(node);
      walker.blocks.push({ type: "code", text: (node.textContent ?? "").replace(/\n$/, ""), ...(lines ? { lines } : {}), ...(quote ? { quote } : {}) });
    }
    else if (tag === "hr") walker.blocks.push({ type: "rule" });
    else if (tag === "blockquote") blocks(walker, node, quote + 1);
    else if (tag === "table") {
      const rows = [...node.querySelectorAll("tr")].map((tr) => ({
        header: [...tr.children].every((cell) => cell.tagName === "TH"),
        cells: [...tr.children].map((cell) => {
          // 칸 안의 문단 사이는 줄바꿈으로 잇는다.
          const parts = [...cell.children].length > 0 && [...cell.children].every((c) => c.tagName === "P") ? [...cell.children] : [cell];
          return parts.flatMap((part, i) => [...(i > 0 ? [{ type: "break" as const }] : []), ...trim(inlines(walker, part))]);
        }),
      }));
      walker.blocks.push({ type: "table", rows });
    } else if (node.classList.contains("footnote-def")) {
      const id = footnoteId(walker, node.dataset["footnote"] ?? "");
      const body = node.querySelector(".footnote-body") ?? node;
      walker.footnotes[id] = trim(inlines(walker, body));
    } else if (node.classList.contains("callout") || node.classList.contains("template-block")) {
      const title = node.querySelector(":scope > .callout-title, :scope > .template-block-header");
      if (title) paragraph(walker, title, quote + 1, "callout-title");
      const body = node.querySelector(":scope > .callout-body, :scope > .template-block-body");
      blocks(walker, body ?? node, quote + 1);
    } else if (tag === "div" || tag === "section" || tag === "figure" || tag === "main") blocks(walker, node, quote);
    else paragraph(walker, wrap(node), quote);
  }
}

/** 크기를 정하지 않은 그림은 실제 크기를 읽고, 본문 폭보다 크면 비율대로 줄인다. */
async function measure(images: DocImage[], load: (src: string) => Promise<{ width: number; height: number } | null>) {
  await Promise.all(
    images.map(async (image) => {
      if (!image.width || !image.height) {
        const size = await load(image.src).catch(() => null);
        if (size && size.width > 0 && size.height > 0) {
          if (image.width) image.height = Math.round((image.width / size.width) * size.height);
          else if (image.height) image.width = Math.round((image.height / size.height) * size.width);
          else Object.assign(image, size);
        }
      }
      if (image.cols && image.width > 0 && image.height > 0) {
        // 칸 사이 간격(약 8px)을 빼고 한 줄이 본문 폭 안에 들어오게, 칸 너비로 맞춘다 (원래 크기가 작아도 칸을 채운다).
        const column = Math.floor((MAX_IMAGE_WIDTH - 8 * (image.cols - 1)) / image.cols);
        image.height = Math.round((image.height * column) / image.width);
        image.width = column;
      }
      if (image.width > MAX_IMAGE_WIDTH) {
        image.height = Math.round((image.height * MAX_IMAGE_WIDTH) / image.width);
        image.width = MAX_IMAGE_WIDTH;
      }
    }),
  );
}

function naturalSize(src: string) {
  return new Promise<{ width: number; height: number } | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** 내보내기용 본문 HTML을 Word 문서 모양으로 바꾼다. */
export async function htmlToDocModel(title: string, html: string, load = naturalSize): Promise<DocModel> {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const walker: Walker = { blocks: [], footnotes: {}, footnoteIds: new Map(), images: [], nextList: 1 };
  blocks(walker, doc.body);
  await measure(walker.images, load);
  // 내용 줄이 없는 각주도 표시가 가리킬 곳이 있게 빈 각주를 만든다.
  for (const id of walker.footnoteIds.values()) walker.footnotes[id] ??= [{ type: "text", text: "" }];
  return { title, blocks: walker.blocks, footnotes: walker.footnotes };
}
