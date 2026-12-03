import { Download, RefreshCw } from "lucide-react";

import { useUpdateStore } from "@/entities/update/model/use-update-store";
import { api } from "@/shared/api/handy-api";
import { useT } from "@/shared/i18n/locale-store";
import { UPDATE_LABEL } from "@shared/update";

function Version() {
  const t = useT();
  return <span aria-label={t("현재 버전")} className="ml-auto shrink-0 pl-2 tabular-nums">v{__APP_VERSION__}</span>;
}

/** 사이드바 맨 아래의 업데이트 줄. 현재 버전을 오른쪽에 함께 보여주고, 최신이면 버전 옆에 latest 뱃지를 단다. */
export function UpdateRow() {
  const t = useT();
  const state = useUpdateStore((s) => s.state);
  if (state.status === "unsupported") {
    return <div className="flex items-center border-t px-4 py-1.5 text-xs text-muted-foreground"><Version /></div>;
  }

  const busy = state.status === "checking" || state.status === "downloading";
  if (state.status === "ready") {
    return (
      <button
        type="button"
        onClick={() => void api.update.install()}
        className="flex items-center gap-2 border-t bg-primary/10 px-4 py-2 text-left text-xs font-medium text-foreground hover:bg-primary/20"
      >
        <Download className="size-3.5 shrink-0" />
        <span className="truncate">{t("{label} · 다시 시작해서 설치", { label: UPDATE_LABEL(state, t) })}</span>
        <Version />
      </button>
    );
  }
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void api.update.check()}
      title={t("새 버전 확인")}
      className="flex items-center gap-2 border-t px-4 py-2 text-left text-xs text-muted-foreground hover:bg-accent/70 disabled:opacity-70"
    >
      <RefreshCw className={busy ? "size-3.5 shrink-0 animate-spin" : "size-3.5 shrink-0"} />
      {state.status === "none" ? (
        // 최신이면 문구 대신 지금 버전과 latest 뱃지만 보여준다.
        <>
          <span aria-label={t("현재 버전")} className="tabular-nums">v{__APP_VERSION__}</span>
          <span
            title={UPDATE_LABEL(state, t)}
            aria-label={UPDATE_LABEL(state, t)}
            className="rounded-full bg-emerald-500/15 px-1.5 py-px text-[10px] leading-4 font-medium text-emerald-700 dark:text-emerald-400"
          >
            latest
          </span>
        </>
      ) : (
        <>
          <span className="truncate">{state.status === "idle" ? t("업데이트 확인") : UPDATE_LABEL(state, t)}</span>
          <Version />
        </>
      )}
    </button>
  );
}
