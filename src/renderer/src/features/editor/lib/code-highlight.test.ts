import { describe, expect, it } from "vitest";

import { highlightCodeHtml, highlightTokens, splitTokenLines, tokenStyle } from "./code-highlight";

describe("tokenStyle", () => {
  it("hljs 클래스를 색으로 바꾼다", () => {
    expect(tokenStyle(["hljs-keyword"])).toEqual({ color: "#d73a49" });
    expect(tokenStyle(["hljs-string"])).toEqual({ color: "#032f62" });
    expect(tokenStyle(["hljs-comment"])).toEqual({ color: "#6a737d", italic: true });
    expect(tokenStyle(["hljs-title", "class_"])).toEqual({ color: "#e36209" });
    expect(tokenStyle(["hljs-title", "function_"])).toEqual({ color: "#6f42c1" });
    expect(tokenStyle(["hljs-unknown"])).toEqual({});
  });
});

describe("highlightCodeHtml", () => {
  it("언어를 알면 그 언어로 칠하고, 색은 style로 직접 넣는다", () => {
    const html = highlightCodeHtml('import { A } from "x";', "tsx");
    expect(html).toContain('<span style="color:#d73a49">import</span>');
    expect(html).toContain('<span style="color:#032f62">"x"</span>');
  });

  it("글자는 HTML로 안전하게 바꾼다", () => {
    const html = highlightCodeHtml("<div>&</div>", "html");
    expect(html).not.toContain("<div>");
    expect(html).toContain("&lt;");
    expect(html).toContain("&amp;");
  });

  it("언어를 모르거나 등록되지 않았으면 자동으로 감지하고, 글자는 그대로 남는다", () => {
    const code = 'function add(a, b) {\n  return a + b;\n}';
    for (const language of [null, "없는언어"]) {
      const text = highlightTokens(code, language).map((t) => t.text).join("");
      expect(text).toBe(code);
    }
  });
});

describe("splitTokenLines", () => {
  it("조각을 줄 단위로 나눈다", () => {
    const lines = splitTokenLines([{ text: "a\nb", color: "#111111" }, { text: "c" }, { text: "\nd" }]);
    expect(lines.map((line) => line.map((t) => t.text).join(""))).toEqual(["a", "bc", "d"]);
    expect(lines[0]![0]!.color).toBe("#111111");
  });
});
