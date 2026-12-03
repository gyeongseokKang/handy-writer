import { dragRect, fitRatio, normalizeRect, type CropHandle, type CropRect } from "@shared/crop";
import { Crop, Loader2, X } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { useT } from "@/shared/i18n/locale-store";

const RATIOS = [
  { id: "free", label: "자유", ratio: null },
  { id: "original", label: "원본 비율", ratio: "original" },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "3:4", label: "3:4", ratio: 3 / 4 },
] as const;

type RatioId = (typeof RATIOS)[number]["id"];

const EDGE_HANDLES: CropHandle[] = ["n", "s", "e", "w"];
const CORNER_HANDLES: CropHandle[] = ["nw", "ne", "sw", "se"];

const HANDLE_POSITION: Record<Exclude<CropHandle, "move">, string> = {
  nw: "left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize",
  ne: "right-0 top-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize",
  sw: "left-0 bottom-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize",
  se: "right-0 bottom-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize",
  n: "left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize",
  s: "left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2 cursor-ns-resize",
  e: "right-0 top-1/2 translate-x-1/2 -translate-y-1/2 cursor-ew-resize",
  w: "left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize",
};

interface CropDialogProps {
  /** 그림 주소 (화면에 보여 줄 것) */
  url: string;
  fileName: string;
  onClose: () => void;
  /** 자를 영역을 정하고 `자르기`를 누르면 (원본 그림 픽셀 기준). 끝나면 창을 닫는다. 실패하면 던진다. */
  onCrop: (rect: CropRect) => Promise<void>;
}

/** 그림 일부를 드래그로 골라 자르는 창. 비율을 고정할 수 있다. 자르면 새 파일로 저장하고 원본은 그대로 둔다. */
export function CropDialog({ url, fileName, onClose, onCrop }: CropDialogProps) {
  const t = useT();
  const imgRef = useRef<HTMLImageElement>(null);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [scale, setScale] = useState(1);
  const [rect, setRect] = useState<CropRect | null>(null);
  const [ratioId, setRatioId] = useState<RatioId>("free");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const drag = useRef<{ handle: CropHandle; startX: number; startY: number; start: CropRect } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => dialogRef.current?.focus(), []);

  const ratioValue = (id: RatioId, size = natural): number | null => {
    const found = RATIOS.find((r) => r.id === id);
    if (!found || found.ratio === null) return null;
    return found.ratio === "original" ? (size ? size.width / size.height : null) : found.ratio;
  };

  const onLoad = () => {
    const img = imgRef.current;
    if (!img) return;
    const size = { width: img.naturalWidth, height: img.naturalHeight };
    setNatural(size);
    // 처음에는 그림의 가운데 80%를 골라 둔다.
    setRect({ x: size.width * 0.1, y: size.height * 0.1, width: size.width * 0.8, height: size.height * 0.8 });
  };

  // 화면에 그려진 크기 ↔ 원본 크기의 비율 (창 크기가 바뀌어도 맞게)
  useEffect(() => {
    const img = imgRef.current;
    if (!img || !natural) return;
    const measure = () => setScale(img.clientWidth / natural.width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(img);
    return () => observer.disconnect();
  }, [natural]);

  const chooseRatio = (id: RatioId) => {
    setRatioId(id);
    if (!natural) return;
    const ratio = ratioValue(id);
    // 비율을 고르면 지금 영역의 가운데를 기준으로 그 비율의 가장 큰 사각형으로 맞춘다.
    if (!ratio || !rect) return setRect(rect ?? fitRatio(natural, ratio));
    const fitted = fitRatio({ width: rect.width, height: rect.height }, ratio);
    setRect({ x: rect.x + fitted.x, y: rect.y + fitted.y, width: fitted.width, height: fitted.height });
  };

  const begin = (handle: CropHandle) => (event: React.PointerEvent) => {
    if (!rect) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag.current = { handle, startX: event.clientX, startY: event.clientY, start: rect };
  };
  const move = (event: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !natural) return;
    const dx = (event.clientX - d.startX) / scale;
    const dy = (event.clientY - d.startY) / scale;
    setRect(dragRect(d.start, d.handle, dx, dy, natural, ratioValue(ratioId)));
  };
  const end = () => {
    drag.current = null;
  };

  const area = rect && natural ? normalizeRect(rect, natural) : null;
  const locked = ratioValue(ratioId) !== null;

  const apply = async () => {
    if (!area || busy) return;
    setBusy(true);
    setError("");
    try {
      await onCrop(area);
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : String(e));
      setBusy(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("이미지 자르기")}
        tabIndex={-1}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border bg-card text-sm shadow-2xl outline-none"
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
          else if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) void apply();
        }}
      >
        <header className="flex items-center gap-2 border-b px-5 py-3">
          <Crop className="size-4" />
          <h2 className="text-base font-semibold">{t("이미지 자르기")}</h2>
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{fileName}</span>
          <button type="button" aria-label={t("닫기")} onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-accent">
            <X className="size-4" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-muted/50 p-4">
          <div className="relative inline-block max-w-full touch-none select-none">
            <img ref={imgRef} src={url} alt={t("자를 그림")} draggable={false} onLoad={onLoad} className="block max-h-[56vh] max-w-full" />
            {rect && (
              <div className="absolute inset-0 overflow-hidden">
                <div
                  data-crop-area
                  onPointerDown={begin("move")}
                  onPointerMove={move}
                  onPointerUp={end}
                  onPointerCancel={end}
                  className="absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]"
                  style={{ left: rect.x * scale, top: rect.y * scale, width: rect.width * scale, height: rect.height * scale }}
                >
                  {/* 삼등분선 */}
                  <span className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/40" />
                  <span className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/40" />
                  <span className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/40" />
                  <span className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/40" />
                  {(locked ? CORNER_HANDLES : [...CORNER_HANDLES, ...EDGE_HANDLES]).map((handle) => (
                    <span
                      key={handle}
                      data-crop-handle={handle}
                      onPointerDown={begin(handle)}
                      onPointerMove={move}
                      onPointerUp={end}
                      onPointerCancel={end}
                      className={cn("absolute size-3.5 rounded-sm border border-black/40 bg-white", HANDLE_POSITION[handle as Exclude<CropHandle, "move">])}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-3 border-t px-5 py-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("자를 비율")}>
            {RATIOS.map((r) => (
              <Button key={r.id} size="sm" variant={ratioId === r.id ? "default" : "outline"} aria-pressed={ratioId === r.id} className="h-7 px-2.5 text-xs" onClick={() => chooseRatio(r.id)}>
                {t(r.label)}
              </Button>
            ))}
            <span data-testid="crop-size" className="ml-auto text-xs text-muted-foreground tabular-nums">
              {area ? `${area.width}×${area.height}px` : t("영역을 골라 주세요")}
              {natural ? ` ${t("(원본 {size})", { size: `${natural.width}×${natural.height}` })}` : ""}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">{t("잘라서 새 파일로 저장하고, 이 글의 그림만 새 파일로 바꿔요. 원본 파일은 그대로 남아요.")}</p>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
              {t("취소")}
            </Button>
            <Button size="sm" onClick={() => void apply()} disabled={!area || busy}>
              {busy ? <Loader2 className="animate-spin" /> : <Crop />} {t("자르기")}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
