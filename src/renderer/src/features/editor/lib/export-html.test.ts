// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { toExportHtml, withPasteStyles } from "./export-html";

const attachments = [{ path: "attachments/사진.png", name: "사진.png", kind: "image" as const, size: 1, mtime: 0 }, { path: "attachments/영상.mp4", name: "영상.mp4", kind: "video" as const, size: 1, mtime: 0 }];
const ctx = { attachments, noteFolder: "" };

describe("toExportHtml", () => {
  it("작업 폴더 이미지 임베드를 img로 바꾸고 크기를 옮긴다", () => {
    const html = toExportHtml('<p><span data-embed="사진.png" data-label="내 사진" data-width="300" data-height="">내 사진</span></p>', ctx);
    expect(html).toContain('<img src="handy-asset://vault/attachments/%EC%82%AC%EC%A7%84.png" alt="내 사진" width="300">');
  });

  it("그림만 둘 이상 든 문단은 나란히 놓은 묶음으로 표시한다 (칸 수 포함)", () => {
    const two = '<p><span data-embed="사진.png"></span> <span data-embed="사진.png"></span></p>';
    expect(toExportHtml(two, ctx)).toMatch(/<p class="image-row" style="--cols:2;"><img [^>]*> <img [^>]*><\/p>/);
    const four = `<p>${'<span data-embed="사진.png"></span>'.repeat(4)}</p>`;
    expect(toExportHtml(four, ctx)).toContain("--cols:2;");
    expect(toExportHtml(`<p>${'<span data-embed="사진.png"></span>'.repeat(5)}</p>`, ctx)).toContain("--cols:3;");
    // 그림이 하나이거나 글이 섞이면 묶음이 아니다.
    expect(toExportHtml('<p><span data-embed="사진.png"></span></p>', ctx)).not.toContain("image-row");
    expect(toExportHtml('<p>글 <span data-embed="사진.png"></span> <span data-embed="사진.png"></span></p>', ctx)).not.toContain("image-row");
  });

  it("코드블록에 문법 색을 style로 입힌다 (언어를 알면 그 언어로)", () => {
    const html = toExportHtml('<pre><code class="language-ts">const a = "x";</code></pre>', ctx);
    expect(html).toContain('<span style="color:#d73a49">const</span>');
    expect(html).toContain('<span style="color:#032f62">"x"</span>');
    // 글자는 그대로다.
    expect(new DOMParser().parseFromString(html, "text/html").body.textContent).toBe('const a = "x";');
    // 언어를 몰라도 자동으로 감지한다 (에디터와 같다).
    expect(toExportHtml("<pre><code>function f() { return 1; }</code></pre>", ctx)).toContain("<span");
  });

  it("원격 이미지·영상은 주소 그대로, 작업 폴더 영상은 이름만 남긴다", () => {
    expect(toExportHtml('<span data-embed="https://a.com/x.png"></span>', ctx)).toContain('src="https://a.com/x.png"');
    expect(toExportHtml('<span data-embed="https://a.com/x.mp4"></span>', ctx)).toContain("<video");
    expect(toExportHtml('<span data-embed="영상.mp4"></span>', ctx)).toContain("[영상: 영상.mp4]");
  });

  it("다른 글 임베드는 위키링크 모양의 이름으로, 없는 이미지도 이름으로 남긴다", () => {
    expect(toExportHtml('<span data-embed="다른 글">다른 글</span>', ctx)).toContain("[[다른 글]]");
    expect(toExportHtml('<span data-embed="없음.png"></span>', ctx)).toContain("[이미지: 없음.png]");
  });

  it("읽어 둔 글 끼워 넣기는 그 내용으로 펼치고, 문단에 그것만 있으면 문단째 바꾼다", () => {
    const noteEmbeds = new Map([["다른 글#절", "<h2>절</h2><p>내용</p>"]]);
    expect(toExportHtml('<p><span data-embed="다른 글#절">다른 글#절</span></p>', { ...ctx, noteEmbeds })).toBe('<div class="note-embed"><h2>절</h2><p>내용</p></div>');
    expect(toExportHtml('<p>앞 <span data-embed="다른 글#절"></span></p>', { ...ctx, noteEmbeds })).toContain('<p>앞 <div class="note-embed">');
  });

  it("편집용 속성을 걷어내고 체크박스를 잠근다", () => {
    const html = toExportHtml('<div class="callout-title" contenteditable="false">팁</div><label><input type="checkbox" checked></label>', ctx);
    expect(html).not.toContain("contenteditable");
    expect(html).toContain("disabled");
  });
});

describe("withPasteStyles", () => {
  it("표와 코드에 style 속성을 넣고 코드블록 안의 code에는 넣지 않는다", () => {
    const html = withPasteStyles("<table><tr><td>a</td></tr></table><pre><code>x</code></pre><p><code>y</code></p>");
    expect(html).toContain('<td style="border:1px solid');
    expect(html).toContain('<pre style="background');
    expect(html).toContain("<pre style=\"background:#f6f8fa;border-radius:6px;padding:12px;white-space:pre-wrap;\"><code>x</code>");
    expect(html).toContain('<p><code style="background');
  });
});

describe("번호 매기기", () => {
  it("각주 이름을 화면 번호로, 캡션과 그림·표 참조를 번호로 바꾼다", () => {
    const html = toExportHtml(
      '<p>본문<sup class="footnote-ref" data-footnote="출처"><span class="footnote-text">출처</span></sup> <span class="wikilink" data-wikilink="#^fig-a"><span class="wikilink-text">#^fig-a</span></span></p>' +
        '<p>첫 그림 설명 ^fig-a</p><p>그냥 문단 ^plain</p>' +
        '<div class="footnote-def" data-footnote="출처"><span class="footnote-label"><span class="footnote-text">출처</span></span><span class="footnote-body">내용</span></div>',
      {
        ...ctx,
        footnotes: new Map([["출처", 1]]),
        labels: new Map([
          ["fig-a", { id: "fig-a", kind: "fig" as const, number: 2 }],
          ["plain", { id: "plain", kind: "other" as const, number: 0 }],
        ]),
      },
    );
    expect(html).toContain('data-footnote="출처">1</sup>');
    expect(html).toContain('<span class="footnote-label">1</span>');
    expect(html).toContain('<a href="#fig-a" class="xref">그림 2</a>');
    expect(html).toContain('<p id="fig-a" class="caption"><strong class="caption-label">그림 2. </strong>첫 그림 설명</p>');
    expect(html).toContain('<p id="plain">그냥 문단</p>');
  });
});
