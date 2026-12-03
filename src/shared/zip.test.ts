import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { crc32, createZip } from "./zip";

describe("crc32", () => {
  it("표준 값과 같다", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe("createZip", () => {
  it("다른 zip 도구가 풀 수 있고 내용·한글 이름이 그대로다", () => {
    const a = new Uint8Array([1, 2, 3, 250, 0, 7]);
    const b = new TextEncoder().encode("본문 텍스트");
    const zip = createZip([
      { name: "사진.png", data: a },
      { name: "메모.txt", data: b },
      { name: "빈 파일", data: new Uint8Array() },
    ]);
    const files = unzipSync(zip);
    expect(Object.keys(files)).toEqual(["사진.png", "메모.txt", "빈 파일"]);
    expect([...files["사진.png"]!]).toEqual([...a]);
    expect(strFromU8(files["메모.txt"]!)).toBe("본문 텍스트");
    expect(files["빈 파일"]!.length).toBe(0);
  });

  it("파일이 없어도 올바른 빈 zip이다", () => {
    expect(Object.keys(unzipSync(createZip([])))).toEqual([]);
  });
});
