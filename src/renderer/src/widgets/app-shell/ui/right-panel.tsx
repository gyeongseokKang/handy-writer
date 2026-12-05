import { GitBranch, X } from "lucide-react";

import { DEFAULT_RIGHT_PANEL_WIDTH, MAX_RIGHT_PANEL_WIDTH, MIN_RIGHT_PANEL_WIDTH, useUiStore, type RightTab } from "@/entities/note/model/use-ui-store";
import { PanelResizeHandle } from "@/shared/ui/panel-resize-handle";
import { useKoreanTools, useT } from "@/shared/i18n/locale-store";
import { useEmbedStore } from "@/entities/note/model/use-embed-store";
import { useSpellStore } from "@/entities/note/model/use-spell-store";
import { AiPanel } from "@/features/ai/ui/ai-panel";
import { AttachmentsPanel } from "@/features/attachments/ui/attachments-panel";
import { SpellPanel } from "@/features/editor/ui/spell-panel";
import { GitPanel } from "@/features/git/ui/git-panel";
import { TemplateList } from "@/features/templates/ui/template-list";
import { LinksPanel } from "@/features/note-links/ui/links-panel";
import { cn } from "@/shared/lib/utils";

/** 오른쪽 패널 왼쪽 가장자리 손잡이 (Git 화면과 탭 화면이 같은 너비를 쓴다) */
function RightPanelResizeHandle() {
  const t = useT();
  const width = useUiStore((s) => s.rightPanelWidth);
  const setWidth = useUiStore((s) => s.setRightPanelWidth);
  return (
    <PanelResizeHandle edge="left" width={width} setWidth={setWidth} min={MIN_RIGHT_PANEL_WIDTH} max={MAX_RIGHT_PANEL_WIDTH} fallback={DEFAULT_RIGHT_PANEL_WIDTH} label={t("오른쪽 패널 너비 조절")}
      onCollapse={() => useUiStore.getState().toggleRightPanel()} collapseShortcut="Mod+Alt+]" />
  );
}

const TABS: { id: RightTab; label: string }[] = [
  { id: "links", label: "연결" },
  { id: "files", label: "첨부" },
  { id: "ai", label: "AI" },
  { id: "spell", label: "맞춤법" },
];

function Badge({ count }: { count: number }) {
  return count > 0 ? <span className="ml-1 rounded-full bg-accent px-1.5 text-xs">{count}</span> : null;
}

/** 왼쪽 아래 브랜치를 누르면 탭 대신 보이는 Git 화면. X를 누르면 보던 탭으로 돌아간다. */
function GitView() {
  const t = useT();
  const width = useUiStore((s) => s.rightPanelWidth);
  return (
    <aside aria-label="Git" style={{ width }} className="relative flex h-full shrink-0 flex-col border-l bg-muted/20">
      <RightPanelResizeHandle />
      <div className="flex h-10.5 shrink-0 items-center gap-2 border-b pr-1.5 pl-4 text-sm font-medium">
        <GitBranch className="size-4 text-muted-foreground" />
        Git
        <button
          type="button"
          aria-label={t("Git 닫기")}
          title={t("Git 닫기")}
          onClick={() => useUiStore.getState().closeGit()}
          className="ml-auto flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <GitPanel />
      </div>
    </aside>
  );
}

export function RightPanel() {
  const t = useT();
  const tab = useUiStore((s) => s.rightTab);
  const gitOpen = useUiStore((s) => s.gitOpen);
  const setTab = useUiStore((s) => s.setRightTab);
  const embedCount = useEmbedStore((s) => s.items.length);
  const koreanTools = useKoreanTools();
  const spellCount = useSpellStore((s) => (s.enabled ? s.items.length : 0));
  const tabs = koreanTools ? TABS : TABS.filter((item) => item.id !== "spell");
  const shown = tab === "spell" && !koreanTools ? "links" : tab;
  const width = useUiStore((s) => s.rightPanelWidth);

  if (gitOpen) return <GitView />;

  return (
    <aside aria-label={t("사이드 패널")} style={{ width }} className="relative flex h-full shrink-0 flex-col border-l bg-muted/20">
      <RightPanelResizeHandle />
      <div role="tablist" aria-label={t("패널 보기")} style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }} className="grid shrink-0 border-b text-sm">
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={shown === id}
            onClick={() => setTab(id)}
            className={cn("py-2.5 text-muted-foreground", shown === id && "border-b-2 border-primary font-medium text-foreground")}
          >
            {t(label)}
            {id === "files" && <Badge count={embedCount} />}
            {id === "spell" && <Badge count={spellCount} />}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {shown === "links" ? (
          <LinksPanel />
        ) : shown === "files" ? (
          <AttachmentsPanel />
        ) : shown === "ai" ? (
          <>
            <AiPanel />
            <TemplateList />
          </>
        ) : (
          <SpellPanel />
        )}
      </div>
    </aside>
  );
}
