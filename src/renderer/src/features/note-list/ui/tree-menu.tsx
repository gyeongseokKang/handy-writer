import { t, useT } from "@/shared/i18n/locale-store";
import { BookOpen, Columns2, Copy, FilePlus2, History, PanelTop, FolderInput, FolderOpen, FolderPlus, Link2, Pencil, Star, StarOff, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { useFavoritesStore } from "@/entities/note/model/use-favorites-store";
import { useUiStore } from "@/entities/note/model/use-ui-store";
import { useWorkspaceStore } from "@/entities/note/model/use-workspace-store";
import { api } from "@/shared/api/handy-api";
import { absolutePath } from "@/shared/lib/absolute-path";
import { ContextMenu, type MenuItem } from "@/shared/ui/context-menu";

import { useTreeUi, type TreeTarget } from "../model/use-tree-ui";

function copy(text: string, done: string, failed: string) {
  void navigator.clipboard
    .writeText(text)
    .then(() => toast.success(done))
    .catch(() => toast.error(failed));
}

/** 옵시디언처럼 경로를 두 가지로: 작업 폴더 기준 상대 경로와 컴퓨터 전체 경로 */
function pathItems(relative: string): MenuItem[] {
  const root = useWorkspaceStore.getState().root;
  return [
    { label: t("상대 경로 복사"), icon: <Copy />, onSelect: () => copy(relative, t("상대 경로를 복사했어요."), t("상대 경로를 복사하지 못했어요.")) },
    { label: t("전체 경로 복사"), icon: <Copy />, disabled: !root, onSelect: () => root && copy(absolutePath(root, relative), t("전체 경로를 복사했어요."), t("전체 경로를 복사하지 못했어요.")) },
  ];
}

async function newFolder(parent: string) {
  const path = await useWorkspaceStore.getState().createFolder(parent);
  if (path) useTreeUi.getState().startRename("folder", path);
}

function favoriteItem(kind: "note" | "folder", path: string): MenuItem {
  const favorites = useFavoritesStore.getState();
  const pinned = favorites.has(kind, path);
  return { label: pinned ? t("즐겨찾기에서 빼기") : t("즐겨찾기에 추가"), icon: pinned ? <StarOff /> : <Star />, onSelect: () => favorites.toggle(kind, path) };
}

function itemsFor(target: TreeTarget): MenuItem[] {
  const ws = useWorkspaceStore.getState();
  const ui = useTreeUi.getState();

  if (target.kind === "root") {
    return [
      { label: t("새 글"), icon: <FilePlus2 />, onSelect: () => void ws.createNote("") },
      { label: t("새 폴더"), icon: <FolderPlus />, onSelect: () => void newFolder("") },
    ];
  }

  if (target.kind === "folder") {
    const count = ws.notes.filter((note) => note.path.startsWith(`${target.path}/`)).length;
    return [
      { label: t("새 글"), icon: <FilePlus2 />, onSelect: () => void ws.createNote(target.path) },
      { label: t("새 폴더"), icon: <FolderPlus />, onSelect: () => void newFolder(target.path) },
      "separator",
      { label: t("원고로 보기"), icon: <BookOpen />, onSelect: () => useUiStore.getState().setManuscriptFolder(target.path) },
      favoriteItem("folder", target.path),
      "separator",
      { label: t("이름 바꾸기"), icon: <Pencil />, onSelect: () => ui.startRename("folder", target.path) },
      ...pathItems(target.path),
      { label: t("Finder에서 보기"), icon: <FolderOpen />, onSelect: () => void api.notes.reveal(target.path) },
      "separator",
      {
        label: t("휴지통으로 이동"),
        icon: <Trash2 />,
        danger: true,
        onSelect: () => {
          const message = count > 0 ? t("“{name}” 폴더와 안에 있는 글 {count}개를 휴지통으로 옮길까요?", { name: target.name, count }) : t("“{name}” 폴더를 휴지통으로 옮길까요?", { name: target.name });
          if (window.confirm(message)) void ws.removeFolder(target.path);
        },
      },
    ];
  }

  const { note } = target;
  return [
    { label: t("새 탭에서 열기"), icon: <PanelTop />, onSelect: () => void ws.openNote(note.path, { newTab: true }) },
    { label: t("옆에 열기"), icon: <Columns2 />, disabled: note.path === ws.activePath, onSelect: () => void ws.openSplit(note.path) },
    favoriteItem("note", note.path),
    "separator",
    { label: t("이름 바꾸기"), icon: <Pencil />, onSelect: () => ui.startRename("note", note.path) },
    { label: t("복제"), icon: <Copy />, onSelect: () => void ws.duplicateNote(note.path) },
    { label: t("다른 폴더로 옮기기…"), icon: <FolderInput />, onSelect: () => ui.setMoving(note) },
    { label: t("변경 기록"), icon: <History />, onSelect: () => useUiStore.getState().setHistoryTarget({ path: note.path, name: note.name }) },
    "separator",
    { label: t("링크 복사"), icon: <Link2 />, onSelect: () => copy(`[[${note.name}]]`, t("링크를 복사했어요."), t("링크를 복사하지 못했어요.")) },
    ...pathItems(note.path),
    { label: t("Finder에서 보기"), icon: <FolderOpen />, onSelect: () => void api.notes.reveal(note.path) },
    "separator",
    {
      label: t("휴지통으로 이동"),
      icon: <Trash2 />,
      danger: true,
      onSelect: () => {
        if (window.confirm(t("“{name}” 글을 휴지통으로 옮길까요?", { name: note.name }))) void ws.removeNote(note.path);
      },
    },
  ];
}

const MENU_LABEL: Record<TreeTarget["kind"], string> = { note: "글 메뉴", folder: "폴더 메뉴", root: "글 목록 메뉴" };

/** 글 목록의 우클릭 메뉴 */
export function TreeMenu() {
  const t = useT();
  const menu = useTreeUi((s) => s.menu);
  const closeMenu = useTreeUi((s) => s.closeMenu);
  if (!menu) return null;
  return <ContextMenu x={menu.x} y={menu.y} label={t(MENU_LABEL[menu.target.kind])} items={itemsFor(menu.target)} onClose={closeMenu} />;
}
