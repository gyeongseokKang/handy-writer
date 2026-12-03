import { useT } from "@/shared/i18n/locale-store";
import type { NoteMeta } from "@shared/types";
import { ChevronRight, FileText, FolderPlus, Trash2 } from "lucide-react";
import { useMemo, useRef } from "react";

import { useGitStore } from "@/entities/git/model/use-git-store";
import { useUiStore } from "@/entities/note/model/use-ui-store";
import { useWorkspaceStore } from "@/entities/note/model/use-workspace-store";
import { cn } from "@/shared/lib/utils";

import { NOTE_DRAG_TYPE } from "@/shared/lib/note-drag";
import { canDrop, type DragItem } from "../lib/tree-dnd";
import { useTreeUi, type TreeTarget } from "../model/use-tree-ui";
import { Favorites } from "./favorites";
import { MoveDialog } from "./move-dialog";
import { TreeMenu } from "./tree-menu";

interface FolderNode {
  path: string;
  name: string;
  folders: FolderNode[];
  notes: NoteMeta[];
}

/** 글과 폴더 목록으로 트리를 만든다. 글이 없는 폴더도 보인다. */
export function buildTree(notes: NoteMeta[], folderPaths: string[] = []): FolderNode {
  const root: FolderNode = { path: "", name: "", folders: [], notes: [] };
  const folders = new Map<string, FolderNode>([["", root]]);

  const ensure = (path: string): FolderNode => {
    const found = folders.get(path);
    if (found) return found;
    const slash = path.lastIndexOf("/");
    const node: FolderNode = { path, name: path.slice(slash + 1), folders: [], notes: [] };
    folders.set(path, node);
    ensure(slash === -1 ? "" : path.slice(0, slash)).folders.push(node);
    return node;
  };

  for (const folder of folderPaths) ensure(folder);
  for (const note of notes) ensure(note.folder).notes.push(note);

  const sort = (node: FolderNode) => {
    node.folders.sort((a, b) => a.name.localeCompare(b.name, "ko"));
    node.notes.sort((a, b) => a.name.localeCompare(b.name, "ko"));
    node.folders.forEach(sort);
  };
  sort(root);
  return root;
}

/** 우클릭 메뉴를 연다. 브라우저 기본 메뉴와 바깥(빈 곳) 메뉴는 막는다. */
const onContextMenu = (target: TreeTarget) => (event: React.MouseEvent) => {
  event.preventDefault();
  event.stopPropagation();
  useTreeUi.getState().openMenu(event.clientX, event.clientY, target);
};

/**
 * 글과 폴더를 끌어서 다른 폴더(또는 맨 위)로 옮긴다.
 * dragSource는 끌기를 시작하는 줄에, dropZone은 놓을 수 있는 폴더 줄과 빈 곳에 붙인다.
 */
function dragSource(item: DragItem) {
  return {
    draggable: true,
    onDragStart: (event: React.DragEvent) => {
      event.stopPropagation();
      event.dataTransfer.effectAllowed = "move";
      // 에디터나 다른 곳에 글자로 떨어지지 않게 전용 형식으로만 싣는다.
      event.dataTransfer.setData("application/x-handy-tree", item.path);
      // 글이면 에디터 쪽에 끌어 놓아 나란히 띄울 수 있다.
      if (item.kind === "note") event.dataTransfer.setData(NOTE_DRAG_TYPE, item.path);
      useTreeUi.getState().setDrag(item);
    },
    onDragEnd: () => useTreeUi.getState().setDrag(null),
  };
}

function dropZone(folder: string, onHover?: () => void) {
  return {
    onDragOver: (event: React.DragEvent) => {
      const { drag, setDropTarget } = useTreeUi.getState();
      if (!drag) return;
      // 가장 안쪽 폴더만 받는다. 놓을 수 없는 곳이면 표시도 하지 않는다.
      event.stopPropagation();
      if (!canDrop(drag, folder)) {
        setDropTarget(null);
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setDropTarget(folder);
      onHover?.();
    },
    onDrop: (event: React.DragEvent) => {
      const { drag, setDrag } = useTreeUi.getState();
      if (!drag) return;
      event.preventDefault();
      event.stopPropagation();
      setDrag(null);
      if (!canDrop(drag, folder)) return;
      const ws = useWorkspaceStore.getState();
      void (drag.kind === "note" ? ws.moveNote(drag.path, folder) : ws.moveFolder(drag.path, folder));
    },
  };
}

/** 목록 안에서 바로 이름을 고친다. Enter·포커스를 잃으면 저장, Esc는 취소 */
function RenameInput({ initial, label, depth, onSubmit }: { initial: string; label: string; depth: number; onSubmit: (name: string) => Promise<unknown> }) {
  const stopRename = useTreeUi((s) => s.stopRename);
  const done = useRef(false);
  const finish = (save: boolean, value: string) => {
    if (done.current) return;
    done.current = true;
    const name = value.trim();
    if (!save || !name || name === initial) return stopRename();
    void onSubmit(name).finally(stopRename);
  };
  return (
    <div className="py-0.5 pr-1" style={{ paddingLeft: 4 + depth * 14 }}>
      <input
        autoFocus
        defaultValue={initial}
        aria-label={label}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={(event) => finish(true, event.currentTarget.value)}
        onKeyDown={(event) => {
          // 한글 조합 중의 Enter는 글자를 확정하는 것이라 저장하지 않는다.
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") finish(true, event.currentTarget.value);
          else if (event.key === "Escape") finish(false, "");
        }}
        className="h-7 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
    </div>
  );
}

function NoteRow({ note, depth }: { note: NoteMeta; depth: number }) {
  const t = useT();
  const active = useWorkspaceStore((state) => state.activePath === note.path);
  const openNote = useWorkspaceStore((state) => state.openNote);
  const removeNote = useWorkspaceStore((state) => state.removeNote);
  const changeKind = useGitStore((state) => state.changedByPath[note.path]);
  const renaming = useTreeUi((s) => s.renaming?.kind === "note" && s.renaming.path === note.path);

  if (renaming) {
    return <RenameInput initial={note.name} label={t("{name} 새 이름", { name: note.name })} depth={depth} onSubmit={(name) => useWorkspaceStore.getState().renameNote(note.path, name)} />;
  }

  return (
    <div
      onContextMenu={onContextMenu({ kind: "note", note })}
      {...dragSource({ kind: "note", path: note.path })}
      // 글 위에 놓으면 그 글이 있는 폴더로 들어간다.
      {...dropZone(note.folder)}
      className={cn(
        "group flex items-center rounded-md pr-1 text-sm hover:bg-accent/70",
        active && "bg-accent font-medium text-accent-foreground",
      )}
    >
      <button
        type="button"
        // Cmd/Ctrl+클릭(또는 가운데 버튼)은 새 탭, Alt+클릭은 오른쪽에 나란히 연다.
        onClick={(event) => {
          if (event.altKey) void useWorkspaceStore.getState().openSplit(note.path);
          else void openNote(note.path, { newTab: useUiStore.getState().tabPerClick !== (event.metaKey || event.ctrlKey) });
        }}
        onAuxClick={(event) => event.button === 1 && void openNote(note.path, { newTab: true })}
        title={`${note.path}\n${useUiStore.getState().tabPerClick ? t("Cmd/Ctrl+클릭: 지금 탭에 열기 · Alt+클릭: 옆에 열기") : t("Cmd/Ctrl+클릭: 새 탭 · Alt+클릭: 옆에 열기")}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left"
      >
        <FileText className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate">{note.name}</span>
        {changeKind && (
          <span
            role="img"
            aria-label={t("git 변경됨")}
            title={t("커밋하지 않은 변경이 있어요")}
            className={cn("ml-auto size-1.5 shrink-0 rounded-full", changeKind === "untracked" || changeKind === "added" ? "bg-emerald-500" : "bg-amber-500")}
          />
        )}
      </button>
      <button
        type="button"
        title={t("휴지통으로 이동")}
        aria-label={t("{name} 삭제", { name: note.name })}
        onClick={() => {
          if (window.confirm(t("“{name}” 글을 휴지통으로 옮길까요?", { name: note.name }))) void removeNote(note.path);
        }}
        className="hidden size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-destructive group-hover:flex"
      >
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );
}

function FolderRow({ folder, depth, forceOpen }: { folder: FolderNode; depth: number; forceOpen: boolean }) {
  const t = useT();
  const collapsed = useWorkspaceStore((state) => state.collapsedFolders[folder.path] ?? false);
  const toggleFolder = useWorkspaceStore((state) => state.toggleFolder);
  const createNote = useWorkspaceStore((state) => state.createNote);
  const open = forceOpen || !collapsed;
  const renaming = useTreeUi((s) => s.renaming?.kind === "folder" && s.renaming.path === folder.path);
  const dropping = useTreeUi((s) => s.dropTarget === folder.path);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 접힌 폴더 위에 잠깐 머물면 펼쳐서 안쪽 폴더에도 놓을 수 있게 한다.
  const openOnHover = () => {
    if (open || hoverTimer.current) return;
    hoverTimer.current = setTimeout(() => {
      hoverTimer.current = null;
      if (useTreeUi.getState().dropTarget === folder.path && useWorkspaceStore.getState().collapsedFolders[folder.path]) toggleFolder(folder.path);
    }, 600);
  };
  const clearHover = () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
  };

  return (
    <div>
      {renaming ? (
        <RenameInput initial={folder.name} label={t("{name} 폴더 새 이름", { name: folder.name })} depth={depth} onSubmit={(name) => useWorkspaceStore.getState().renameFolder(folder.path, name)} />
      ) : (
        <div
          data-folder-path={folder.path}
          data-drop-target={dropping || undefined}
          onContextMenu={onContextMenu({ kind: "folder", path: folder.path, name: folder.name })}
          {...dragSource({ kind: "folder", path: folder.path })}
          {...dropZone(folder.path, openOnHover)}
          onDragLeave={clearHover}
          onDrop={(event) => {
            clearHover();
            dropZone(folder.path).onDrop(event);
          }}
          className={cn("group flex items-center rounded-md pr-1 text-sm text-muted-foreground hover:bg-accent/70", dropping && "bg-accent text-foreground ring-2 ring-ring")}
        >
          <button
            type="button"
            onClick={() => toggleFolder(folder.path)}
            style={{ paddingLeft: 4 + depth * 14 }}
            className="flex min-w-0 flex-1 items-center gap-1 py-1.5 text-left"
            aria-expanded={open}
          >
            <ChevronRight className={cn("size-4 shrink-0 transition-transform", open && "rotate-90")} />
            <span className="truncate">{folder.name}</span>
          </button>
          <button
            type="button"
            title={t("이 폴더에 새 글")}
            aria-label={t("{name} 폴더에 새 글", { name: folder.name })}
            onClick={() => void createNote(folder.path)}
            className="hidden size-6 shrink-0 items-center justify-center rounded hover:text-foreground group-hover:flex"
          >
            <FolderPlus className="size-3.5" />
          </button>
        </div>
      )}
      {open &&
        (folder.folders.length === 0 && folder.notes.length === 0 ? (
          // 빈 폴더를 펼쳤을 때 아래 글이 이 폴더 안에 있는 것처럼 보이지 않게 한다.
          <p className="py-1 text-xs text-muted-foreground/70" style={{ paddingLeft: 26 + depth * 14 }}>
            {t("비어 있음")}
          </p>
        ) : (
          <TreeChildren node={folder} depth={depth + 1} forceOpen={forceOpen} />
        ))}
    </div>
  );
}

function TreeChildren({ node, depth, forceOpen }: { node: FolderNode; depth: number; forceOpen: boolean }) {
  return (
    <>
      {node.folders.map((folder) => (
        <FolderRow key={folder.path} folder={folder} depth={depth} forceOpen={forceOpen} />
      ))}
      {node.notes.map((note) => (
        <NoteRow key={note.path} note={note} depth={depth} />
      ))}
    </>
  );
}

export function NoteTree() {
  const t = useT();
  const notes = useWorkspaceStore((state) => state.notes);
  const folders = useWorkspaceStore((state) => state.folders);
  const query = useWorkspaceStore((state) => state.query);
  const rootDropping = useTreeUi((s) => s.dropTarget === "");

  const needle = query.trim().toLowerCase();
  const filtered = useMemo(() => (needle ? notes.filter((note) => note.path.toLowerCase().includes(needle)) : notes), [notes, needle]);
  // 찾는 중에는 맞는 글이 든 폴더만 보이게, 빈 폴더는 뺀다.
  const tree = useMemo(() => buildTree(filtered, needle ? [] : folders), [filtered, folders, needle]);

  return (
    // 빈 곳을 우클릭하면 맨 위에 새 글·새 폴더를 만드는 메뉴가 뜬다.
    <div
      className={cn("pt-1 pb-3", rootDropping && "bg-accent/40")}
      data-drop-target={rootDropping || undefined}
      onContextMenu={onContextMenu({ kind: "root" })}
      // 폴더가 아닌 빈 곳에 놓으면 맨 위(작업 폴더)로 옮긴다.
      {...dropZone("")}
    >
      {!needle && <Favorites />}
      {tree.folders.length === 0 && tree.notes.length === 0 ? (
        <p className="px-3 py-6 text-center text-sm text-muted-foreground">{needle ? t("검색 결과가 없어요") : t("아직 글이 없어요")}</p>
      ) : (
        <nav aria-label={t("글 목록")} className="flex flex-col gap-px px-2">
          <TreeChildren node={tree} depth={0} forceOpen={needle !== ""} />
        </nav>
      )}
      <TreeMenu />
      <MoveDialog />
    </div>
  );
}
