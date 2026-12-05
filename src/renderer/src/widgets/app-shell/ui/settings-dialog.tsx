import { LOCALES, isLocale } from "@shared/i18n/locales";
import { FolderOpen, Settings, X } from "lucide-react";
import type { ReactNode } from "react";

import { useSpellStore } from "@/entities/note/model/use-spell-store";
import { DEFAULT_EDITOR_WIDTH, MAX_EDITOR_WIDTH, MIN_EDITOR_WIDTH, useUiStore } from "@/entities/note/model/use-ui-store";
import { useWorkspaceStore } from "@/entities/note/model/use-workspace-store";
import { api } from "@/shared/api/handy-api";
import { useKoreanTools, useLocaleStore, useT } from "@/shared/i18n/locale-store";
import { shortcutLabel } from "@/shared/lib/shortcut";
import { Button } from "@/shared/ui/button";
import { playEffect, useSoundSettings } from "@/shared/lib/sound-settings";
import { copySound } from "@/shared/lib/sounds/copy";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2 border-t pt-3 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-semibold text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Check({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (checked: boolean) => void; hint?: string }) {
  return (
    <label className="flex items-start gap-2">
      <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}

/** 여기저기 흩어진 설정을 한곳에 모은 창 (Cmd/Ctrl+,). 자세한 설정은 각 화면으로 이어 준다. */
export function SettingsDialog() {
  const ui = useUiStore();
  const sound = useSoundSettings();
  const close = () => ui.setSettingsOpen(false);
  const go = (run: () => void) => () => {
    close();
    run();
  };
  const root = useWorkspaceStore((s) => s.root);
  const activePath = useWorkspaceStore((s) => s.activePath);
  const spell = useSpellStore();
  const t = useT();
  const koreanTools = useKoreanTools();
  const locale = useLocaleStore((s) => s.locale);
  const setLocale = useLocaleStore((s) => s.setLocale);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 px-4 py-[6vh]" onMouseDown={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("설정")}
        tabIndex={-1}
        ref={(el) => el?.focus()}
        className="w-full max-w-lg space-y-4 rounded-xl border bg-card px-6 py-5 text-sm shadow-2xl outline-none"
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.key === "Escape" && close()}
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-base font-semibold">
            <Settings className="size-4" /> {t("설정")}
          </h2>
          <button type="button" aria-label={t("닫기")} onClick={close} className="rounded p-1 text-muted-foreground hover:bg-accent">
            <X className="size-4" />
          </button>
        </div>

        <Section title={t("언어")}>
          <label className="flex items-center gap-2">
            <select
              aria-label={t("언어")}
              value={locale}
              onChange={(e) => isLocale(e.target.value) && setLocale(e.target.value)}
              className="rounded-md border bg-background px-2 py-1"
            >
              {LOCALES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-muted-foreground">{t("화면에 보이는 글자의 언어예요. 글 내용은 바뀌지 않아요.")}</p>
        </Section>

        <Section title={t("작업 폴더")}>
          <div className="flex items-center gap-2">
            <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate font-mono text-xs" title={root ?? ""}>
              {root}
            </span>
            <Button size="sm" variant="outline" className="h-7" onClick={go(() => void useWorkspaceStore.getState().chooseFolder())}>
              {t("바꾸기")}
            </Button>
          </div>
        </Section>

        <Section title={t("편집")}>
          <label className="flex items-center gap-2">
            <span>{t("글 너비")}</span>
            <input
              aria-label={t("글 너비")}
              type="number"
              min={MIN_EDITOR_WIDTH}
              max={MAX_EDITOR_WIDTH}
              step={32}
              value={ui.editorWidth}
              onChange={(e) => ui.setEditorWidth(Number(e.target.value) || DEFAULT_EDITOR_WIDTH)}
              className="w-24 rounded-md border bg-background px-2 py-1 tabular-nums"
            />
            <span className="text-muted-foreground">px</span>
            <button type="button" onClick={() => ui.setEditorWidth(DEFAULT_EDITOR_WIDTH)} className="text-xs text-primary underline-offset-2 hover:underline">
              {t("기본으로")}
            </button>
          </label>
          <Check label={t("목차 띄우기")} checked={ui.outlineOpen} onChange={() => ui.toggleOutline()} />
          <Check label={t("목차를 펼친 채로 고정")} checked={ui.outlinePinned} onChange={ui.setOutlinePinned} hint={t("마우스를 올리지 않아도 전체 목차가 보여요. 목차 위의 핀 버튼으로도 바꿔요.")} />
          <Check label={t("글을 누르면 새 탭으로 열기")} checked={ui.tabPerClick} onChange={ui.setTabPerClick} hint={t("끄면 지금 탭을 바꿔서 열어요. 어느 쪽이든 Cmd/Ctrl+클릭은 반대로 열어요.")} />
          <Check label={t("오른쪽 패널 보이기")} checked={ui.rightPanelOpen} onChange={() => ui.toggleRightPanel()} hint={t("창이 좁아지면 저절로 접었다가, 넓어지면 다시 펼쳐요.")} />
        </Section>

        <Section title={t("소리")}>
          <Check label={t("효과음")} checked={sound.effects} onChange={sound.setEffects} hint={t("복사, 글 삭제, AI 작업이 끝났을 때 짧은 소리가 나요.")} />
          <Check label={t("타자 소리")} checked={sound.typing} onChange={sound.setTyping} hint={t("글자를 칠 때마다 작은 키보드 소리가 나요. 한글을 칠 때도 나요.")} />
          <label className="flex items-center gap-2">
            <span>{t("소리 크기")}</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={sound.volume}
              disabled={!sound.effects && !sound.typing}
              aria-label={t("소리 크기")}
              onChange={(e) => sound.setVolume(Number(e.target.value))}
              onPointerUp={() => playEffect(copySound)}
              className="w-32"
            />
          </label>
        </Section>

        <Section title={t("집중 모드")}>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="h-7" onClick={go(() => ui.setFocusMode(true))} disabled={!activePath}>
              {t("집중 모드 켜기 ({shortcut})", { shortcut: shortcutLabel("Mod+Shift+D") })}
            </Button>
            <span className="text-xs text-muted-foreground">{t("Esc로 나가요.")}</span>
          </div>
          <Check label={t("지금 쓰는 문단만 진하게")} checked={ui.focusDim} onChange={ui.setFocusDim} hint={t("나머지 문단은 옅게 보여요. 글 내용은 그대로예요.")} />
          <Check label={t("타자기 스크롤")} checked={ui.typewriter} onChange={ui.setTypewriter} hint={t("쓰는 줄이 늘 화면 가운데쯤에 있게 글이 따라 올라가요.")} />
        </Section>

        {koreanTools && <Section title={t("맞춤법·문장 다듬기")}>
          <Check label={t("맞춤법 표시")} checked={spell.enabled} onChange={spell.setEnabled} />
          <Check label={t("온라인 맞춤법 검사 (다음·네이버)")} checked={spell.online} onChange={spell.setOnline} hint={t("켜면 문단 내용이 다음·네이버 서버로 전송돼요.")} />
          <Check label={t("문장 다듬기 표시")} checked={spell.style} onChange={spell.setStyle} />
          <Button size="sm" variant="outline" className="h-7" onClick={go(() => ui.setStyleSettingsOpen(true))}>
            {t("다듬기 규칙·긴 문장 기준·내 표기 사전…")}
          </Button>
        </Section>}

        <Section title={t("AI·Git")}>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="h-7" onClick={go(() => ui.setRightTab("ai"))}>
              {t("나의 글쓰기 룰 (AI 패널)")}
            </Button>
            <Button size="sm" variant="outline" className="h-7" onClick={go(() => ui.toggleGit())}>
              {t("Git 자동 커밋·동기화 설정")}
            </Button>
          </div>
        </Section>

        <Section title={t("도움말·업데이트")}>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" className="h-7" onClick={go(() => ui.setHelpOpen(true))}>
              {t("도움말 (F1)")}
            </Button>
            <Button size="sm" variant="outline" className="h-7" onClick={go(() => ui.setShortcutsOpen(true))}>
              {t("단축키 ({shortcut})", { shortcut: shortcutLabel("Mod+/") })}
            </Button>
            <Button size="sm" variant="outline" className="h-7" onClick={go(() => ui.setOnboardingOpen(true))}>
              {t("시작 안내 다시 보기")}
            </Button>
            <Button size="sm" variant="ghost" className="h-7" onClick={() => void api.update.check()}>
              {t("업데이트 확인")}
            </Button>
            <span className="ml-auto text-xs text-muted-foreground">v{__APP_VERSION__}</span>
          </div>
        </Section>
      </div>
    </div>
  );
}
