import { ChevronRight, Plug } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";

import { AI_PROVIDERS, DEFAULT_ANTHROPIC_MODEL, DEFAULT_OPENAI_BASE_URL, type AiProvider, type AiSettings } from "@shared/ai";

import { api } from "@/shared/api/handy-api";
import { useT } from "@/shared/i18n/locale-store";
import { Button } from "@/shared/ui/button";

import { useAiStore } from "../model/use-ai-store";

const fieldClass =
  "w-full rounded-md border bg-background px-2 py-1.5 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

const PROVIDER_LABEL: Record<AiProvider, string> = {
  "claude-cli": "Claude Code (내 컴퓨터)",
  anthropic: "Anthropic API 키",
  openai: "OpenAI 호환 (Ollama 등)",
};

const PROVIDER_HINT: Record<AiProvider, string> = {
  "claude-cli": "컴퓨터에 설치한 Claude Code CLI를 써요. 구독 로그인으로 쓰고, 웹 검색과 프로젝트 폴더 읽기도 돼요.",
  anthropic: "Anthropic API 키로 바로 호출해요. 사용한 만큼 과금돼요. 웹 검색과 프로젝트 폴더 읽기는 쓸 수 없어요.",
  openai: "Ollama, LM Studio, OpenAI처럼 OpenAI 호환 주소를 써요. 로컬 모델이면 글이 컴퓨터 밖으로 나가지 않아요. 웹 검색과 프로젝트 폴더 읽기는 쓸 수 없어요.",
};

/**
 * AI를 어디에 연결할지 고르는 칸: Claude Code CLI, Anthropic API 키, OpenAI 호환 주소.
 * AI 패널에서는 접고 펴는 칸이고, 설정창에서는(`inline`) 늘 펼친 채로 보여 준다.
 */
export function AiConnection({ inline = false }: { inline?: boolean } = {}) {
  const t = useT();
  // 설정창과 AI 패널에 함께 떠 있을 수 있으니 라디오 묶음 이름이 겹치지 않게 한다.
  const radioName = useId();
  const status = useAiStore((s) => s.status);
  const refreshStatus = useAiStore((s) => s.refreshStatus);
  const [saved, setSaved] = useState<AiSettings | null>(null);
  const [provider, setProvider] = useState<AiProvider>("claude-cli");
  const [anthropicModel, setAnthropicModel] = useState(DEFAULT_ANTHROPIC_MODEL);
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState(DEFAULT_OPENAI_BASE_URL);
  const [openaiModel, setOpenaiModel] = useState("");
  const [anthropicKey, setAnthropicKey] = useState("");
  const [openaiKey, setOpenaiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const adopt = (settings: AiSettings) => {
    setSaved(settings);
    setProvider(settings.provider);
    setAnthropicModel(settings.anthropicModel);
    setOpenaiBaseUrl(settings.openaiBaseUrl);
    setOpenaiModel(settings.openaiModel);
    setAnthropicKey("");
    setOpenaiKey("");
  };

  useEffect(() => {
    void api.ai.getSettings().then(adopt).catch(() => {});
  }, []);
  // 설정이 필요하다는 알림이 뜨면 이 칸을 펼쳐 준다. 그 뒤로는 사용자가 접고 펴는 대로 둔다.
  const setupNeeded = status?.problem === "setup";
  useEffect(() => {
    if (setupNeeded) setExpanded(true);
  }, [setupNeeded]);

  if (!saved) return null;

  const dirty =
    provider !== saved.provider ||
    anthropicModel !== saved.anthropicModel ||
    openaiBaseUrl !== saved.openaiBaseUrl ||
    openaiModel !== saved.openaiModel ||
    anthropicKey !== "" ||
    openaiKey !== "";

  const save = async (extra: { anthropicKey?: string; openaiKey?: string } = {}) => {
    setSaving(true);
    try {
      adopt(
        await api.ai.setSettings({
          provider,
          anthropicModel,
          openaiBaseUrl,
          openaiModel,
          ...(anthropicKey ? { anthropicKey } : {}),
          ...(openaiKey ? { openaiKey } : {}),
          ...extra,
        }),
      );
      await refreshStatus();
      toast.success(t("AI 연결을 저장했어요."));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const summary = provider === saved.provider ? t(PROVIDER_LABEL[saved.provider]) : `${t(PROVIDER_LABEL[saved.provider])} → ${t(PROVIDER_LABEL[provider])}`;

  const body = (
    <div className={inline ? "space-y-3" : "mt-2 space-y-3"}>
      <div role="radiogroup" aria-label={t("AI 연결 방식")} className="space-y-1.5">
        {AI_PROVIDERS.map((id) => (
          <label key={id} className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="radio" name={radioName} checked={provider === id} onChange={() => setProvider(id)} />
            {t(PROVIDER_LABEL[id])}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t(PROVIDER_HINT[provider])}</p>

      {provider === "anthropic" && (
        <div className="space-y-2">
          <KeyField label={t("Anthropic API 키")} value={anthropicKey} onChange={setAnthropicKey} stored={saved.hasAnthropicKey} canStore={saved.canStoreKeys} onClear={() => void save({ anthropicKey: "" })} placeholder="sk-ant-…" />
          <label className="block space-y-1 text-xs text-muted-foreground">
            {t("모델")}
            <input value={anthropicModel} onChange={(event) => setAnthropicModel(event.target.value)} aria-label={t("Anthropic 모델")} className={fieldClass} />
          </label>
        </div>
      )}

      {provider === "openai" && (
        <div className="space-y-2">
          <label className="block space-y-1 text-xs text-muted-foreground">
            {t("서버 주소")}
            <input value={openaiBaseUrl} onChange={(event) => setOpenaiBaseUrl(event.target.value)} aria-label={t("서버 주소")} placeholder={DEFAULT_OPENAI_BASE_URL} className={fieldClass} />
          </label>
          <label className="block space-y-1 text-xs text-muted-foreground">
            {t("모델")}
            <input value={openaiModel} onChange={(event) => setOpenaiModel(event.target.value)} aria-label={t("OpenAI 호환 모델")} placeholder="llama3.1" className={fieldClass} />
          </label>
          <KeyField label={t("API 키 (로컬 모델은 비워 두세요)")} value={openaiKey} onChange={setOpenaiKey} stored={saved.hasOpenaiKey} canStore={saved.canStoreKeys} onClear={() => void save({ openaiKey: "" })} placeholder="sk-…" />
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{provider === "claude-cli" ? t("키는 필요 없어요.") : t("키는 이 컴퓨터에서 암호화해 저장하고, 작업 폴더에는 남기지 않아요.")}</p>
        <span className="flex shrink-0 items-center gap-2">
          {inline && dirty && <span className="text-[10px] text-amber-600">● {t("저장 안 함")}</span>}
          <Button size="sm" disabled={!dirty || saving} onClick={() => void save()}>{t("저장")}</Button>
        </span>
      </div>
    </div>
  );

  if (inline) return body;

  return (
    <details className="group px-4 py-3" open={expanded} onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-muted-foreground select-none [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 shrink-0 transition-transform group-open:rotate-90" />
        <Plug className="size-3.5" /> {t("AI 연결")}
        <span className="ml-auto min-w-0 truncate text-[10px] font-normal">{summary}</span>
        {dirty && <span className="shrink-0 text-[10px] font-normal text-amber-600">● {t("저장 안 함")}</span>}
      </summary>

      {body}
    </details>
  );
}

function KeyField({ label, value, onChange, stored, canStore, onClear, placeholder }: {
  label: string; value: string; onChange: (value: string) => void; stored: boolean; canStore: boolean; onClear: () => void; placeholder: string;
}) {
  const t = useT();
  return (
    <div className="space-y-1">
      <label className="block space-y-1 text-xs text-muted-foreground">
        {label}
        <input
          type="password"
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={label}
          placeholder={stored ? t("저장된 키가 있어요 (바꾸려면 새로 입력)") : placeholder}
          disabled={!canStore}
          className={fieldClass}
        />
      </label>
      {!canStore && <p className="text-xs text-destructive">{t("이 컴퓨터에서는 키를 안전하게 저장할 수 없어요. 환경 변수(ANTHROPIC_API_KEY, OPENAI_API_KEY)로 설정해 주세요.")}</p>}
      {stored && (
        <button type="button" onClick={onClear} className="text-xs text-muted-foreground underline">
          {t("저장된 키 지우기")}
        </button>
      )}
    </div>
  );
}
