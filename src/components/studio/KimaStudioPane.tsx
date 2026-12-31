import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Code2,
  ExternalLink,
  FileDiff,
  FileText,
  Film,
  GitBranch,
  Globe,
  HelpCircle,
  History,
  Maximize2,
  Minimize2,
  Pin,
  Plus,
  Presentation,
  Table,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AttachmentItem,
  BrowserPageContext,
  CodeDiffPayload,
  DevTerminalLogEntry,
  SlideCardItem,
  StudioArtifact,
  StudioArtifactKind,
} from '../../types/app';
import { KimaBrowserPane } from './KimaBrowserPane';
import { KimaCodeDiffPane } from './KimaCodeDiffPane';
import { KimaDocsEditor } from './KimaDocsEditor';
import { KimaMindMapPane } from './KimaMindMapPane';
import { KimaPreviewPane } from './KimaPreviewPane';
import { KimaSheetPane } from './KimaSheetPane';
import { KimaSlidesEditor } from './KimaSlidesEditor';
import {
  KimaAudioOverviewPane,
  KimaFlashcardsPane,
  KimaInfographicPane,
  KimaQuizPane,
} from './KimaStudyPanes';
import { KimaVideoStudio } from './KimaVideoStudio';

interface KimaStudioPaneProps {
  openTabs: StudioArtifact[];
  activeTabId: string | null;
  isExpanded: boolean;
  isPopout?: boolean;
  folderPath?: string | null;
  devLogs?: DevTerminalLogEntry[];
  onAttachCapture?: () => void;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onCloseStudio: () => void;
  onToggleExpand: () => void;
  onCreateNewTab: (kind: StudioArtifactKind) => Promise<void>;
  onSaveArtifactVersion: (input: {
    id: string;
    title: string;
    kind: StudioArtifactKind;
    content: string;
    slides?: SlideCardItem[];
    codeDiff?: CodeDiffPayload;
    summary?: string;
  }) => Promise<void>;
  onRevertVersion: (artifactId: string, versionNumber: number) => Promise<void>;
  onRefreshArtifact: (artifactId: string) => Promise<void>;
  onAskKimaInChat: (prefill: string) => void;
  onAskAboutFrame?: (payload: { prompt: string; frameAttachment?: AttachmentItem }) => void;
  onAskAboutBrowserPage?: (ctx: BrowserPageContext) => void;
  onBrowserContextChange?: (ctx: BrowserPageContext | null) => void;
  onPopOut?: (artifactId: string) => void;
  onDockBack?: (artifactId: string) => void;
}

function getTabIcon(kind: StudioArtifactKind) {
  switch (kind) {
    case 'slides':
      return <Presentation className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'sheet':
      return <Table className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'mindmap':
      return <GitBranch className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'flashcards':
      return <BookOpen className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'quiz':
      return <HelpCircle className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'infographic':
      return <BarChart3 className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'audio_overview':
      return <Volume2 className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'video':
      return <Film className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'preview':
      return <Code2 className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'diff':
      return <FileDiff className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'browser':
      return <Globe className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'doc':
    default:
      return <FileText className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
  }
}

export const KimaStudioPane: React.FC<KimaStudioPaneProps> = ({
  openTabs,
  activeTabId,
  isExpanded,
  isPopout = false,
  folderPath,
  devLogs = [],
  onAttachCapture,
  onSelectTab,
  onCloseTab,
  onCloseStudio,
  onToggleExpand,
  onCreateNewTab,
  onSaveArtifactVersion,
  onRevertVersion,
  onRefreshArtifact,
  onAskKimaInChat,
  onAskAboutFrame,
  onAskAboutBrowserPage,
  onBrowserContextChange,
  onPopOut,
  onDockBack,
}) => {
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [pinnedOnTop, setPinnedOnTop] = useState(false);

  const activeArtifact =
    openTabs.find((t) => t.id === activeTabId) ?? openTabs[0] ?? null;

  if (!activeArtifact) return null;

  const activeVersion =
    activeArtifact.versions.find(
      (v) => v.versionNumber === activeArtifact.currentVersion
    ) ??
    activeArtifact.versions[activeArtifact.versions.length - 1] ?? {
      id: 'fallback',
      artifactId: activeArtifact.id,
      versionNumber: 1,
      content: '',
      createdAt: activeArtifact.updatedAt,
    };

  return (
    <section
      aria-label="KIMA Studio"
      className="h-full flex flex-col bg-[#191918] border-l border-white/[0.08] overflow-hidden"
    >
      {/* Top Studio Multi-Tab Header */}
      <div className="h-[42px] px-2.5 border-b border-white/[0.07] bg-[#161615] flex items-center justify-between gap-2 shrink-0">
        {/* Scrollable Tabs */}
        <div
          style={{ scrollbarWidth: 'none' }}
          className="flex items-center gap-1 overflow-x-auto flex-1 min-w-0 [&::-webkit-scrollbar]:hidden"
        >
          {openTabs.map((tab) => {
            const isActive = tab.id === activeArtifact.id;
            return (
              <div
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                className={`group flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[12px] cursor-pointer shrink min-w-[74px] ${
                  openTabs.length <= 3 ? 'max-w-[230px]' : 'max-w-[165px]'
                } transition-colors ${
                  isActive
                    ? 'bg-[#262624] text-[#F5F5F4] border border-white/[0.10]'
                    : 'text-[#9B9B96] hover:text-[#F5F5F4] hover:bg-white/[0.04]'
                }`}
              >
                {getTabIcon(tab.kind)}
                <span className="truncate">{tab.title}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  aria-label={`Close tab ${tab.title}`}
                  className="opacity-60 hover:opacity-100 p-0.5 rounded hover:bg-white/[0.08] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Always-visible New (+) Tab Button + Version History Selector + Expand + Close */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setNewMenuOpen((p) => !p)}
              aria-label="New Studio tab"
              title="Open new Studio tab"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.06] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>

            {newMenuOpen && (
              <div
                aria-label="Studio tools grid"
                className="absolute right-0 top-full mt-1 w-[268px] rounded-xl bg-[#222220] border border-white/[0.11] shadow-[0_18px_45px_rgba(0,0,0,0.68)] p-2 z-50"
              >
                <div className="px-1.5 pb-1.5 text-[10.5px] uppercase tracking-[0.06em] text-[#8E8E87]">
                  Studio Tools Grid
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ['doc', 'KIMA Doc'],
                      ['slides', 'Slides'],
                      ['sheet', 'Excel Sheet'],
                      ['mindmap', 'Mind Map'],
                      ['flashcards', 'Flashcards'],
                      ['quiz', 'Quiz'],
                      ['infographic', 'Infographic'],
                      ['audio_overview', 'Audio Overview'],
                      ['preview', 'Sites / Comics'],
                      ['browser', 'Browser'],
                    ] as Array<[StudioArtifactKind, string]>
                  ).map(([kind, label]) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        void onCreateNewTab(kind);
                      }}
                      className="px-2 py-1.5 rounded-lg text-left text-[11.5px] text-[#F5F5F4] hover:bg-[#353532] flex items-center gap-1.5 cursor-pointer"
                    >
                      {getTabIcon(kind)}
                      <span className="truncate">{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          {['doc', 'slides', 'code_diff', 'preview'].includes(activeArtifact.kind) &&
            activeArtifact.versions.length > 1 && (
            <div className="inline-flex items-center gap-1 px-2 h-7 rounded-lg bg-[#222220] border border-white/[0.08]">
              <History className="w-3 h-3 text-[#8E8E87]" />
              <select
                aria-label="Artifact version"
                value={activeArtifact.currentVersion}
                onChange={(e) =>
                  void onRevertVersion(activeArtifact.id, Number(e.target.value))
                }
                className="bg-transparent text-[11.5px] font-mono text-[#E6E6E1] outline-none cursor-pointer"
              >
                {activeArtifact.versions.map((v) => (
                  <option
                    key={v.id}
                    value={v.versionNumber}
                    className="bg-[#222220] text-[#F5F5F4]"
                  >
                    Rev {v.versionNumber}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isPopout ? (
            <>
              <button
                type="button"
                onClick={async () => {
                  const next = !pinnedOnTop;
                  const applied = await window.kimaAPI?.windowControls.setAlwaysOnTop(next);
                  setPinnedOnTop(Boolean(applied));
                }}
                aria-label="Pin on Top"
                title="Pin on Top"
                className={`h-7 px-2 rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                  pinnedOnTop
                    ? 'bg-[#2E2E2B] text-[#F5F5F4]'
                    : 'text-[#A8A29E] hover:text-[#F5F5F4] hover:bg-white/[0.06]'
                }`}
              >
                <Pin className="w-3 h-3" />
                <span>Pin on Top</span>
              </button>
              <button
                type="button"
                onClick={() => onDockBack?.(activeArtifact.id)}
                aria-label="Dock Back"
                className="h-7 px-2.5 rounded-lg bg-[#F5F5F4] text-[#191918] text-[11px] font-medium cursor-pointer"
              >
                Dock Back
              </button>
            </>
          ) : (
            onPopOut && (
              <button
                type="button"
                onClick={() => onPopOut(activeArtifact.id)}
                aria-label="Pop-Out window"
                title="Pop-Out"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )
          )}

          {!isPopout && (
            <button
              type="button"
              onClick={onToggleExpand}
              aria-label={isExpanded ? 'Restore split width' : 'Expand studio pane'}
              title={isExpanded ? 'Restore split width' : 'Expand studio'}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.06] cursor-pointer"
            >
              {isExpanded ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onCloseStudio}
            aria-label="Close studio"
            title="Hide Studio"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mode Content */}
      {activeArtifact.kind === 'browser' ? (
        <KimaBrowserPane
          initialUrl={activeVersion.content || 'https://example.com'}
          logs={devLogs}
          onAskAboutPage={(ctx) => onAskAboutBrowserPage?.(ctx)}
          onAttachScreenshot={onAttachCapture}
          onBrowserContextChange={onBrowserContextChange}
        />
      ) : activeArtifact.kind === 'sheet' ? (
        <KimaSheetPane
          artifact={activeArtifact}
          content={activeVersion.content}
          folderPath={folderPath}
        />
      ) : activeArtifact.kind === 'mindmap' ? (
        <KimaMindMapPane
          artifact={activeArtifact}
          content={activeVersion.content}
          onExploreNode={(nodeLabel) =>
            onAskKimaInChat(`Explore Mind Map node "${nodeLabel}" in detail: `)
          }
        />
      ) : activeArtifact.kind === 'flashcards' ? (
        <KimaFlashcardsPane
          artifact={activeArtifact}
          content={activeVersion.content}
          onExplainInChat={onAskKimaInChat}
        />
      ) : activeArtifact.kind === 'quiz' ? (
        <KimaQuizPane
          artifact={activeArtifact}
          content={activeVersion.content}
        />
      ) : activeArtifact.kind === 'infographic' ? (
        <KimaInfographicPane
          artifact={activeArtifact}
          content={activeVersion.content}
        />
      ) : activeArtifact.kind === 'audio_overview' ? (
        <KimaAudioOverviewPane
          artifact={activeArtifact}
          content={activeVersion.content}
          onInterruptQuestion={(q) =>
            onAskKimaInChat(`Regarding Audio Overview "${activeArtifact.title}": ${q}`)
          }
        />
      ) : activeArtifact.kind === 'video' ? (
        <KimaVideoStudio
          attachment={(() => {
            try {
              return JSON.parse(activeVersion.content) as AttachmentItem;
            } catch {
              return {
                id: activeArtifact.id,
                name: activeArtifact.title,
                size: 0,
                type: 'video/mp4',
              };
            }
          })()}
          onAskAboutFrame={(payload) => {
            if (onAskAboutFrame) onAskAboutFrame(payload);
            else onAskKimaInChat(payload.prompt);
          }}
        />
      ) : activeArtifact.kind === 'slides' ? (
        <KimaSlidesEditor
          artifact={activeArtifact}
          activeVersion={activeVersion}
          onSaveSlidesVersion={(slides, summary) =>
            onSaveArtifactVersion({
              id: activeArtifact.id,
              title: activeArtifact.title,
              kind: 'slides',
              content: slides
                .map((s, i) => `## ${i + 1}. ${s.title}\n${s.bullets.join('\n')}`)
                .join('\n\n'),
              slides,
              summary,
            })
          }
          onAskKimaInChat={onAskKimaInChat}
        />
      ) : activeArtifact.kind === 'preview' ? (
        <KimaPreviewPane
          artifact={activeArtifact}
          activeVersion={activeVersion}
          onAskKimaInChat={onAskKimaInChat}
        />
      ) : activeArtifact.kind === 'diff' ? (
        <KimaCodeDiffPane
          artifact={activeArtifact}
          activeVersion={activeVersion}
          onUpdateDiffArtifact={(nextDiff, summary) =>
            onSaveArtifactVersion({
              id: activeArtifact.id,
              title: activeArtifact.title,
              kind: 'diff',
              content: nextDiff.modifiedContent,
              codeDiff: nextDiff,
              summary,
            })
          }
        />
      ) : (
        <KimaDocsEditor
          artifact={activeArtifact}
          activeVersion={activeVersion}
          onSaveNewVersion={(content, summary) =>
            onSaveArtifactVersion({
              id: activeArtifact.id,
              title: activeArtifact.title,
              kind: 'doc',
              content,
              summary,
            })
          }
          onAskKimaInChat={onAskKimaInChat}
          onRefreshArtifact={() => onRefreshArtifact(activeArtifact.id)}
        />
      )}
    </section>
  );
};
