import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, nativeImage, nativeTheme, net, shell } from "electron";
import type { FSWatcher } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { fileStem, normalizePageOptions, type ExportRequest } from "../shared/export";
import type { Template } from "../shared/templates";
import { IPC, type WorkspaceInfo } from "../shared/types";
import { registerAiIpc } from "./ai/ipc-ai";
import { scanProject } from "./project-context";
import { fetchYoutube } from "./youtube";
import { ATTACHMENT_EXTENSIONS } from "../shared/attachments";
import type { ProjectSource } from "../shared/draft-sources";
import type { CropRect } from "../shared/crop";
import { cropAttachment, importFiles, listAttachments, resolveAssetFile, saveAttachment, zipAttachments } from "./attachments";
import { copyNote, exportNote } from "./export";
import { readStyleDictionary, writeStyleDictionary } from "./style-dictionary";
import { readManuscripts, remapManuscriptFile, setManuscript } from "./manuscripts";
import { WritingStatsStore } from "./writing-stats";
import type { ManuscriptConfig } from "../shared/manuscript";
import { extractFromUrl } from "./extract";
import { suggestTags } from "../shared/tag-suggest";
import { createGitIpc } from "./git/ipc-git";
import { NoteIndexer } from "./notes-index";
import { NoteSearcher } from "./notes-search";
import { listTemplates, removeTemplate, saveTemplate } from "./templates-fs";
import { hanspellTransport } from "./spell/hanspell-transport";
import { createOnlineSpeller } from "./spell/online-speller";
import { createFolder, createNote, duplicateNote, listFolders, listNotes, moveFolder, moveNote, readNote, renameFolder, resolveInside, writeNote } from "./notes-fs";
import { seedLegacyDefaults } from "./legacy-defaults";
import { loadWorkspaceRoot, saveWorkspaceRoot, takeLegacyDefaultsSeed } from "./workspace-config";
import { watchNotes } from "./watcher";

let root: string | null = null;

export const getWorkspaceRoot = () => root;
let watcher: FSWatcher | null = null;
const indexer = new NoteIndexer();
const searcher = new NoteSearcher();
const onlineSpeller = createOnlineSpeller({ transport: hanspellTransport, isOnline: () => net.isOnline() });
const gitIpc = createGitIpc(requireRoot);

function requireRoot() {
  if (!root) throw new Error("작업 폴더가 선택되지 않았어요.");
  return root;
}

function startWatching() {
  watcher?.close();
  watcher = null;
  if (!root) return;
  watcher = watchNotes(root, (event) => {
    indexer.invalidate(event.paths);
    searcher.invalidate(event.paths);
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send(IPC.notesChanged, event);
  });
}

async function setRoot(next: string): Promise<WorkspaceInfo> {
  await mkdir(next, { recursive: true });
  root = next;
  indexer.setRoot(next);
  searcher.setRoot(next);
  gitIpc.onRootChanged(next);
  await saveWorkspaceRoot(next);
  startWatching();
  return { root };
}

export async function registerIpc() {
  root = await loadWorkspaceRoot();
  if (root && (await takeLegacyDefaultsSeed())) await seedLegacyDefaults(root).catch(() => {});
  indexer.setRoot(root);
  searcher.setRoot(root);
  gitIpc.onRootChanged(root);
  startWatching();

  ipcMain.handle(IPC.workspaceGet, (): WorkspaceInfo => ({ root }));

  ipcMain.handle(IPC.workspaceChoose, async (event): Promise<WorkspaceInfo> => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = {
      title: "작업 폴더 선택",
      properties: ["openDirectory", "createDirectory"] as Array<"openDirectory" | "createDirectory">,
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    const picked = result.filePaths[0];
    if (result.canceled || !picked) return { root };
    return setRoot(picked);
  });

  ipcMain.handle(IPC.workspaceUseDefault, () => setRoot(join(app.getPath("documents"), "HandyWriter")));

  ipcMain.handle(IPC.notesList, () => listNotes(requireRoot()));
  ipcMain.handle(IPC.notesRead, (_e, path: string) => readNote(requireRoot(), path));
  const stats = new WritingStatsStore(join(app.getPath("userData"), "writing-stats.json"));
  // 업데이트 설치·종료 때 앱은 비동기 저장을 기다려 주지 않는다. 그 자리에서 끝까지 쓴다.
  app.on("before-quit", () => {
    try { stats.flushSync(); } catch { /* 다음 저장 때 다시 쓴다 */ }
  });
  ipcMain.handle(IPC.notesWrite, async (_e, path: string, content: string, options?: { countWriting?: boolean }) => {
    const root = requireRoot();
    const before = await readNote(root, path).catch(() => null);
    await writeNote(root, path, content);
    // 쓴 양을 못 세도 저장은 성공이다.
    try {
      const today = await stats.record(root, path, before, content, options?.countWriting !== false);
      for (const win of BrowserWindow.getAllWindows()) win.webContents.send(IPC.writingStatsChanged, today);
    } catch {
      // 무시
    }
  });
  ipcMain.handle(IPC.writingStatsGet, () => stats.get(requireRoot()));
  ipcMain.handle(IPC.manuscriptsGet, () => readManuscripts(requireRoot()));
  ipcMain.handle(IPC.manuscriptsSet, (_e, folder: string, config: ManuscriptConfig | null) => setManuscript(requireRoot(), String(folder ?? ""), config));
  ipcMain.handle(IPC.notesCreate, (_e, folder: string, title?: string) => createNote(requireRoot(), folder, title));
  ipcMain.handle(IPC.notesRename, async (_e, path: string, newName: string) => {
    const result = await indexer.renameWithLinks(requireRoot(), path, newName);
    await remapManuscriptFile(requireRoot(), (p) => (p === path ? result.meta.path : p));
    return result;
  });
  ipcMain.handle(IPC.exportNote, (event, request: ExportRequest) =>
    exportNote(requireRoot(), BrowserWindow.fromWebContents(event.sender), {
      name: String(request?.name ?? ""),
      format: request?.format,
      content: String(request?.content ?? ""),
      // 값이 이상해도 exportNote에서 쓸 수 있는 범위로 고친다.
      layout: normalizePageOptions(request?.layout),
    }),
  );
  ipcMain.handle(IPC.exportCopy, (_e, html: string, text: string) => copyNote(requireRoot(), String(html ?? ""), String(text ?? "")));
  ipcMain.handle(IPC.exportCapture, async (event, rect: unknown) => {
    const r = rect as { x?: unknown; y?: unknown; width?: unknown; height?: unknown } | null;
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
    const area = { x: n(r?.x), y: n(r?.y), width: n(r?.width), height: n(r?.height) };
    if (area.width === 0 || area.height === 0) throw new Error("찍을 자리가 비어 있어요.");
    return (await event.sender.capturePage(area)).toDataURL();
  });
  ipcMain.handle(IPC.exportSaveImage, async (event, dataUrl: unknown, name: unknown) => {
    const image = nativeImage.createFromDataURL(String(dataUrl ?? ""));
    if (image.isEmpty()) throw new Error("저장할 그림이 비어 있어요.");
    const safe = String(name ?? "").replace(/[\\/:*?"<>|\n]/g, " ").trim() || "스크린샷.png";
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = { title: "스크린샷 저장", defaultPath: join(app.getPath("downloads"), safe.endsWith(".png") ? safe : `${safe}.png`), filters: [{ name: "PNG 그림", extensions: ["png"] }] };
    const picked = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (picked.canceled || !picked.filePath) return { path: null };
    await writeFile(picked.filePath, image.toPNG());
    await clipboard.write([new ClipboardItem({ "image/png": new Blob([new Uint8Array(image.toPNG())], { type: "image/png" }) })]);
    return { path: picked.filePath };
  });
  ipcMain.handle(IPC.exportReveal, (_e, path: string) => shell.showItemInFolder(String(path)));
  ipcMain.handle(IPC.indexGet, () => indexer.build(requireRoot()));
  ipcMain.handle(IPC.attachmentsList, () => listAttachments(requireRoot()));
  ipcMain.handle(IPC.attachmentsPick, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = {
      title: "첨부할 파일 선택",
      properties: ["openFile", "multiSelections"] as Array<"openFile" | "multiSelections">,
      filters: [{ name: "이미지, 영상, 오디오, PDF", extensions: ATTACHMENT_EXTENSIONS }],
    };
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    if (picked.canceled) return { imported: [], skipped: [] };
    return importFiles(requireRoot(), picked.filePaths);
  });
  ipcMain.handle(IPC.attachmentsSave, (_e, name: string, data: Uint8Array) => saveAttachment(requireRoot(), String(name), data));
  ipcMain.handle(IPC.attachmentsCrop, (_e, path: unknown, rect: unknown) => {
    const r = (rect ?? {}) as Partial<CropRect>;
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    return cropAttachment(requireRoot(), String(path ?? ""), { x: num(r.x), y: num(r.y), width: num(r.width), height: num(r.height) });
  });
  ipcMain.handle(IPC.attachmentsExportZip, async (event, name: unknown, paths: unknown) => {
    const list = Array.isArray(paths) ? paths.filter((p): p is string => typeof p === "string") : [];
    const { data, count } = await zipAttachments(requireRoot(), list);
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = { title: "첨부 파일 zip 저장", defaultPath: `${fileStem(`${String(name ?? "") || "첨부"} attachments`)}.zip`, filters: [{ name: "ZIP (.zip)", extensions: ["zip"] }] };
    const picked = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (picked.canceled || !picked.filePath) return { path: null, count };
    await writeFile(picked.filePath, data);
    return { path: picked.filePath, count };
  });
  ipcMain.handle(IPC.attachmentsReveal, (_e, path: string) => {
    shell.showItemInFolder(resolveInside(requireRoot(), String(path)));
  });
  ipcMain.handle(IPC.attachmentsCopyImage, async (_e, path: unknown) => {
    // 작업 폴더 밖이나 숨김 폴더의 파일은 거부한다 (그림 주소와 같은 규칙).
    const abs = resolveAssetFile(requireRoot(), String(path ?? ""));
    const image = nativeImage.createFromPath(abs);
    if (image.isEmpty()) throw new Error("이 그림 형식은 복사할 수 없어요.");
    await clipboard.write([new ClipboardItem({ "image/png": new Blob([new Uint8Array(image.toPNG())], { type: "image/png" }) })]);
  });
  ipcMain.handle(IPC.templatesList, () => listTemplates(requireRoot()));
  ipcMain.handle(IPC.templatesSave, (_e, template: Template) => saveTemplate(requireRoot(), template));
  ipcMain.handle(IPC.templatesRemove, (_e, id: string) => removeTemplate(requireRoot(), String(id)));
  ipcMain.handle(IPC.extractFromUrl, (_e, url: string) => extractFromUrl(String(url ?? "")));
  ipcMain.handle(IPC.tagsSuggest, async (_e, path: string, text: string) => {
    const root = requireRoot();
    const [docs, index] = await Promise.all([searcher.docs(root), indexer.build(root)]);
    return suggestTags({ path: String(path), text: String(text ?? "") }, docs, index);
  });
  ipcMain.handle(IPC.styleDictionaryGet, () => readStyleDictionary(requireRoot()));
  ipcMain.handle(IPC.styleDictionarySet, (_e, content: string) => writeStyleDictionary(requireRoot(), String(content ?? "")));
  ipcMain.handle(IPC.spellCheck, (_e, text: string) => onlineSpeller.check(String(text ?? "")));
  ipcMain.handle(IPC.searchQuery, (_e, query: string) => searcher.search(requireRoot(), String(query ?? "")));

  // 폴더 선택 창으로 고른 프로젝트만 AI가 읽게 한다.
  const pickedProjects = new Set<string>();
  ipcMain.handle(IPC.sourcesYoutube, (_e, url: string) => fetchYoutube(String(url ?? "")));
  ipcMain.handle(IPC.sourcesPickProject, async (event): Promise<ProjectSource | null> => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = { title: "초안에 참고할 프로젝트 폴더 선택", properties: ["openDirectory"] as Array<"openDirectory"> };
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    const path = picked.filePaths[0];
    if (picked.canceled || !path) return null;
    const scan = await scanProject(path);
    pickedProjects.add(path);
    return { kind: "project", path, name: scan.name, fileCount: scan.fileCount };
  });

  registerAiIpc(requireRoot, (path) => pickedProjects.has(path));
  gitIpc.register();
  ipcMain.handle(IPC.notesRemove, (_e, path: string) => shell.trashItem(resolveInside(requireRoot(), path)));
  ipcMain.handle(IPC.notesFolders, () => listFolders(requireRoot()));
  ipcMain.handle(IPC.notesCreateFolder, (_e, parent: string, name?: string) => createFolder(requireRoot(), String(parent ?? ""), name === undefined ? undefined : String(name)));
  ipcMain.handle(IPC.notesRenameFolder, async (_e, path: string, newName: string) => {
    const from = String(path);
    const next = await renameFolder(requireRoot(), from, String(newName));
    await remapManuscriptFile(requireRoot(), (p) => (p === from || p.startsWith(`${from}/`) ? next + p.slice(from.length) : p));
    return next;
  });
  ipcMain.handle(IPC.notesMoveFolder, async (_e, path: string, folder: string) => {
    const from = String(path);
    const next = await moveFolder(requireRoot(), from, String(folder ?? ""));
    await remapManuscriptFile(requireRoot(), (p) => (p === from || p.startsWith(`${from}/`) ? next + p.slice(from.length) : p));
    return next;
  });
  ipcMain.handle(IPC.notesRemoveFolder, (_e, path: string) => {
    if (!path) throw new Error("작업 폴더 자체는 지울 수 없어요.");
    return shell.trashItem(resolveInside(requireRoot(), String(path)));
  });
  ipcMain.handle(IPC.notesMove, async (_e, path: string, folder: string) => {
    const meta = await moveNote(requireRoot(), String(path), String(folder ?? ""));
    await remapManuscriptFile(requireRoot(), (p) => (p === path ? meta.path : p));
    return meta;
  });
  ipcMain.handle(IPC.notesDuplicate, (_e, path: string) => duplicateNote(requireRoot(), String(path)));
  // Electron의 기본 메뉴에는 Ctrl/Cmd+Shift+V가 없어서(브라우저와 달리) 키가 사라지므로, 렌더러가 대신 요청한다.
  ipcMain.handle(IPC.appPasteAsPlainText, (event) => event.sender.pasteAndMatchStyle());
  ipcMain.handle(IPC.appSetTheme, (_event, theme: unknown) => {
    if (theme === "system" || theme === "light" || theme === "dark") nativeTheme.themeSource = theme;
  });
  ipcMain.handle(IPC.notesReveal, (_e, path: string) => {
    shell.showItemInFolder(resolveInside(requireRoot(), String(path)));
  });
}
