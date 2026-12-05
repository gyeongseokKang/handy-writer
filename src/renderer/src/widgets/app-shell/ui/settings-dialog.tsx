import { LOCALES, isLocale } from "@shared/i18n/locales";
import { CircleHelp, FolderOpen, GitBranch, Languages, Minus, Monitor, Moon, Palette, PenLine, Plus, RotateCcw, Settings, Sparkles, SpellCheck, Sun, Volume2, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useSpellStore } from "@/entities/note/model/use-spell-store";
import { DEFAULT_EDITOR_WIDTH, MAX_EDITOR_WIDTH, MIN_EDITOR_WIDTH, useUiStore } from "@/entities/note/model/use-ui-store";
import { useWorkspaceStore } from "@/entities/note/model/use-workspace-store";
import { AiConnection } from "@/features/ai/ui/ai-connection";
import { useAiStore } from "@/features/ai/model/use-ai-store";
import { api } from "@/shared/api/handy-api";
import { systemLocale, useKoreanTools, useLocaleStore, useT } from "@/shared/i18n/locale-store";
import {
  EDITOR_FONTS,
  MAX_EDITOR_FONT_SIZE,
  MAX_LINE_HEIGHT,
  MIN_EDITOR_FONT_SIZE,
  MIN_LINE_HEIGHT,
  UI_SCALES,
  useAppearance,
  type EditorFont,
  type Theme,
} from "@/shared/lib/appearance";
import { shortcutLabel } from "@/shared/lib/shortcut";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { playEffect, useSoundSettings } from "@/shared/lib/sound-settings";
import { copySound } from "@/shared/lib/sounds/copy";

/** 설정창 왼쪽 목차의 한 칸 */
interface NavItem {
  id: string;
  title: string;
  icon: ReactNode;
}

function Section({ id, title, icon, children }: { id: string; title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section id={`settings-${id}`} data-settings-section={id} aria-label={title} className="scroll-mt-4 space-y-4 border-t pt-5 first:border-t-0 first:pt-0">
      <h3 className="flex items-center gap-2 text-sm font-semibold [&_svg]:size-4 [&_svg]:text-muted-foreground">
        {icon} {title}
      </h3>
      {children}
    </section>
  );
}

/** 이름표 + 설명 + 오른쪽 조절기 한 줄 */
function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div>{label}</div>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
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

/** 몇 가지 중 하나를 고르는 버튼 줄 (라디오처럼 동작한다) */
function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string; icon?: ReactNode }[]; onChange: (value: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md bg-muted p-0.5">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={value === option.id}
          onClick={() => onChange(option.id)}
          className={cn(
            "flex items-center gap-1.5 rounded-[5px] px-2.5 py-1 text-xs text-muted-foreground [&_svg]:size-3.5",
            value === option.id && "bg-background font-medium text-foreground shadow-sm",
          )}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}

const selectClass = "rounded-md border bg-background px-2 py-1";

/** 여기저기 흩어진 설정을 한곳에 모은 창 (Cmd/Ctrl+,). 왼쪽 목차를 누르면 그 칸으로 간다. */
export function SettingsDialog() {
  const ui = useUiStore();
  const sound = useSoundSettings();
  const look = useAppearance();
  const close = () => ui.setSettingsOpen(false);
  const go = (run: () => void) => () => {
    close();
    run();
  };
  const root = useWorkspaceStore((s) => s.root);
  const activePath = useWorkspaceStore((s) => s.activePath);
  const spell = useSpellStore();
  const aiStatus = useAiStore((s) => s.status);
  const refreshAi = useAiStore((s) => s.refreshStatus);
  const t = useT();
  const koreanTools = useKoreanTools();
  const locale = useLocaleStore((s) => s.locale);
  const followSystem = useLocaleStore((s) => s.followSystem);
  const setLocale = useLocaleStore((s) => s.setLocale);
  const systemLabel = LOCALES.find((l) => l.id === systemLocale())?.label ?? "";

  const nav: NavItem[] = [
    { id: "general", title: t("일반"), icon: <Languages /> },
    { id: "appearance", title: t("화면"), icon: <Palette /> },
    { id: "editing", title: t("편집"), icon: <PenLine /> },
    { id: "sound", title: t("소리"), icon: <Volume2 /> },
    { id: "ai", title: t("AI 연결"), icon: <Sparkles /> },
    ...(koreanTools ? [{ id: "spelling", title: t("맞춤법·문장 다듬기"), icon: <SpellCheck /> }] : []),
    { id: "git", title: t("Git"), icon: <GitBranch /> },
    { id: "help", title: t("도움말·업데이트"), icon: <CircleHelp /> },
  ];

  const scroller = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(ui.settingsSection ?? "general");
  const jump = (id: string) => {
    setCurrent(id);
    scroller.current?.querySelector(`[data-settings-section="${id}"]`)?.scrollIntoView({ block: "start" });
  };
  // 다른 화면에서 "Git 설정"처럼 칸을 정해 열면 그 칸부터 보여 준다.
  useEffect(() => {
    if (ui.settingsSection) jump(ui.settingsSection);
    // 열 때 한 번만
  }, []);
  // AI 패널을 한 번도 열지 않았으면 연결 상태를 아직 모르니 여기서 확인한다.
  useEffect(() => {
    if (useAiStore.getState().status === null) void refreshAi();
  }, [refreshAi]);
  // 스크롤하면 지금 보이는 칸을 목차에 표시한다.
  const onScroll = () => {
    const box = scroller.current;
    if (!box) return;
    const sections = [...box.querySelectorAll<HTMLElement>("[data-settings-section]")];
    const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
    const top = box.getBoundingClientRect().top;
    const visible = atBottom ? sections.at(-1) : sections.filter((s) => s.getBoundingClientRect().top - top <= 48).at(-1);
    if (visible?.dataset.settingsSection) setCurrent(visible.dataset.settingsSection);
  };

  const themeOptions: { id: Theme; label: string; icon: ReactNode }[] = [
    { id: "system", label: t("시스템"), icon: <Monitor /> },
    { id: "light", label: t("밝게"), icon: <Sun /> },
    { id: "dark", label: t("어둡게"), icon: <Moon /> },
  ];
  const fontLabel: Record<EditorFont, string> = { sans: t("고딕"), serif: t("명조"), mono: t("고정폭") };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-[4vh]" onMouseDown={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("설정")}
        tabIndex={-1}
        ref={(el) => el?.focus({ preventScroll: true })}
        className="flex h-[min(720px,92vh)] w-full max-w-3xl overflow-hidden rounded-xl border bg-card text-sm shadow-2xl outline-none"
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.key === "Escape" && close()}
      >
        <nav aria-label={t("설정 분류")} className="flex w-48 shrink-0 flex-col gap-0.5 border-r bg-muted/40 p-3">
          <h2 className="mb-2 flex items-center gap-1.5 px-2 text-base font-semibold">
            <Settings className="size-4" /> {t("설정")}
          </h2>
          {nav.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={current === item.id ? "true" : undefined}
              onClick={() => jump(item.id)}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-4 [&_svg]:shrink-0",
                current === item.id && "bg-accent font-medium text-foreground",
              )}
            >
              {item.icon}
              <span className="truncate">{item.title}</span>
            </button>
          ))}
          <span className="mt-auto px-2 text-xs text-muted-foreground tabular-nums">Handy Writer v{__APP_VERSION__}</span>
        </nav>

        <div className="relative flex min-w-0 flex-1 flex-col">
          <button type="button" aria-label={t("닫기")} onClick={close} className="absolute top-3 right-3 z-10 rounded p-1 text-muted-foreground hover:bg-accent">
            <X className="size-4" />
          </button>
          <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 space-y-6 overflow-y-auto px-7 py-6">
            <Section id="general" title={t("일반")} icon={<Languages />}>
              <Row label={t("언어")} hint={t("화면에 보이는 글자의 언어예요. 글 내용은 바뀌지 않아요.")}>
                <select
                  aria-label={t("언어")}
                  value={followSystem ? "system" : locale}
                  onChange={(e) => (e.target.value === "system" || isLocale(e.target.value)) && setLocale(e.target.value)}
                  className={selectClass}
                >
                  <option value="system">{t("시스템 언어 따르기 ({language})", { language: systemLabel })}</option>
                  {LOCALES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </Row>
              {!koreanTools && <p className="text-xs text-muted-foreground">{t("맞춤법 검사와 문장 다듬기는 화면 언어가 한국어일 때만 보여요.")}</p>}
              <div className="space-y-1.5">
                <div>{t("작업 폴더")}</div>
                <div className="flex items-center gap-2 rounded-md border bg-background px-2.5 py-1.5">
                  <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate font-mono text-xs" title={root ?? ""}>
                    {root}
                  </span>
                  <Button size="sm" variant="outline" className="h-7" onClick={go(() => void useWorkspaceStore.getState().chooseFolder())}>
                    {t("바꾸기")}
                  </Button>
                </div>
              </div>
            </Section>

            <Section id="appearance" title={t("화면")} icon={<Palette />}>
              <Row label={t("테마")} hint={t("시스템을 고르면 운영체제의 밝은·어두운 모드를 따라가요.")}>
                <Segmented label={t("테마")} value={look.theme} options={themeOptions} onChange={look.setTheme} />
              </Row>
              <Row label={t("화면 크기")} hint={t("메뉴·패널·버튼까지 화면 전체를 키우거나 줄여요.")}>
                <Segmented label={t("화면 크기")} value={look.uiScale} options={UI_SCALES.map((scale) => ({ id: scale, label: `${scale}%` }))} onChange={look.setUiScale} />
              </Row>
              <Row label={t("글꼴")} hint={t("글 본문에 쓰는 글꼴이에요.")}>
                <select aria-label={t("글꼴")} value={look.editorFont} onChange={(e) => look.setEditorFont(e.target.value as EditorFont)} className={selectClass}>
                  {EDITOR_FONTS.map((font) => (
                    <option key={font} value={font}>
                      {fontLabel[font]}
                    </option>
                  ))}
                </select>
              </Row>
              <Row label={t("글자 크기")} hint={t("글 본문의 글자 크기예요. 제목도 함께 커져요.")}>
                <Button size="icon" variant="outline" className="size-7" aria-label={t("글자 작게")} disabled={look.editorFontSize <= MIN_EDITOR_FONT_SIZE} onClick={() => look.setEditorFontSize(look.editorFontSize - 1)}>
                  <Minus />
                </Button>
                <input
                  type="range"
                  aria-label={t("글자 크기")}
                  min={MIN_EDITOR_FONT_SIZE}
                  max={MAX_EDITOR_FONT_SIZE}
                  step={1}
                  value={look.editorFontSize}
                  onChange={(e) => look.setEditorFontSize(Number(e.target.value))}
                  className="w-28"
                />
                <Button size="icon" variant="outline" className="size-7" aria-label={t("글자 크게")} disabled={look.editorFontSize >= MAX_EDITOR_FONT_SIZE} onClick={() => look.setEditorFontSize(look.editorFontSize + 1)}>
                  <Plus />
                </Button>
                <span className="w-10 text-right tabular-nums">{look.editorFontSize}px</span>
              </Row>
              <Row label={t("줄 간격")}>
                <input
                  type="range"
                  aria-label={t("줄 간격")}
                  min={MIN_LINE_HEIGHT}
                  max={MAX_LINE_HEIGHT}
                  step={0.1}
                  value={look.lineHeight}
                  onChange={(e) => look.setLineHeight(Number(e.target.value))}
                  className="w-40"
                />
                <span className="w-10 text-right tabular-nums">{look.lineHeight.toFixed(1)}</span>
              </Row>
              <Row label={t("글 너비")} hint={t("창이 이보다 좁으면 창에 맞춰 줄어들어요.")}>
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
              </Row>
              <div aria-label={t("미리 보기")} style={{ minHeight: 0 }} className="note-prose rounded-lg border bg-background px-5 py-4">
                <h3 style={{ marginTop: 0 }}>{t("미리 보기")}</h3>
                <p>{t("다람쥐 헌 쳇바퀴에 타고파. 글자 크기와 줄 간격을 바꾸면 여기에서 바로 보여요.")}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  look.resetTypography();
                  ui.setEditorWidth(DEFAULT_EDITOR_WIDTH);
                }}
                className="flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline"
              >
                <RotateCcw className="size-3" /> {t("글꼴·크기·너비를 기본으로")}
              </button>
            </Section>

            <Section id="editing" title={t("편집")} icon={<PenLine />}>
              <Check label={t("목차 띄우기")} checked={ui.outlineOpen} onChange={() => ui.toggleOutline()} />
              <Check label={t("목차를 펼친 채로 고정")} checked={ui.outlinePinned} onChange={ui.setOutlinePinned} hint={t("마우스를 올리지 않아도 전체 목차가 보여요. 목차 위의 핀 버튼으로도 바꿔요.")} />
              <Check label={t("글을 누르면 새 탭으로 열기")} checked={ui.tabPerClick} onChange={ui.setTabPerClick} hint={t("끄면 지금 탭을 바꿔서 열어요. 어느 쪽이든 Cmd/Ctrl+클릭은 반대로 열어요.")} />
              <Check label={t("오른쪽 패널 보이기")} checked={ui.rightPanelOpen} onChange={() => ui.toggleRightPanel()} hint={t("창이 좁아지면 저절로 접었다가, 넓어지면 다시 펼쳐요.")} />
              <div className="space-y-2 rounded-lg border p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{t("집중 모드")}</span>
                  <Button size="sm" variant="outline" className="h-7" onClick={go(() => ui.setFocusMode(true))} disabled={!activePath}>
                    {t("집중 모드 켜기 ({shortcut})", { shortcut: shortcutLabel("Mod+Shift+D") })}
                  </Button>
                </div>
                <Check label={t("지금 쓰는 문단만 진하게")} checked={ui.focusDim} onChange={ui.setFocusDim} hint={t("나머지 문단은 옅게 보여요. 글 내용은 그대로예요.")} />
                <Check label={t("타자기 스크롤")} checked={ui.typewriter} onChange={ui.setTypewriter} hint={t("쓰는 줄이 늘 화면 가운데쯤에 있게 글이 따라 올라가요.")} />
                <p className="text-xs text-muted-foreground">{t("Esc로 나가요.")}</p>
              </div>
            </Section>

            <Section id="sound" title={t("소리")} icon={<Volume2 />}>
              <Check label={t("효과음")} checked={sound.effects} onChange={sound.setEffects} hint={t("복사, 글 삭제, AI 작업이 끝났을 때 짧은 소리가 나요.")} />
              <Check label={t("타자 소리")} checked={sound.typing} onChange={sound.setTyping} hint={t("글자를 칠 때마다 작은 키보드 소리가 나요. 한글을 칠 때도 나요.")} />
              <Row label={t("소리 크기")}>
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
                  className="w-40"
                />
                <span className="w-10 text-right tabular-nums">{Math.round(sound.volume * 100)}%</span>
              </Row>
            </Section>

            <Section id="ai" title={t("AI 연결")} icon={<Sparkles />}>
              <div role="status" className={cn("flex items-center gap-2 rounded-md border px-3 py-2", aiStatus && !aiStatus.available && "border-destructive/40 bg-destructive/5")}>
                <span className={cn("size-2 shrink-0 rounded-full", aiStatus === null ? "bg-muted-foreground/40" : aiStatus.available ? "bg-emerald-500" : "bg-destructive")} />
                <span className="min-w-0 flex-1 truncate">
                  {aiStatus === null ? t("연결을 확인하는 중…") : aiStatus.available ? t("연결됨") + (aiStatus.version ? ` · ${aiStatus.version}` : "") : aiStatus.reason}
                </span>
                {aiStatus && !aiStatus.available && aiStatus.problem !== "setup" && (
                  <Button size="sm" variant="outline" className="h-7" onClick={go(() => ui.setRightTab("ai"))}>
                    {t("해결 방법 보기")}
                  </Button>
                )}
                <Button size="sm" variant="ghost" className="h-7" onClick={() => void refreshAi()}>
                  {t("다시 확인")}
                </Button>
              </div>
              <AiConnection inline />
              <Button size="sm" variant="outline" className="h-7" onClick={go(() => ui.setRightTab("ai"))}>
                {t("나의 글쓰기 룰 (AI 패널)")}
              </Button>
            </Section>

            {koreanTools && (
              <Section id="spelling" title={t("맞춤법·문장 다듬기")} icon={<SpellCheck />}>
                <Check label={t("맞춤법 표시")} checked={spell.enabled} onChange={spell.setEnabled} />
                <Check label={t("온라인 맞춤법 검사 (다음·네이버)")} checked={spell.online} onChange={spell.setOnline} hint={t("켜면 문단 내용이 다음·네이버 서버로 전송돼요.")} />
                <Check label={t("문장 다듬기 표시")} checked={spell.style} onChange={spell.setStyle} />
                <Button size="sm" variant="outline" className="h-7" onClick={go(() => ui.setStyleSettingsOpen(true))}>
                  {t("다듬기 규칙·긴 문장 기준·내 표기 사전…")}
                </Button>
              </Section>
            )}

            <Section id="git" title={t("Git")} icon={<GitBranch />}>
              <p className="text-xs text-muted-foreground">{t("작업 폴더가 git 저장소면 자동 커밋과 원격 저장소 동기화를 쓸 수 있어요.")}</p>
              <Button size="sm" variant="outline" className="h-7" onClick={go(() => ui.toggleGit())}>
                {t("Git 자동 커밋·동기화 설정")}
              </Button>
            </Section>

            <Section id="help" title={t("도움말·업데이트")} icon={<CircleHelp />}>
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
              </div>
            </Section>
          </div>
        </div>
      </div>
    </div>
  );
}
