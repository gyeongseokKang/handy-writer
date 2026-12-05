import { app, ipcMain, safeStorage } from "electron";

import type { AiEvent, AiLoginEvent, AiLoginKind, AiRequest, AiSettingsInput, AiStatus, AiTask } from "../../shared/ai";
import { buildUserPrompt } from "../../shared/ai-prompt";
import { parseBrief, parseOutline } from "../../shared/draft";
import { parseSources, type ProjectSource } from "../../shared/draft-sources";
import { IPC } from "../../shared/types";
import { logEntry } from "../app-log";
import { projectSection, scanProject } from "../project-context";
import { claudeStatus, findClaude, loginClaude, runClaude } from "./claude-cli";
import { runAnthropicApi, runOpenAiCompatible } from "./http-providers";
import { AiSettingsStore } from "./provider-settings";
import { readRules, writeRules, readReviseRules, writeReviseRules } from "./rules";

const TASKS: AiTask[] = ["polish", "proofread", "revise", "continue", "custom", "template", "outline", "draft"];

/** 렌더러에서 온 값을 믿지 않고 모양을 확인한다. */
function parseRequest(value: unknown): AiRequest {
  const v = value as Partial<AiRequest> | null;
  const str = (x: unknown) => (typeof x === "string" ? x : "");
  if (!v || !TASKS.includes(v.task as AiTask)) throw new Error("알 수 없는 AI 작업이에요.");
  if (!str(v.runId)) throw new Error("runId가 없어요.");
  return {
    runId: str(v.runId),
    task: v.task as AiTask,
    rules: str(v.rules),
    noteName: str(v.noteName),
    text: str(v.text),
    before: str(v.before),
    ...(v.task === "continue" ? { after: str(v.after) } : {}),
    ...(v.task === "revise" ? { noteReviseRules: str(v.noteReviseRules).slice(0, 8000), partial: v.partial === true } : {}),
    instruction: str(v.instruction),
    templatePrompt: str(v.templatePrompt),
    // 웹 검색은 템플릿 작업에서만, 참고 글 기반 모드가 아닐 때만 켠다.
    web: v.task === "template" && v.web === true && v.groundedOnly !== true,
    groundedOnly: v.task === "template" && v.groundedOnly === true,
    references: Array.isArray(v.references)
      ? v.references.map((ref) => ({ name: str(ref?.name), content: str(ref?.content) }))
      : [],
    ...(v.task === "outline" || v.task === "draft" ? { brief: parseBrief(v.brief) } : {}),
    ...(v.task === "draft" ? { outline: parseOutline(v.outline) } : {}),
    ...(v.task === "outline" || v.task === "draft" ? { sources: parseSources(v.sources) } : {}),
  };
}

/**
 * @param isPickedProject 사용자가 폴더 선택 창으로 고른 프로젝트 폴더인지.
 *   렌더러가 보낸 아무 경로나 AI가 읽게 두지 않는다.
 */
export function registerAiIpc(requireRoot: () => string, isPickedProject: (path: string) => boolean) {
  const runs = new Map<string, AbortController>();
  // 테스트 전용: 키체인이 없는 CI에서 키 입력 화면을 확인할 수 있게, 암호화 없이 저장하는 가짜 수단을 쓴다.
  const insecureForTests = process.env["HANDY_WRITER_INSECURE_KEY_STORAGE"] === "1";
  const settings = new AiSettingsStore(
    app.getPath("userData"),
    insecureForTests
      ? { isAvailable: () => true, encrypt: (plain) => Buffer.from(plain), decrypt: (data) => data.toString() }
      : {
          isAvailable: () => safeStorage.isEncryptionAvailable(),
          encrypt: (plain) => safeStorage.encryptString(plain),
          decrypt: (data) => safeStorage.decryptString(data),
        },
  );

  /** 지금 고른 연결에서 AI를 쓸 수 있는지. CLI가 아닌 연결은 설정이 채워졌는지만 본다. */
  async function currentStatus(): Promise<AiStatus> {
    const s = await settings.get();
    if (s.provider === "claude-cli") return { ...(await claudeStatus()), provider: "claude-cli" };
    if (s.provider === "anthropic") {
      return s.hasAnthropicKey
        ? { provider: "anthropic", available: true, version: s.anthropicModel }
        : { provider: "anthropic", available: false, problem: "setup", reason: "Anthropic API 키를 입력해 주세요." };
    }
    if (!s.openaiModel) return { provider: "openai", available: false, problem: "setup", reason: "사용할 모델 이름을 입력해 주세요. (예: llama3.1, gpt-4o-mini)" };
    return { provider: "openai", available: true, version: s.openaiModel };
  }

  ipcMain.handle(IPC.rulesGet, () => readRules(requireRoot()));
  ipcMain.handle(IPC.rulesSet, (_e, content: string) => writeRules(requireRoot(), String(content)));
  ipcMain.handle(IPC.reviseRulesGet, () => readReviseRules(requireRoot()));
  ipcMain.handle(IPC.reviseRulesSet, (_e, content: string) => writeReviseRules(requireRoot(), String(content)));

  ipcMain.handle(IPC.aiStatus, () => currentStatus());
  ipcMain.handle(IPC.aiSettingsGet, () => settings.get());
  ipcMain.handle(IPC.aiSettingsSet, (_e, input: AiSettingsInput) => settings.set(input));

  ipcMain.handle(IPC.aiRun, async (event, raw: unknown) => {
    const request = parseRequest(raw);
    const root = requireRoot();
    const config = await settings.get();
    const viaCli = config.provider === "claude-cli";
    const exe = viaCli ? await findClaude() : null;
    if (viaCli && !exe) throw new Error((await claudeStatus()).reason ?? "claude를 찾지 못했어요.");
    if (!viaCli) {
      const status = await currentStatus();
      if (!status.available) throw new Error(status.reason ?? "AI 연결 설정을 확인해 주세요.");
      // 웹 검색과 프로젝트 폴더 읽기는 도구를 쓸 수 있는 Claude Code CLI에서만 된다.
      request.web = false;
    }

    const projects = viaCli ? (request.sources ?? []).filter((source): source is ProjectSource => source.kind === "project" && isPickedProject(source.path)) : [];
    const projectSections = await Promise.all(projects.map(async (project) => projectSection(project.path, await scanProject(project.path))));

    // 퇴고 룰은 렌더러가 보낸 값이 아니라 작업 폴더의 파일에서 읽는다.
    if (request.task === "revise") request.reviseRules = await readReviseRules(root);

    const runId = request.runId;
    const controller = new AbortController();
    runs.set(runId, controller);
    const send = (aiEvent: AiEvent) => {
      if (!event.sender.isDestroyed()) event.sender.send(IPC.aiEvent, aiEvent);
    };

    const prompt = buildUserPrompt(request, projectSections);
    const onDelta = (text: string) => send({ runId, type: "delta", text });
    const run =
      viaCli && exe
        ? runClaude({
            exe,
            cwd: root,
            prompt,
            readDirs: projects.map((project) => project.path),
            signal: controller.signal,
            web: request.web,
            // 긴 초안은 글을 쓰는 데만 몇 분이 걸린다.
            // 퇴고는 고친 글 전체와 고친 점을 함께 써서 긴 글이면 몇 분이 걸린다.
            long: request.task === "draft" || request.task === "revise",
            onDelta,
            onStatus: (text) => send({ runId, type: "status", text }),
            onReset: () => send({ runId, type: "reset" }),
          })
        : config.provider === "anthropic"
          ? runAnthropicApi({ baseUrl: process.env["HANDY_WRITER_ANTHROPIC_BASE_URL"] ?? "https://api.anthropic.com", apiKey: await settings.key("anthropic"), model: config.anthropicModel, prompt, signal: controller.signal, onDelta })
          : runOpenAiCompatible({ baseUrl: config.openaiBaseUrl, apiKey: await settings.key("openai"), model: config.openaiModel, prompt, signal: controller.signal, onDelta });

    run
      .then((text) => send({ runId, type: "done", text }))
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        // 사용자가 멈춘 것은 오류가 아니다.
        if (!controller.signal.aborted) logEntry({ level: "error", source: "AI", message });
        send({ runId, type: "error", message });
      })
      .finally(() => runs.delete(runId));

    return runId;
  });

  ipcMain.handle(IPC.aiCancel, (_e, runId: string) => {
    runs.get(runId)?.abort();
  });

  // 앱 안에서 로그인: `claude auth login`을 실행하고 진행(주소, 끝남, 오류)을 화면에 알린다. 한 번에 하나만 돈다.
  let login: AbortController | null = null;
  ipcMain.handle(IPC.aiLogin, async (event, kind: unknown) => {
    const loginKind: AiLoginKind = kind === "console" ? "console" : "claudeai";
    const exe = await findClaude();
    if (!exe) throw new Error((await claudeStatus()).reason ?? "claude를 찾지 못했어요.");
    login?.abort();
    const controller = new AbortController();
    login = controller;
    const send = (loginEvent: AiLoginEvent) => {
      if (!event.sender.isDestroyed()) event.sender.send(IPC.aiLoginEvent, loginEvent);
    };
    void loginClaude({ exe, kind: loginKind, signal: controller.signal, onUrl: (url) => send({ type: "url", url }) })
      .then(() => send({ type: "done" }))
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        if (!controller.signal.aborted) logEntry({ level: "error", source: "AI", message });
        // 새 로그인으로 바뀌며 멈춘 것은 알리지 않는다.
        if (login === controller || !controller.signal.aborted) send({ type: "error", message });
      })
      .finally(() => {
        if (login === controller) login = null;
      });
  });
  ipcMain.handle(IPC.aiLoginCancel, () => {
    login?.abort();
  });
}
