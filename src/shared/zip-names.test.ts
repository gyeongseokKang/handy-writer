import { describe, expect, it } from "vitest";

import { uniqueZipNames } from "./zip-names";

describe("uniqueZipNames", () => {
  it("겹치지 않으면 그대로 둔다", () => {
    expect(uniqueZipNames(["a.png", "b.png"])).toEqual(["a.png", "b.png"]);
  });

  it("같은 이름에는 번호를 붙인다 (대소문자 무시, 확장자 앞에)", () => {
    expect(uniqueZipNames(["사진.png", "사진.png", "사진.PNG", "메모", "메모"])).toEqual(["사진.png", "사진 (2).png", "사진 (3).PNG", "메모", "메모 (2)"]);
  });
});
