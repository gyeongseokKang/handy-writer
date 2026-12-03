/** 이미지 자르기: 화면(드래그)과 메인 프로세스가 함께 쓰는 계산. 길이는 모두 원본 그림의 픽셀 기준이다. */

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Bounds {
  width: number;
  height: number;
}

export type CropHandle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export const MIN_CROP = 16;

/** 자를 수 있는 그림 형식 (움직이는 gif와 벡터 svg는 자르면 달라지므로 뺀다). */
export function isCroppablePath(path: string) {
  return /\.(png|jpe?g|webp|bmp|avif)$/i.test(path);
}

const round = (value: number) => Math.round(value);

/** 정수로 맞추고 그림 안에 들어오게 한다. 너무 작으면 null */
export function normalizeRect(rect: CropRect, bounds: Bounds): CropRect | null {
  const x = Math.max(0, Math.min(round(rect.x), bounds.width - 1));
  const y = Math.max(0, Math.min(round(rect.y), bounds.height - 1));
  const width = Math.min(round(rect.width), bounds.width - x);
  const height = Math.min(round(rect.height), bounds.height - y);
  return width >= 1 && height >= 1 ? { x, y, width, height } : null;
}

/** ratio(가로/세로)에 맞는, 그림 안에서 가장 큰 가운데 사각형. ratio가 null이면 그림 전체 */
export function fitRatio(bounds: Bounds, ratio: number | null): CropRect {
  if (!ratio) return { x: 0, y: 0, width: bounds.width, height: bounds.height };
  let width = bounds.width;
  let height = width / ratio;
  if (height > bounds.height) {
    height = bounds.height;
    width = height * ratio;
  }
  return { x: (bounds.width - width) / 2, y: (bounds.height - height) / 2, width, height };
}

/**
 * 손잡이를 (dx, dy)만큼 끌었을 때의 새 사각형.
 * ratio가 있으면 모서리 손잡이로만 크기를 바꾸고(가로세로 비율 유지), 그림 밖으로는 나가지 않는다.
 */
export function dragRect(start: CropRect, handle: CropHandle, dx: number, dy: number, bounds: Bounds, ratio: number | null = null): CropRect {
  if (handle === "move") {
    return {
      ...start,
      x: Math.max(0, Math.min(start.x + dx, bounds.width - start.width)),
      y: Math.max(0, Math.min(start.y + dy, bounds.height - start.height)),
    };
  }

  const movesLeft = handle.includes("w");
  const movesRight = handle.includes("e");
  const movesTop = handle.includes("n");
  const movesBottom = handle.includes("s");

  if (ratio && handle.length === 2) {
    // 모서리: 반대쪽 모서리를 붙박이로 두고, 더 많이 끈 쪽을 따라 크기를 정한다.
    const ax = movesLeft ? start.x + start.width : start.x;
    const ay = movesTop ? start.y + start.height : start.y;
    const sx = movesLeft ? -1 : 1;
    const sy = movesTop ? -1 : 1;
    const px = (movesLeft ? start.x : start.x + start.width) + dx;
    const py = (movesTop ? start.y : start.y + start.height) + dy;
    let width = Math.max((px - ax) * sx, ((py - ay) * sy) * ratio);
    const maxWidth = Math.min(sx > 0 ? bounds.width - ax : ax, (sy > 0 ? bounds.height - ay : ay) * ratio);
    width = Math.max(Math.min(width, maxWidth), Math.min(MIN_CROP, maxWidth));
    const height = width / ratio;
    return { x: sx > 0 ? ax : ax - width, y: sy > 0 ? ay : ay - height, width, height };
  }

  let left = start.x;
  let top = start.y;
  let right = start.x + start.width;
  let bottom = start.y + start.height;
  if (movesLeft) left = Math.max(0, Math.min(left + dx, right - MIN_CROP));
  if (movesRight) right = Math.min(bounds.width, Math.max(right + dx, left + MIN_CROP));
  if (movesTop) top = Math.max(0, Math.min(top + dy, bottom - MIN_CROP));
  if (movesBottom) bottom = Math.min(bounds.height, Math.max(bottom + dy, top + MIN_CROP));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** 잘라 저장할 파일 이름: `사진.png` → `사진-crop.png`. 번호는 저장할 때 붙는다. 사진(jpg)은 jpg로, 나머지는 png로 둔다. */
export function croppedFileName(name: string) {
  const dot = name.lastIndexOf(".");
  const stem = dot === -1 ? name : name.slice(0, dot);
  const ext = dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
  const out = ext === "jpg" || ext === "jpeg" ? ext : "png";
  return `${stem.replace(/-crop(?: \d+)?$/, "")}-crop.${out}`;
}
