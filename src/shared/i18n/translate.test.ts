import { describe, expect, it } from "vitest";

import { detectLocale } from "./locales";
import { translate } from "./translate";

describe("detectLocale", () => {
  it("시스템 언어 중 지원하는 첫 언어를 고르고, 없으면 영어", () => {
    expect(detectLocale(["ko-KR", "en-US"])).toBe("ko");
    expect(detectLocale(["fr-FR", "ja-JP"])).toBe("ja");
    expect(detectLocale(["zh-TW"])).toBe("zh");
    expect(detectLocale(["de-DE"])).toBe("en");
    expect(detectLocale([])).toBe("en");
  });
});

describe("translate", () => {
  it("한국어는 원문 그대로, 번역이 없으면 원문으로 보여 준다", () => {
    expect(translate("ko", "설정")).toBe("설정");
    expect(translate("en", "번역이 아직 없는 문구")).toBe("번역이 아직 없는 문구");
  });

  it("{자리}를 값으로 채운다 (번역이 없어도)", () => {
    expect(translate("ko", "{count}개 남았어요", { count: 3 })).toBe("3개 남았어요");
    expect(translate("en", "없는 문구 {name}", { name: "A" })).toBe("없는 문구 A");
    expect(translate("en", "{x}를 못 찾아요", {})).toBe("{x}를 못 찾아요");
  });
});

describe("translate 문맥", () => {
  it("::문맥을 붙인 키는 한국어와 번역이 없을 때 문맥을 뺀 원문으로 보인다", () => {
    expect(translate("ko", "바꾸기::replace")).toBe("바꾸기");
    expect(translate("en", "없는 문구::ctx")).toBe("없는 문구");
  });
});
