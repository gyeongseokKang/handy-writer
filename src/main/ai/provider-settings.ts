import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import {
  AI_PROVIDERS,
  DEFAULT_ANTHROPIC_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  type AiProvider,
  type AiSettings,
  type AiSettingsInput,
} from "../../shared/ai";

/** 키를 암호화·복호화하는 수단. 실제로는 Electron의 `safeStorage`이고, 테스트에서는 가짜를 넣는다. */
export interface KeyCipher {
  isAvailable: () => boolean;
  encrypt: (plain: string) => Buffer;
  decrypt: (data: Buffer) => string;
}

type KeyName = "anthropic" | "openai";

interface Stored {
  provider: AiProvider;
  anthropicModel: string;
  openaiBaseUrl: string;
  openaiModel: string;
  /** 키마다 암호화한 값(base64). 평문은 파일에 남기지 않는다. */
  keys: Partial<Record<KeyName, string>>;
}

const DEFAULTS: Stored = {
  provider: "claude-cli",
  anthropicModel: DEFAULT_ANTHROPIC_MODEL,
  openaiBaseUrl: DEFAULT_OPENAI_BASE_URL,
  openaiModel: "",
  keys: {},
};

/** 환경 변수에 키가 있으면 저장된 키가 없을 때 쓴다 (개발·서버 환경용). */
const ENV_KEYS: Record<KeyName, string> = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY" };

const text = (value: unknown, fallback: string) => (typeof value === "string" && value.trim() ? value.trim() : fallback);

export class AiSettingsStore {
  constructor(
    private readonly dir: string,
    private readonly cipher: KeyCipher,
  ) {}

  private get file() {
    return join(this.dir, "ai-settings.json");
  }

  private async read(): Promise<Stored> {
    try {
      const raw = JSON.parse(await readFile(this.file, "utf8")) as Partial<Stored>;
      return {
        provider: AI_PROVIDERS.includes(raw.provider as AiProvider) ? (raw.provider as AiProvider) : DEFAULTS.provider,
        anthropicModel: text(raw.anthropicModel, DEFAULTS.anthropicModel),
        openaiBaseUrl: text(raw.openaiBaseUrl, DEFAULTS.openaiBaseUrl),
        openaiModel: typeof raw.openaiModel === "string" ? raw.openaiModel.trim() : "",
        keys: raw.keys && typeof raw.keys === "object" ? raw.keys : {},
      };
    } catch {
      return { ...DEFAULTS, keys: {} };
    }
  }

  private async write(stored: Stored) {
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(this.file, JSON.stringify(stored, null, 2), { encoding: "utf8", mode: 0o600 });
  }

  async get(): Promise<AiSettings> {
    const s = await this.read();
    return {
      provider: s.provider,
      anthropicModel: s.anthropicModel,
      openaiBaseUrl: s.openaiBaseUrl,
      openaiModel: s.openaiModel,
      hasAnthropicKey: Boolean(s.keys.anthropic) || Boolean(process.env[ENV_KEYS.anthropic]),
      hasOpenaiKey: Boolean(s.keys.openai) || Boolean(process.env[ENV_KEYS.openai]),
      canStoreKeys: this.cipher.isAvailable(),
    };
  }

  /** 저장된 키(없으면 환경 변수)를 읽는다. 메인 프로세스 밖으로는 내보내지 않는다. */
  async key(name: KeyName): Promise<string> {
    const stored = (await this.read()).keys[name];
    if (stored && this.cipher.isAvailable()) {
      try {
        return this.cipher.decrypt(Buffer.from(stored, "base64"));
      } catch {
        // 복호화하지 못하면 (다른 컴퓨터에서 옮겨 온 파일 등) 없는 것으로 본다.
      }
    }
    return process.env[ENV_KEYS[name]] ?? "";
  }

  async set(input: AiSettingsInput): Promise<AiSettings> {
    const current = await this.read();
    const next: Stored = {
      provider: AI_PROVIDERS.includes(input.provider) ? input.provider : current.provider,
      anthropicModel: text(input.anthropicModel, DEFAULTS.anthropicModel),
      openaiBaseUrl: text(input.openaiBaseUrl, DEFAULTS.openaiBaseUrl).replace(/\/+$/, ""),
      openaiModel: typeof input.openaiModel === "string" ? input.openaiModel.trim() : "",
      keys: { ...current.keys },
    };
    for (const [name, value] of [["anthropic", input.anthropicKey], ["openai", input.openaiKey]] as const) {
      if (value === undefined) continue;
      const key = value.trim();
      if (!key) delete next.keys[name];
      else if (!this.cipher.isAvailable()) throw new Error("이 컴퓨터에서는 키를 안전하게 저장할 수 없어요. 환경 변수(ANTHROPIC_API_KEY, OPENAI_API_KEY)로 설정해 주세요.");
      else next.keys[name] = this.cipher.encrypt(key).toString("base64");
    }
    await this.write(next);
    return this.get();
  }
}
