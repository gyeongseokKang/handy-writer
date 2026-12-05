import { app } from "electron";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

interface Config {
  workspaceRoot: string | null;
  /** 예전 기본 템플릿·퇴고 기준을 작업 폴더 파일로 옮겼는지. 처음부터 새로 쓰는 사람은 옮길 것이 없어 true로 시작한다. */
  legacyDefaultsSeeded?: boolean;
}

const configPath = () => join(app.getPath("userData"), "config.json");

async function readConfig(): Promise<Config | null> {
  try {
    return JSON.parse(await readFile(configPath(), "utf8")) as Config;
  } catch {
    return null;
  }
}

async function writeConfig(config: Config) {
  await mkdir(app.getPath("userData"), { recursive: true });
  await writeFile(configPath(), JSON.stringify(config, null, 2), "utf8");
}

export async function loadWorkspaceRoot(): Promise<string | null> {
  return (await readConfig())?.workspaceRoot ?? null;
}

export async function saveWorkspaceRoot(workspaceRoot: string | null) {
  const current = await readConfig();
  await writeConfig({ workspaceRoot, legacyDefaultsSeeded: current ? current.legacyDefaultsSeeded : true });
}

/** 업데이트 전부터 쓰던 설치에서 한 번만 `true`를 돌려준다. */
export async function takeLegacyDefaultsSeed(): Promise<boolean> {
  const config = await readConfig();
  if (!config?.workspaceRoot || config.legacyDefaultsSeeded !== undefined) return false;
  await writeConfig({ ...config, legacyDefaultsSeeded: true });
  return true;
}
