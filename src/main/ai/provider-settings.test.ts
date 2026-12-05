import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AiSettingsStore, type KeyCipher } from "./provider-settings";

const cipher = (available = true): KeyCipher => ({
  isAvailable: () => available,
  encrypt: (plain) => Buffer.from(`enc:${plain}`),
  decrypt: (data) => data.toString().replace(/^enc:/, ""),
});

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "handy-writer-ai-"));
  delete process.env["ANTHROPIC_API_KEY"];
  delete process.env["OPENAI_API_KEY"];
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const input = { provider: "anthropic" as const, anthropicModel: "m", openaiBaseUrl: "http://localhost:1234/v1/", openaiModel: " llama ", anthropicKey: "sk-secret" };

describe("AiSettingsStore", () => {
  it("처음에는 Claude Code CLI를 쓰고 키는 없다", async () => {
    const s = await new AiSettingsStore(dir, cipher()).get();
    expect(s).toMatchObject({ provider: "claude-cli", hasAnthropicKey: false, hasOpenaiKey: false, canStoreKeys: true });
  });

  it("설정을 저장하고, 키는 파일에 평문으로 남기지 않는다", async () => {
    const store = new AiSettingsStore(dir, cipher());
    const saved = await store.set(input);
    expect(saved).toMatchObject({ provider: "anthropic", anthropicModel: "m", openaiBaseUrl: "http://localhost:1234/v1", openaiModel: "llama", hasAnthropicKey: true });
    expect(await readFile(join(dir, "ai-settings.json"), "utf8")).not.toContain("sk-secret");
    expect(await store.key("anthropic")).toBe("sk-secret");
  });

  it("키를 비워 보내면 지우고, 보내지 않으면 그대로 둔다", async () => {
    const store = new AiSettingsStore(dir, cipher());
    await store.set(input);
    await store.set({ ...input, anthropicKey: undefined, anthropicModel: "다른 모델" });
    expect((await store.get()).hasAnthropicKey).toBe(true);
    await store.set({ ...input, anthropicKey: "" });
    expect((await store.get()).hasAnthropicKey).toBe(false);
  });

  it("암호화할 수 없는 컴퓨터에서는 키 저장을 거부하고 환경 변수를 쓰라고 알린다", async () => {
    const store = new AiSettingsStore(dir, cipher(false));
    await expect(store.set(input)).rejects.toThrow("환경 변수");
    process.env["ANTHROPIC_API_KEY"] = "from-env";
    expect(await store.key("anthropic")).toBe("from-env");
    expect((await store.get()).hasAnthropicKey).toBe(true);
  });

  it("알 수 없는 연결 값은 기존 값을 유지한다", async () => {
    const store = new AiSettingsStore(dir, cipher());
    await store.set({ ...input, anthropicKey: undefined });
    await store.set({ ...input, anthropicKey: undefined, provider: "evil" as never });
    expect((await store.get()).provider).toBe("anthropic");
  });
});
