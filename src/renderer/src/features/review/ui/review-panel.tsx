import { ArrowDown, ArrowUp, BadgeCheck, ImageOff, TriangleAlert, ExternalLink, FolderOpen, Plus, RefreshCw, Send, Star, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import {
  BOOK_TYPES, DEFAULT_REVIEW_SITE_URL, lengthOf, NOVEL_GENRES, NOVEL_LENGTHS, NOVEL_STATUSES, REVIEW_CATEGORIES, REVIEW_CATEGORY_LABEL,
  type BookType, type NovelGenre, type NovelLength, type NovelStatus,
  type ReviewCategory, type ReviewCover, type ReviewLink, type ReviewPostSummary,
} from "@shared/review";
import { assetUrl, isRemoteUrl, resolveAttachment } from "@shared/attachments";
import {
  coupangLinkKind, frontmatterTagList, readReviewMeta, reviewProblems, reviewSlugOf, reviewWarnings, slugOfReviewPath, writeReviewMeta,
  sortSeries, type ReviewMeta, type ReviewNotePreview, type ReviewSeriesEntry,
} from "@shared/review-note";
import { useEditorBridge } from "@/entities/note/model/use-editor-bridge";
import { useEmbedStore } from "@/entities/note/model/use-embed-store";
import { useReviewRepoStore } from "../model/use-review-repo-store";
import { useWorkspaceStore } from "@/entities/note/model/use-workspace-store";
import { api } from "@/shared/api/handy-api";
import { useT } from "@/shared/i18n/locale-store";
import { rich } from "@/shared/i18n/rich";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { DiffBody } from "@/shared/ui/diff-body";

const input = "w-full rounded-md border bg-background px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-ring/40";
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const COMMIT_DELAY_MS = 400;

/** 입력 칸 하나에 붙는 이름. 버튼이 여럿 든 묶음(별점, 링크)은 group으로 둬서 label이 클릭을 가로채지 않게 한다. */
function Field({ label, hint, group = false, children }: { label: string; hint?: string; group?: boolean; children: React.ReactNode }) {
  const t = useT();
  const caption = <span className="block text-xs font-medium text-muted-foreground">{t(label)}{hint && <span className="ml-1 font-normal opacity-70">{t(hint)}</span>}</span>;
  return group ? (
    <div role="group" aria-label={t(label)} className="space-y-1">{caption}{children}</div>
  ) : (
    <label className="block space-y-1">{caption}{children}</label>
  );
}

function RatingInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-0.5" role="radiogroup" aria-label={t("별점")}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          aria-label={t("{n}점", { n })}
          title={t("왼쪽 반을 누르면 0.5점")}
          className="relative size-6"
          onClick={(e) => {
            const half = e.nativeEvent.offsetX < (e.currentTarget as HTMLElement).clientWidth / 2;
            onChange(half ? n - 0.5 : n);
          }}
        >
          <Star className="absolute inset-0 size-6 text-muted-foreground/40" />
          <span className="absolute inset-0 overflow-hidden" style={{ width: `${Math.max(0, Math.min(1, value - n + 1)) * 100}%` }}>
            <Star className="size-6 fill-amber-400 text-amber-400" />
          </span>
        </button>
      ))}
      <span className="ml-1.5 text-sm font-semibold tabular-nums">{value.toFixed(1)}</span>
    </div>
  );
}

/** 한 줄에 하나씩 적는 목록 (좁은 패널이라 칸을 늘리지 않는다) */
function LinesInput({ label, items, onChange, placeholder }: { label: string; items: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const t = useT();
  const [text, setText] = useState(items.join("\n"));
  const last = useRef(items.join("\n"));
  useEffect(() => {
    const next = items.join("\n");
    if (next !== last.current) setText(next);
    last.current = next;
  }, [items]);
  return (
    <Field label={label} hint="한 줄에 하나">
      <textarea
        className={cn(input, "min-h-16 resize-y leading-relaxed")}
        rows={Math.max(2, text.split("\n").length)}
        value={text}
        placeholder={t(placeholder)}
        onChange={(e) => {
          setText(e.target.value);
          const list = e.target.value.split("\n").map((s) => s.trim()).filter(Boolean);
          last.current = list.join("\n");
          onChange(list);
        }}
      />
    </Field>
  );
}

/** 쿠팡 링크면 수수료가 붙는 링크인지 알려 준다. */
function LinkStatus({ url }: { url: string }) {
  const t = useT();
  const kind = coupangLinkKind(url);
  if (kind === "partners") return <p className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400"><BadgeCheck className="size-3.5" /> {t("쿠팡 파트너스 링크예요")}</p>;
  if (kind === "product") {
    return (
      <p className="flex items-start gap-1 text-xs text-amber-700 dark:text-amber-400">
        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
        <span>{t("쿠팡 일반 주소라 수수료가 붙지 않아요. 쿠팡 파트너스에서 이 상품의 링크(link.coupang.com/a/…)를 만들어 넣어 주세요.")}</span>
      </p>
    );
  }
  return null;
}

function LinksInput({ links, onChange }: { links: ReviewLink[]; onChange: (v: ReviewLink[]) => void }) {
  const t = useT();
  const set = (i: number, patch: Partial<ReviewLink>) => onChange(links.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <Field label="구매·관련 링크" hint="첫 번째가 큰 버튼" group>
      <div className="space-y-2">
        {links.map((l, i) => (
          <div key={i} className="space-y-1 rounded-md border p-1.5">
            <div className="flex gap-1">
              <input className={input} value={l.label} placeholder="쿠팡에서 보기" onChange={(e) => set(i, { label: e.target.value })} />
              <button type="button" aria-label={t("링크 삭제")} className="rounded p-1 text-muted-foreground hover:bg-accent" onClick={() => onChange(links.filter((_, j) => j !== i))}>
                <Trash2 className="size-3.5" />
              </button>
            </div>
            <input
              className={input}
              value={l.url}
              placeholder="https://"
              // 파트너스 링크를 넣으면 제휴 표시를 저절로 켠다 (고지 문구가 빠지지 않게).
              onChange={(e) => set(i, { url: e.target.value, ...(coupangLinkKind(e.target.value) === "partners" ? { affiliate: true } : {}) })}
            />
            <LinkStatus url={l.url} />
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <input type="checkbox" checked={l.affiliate} disabled={coupangLinkKind(l.url) === "partners"} onChange={(e) => set(i, { affiliate: e.target.checked })} /> {t("제휴 링크(쿠팡 파트너스)")}
            </label>
          </div>
        ))}
        <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => onChange([...links, { label: "", url: "", affiliate: false }])}>
          <Plus /> {t("링크 추가")}
        </Button>
        {links.some((l) => l.affiliate) && <p className="text-xs text-muted-foreground">{t("사이트에 쿠팡 파트너스 고지 문구와 rel=\"sponsored nofollow\"가 저절로 붙어요.")}</p>}
      </div>
    </Field>
  );
}

/** 표지 플랫폼 이름 제안 (사이트가 로고를 아는 이름) */
const COVER_PLATFORMS = ["네이버 시리즈", "카카오페이지", "문피아", "리디", "노벨피아", "조아라", "미스터블루", "교보eBook", "밀리의 서재", "네이버 웹툰", "카카오웹툰"];

/**
 * 표지 미리보기: 첨부 이름이면 작업 폴더의 파일, https면 그 주소,
 * 사이트 경로(/images/…, 가져온 리뷰)면 사이트에 올라간 그림을 보여 준다.
 */
function CoverThumb({ src, siteUrl, notePath, className }: { src: string; siteUrl: string; notePath: string | null; className?: string }) {
  const attachments = useWorkspaceStore((s) => s.attachments);
  const [failed, setFailed] = useState(false);
  const c = src.trim();
  useEffect(() => setFailed(false), [c]);
  let url: string | null = null;
  if (isRemoteUrl(c)) url = c;
  else if (c.startsWith("/")) url = `${siteUrl}${c.split("/").map(encodeURIComponent).join("/")}`;
  else if (c) {
    const folder = notePath && notePath.includes("/") ? notePath.slice(0, notePath.lastIndexOf("/")) : "";
    const found = resolveAttachment(attachments, c, folder);
    if (found) url = assetUrl(found.path);
  }
  return (
    <span className={cn("flex aspect-[3/4] shrink-0 items-center justify-center overflow-hidden rounded border bg-muted text-muted-foreground", className)}>
      {url && !failed ? <img src={url} alt="" className="size-full object-cover" onError={() => setFailed(true)} /> : <ImageOff className="size-3.5" />}
    </span>
  );
}

/** 플랫폼별 표지 (사이트 frontmatter의 covers). 2장 이상이면 상세 페이지에 나란히, 1장이면 커버로도 쓰인다. */
function CoversInput({ covers, links, images, siteUrl, notePath, onChange }: {
  covers: ReviewCover[]; links: ReviewLink[]; images: string[]; siteUrl: string; notePath: string | null; onChange: (v: ReviewCover[]) => void;
}) {
  const t = useT();
  const set = (i: number, patch: Partial<ReviewCover>) => onChange(covers.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const move = (i: number, step: number) => {
    const next = [...covers];
    const [item] = next.splice(i, 1);
    next.splice(i + step, 0, item!);
    onChange(next);
  };
  // 링크 이름(문피아에서 보기)에서 플랫폼 이름도 제안한다.
  const platforms = [...new Set([...links.map((l) => l.label.replace(/\s*에서\s*(보기|읽기|사기|구매)\s*$/, "").trim()).filter(Boolean), ...COVER_PLATFORMS])];
  return (
    <Field label="플랫폼별 표지" hint={covers.length >= 2 ? "상세 페이지에 나란히 보여요" : "1장이면 커버로 쓰여요"} group>
      <div className="space-y-1.5">
        {covers.map((c, i) => (
          <div key={i} className="flex gap-2 rounded-md border p-1.5">
            <CoverThumb src={c.src} siteUrl={siteUrl} notePath={notePath} className="w-11" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex gap-0.5">
                <input className={input} list="review-cover-platforms" aria-label={t("{number}번 표지 플랫폼", { number: i + 1 })} value={c.platform ?? ""} placeholder="네이버 시리즈" onChange={(e) => set(i, { platform: e.target.value || undefined })} />
                <button type="button" aria-label={t("위로")} title={t("위로")} disabled={i === 0} className="rounded p-1 text-muted-foreground hover:bg-accent disabled:opacity-30" onClick={() => move(i, -1)}><ArrowUp className="size-3.5" /></button>
                <button type="button" aria-label={t("아래로")} title={t("아래로")} disabled={i === covers.length - 1} className="rounded p-1 text-muted-foreground hover:bg-accent disabled:opacity-30" onClick={() => move(i, 1)}><ArrowDown className="size-3.5" /></button>
                <button type="button" aria-label={t("표지 삭제")} title={t("표지 삭제")} className="rounded p-1 text-muted-foreground hover:bg-accent" onClick={() => onChange(covers.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></button>
              </div>
              <input className={input} list="review-cover-images" aria-label={t("{number}번 표지 그림", { number: i + 1 })} value={c.src} placeholder={t("첨부 이름 또는 https 주소")} onChange={(e) => set(i, { src: e.target.value })} />
            </div>
          </div>
        ))}
        <datalist id="review-cover-platforms">{platforms.map((p) => <option key={p} value={p} />)}</datalist>
        <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => onChange([...covers, { src: images.find((img) => !covers.some((c) => c.src === img)) ?? "" }])}>
          <Plus /> {t("표지 추가")}
        </Button>
      </div>
    </Field>
  );
}

/**
 * 다시 게시 확인 창: 저장소에 있는 지금 글과 새로 올라갈 글의 차이를 변경 기록과 같은 모양으로 보여 주고,
 * 게시하면 작업 폴더의 사본은 휴지통으로 옮긴다고 알린다.
 */
function PublishDialog({ preview, blocked, busy, onConfirm, onClose }: { preview: ReviewNotePreview; blocked: string[]; busy: boolean; onConfirm: () => void; onClose: () => void }) {
  const t = useT();
  const first = preview.current === null || preview.current === undefined;
  const nothing = !first && !preview.changed;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [busy, onClose]);
  const notes = [...(preview.replaces ? [t("예전 주소의 리뷰({path})는 지우고 새 주소로 옮겨요.", { path: preview.replaces })] : []), ...preview.warnings];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6" onMouseDown={() => !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={first ? t("게시 확인") : t("다시 게시 확인")} className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-xl border bg-card shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex items-center gap-2 border-b px-4 py-2.5">
          <h2 className="font-semibold">{first ? t("게시할 내용") : t("이전과 바뀐 점")}</h2>
          <span className="truncate font-mono text-xs text-muted-foreground">{preview.path}</span>
          <button type="button" aria-label={t("닫기")} disabled={busy} onClick={onClose} className="ml-auto rounded p-1 text-muted-foreground hover:bg-accent"><X className="size-4" /></button>
        </header>
        {notes.length > 0 && (
          <ul className="space-y-0.5 border-b bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            {notes.map((w) => <li key={w}>{w}</li>)}
          </ul>
        )}
        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          {nothing ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{t("사이트에 있는 글과 같아요. 다시 게시할 것이 없어요.")}</p>
          ) : (
            <DiffBody before={preview.current ?? ""} after={preview.markdown} collapse={!first} active />
          )}
        </div>
        <footer className="flex items-center gap-2 border-t px-4 py-2.5">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            {blocked.length > 0 ? <span className="text-red-700 dark:text-red-400">{t("게시 전에 고칠 것: {problem}", { problem: blocked[0] })}</span> : t("게시하면 저장소에 커밋·푸시하고, 작업 폴더의 이 글(사본)은 휴지통으로 옮겨요. 다시 고칠 때는 사이드바 핸디 리뷰에서 열어요.")}
          </p>
          <Button size="sm" variant="outline" disabled={busy} onClick={onClose}>{t("취소")}</Button>
          <Button size="sm" autoFocus disabled={busy || nothing || blocked.length > 0} onClick={onConfirm}>
            <Send /> {busy ? t("게시 중…") : first ? t("게시") : t("다시 게시")}
          </Button>
        </footer>
      </div>
    </div>
  );
}

/** 시리즈 이름(같은 이름끼리 묶임)과 순서, 같은 시리즈의 다른 글 */
function SeriesInput({ meta, path, name, onChange }: { meta: ReviewMeta; path: string; name: string; onChange: (p: Partial<ReviewMeta>) => void }) {
  const t = useT();
  const [entries, setEntries] = useState<ReviewSeriesEntry[]>([]);
  useEffect(() => { void api.review.listSeries().then(setEntries, () => setEntries([])); }, [path, meta.series]);
  const names = useMemo(() => [...new Set(entries.map((e) => e.series))].sort((a, b) => a.localeCompare(b, "ko")), [entries]);
  const series = meta.series?.trim();
  // 이 글은 저장 전 값으로 끼워 넣는다.
  const list = useMemo(() => {
    if (!series) return [];
    const others = entries.filter((e) => e.series === series && e.path !== path);
    return sortSeries([...others, { series, path, name, order: meta.seriesOrder ?? null, date: meta.date ?? null, published: !!meta.published }]);
  }, [entries, series, path, name, meta.seriesOrder, meta.date, meta.published]);
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[1fr_4.5rem] gap-2">
        <Field label="시리즈" hint="같은 이름끼리 묶여요">
          <input className={input} list="review-series-names" value={meta.series ?? ""} placeholder={t("없으면 비워 두기")} onChange={(e) => onChange({ series: e.target.value })} />
          <datalist id="review-series-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
        </Field>
        <Field label="몇 편">
          <input
            className={input}
            type="number"
            min={1}
            disabled={!series}
            value={meta.seriesOrder ?? ""}
            placeholder={series ? String(list.findIndex((e) => e.path === path) + 1) : ""}
            onChange={(e) => onChange({ seriesOrder: e.target.value === "" ? undefined : Number(e.target.value) })}
          />
        </Field>
      </div>
      {list.length > 1 && (
        <ol className="space-y-0.5 rounded-md border p-1.5 text-xs">
          {list.map((e, i) => (
            <li key={e.path}>
              <button
                type="button"
                disabled={e.path === path}
                onClick={() => useWorkspaceStore.getState().openNote(e.path)}
                className={cn("flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left hover:bg-accent disabled:cursor-default", e.path === path && "bg-accent font-medium")}
              >
                <span className="w-4 shrink-0 text-right text-muted-foreground tabular-nums">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{e.name}</span>
                <span className={cn("shrink-0", e.published ? "text-emerald-600" : "text-muted-foreground")}>{e.published ? t("게시됨") : t("게시 전")}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** 저장소에 있는 리뷰를 작업 폴더로 가져오거나, 이미 가져온 글을 연다. */
function RepoReviews() {
  const t = useT();
  const [posts, setPosts] = useState<ReviewPostSummary[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { void api.review.list().then(setPosts, () => setPosts([])); }, []);
  if (!posts || posts.length === 0) return null;
  const open = async (postPath: string) => {
    setBusy(postPath);
    try {
      const { path, created } = await api.review.importPost(postPath);
      const ws = useWorkspaceStore.getState();
      if (created) await ws.refresh();
      ws.openNote(path);
      if (created) toast.success(t("작업 폴더의 '리뷰' 폴더로 가져왔어요."));
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <details className="rounded-md border px-2.5 py-1.5">
      <summary className="cursor-pointer text-xs font-medium text-muted-foreground">{t("핸디 리뷰에 있는 글 {count}", { count: posts.length })}</summary>
      <ul className="mt-1 text-sm">
        {posts.map((p) => (
          <li key={p.path}>
            <button type="button" disabled={busy !== null} onClick={() => void open(p.path)} title={t("눌러서 열기 (작업 폴더에 없으면 가져와요)")} className="w-full rounded px-1.5 py-1 text-left hover:bg-accent disabled:opacity-50">
              <div className="truncate">{p.title || t("(제목 없음)")}</div>
              <div className="text-xs text-muted-foreground">{t(REVIEW_CATEGORY_LABEL[p.category])} · {p.date}</div>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** 연결 탭 아래에 붙는 리뷰 설정. 글 속성에 `review`가 있을 때만 보인다. */
export function ReviewSection() {
  const t = useT();
  const activePath = useWorkspaceStore((s) => s.activePath);
  const title = useWorkspaceStore((s) => s.notes.find((n) => n.path === s.activePath)?.name ?? "");
  const hasBridge = useEditorBridge((s) => s.bridge !== null);
  const frontmatter = useEditorBridge((s) => s.frontmatter);
  const embeds = useEmbedStore((s) => s.items);
  const images = useMemo(() => embeds.filter((i) => /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(i.target)).map((i) => i.target), [embeds]);
  const config = useReviewRepoStore((s) => s.config);
  const [busy, setBusy] = useState<"check" | "publish" | null>(null);
  const [preview, setPreview] = useState<ReviewNotePreview | null>(null);
  /** 저장소의 원본과 견준 결과: 같음·다름·처음 게시. 모르면 null */
  const [sync, setSync] = useState<"same" | "changed" | "new" | null>(null);

  useEffect(() => { if (!useReviewRepoStore.getState().config) void useReviewRepoStore.getState().refresh(); }, []);
  const chooseRepo = async () => { try { useReviewRepoStore.getState().setConfig(await api.review.chooseRepo()); } catch (e) { toast.error(errText(e)); } };

  const saved = useMemo(() => readReviewMeta(frontmatter), [frontmatter]);
  const [draft, setDraft] = useState<ReviewMeta | null>(saved);
  const committed = useRef<string>(JSON.stringify(saved));
  const timer = useRef<number | undefined>(undefined);
  // 바깥(속성 표, 다른 글 열기)에서 frontmatter가 바뀌면 따라간다. 내가 쓴 값이 돌아온 것이면 그대로 둔다.
  useEffect(() => {
    const json = JSON.stringify(saved);
    if (json === committed.current) return;
    committed.current = json;
    window.clearTimeout(timer.current);
    setDraft(saved);
  }, [saved]);
  useEffect(() => () => window.clearTimeout(timer.current), [activePath]);

  const commit = (meta: ReviewMeta | null) => {
    window.clearTimeout(timer.current);
    const bridge = useEditorBridge.getState().bridge;
    if (!bridge) return;
    try {
      committed.current = JSON.stringify(meta);
      bridge.setFrontmatter(writeReviewMeta(bridge.getFrontmatter(), meta));
    } catch (e) {
      toast.error(errText(e));
    }
  };
  const patch = (p: Partial<ReviewMeta>) => {
    if (!draft) return;
    const next = { ...draft, ...p };
    setDraft(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => commit(next), COMMIT_DELAY_MS);
  };
  const flushDraft = async () => {
    if (draft) commit(draft);
    await useEditorBridge.getState().bridge?.flush();
  };

  // 저장소의 원본과 견줘서 다시 게시가 필요한지만 알린다 (고친 뒤 잠깐 있다가, 그리고 몇 초마다).
  const repo = config?.repo ?? null;
  const checkSeq = useRef(0);
  useEffect(() => {
    if (!repo || !activePath || !draft) return void setSync(null);
    let cancelled = false;
    const run = () => {
      const seq = ++checkSeq.current;
      api.review.previewNote(activePath).then(
        (p) => { if (!cancelled && seq === checkSeq.current) setSync(p.current == null ? "new" : p.changed ? "changed" : "same"); },
        () => { if (!cancelled && seq === checkSeq.current) setSync(null); },
      );
    };
    const first = window.setTimeout(run, 700);
    const every = window.setInterval(run, 5000);
    return () => { cancelled = true; window.clearTimeout(first); window.clearInterval(every); };
  }, [repo, activePath, frontmatter, !!draft]);
  const siteUrl = (config?.deploy?.siteUrl || DEFAULT_REVIEW_SITE_URL).replace(/\/+$/, "");

  if (!activePath || !hasBridge) return null;

  if (!draft) return null;

  const fm = draft;
  const slug = reviewSlugOf(fm, title);
  const publishedSlug = fm.published ? slugOfReviewPath(fm.published) : null;
  const problems = reviewProblems(fm, frontmatterTagList(frontmatter));
  const warnings = reviewWarnings(fm);

  /** 다시 게시: 먼저 바뀐 점을 보여 주고 확인을 받는다. */
  const openPublish = async () => {
    setBusy("check");
    try {
      await flushDraft();
      setPreview(await api.review.previewNote(activePath));
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };
  const publish = async () => {
    if (problems.length > 0) return toast.error(problems.join("\n"));
    setBusy("publish");
    try {
      await flushDraft();
      window.clearTimeout(timer.current);
      const r = await api.review.publishNote(activePath);
      setPreview(null);
      // 원본은 핸디 리뷰 저장소. 작업 폴더의 사본은 휴지통으로 옮기고, 다시 고칠 때 사이드바에서 새로 가져온다.
      await useWorkspaceStore.getState().removeNote(activePath);
      void useReviewRepoStore.getState().refresh({ deploy: true });
      toast.success(t("{result}. 작업 폴더의 사본은 휴지통으로 옮겼어요. 다시 고치려면 사이드바 핸디 리뷰에서 여세요.", { result: r.committed ? t("게시했어요 ({sha})", { sha: r.sha.slice(0, 7) }) : t("바뀐 내용이 없어서 푸시만 했어요") }));
      for (const w of r.warnings) toast.warning(w);
    } catch (e) {
      toast.error(t("게시하지 못했어요: {error}", { error: errText(e) }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section id="review-settings" aria-label={t("핸디 리뷰")} className="space-y-3 border-t px-4 py-3">
      <h2 className="flex items-center gap-1 text-xs font-semibold text-muted-foreground"><Star className="size-3.5" /> {t("핸디 리뷰")}</h2>
      {!config?.repo ? (
        <div className="space-y-2 rounded-md border border-dashed p-2.5 text-xs text-muted-foreground">
          <p>{t("게시하려면 handy-review 저장소를 클론한 폴더를 한 번 골라 주세요.")}</p>
          <Button size="sm" variant="outline" onClick={() => void chooseRepo()}><FolderOpen /> {t("저장소 폴더 고르기")}</Button>
        </div>
      ) : (
        <div className="space-y-1.5 rounded-md border bg-card p-2.5">
          <Button size="sm" className="h-7 w-full" disabled={busy !== null || sync === "same"} onClick={() => void openPublish()}>
            <Send /> {busy === "check" ? t("바뀐 점 확인 중…") : fm.published ? t("다시 게시") : t("게시")}
          </Button>
          {problems.length > 0 ? (
            <p className="text-xs text-amber-700 dark:text-amber-400">{problems[0]}</p>
          ) : warnings.length > 0 ? (
            <p className="flex items-start gap-1 text-xs text-amber-700 dark:text-amber-400"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" />{t("수수료가 안 붙는 쿠팡 링크가 {count}개 있어요.", { count: warnings.length })}</p>
          ) : null}
          <div className="flex items-center gap-1.5 text-xs">
            {publishedSlug ? (
              <a href={`${siteUrl}/review/${encodeURIComponent(publishedSlug)}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 text-muted-foreground hover:text-foreground hover:underline">
                <ExternalLink className="size-3 shrink-0" /><span className="truncate">/review/{publishedSlug}</span>
              </a>
            ) : (
              <span className="text-muted-foreground">{t("아직 게시 안 함")}</span>
            )}
            {fm.updated && <span className="shrink-0 text-muted-foreground" title={t("내용을 바꿔 다시 게시한 날 (게시할 때 저절로 정해요)")}>· {t("업데이트 {date}", { date: fm.updated.slice(5).replace("-", ".") })}</span>}
            {sync && sync !== "new" && (
              <span
                data-testid="review-sync"
                title={sync === "same" ? t("핸디 리뷰 저장소의 원본과 같아요") : t("핸디 리뷰 저장소의 원본과 달라요")}
                className={cn("ml-auto inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5", sync === "same" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300")}
              >
                {sync === "same" ? <><BadgeCheck className="size-3" />{t("원본과 같음")}</> : <><RefreshCw className="size-3" />{t("다시 게시 필요")}</>}
              </span>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Field label="분류">
          <select className={input} value={fm.category} onChange={(e) => patch({ category: e.target.value as ReviewCategory })}>
            {REVIEW_CATEGORIES.map((c) => <option key={c} value={c}>{t(REVIEW_CATEGORY_LABEL[c])}</option>)}
          </select>
        </Field>
        <Field label="가격"><input className={input} value={fm.price ?? ""} placeholder={t("선택")} onChange={(e) => patch({ price: e.target.value })} /></Field>
      </div>
      <Field label="별점" group><RatingInput value={fm.rating} onChange={(rating) => patch({ rating })} /></Field>
      <Field label="한 줄 결론"><input className={input} value={fm.verdict} placeholder={t("한 손으로 접히는 휴대성이 전부다.")} onChange={(e) => patch({ verdict: e.target.value })} /></Field>
      <Field label="한줄평" hint={fm.category === "book" && fm.bookType === "소설" ? "소설은 필수 · 목록 카드 인용구" : "선택 · 목록 카드 인용구"}>
        <input className={input} value={fm.oneLiner ?? ""} placeholder={t("복수하러 돌아왔는데, 사람을 얻었다")} onChange={(e) => patch({ oneLiner: e.target.value })} />
      </Field>
      <Field label="추천 대상"><input className={input} value={fm.target} placeholder={t("대중교통이 잦은 부모")} onChange={(e) => patch({ target: e.target.value })} /></Field>
      <LinesInput label="좋은 점" items={fm.pros} placeholder={"좋았던 점\n또 좋았던 점"} onChange={(pros) => patch({ pros })} />
      <LinesInput label="아쉬운 점" items={fm.cons} placeholder="아쉬웠던 점" onChange={(cons) => patch({ cons })} />
      <LinksInput links={fm.links} onChange={(links) => patch({ links })} />
      <Field label="커버 이미지" hint="첨부 이름 또는 https 주소">
        <div className="flex items-center gap-2">
          {(fm.cover?.trim() || fm.covers?.[0]?.src) && <CoverThumb src={fm.cover?.trim() || fm.covers![0]!.src} siteUrl={siteUrl} notePath={activePath} className="w-8" />}
          <input
            className={input}
            list="review-cover-images"
            value={fm.cover ?? ""}
            // 비워 두면 플랫폼별 표지 첫 장을 사이트가 커버로 쓴다.
            placeholder={fm.covers?.length ? t("비워 두면 플랫폼별 표지 1번({platform})을 써요", { platform: fm.covers[0]!.platform ?? t("표지") }) : images[0] ?? t("없으면 비워 두기")}
            onChange={(e) => patch({ cover: e.target.value })}
          />
        </div>
        <datalist id="review-cover-images">{images.map((i) => <option key={i} value={i} />)}</datalist>
      </Field>
      <CoversInput covers={fm.covers ?? []} links={fm.links} images={images} siteUrl={siteUrl} notePath={activePath} onChange={(covers) => patch({ covers })} />
      {fm.category === "place" && (
        <>
          <Field label="주소"><input className={input} value={fm.address ?? ""} onChange={(e) => patch({ address: e.target.value })} /></Field>
          <Field label="지도 링크"><input className={input} value={fm.mapUrl ?? ""} placeholder="https://" onChange={(e) => patch({ mapUrl: e.target.value })} /></Field>
          <Field label="방문일"><input className={input} type="date" value={fm.visitedAt ?? ""} onChange={(e) => patch({ visitedAt: e.target.value })} /></Field>
        </>
      )}
      {fm.category === "book" && (
        <div className="space-y-2 rounded-md border p-2.5">
          <div className="grid grid-cols-2 gap-2">
            <Field label="작가" hint="주소·묶음에 써요"><input className={input} value={fm.author ?? ""} placeholder="낙락장송" onChange={(e) => patch({ author: e.target.value })} /></Field>
            <Field label="출판사"><input className={input} value={fm.publisher ?? ""} placeholder={t("선택")} onChange={(e) => patch({ publisher: e.target.value })} /></Field>
          </div>
          <Field label="책 종류" hint="필수">
            <select className={input} value={fm.bookType ?? ""} onChange={(e) => patch({ bookType: (e.target.value || undefined) as BookType | undefined })}>
              <option value="">{t("고르기")}</option>
              {BOOK_TYPES.map((bt) => <option key={bt} value={bt}>{t(bt)}</option>)}
            </select>
          </Field>
          {fm.bookType === "소설" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Field label="장르">
                  <select className={input} value={fm.genre ?? ""} onChange={(e) => patch({ genre: (e.target.value || undefined) as NovelGenre | undefined })}>
                    <option value="">{t("고르기")}</option>
                    {NOVEL_GENRES.map((g) => <option key={g} value={g}>{t(g)}</option>)}
                  </select>
                </Field>
                <Field label="연재 상태">
                  <select className={input} value={fm.status ?? ""} onChange={(e) => patch({ status: (e.target.value || undefined) as NovelStatus | undefined })}>
                    <option value="">{t("고르기")}</option>
                    {NOVEL_STATUSES.map((st) => <option key={st} value={st}>{t(st)}</option>)}
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="화수" hint="분량은 저절로">
                  <input
                    className={input}
                    type="number"
                    min={1}
                    value={fm.episodes ?? ""}
                    placeholder="512"
                    // 화수를 넣으면 사이트 기준(단편 <100 · 중편 100–299 · 장편 300+)으로 분량을 맞춘다.
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      patch(e.target.value && n > 0 ? { episodes: Math.floor(n), length: lengthOf(Math.floor(n)) } : { episodes: undefined });
                    }}
                  />
                </Field>
                <Field label="분량">
                  <select className={input} value={fm.length ?? ""} onChange={(e) => patch({ length: (e.target.value || undefined) as NovelLength | undefined })}>
                    <option value="">{t("고르기")}</option>
                    {NOVEL_LENGTHS.map((l) => <option key={l} value={l}>{t(l)}</option>)}
                  </select>
                </Field>
              </div>
              <p className="text-xs text-muted-foreground">{t("분량·상태·장르는 태그로 달지 않아요. 단편 100화 미만 · 중편 100~299화 · 장편 300화 이상.")}</p>
            </>
          )}
          {fm.factions?.length ? (
            <p className="text-xs text-muted-foreground">{t("세력 구도 {count}개 — 속성(frontmatter)에서 고치고, 게시할 때 그대로 올라가요.", { count: fm.factions.length })}</p>
          ) : null}
        </div>
      )}
      {fm.category === "video" && <Field label="유튜브 영상 ID"><input className={input} value={fm.youtubeId ?? ""} placeholder="dQw4w9WgXcQ" onChange={(e) => patch({ youtubeId: e.target.value })} /></Field>}
      <SeriesInput meta={fm} path={activePath} name={title} onChange={patch} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!fm.featured} onChange={(e) => patch({ featured: e.target.checked })} /> {t("첫 화면 추천 리뷰")}</label>

      <details className="rounded-md border px-2.5 py-1.5 text-sm" open={!fm.published ? undefined : false}>
        <summary className="cursor-pointer text-xs font-medium text-muted-foreground">{t("주소와 날짜")}</summary>
        <div className="mt-2 space-y-2">
          <Field label="주소(slug)" hint={fm.published ? "바꾸면 예전 주소는 사라져요" : "비우면 글 이름으로"}>
            <input className={input} value={fm.slug ?? ""} placeholder={slug} onChange={(e) => patch({ slug: e.target.value })} />
          </Field>
          <Field label="리뷰 날짜" hint="비우면 게시한 날"><input className={input} type="date" value={fm.date ?? ""} onChange={(e) => patch({ date: e.target.value })} /></Field>
          <p className="text-xs text-muted-foreground">{t("제목은 글 이름, 태그는 이 글의 태그를 그대로 써요.")}</p>
        </div>
      </details>

      <button
        type="button"
        className="text-xs text-muted-foreground underline-offset-2 hover:text-destructive hover:underline"
        onClick={() => {
          if (!window.confirm(fm.published ? t("이 글의 리뷰 정보를 지울까요? 이미 게시한 사이트 글은 그대로 남아요.") : t("이 글의 리뷰 정보를 지울까요?"))) return;
          setDraft(null);
          commit(null);
        }}
      >
        {t("리뷰 정보 지우기")}
      </button>
      {config?.repo && <RepoReviews />}
      {preview && <PublishDialog preview={preview} blocked={problems} busy={busy === "publish"} onConfirm={() => void publish()} onClose={() => setPreview(null)} />}
    </section>
  );
}
