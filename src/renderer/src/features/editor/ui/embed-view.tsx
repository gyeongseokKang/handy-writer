import type { EmbedAttrs } from "@shared/attachments";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { Check, Copy, ExternalLink, FileQuestion, FileText } from "lucide-react";
import { toast } from "sonner";
import { useEffect, useState } from "react";

import { useEmbedSource } from "@/entities/note/model/use-embed-source";
import { useWorkspaceStore } from "@/entities/note/model/use-workspace-store";
import { api } from "@/shared/api/handy-api";
import { cn } from "@/shared/lib/utils";

import { loadNoteEmbed, type NoteEmbedResult } from "../lib/note-embed";
import { useEmbedStore } from "@/entities/note/model/use-embed-store";
import { useUiStore } from "@/entities/note/model/use-ui-store";
import { useT } from "@/shared/i18n/locale-store";

/** 다른 글(또는 그 글의 한 절)을 읽기 전용으로 펼쳐 보여 준다. 그 글이 저장되면 다시 읽는다. */
function NoteEmbed({ target }: { target: string }) {
  const t = useT();
  const notes = useWorkspaceStore((s) => s.notes);
  const attachments = useWorkspaceStore((s) => s.attachments);
  const [result, setResult] = useState<NoteEmbedResult | null>(null);

  useEffect(() => {
    let alive = true;
    loadNoteEmbed(target, notes, attachments).then(
      (next) => alive && setResult(next),
      () => alive && setResult(null),
    );
    return () => {
      alive = false;
    };
  }, [target, notes, attachments]);

  const open = () => void useWorkspaceStore.getState().openLink(target);
  const name = result?.status === "missing" ? result.name : (result?.note.name ?? target);
  const heading = result && result.status !== "missing" ? result.heading : null;
  return (
    <span className="note-embed" role="figure" aria-label={t("끼워 넣은 글: {target}", { target })}>
      <span className="note-embed-header">
        <FileText className="size-3.5" />
        <span className="truncate">
          {name}
          {heading && <span className="text-muted-foreground"> › {heading}</span>}
        </span>
        {result?.status !== "missing" && (
          <button type="button" className="note-embed-open" onClick={open} title={t("이 글 열기")} aria-label={t("{name} 열기", { name })}>
            <ExternalLink className="size-3.5" />
          </button>
        )}
      </span>
      {result?.status === "ok" && <span className="note-embed-body" dangerouslySetInnerHTML={{ __html: result.html }} />}
      {result?.status === "missing" && (
        <button type="button" className="note-embed-empty" onClick={open}>
          {t("아직 없는 글이에요. 눌러서 만들기")}
        </button>
      )}
      {result?.status === "no-section" && <span className="note-embed-empty">{t("이 글에 ‘{heading}’ 소제목이 없어요.", { heading: result.heading })}</span>}
    </span>
  );
}

/** 그림 오른쪽 위의 복사 버튼: 그림 파일을 찾아 그림 그대로 클립보드에 넣는다. */
function ImageCopyButton({ path }: { path: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className="embed-copy"
      aria-label={t("그림 복사")}
      title={t("그림 복사 (다른 앱에 바로 붙여 넣을 수 있어요)")}
      // 그림이 선택되거나 첨부 설정이 열리지 않게 한다.
      onMouseDown={(event) => { event.preventDefault(); event.stopPropagation(); }}
      onClick={(event) => {
        event.stopPropagation();
        api.attachments.copyImage(path).then(() => setCopied(true), (error: unknown) => toast.error(t("그림을 복사하지 못했어요: {message}", { message: error instanceof Error ? error.message : String(error) })));
      }}
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? t("복사됨") : t("복사")}
    </button>
  );
}

export function EmbedView({ node, selected }: ReactNodeViewProps) {
  const t = useT();
  const { target, label, width, height } = node.attrs as EmbedAttrs;
  const source = useEmbedSource(target);
  // 크기를 정하지 않은 첨부는 항상 글 폭(100%)에 맞춘다.
  const style = { width: width ?? "100%", height: height ?? undefined, maxWidth: "100%" };

  let body;
  if (source.type === "note") {
    body = <NoteEmbed target={target} />;
  } else if (source.type === "missing") {
    body = (
      <span className="embed-missing" role="img" aria-label={t("파일을 찾을 수 없어요: {target}", { target })}>
        <FileQuestion className="size-4" /> {t("파일을 찾을 수 없어요: {target}", { target })}
      </span>
    );
  } else if (source.kind === "image") {
    body = <img src={source.url} alt={label} style={style} draggable={false} className="embed-media" />;
  } else if (source.kind === "video") {
    body = <video src={source.url} controls preload="metadata" style={style} className="embed-media" />;
  } else if (source.kind === "audio") {
    body = <audio src={source.url} controls preload="metadata" className="embed-audio" />;
  } else {
    body = (
      <button
        type="button"
        className="embed-chip"
        onClick={() => source.meta && void api.attachments.reveal(source.meta.path)}
        title={t("폴더에서 보기")}
      >
        <FileText className="size-4" /> {source.meta?.name ?? target}
      </button>
    );
  }

  // 이미지·영상을 누르면 오른쪽 첨부 탭에서 그 항목의 설정(라벨·크기)을 연다. 가운데 글의 첨부만 (분할 화면 글은 목록에 없다).
  const uid = node.attrs["uid"] as string | null;
  const revealSettings = () => {
    if (!uid || source.type === "note" || source.type === "missing" || !useEmbedStore.getState().items.some((item) => item.uid === uid)) return;
    useUiStore.getState().setRightTab("files");
    useEmbedStore.getState().reveal(uid);
  };

  return (
    <NodeViewWrapper
      as="span"
      className={cn("embed", selected && "embed-selected")}
      onClick={revealSettings}
      style={source.type === "note" || (width === null && (source.kind === "image" || source.kind === "video")) ? { display: "block", width: "100%" } : undefined}
      data-embed-view={source.kind}
      contentEditable={false}
    >
      {body}
      {source.type !== "note" && source.type !== "missing" && source.kind === "image" && source.meta && <ImageCopyButton path={source.meta.path} />}
      {label && source.type !== "note" && source.type !== "missing" && <span className="embed-caption">{label}</span>}
    </NodeViewWrapper>
  );
}
