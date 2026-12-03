import { describe, expect, it } from "vitest";

import { croppedFileName, dragRect, fitRatio, isCroppablePath, normalizeRect } from "./crop";

const bounds = { width: 1000, height: 600 };

describe("fitRatio", () => {
  it("비율에 맞는 가장 큰 가운데 사각형을 만든다", () => {
    expect(fitRatio(bounds, null)).toEqual({ x: 0, y: 0, width: 1000, height: 600 });
    expect(fitRatio(bounds, 1)).toEqual({ x: 200, y: 0, width: 600, height: 600 });
    const wide = fitRatio(bounds, 16 / 9);
    expect(wide.width).toBe(1000);
    expect(Math.round(wide.height)).toBe(563);
    expect(Math.round(wide.y)).toBe(19);
  });
});

describe("dragRect", () => {
  const start = { x: 100, y: 100, width: 300, height: 200 };

  it("움직이기는 그림 안에서 멈춘다", () => {
    expect(dragRect(start, "move", 50, 20, bounds)).toEqual({ x: 150, y: 120, width: 300, height: 200 });
    expect(dragRect(start, "move", -500, -500, bounds)).toMatchObject({ x: 0, y: 0 });
    expect(dragRect(start, "move", 5000, 5000, bounds)).toMatchObject({ x: 700, y: 400 });
  });

  it("자유 크기: 모서리와 변을 끌면 그쪽만 바뀐다", () => {
    expect(dragRect(start, "se", 100, 50, bounds)).toEqual({ x: 100, y: 100, width: 400, height: 250 });
    expect(dragRect(start, "nw", 20, 30, bounds)).toEqual({ x: 120, y: 130, width: 280, height: 170 });
    expect(dragRect(start, "e", -100, 999, bounds)).toEqual({ x: 100, y: 100, width: 200, height: 200 });
    expect(dragRect(start, "s", 0, 5000, bounds)).toMatchObject({ height: 500 });
  });

  it("너무 작아지거나 그림 밖으로 나가지 않는다", () => {
    expect(dragRect(start, "e", -5000, 0, bounds).width).toBe(16);
    expect(dragRect(start, "w", -5000, 0, bounds)).toMatchObject({ x: 0, width: 400 });
    expect(dragRect(start, "se", 5000, 5000, bounds)).toMatchObject({ width: 900, height: 500 });
  });

  it("비율 고정: 반대쪽 모서리를 붙박이로 두고 비율을 지킨다", () => {
    const square = { x: 200, y: 100, width: 200, height: 200 };
    const grown = dragRect(square, "se", 100, 40, bounds, 1);
    expect(grown).toEqual({ x: 200, y: 100, width: 300, height: 300 });
    const nw = dragRect(square, "nw", -50, -20, bounds, 1);
    expect(nw.x + nw.width).toBe(400);
    expect(nw.y + nw.height).toBe(300);
    expect(nw.width).toBe(nw.height);
    // 그림 끝에서 멈춘다
    const clamped = dragRect(square, "se", 5000, 5000, bounds, 1);
    expect(clamped.width).toBeLessThanOrEqual(500);
    expect(clamped.y + clamped.height).toBeLessThanOrEqual(600);
    expect(clamped.width).toBe(clamped.height);
  });
});

describe("normalizeRect", () => {
  it("정수로 맞추고 그림 안에 넣는다", () => {
    expect(normalizeRect({ x: 10.4, y: 20.6, width: 99.5, height: 50.2 }, bounds)).toEqual({ x: 10, y: 21, width: 100, height: 50 });
    expect(normalizeRect({ x: 900, y: 500, width: 500, height: 500 }, bounds)).toEqual({ x: 900, y: 500, width: 100, height: 100 });
    expect(normalizeRect({ x: 0, y: 0, width: 0.2, height: 10 }, bounds)).toBeNull();
  });
});

describe("croppedFileName, isCroppablePath", () => {
  it("-crop을 붙이고, 이미 있으면 겹치지 않으며, jpg가 아니면 png로 둔다", () => {
    expect(croppedFileName("사진.png")).toBe("사진-crop.png");
    expect(croppedFileName("a.JPG")).toBe("a-crop.jpg");
    expect(croppedFileName("a.webp")).toBe("a-crop.png");
    expect(croppedFileName("a-crop.png")).toBe("a-crop.png");
    expect(croppedFileName("a-crop 2.png")).toBe("a-crop.png");
  });
  it("png·jpg·webp·bmp·avif만 자를 수 있다", () => {
    expect(["a.png", "a.JPEG", "a.webp", "a.bmp", "a.avif"].every(isCroppablePath)).toBe(true);
    expect(["a.gif", "a.svg", "a.mp4", "a.pdf"].some(isCroppablePath)).toBe(false);
  });
});
