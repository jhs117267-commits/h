import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Calendar,
  Check,
  CheckSquare,
  Copy,
  Download,
  Eye,
  Heading,
  Image as ImageIcon,
  Loader2,
  MessageSquarePlus,
  Pencil,
  Table,
  User,
  Wand2,
  X,
} from 'lucide-react';
import type {
  ArtifactComment,
  ArtifactVersion,
  StudioArtifact,
} from '../../types/app';
import { MarkdownRenderer } from '../MarkdownRenderer';

interface KimaDocsEditorProps {
  artifact: StudioArtifact;
  activeVersion: ArtifactVersion;
  onSaveNewVersion: (content: string, summary: string) => Promise<void>;
  onAskKimaInChat: (prompt: string) => void;
  onRefreshArtifact: () => Promise<void>;
}

export const KimaDocsEditor: React.FC<KimaDocsEditorProps> = ({
  artifact,
  activeVersion,
  onSaveNewVersion,
  onAskKimaInChat,
  onRefreshArtifact,
}) => {
  const [mode, setMode] = useState<'editing' | 'preview'>('preview');
  const [draft, setDraft] = useState(activeVersion.content);
  const [isAiBusy, setIsAiBusy] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);

  // Selection inline floating prompt
  const [selectedText, setSelectedText] = useState('');
  const [selectionCoords, setSelectionCoords] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const [inlinePrompt, setInlinePrompt] = useState('');

  // Inline Suggestion Floating Popover (never pushes doc text down!)
  const [activeSuggestionId, setActiveSuggestionId] = useState<string | null>(null);
  const [suggestionAnchor, setSuggestionAnchor] = useState<{
    top: number;
    left: number;
  } | null>(null);

  // Floating Magic Action Pill
  const [magicMenuOpen, setMagicMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const docContainerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setDraft(activeVersion.content);
  }, [activeVersion.id, activeVersion.content]);

  const activeComments = artifact.comments.filter((c) => c.status === 'pending');

  const checkSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      return;
    }
    const text = sel.toString().trim();
    if (text.length < 3) return;
    const range = sel.getRangeAt(0);
    if (
      docContainerRef.current &&
      !docContainerRef.current.contains(range.commonAncestorContainer)
    ) {
      return;
    }
    const anchorEl =
      range.commonAncestorContainer instanceof Element
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;
    if (anchorEl?.closest('[data-testid="suggestion-card"]')) {
      return;
    }
    const rect = range.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - 165;
    left = Math.max(16, Math.min(window.innerWidth - 350, left));
    let top = rect.bottom + 10;
    if (top + 56 > window.innerHeight - 92) {
      top = Math.max(54, rect.top - 56);
    }
    setSelectedText(text);
    setSelectionCoords({ top, left });
  };

  const clearSelectionPrompt = () => {
    setSelectedText('');
    setSelectionCoords(null);
    setInlinePrompt('');
  };

  const handleRunAiTransform = async (
    action:
      | 'inline_edit'
      | 'suggest_edits'
      | 'shorter'
      | 'longer'
      | 'simpler'
      | 'deeper'
      | 'polish'
      | 'tone_formal'
      | 'tone_creative'
      | 'tone_concise',
    instruction: string
  ) => {
    if (isAiBusy) return;
    setIsAiBusy(true);
    try {
      const res = await window.kimaAPI?.studio.aiTransform({
        artifactId: artifact.id,
        action,
        instruction,
        selectedText: action === 'inline_edit' ? selectedText : undefined,
        fullContent: draft,
      });

      if (res?.ok && res.updatedContent) {
        setDraft(res.updatedContent);
        await onSaveNewVersion(res.updatedContent, action.replace('_', ' '));
        if (action === 'inline_edit') {
          clearSelectionPrompt();
        }
      } else if (action === 'suggest_edits') {
        await onRefreshArtifact();
      }
    } finally {
      setIsAiBusy(false);
      setMagicMenuOpen(false);
    }
  };

  const handleApplySuggestion = async (comment: ArtifactComment) => {
    if (!comment.suggestedReplacement) return;
    const nextContent = draft.includes(comment.targetText)
      ? draft.replace(comment.targetText, comment.suggestedReplacement)
      : `${draft}\n\n${comment.suggestedReplacement}`;
    setDraft(nextContent);
    await window.kimaAPI?.studio.updateCommentStatus(comment.id, 'applied');
    await onSaveNewVersion(nextContent, 'Applied suggested edit');
    await onRefreshArtifact();
  };

  const handleDismissSuggestion = async (commentId: string) => {
    await window.kimaAPI?.studio.updateCommentStatus(commentId, 'dismissed');
    await onRefreshArtifact();
  };

  const insertSnippet = (snippet: string) => {
    setMode('editing');
    const next = `${draft.trimEnd()}\n\n${snippet}\n`;
    setDraft(next);
    window.setTimeout(() => textareaRef.current?.focus(), 40);
  };

  const handleExport = async (kind: 'md' | 'html' | 'print') => {
    setExportMenuOpen(false);
    if (kind === 'print') {
      window.print();
      return;
    }
    const baseName = artifact.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'kima-doc';
    if (kind === 'md') {
      await window.kimaAPI?.studio.saveHtmlExport({
        defaultFileName: `${baseName}.md`,
        content: draft,
      });
      return;
    }
    const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>${artifact.title}</title>
<style>body{font-family:Georgia,serif;max-width:760px;margin:48px auto;padding:0 24px;line-height:1.7;color:#1c1917;background:#fafaf9}h1,h2,h3{font-family:Georgia,serif}pre{background:#18181b;color:#f4f4f5;padding:14px;border-radius:10px;overflow:auto}</style>
</head><body><h1>${artifact.title}</h1><pre style="white-space:pre-wrap;font-family:inherit;background:transparent;color:inherit;padding:0">${draft
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')}</pre></body></html>`;
    await window.kimaAPI?.studio.saveHtmlExport({
      defaultFileName: `${baseName}.html`,
      content: html,
    });
  };

  const formattedDate = new Date(artifact.updatedAt).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const openSuggestionPopover = (
    commentId: string,
    targetEl?: HTMLElement | null
  ) => {
    setActiveSuggestionId(commentId);
    const paneRect = docContainerRef.current?.getBoundingClientRect();
    if (targetEl) {
      const r = targetEl.getBoundingClientRect();
      const maxLeft = (paneRect?.right ?? window.innerWidth) - 315;
      const minLeft = (paneRect?.left ?? 0) + 14;
      const left = Math.max(minLeft, Math.min(maxLeft, r.left));
      let top = r.bottom + 8;
      if (top + 165 > window.innerHeight - 76) {
        top = Math.max(54, r.top - 165);
      }
      setSuggestionAnchor({ top, left });
      return;
    }
    const left = Math.max(16, (paneRect?.left ?? window.innerWidth / 2) + 24);
    const top = Math.max(110, (paneRect?.top ?? 120) + 48);
    setSuggestionAnchor({ top, left });
  };

  const activeSuggestion =
    activeComments.find((c) => c.id === activeSuggestionId) ?? null;

  // Render inline highlighted spans directly inside preview without pushing layout down
  const renderHighlightedPreview = () => {
    if (activeComments.length === 0) {
      return <MarkdownRenderer content={draft} />;
    }
    const lines = draft.split('\n');
    return (
      <div className="space-y-3 text-[15px] leading-[1.7] text-[#E6E6E1] break-words min-w-0">
        {lines.map((line, i) => {
          const hit = activeComments.find(
            (c) => c.targetText && line.includes(c.targetText)
          );
          if (!hit) {
            return line.trim() ? (
              <MarkdownRenderer key={i} content={line} />
            ) : (
              <div key={i} className="h-2" />
            );
          }
          const idx = line.indexOf(hit.targetText);
          const before = line.slice(0, idx);
          const after = line.slice(idx + hit.targetText.length);
          const isSelected = activeSuggestionId === hit.id;
          return (
            <p key={i} className="leading-[1.7] break-words">
              {before}
              <mark
                data-suggestion-id={hit.id}
                onClick={(e) => openSuggestionPopover(hit.id, e.currentTarget)}
                className={`px-1 py-0.5 rounded border-b cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-amber-400/35 border-amber-200 text-[#FEF08A]'
                    : 'bg-amber-400/20 border-amber-300/75 text-[#FDE68A] hover:bg-amber-400/30'
                }`}
              >
                {hit.targetText}
              </mark>
              {after}
            </p>
          );
        })}
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 relative bg-[#191918] overflow-x-hidden">
      {/* Sub-header controls (Metadata + Editing/Preview + Copy + Export) */}
      <div className="px-4 py-2 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 shrink-0 min-w-0">
        <div className="flex items-center gap-2 text-[11.5px] text-[#9B9B96] min-w-0">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.05] shrink-0">
            <Calendar className="w-3 h-3" />
            {formattedDate}
          </span>
          {artifact.tag && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.05] truncate max-w-[110px]">
              <User className="w-3 h-3 shrink-0" />
              <span className="truncate">{artifact.tag}</span>
            </span>
          )}
          {activeComments.length > 0 && (
            <button
              type="button"
              data-testid="review-suggestions-pill"
              onClick={() => {
                const first = activeComments[0];
                const el = docContainerRef.current?.querySelector(
                  `mark[data-suggestion-id="${first.id}"]`
                ) as HTMLElement | null;
                openSuggestionPopover(first.id, el);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/35 text-amber-200 text-[11px] font-medium cursor-pointer shrink-0"
            >
              <span>
                {activeComments.length} suggestion
                {activeComments.length > 1 ? 's' : ''} · Review
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 relative shrink-0">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#222220] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setMode('editing')}
              className={`px-2 py-1 rounded-md text-[11.5px] inline-flex items-center gap-1 cursor-pointer transition-colors ${
                mode === 'editing'
                  ? 'bg-[#353532] text-white font-medium'
                  : 'text-[#9B9B96] hover:text-white'
              }`}
            >
              <Pencil className="w-3 h-3" />
              <span>Editing</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('preview');
                if (draft !== activeVersion.content) {
                  void onSaveNewVersion(draft, 'Manual edit');
                }
              }}
              className={`px-2 py-1 rounded-md text-[11.5px] inline-flex items-center gap-1 cursor-pointer transition-colors ${
                mode === 'preview'
                  ? 'bg-[#353532] text-white font-medium'
                  : 'text-[#9B9B96] hover:text-white'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>Preview</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(draft);
              setCopiedMd(true);
              setTimeout(() => setCopiedMd(false), 1500);
            }}
            aria-label="Copy Markdown"
            title="Copy Markdown"
            className="h-7 px-2 rounded-lg bg-[#222220] hover:bg-[#32322F] border border-white/[0.08] text-[11.5px] text-[#E6E6E1] inline-flex items-center gap-1 cursor-pointer"
          >
            {copiedMd ? (
              <Check className="w-3.5 h-3.5 text-[#3B82F6]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedMd ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={() => setExportMenuOpen((p) => !p)}
            className="h-7 px-2.5 rounded-lg bg-[#222220] hover:bg-[#32322F] border border-white/[0.08] text-[11.5px] text-[#E6E6E1] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>

          {exportMenuOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-44 rounded-xl bg-[#222220] border border-white/[0.10] shadow-[0_18px_40px_rgba(0,0,0,0.6)] p-1 z-40">
              <button
                type="button"
                onClick={() => void handleExport('md')}
                className="w-full px-3 py-1.5 text-left text-[12.5px] rounded-lg hover:bg-[#353532] text-[#F5F5F4] cursor-pointer"
              >
                Save Markdown (.md)
              </button>
              <button
                type="button"
                onClick={() => void handleExport('html')}
                className="w-full px-3 py-1.5 text-left text-[12.5px] rounded-lg hover:bg-[#353532] text-[#F5F5F4] cursor-pointer"
              >
                Save Standalone HTML
              </button>
              <button
                type="button"
                onClick={() => void handleExport('print')}
                className="w-full px-3 py-1.5 text-left text-[12.5px] rounded-lg hover:bg-[#353532] text-[#F5F5F4] cursor-pointer"
              >
                Print / Save PDF
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Document Scroll Surface (zero horizontal clipping & zero layout shift!) */}
      <div
        ref={docContainerRef}
        onMouseUp={checkSelection}
        onKeyUp={checkSelection}
        className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden px-6 pt-5 pb-28"
      >
        <div className="max-w-[660px] mx-auto min-w-0">
          <h1 className="font-kima-serif text-[28px] leading-[1.22] text-[#F5F5F4] mb-5 break-words">
            {artifact.title}
          </h1>

          {mode === 'editing' ? (
            <div className="space-y-3">
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onMouseUp={checkSelection}
                rows={18}
                className="w-full min-h-[380px] rounded-xl bg-[#1D1D1B] border border-white/[0.08] focus:border-white/[0.20] p-4 text-[14.5px] leading-[1.7] text-[#F5F5F4] font-sans outline-none resize-y"
              />
              {draft !== activeVersion.content && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      void onSaveNewVersion(draft, 'Saved new document version')
                    }
                    className="h-8 px-3.5 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12.5px] font-medium cursor-pointer"
                  >
                    Save Version (v{artifact.currentVersion + 1})
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="select-text cursor-text min-w-0 break-words">
              {renderHighlightedPreview()}
            </div>
          )}
        </div>
      </div>

      {/* Anchored Floating Suggestion Popover (over highlighted range, zero layout shift) */}
      {activeSuggestion && suggestionAnchor && (
        <div
          data-testid="suggestion-card"
          role="dialog"
          aria-label="Suggested edit"
          style={{
            position: 'fixed',
            top: `${suggestionAnchor.top}px`,
            left: `${suggestionAnchor.left}px`,
            zIndex: 62,
          }}
          className="w-[305px] max-w-[calc(100vw-32px)] rounded-2xl bg-[#222220] border border-amber-400/35 shadow-[0_18px_50px_rgba(0,0,0,0.68)] p-3.5 space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11.5px] font-medium text-amber-200">
              Suggested improvement
            </span>
            <button
              type="button"
              onClick={() => setActiveSuggestionId(null)}
              aria-label="Close suggestion popover"
              className="text-[#8E8E87] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[12px] text-[#C8C8C2] leading-snug break-words">
            {activeSuggestion.body}
          </p>
          {activeSuggestion.suggestedReplacement && (
            <div className="rounded-lg bg-[#191918] border border-white/[0.08] px-2.5 py-2 text-[12px] text-emerald-200/95 break-words">
              {activeSuggestion.suggestedReplacement}
            </div>
          )}
          <div className="flex items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => {
                void handleDismissSuggestion(activeSuggestion.id);
                setActiveSuggestionId(null);
              }}
              className="h-7 px-2.5 rounded-lg bg-[#2D2D2A] hover:bg-[#383834] text-[11.5px] text-[#D4D4CE] cursor-pointer"
            >
              Dismiss
            </button>
            {activeSuggestion.suggestedReplacement && (
              <button
                type="button"
                onClick={() => {
                  void handleApplySuggestion(activeSuggestion);
                  setActiveSuggestionId(null);
                }}
                className="h-7 px-3 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3 h-3" />
                <span>Apply</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Inline Selection Floating Prompt */}
      {selectionCoords && selectedText && (
        <div
          role="dialog"
          aria-label="Inline selection prompt"
          onMouseDown={(e) => {
            const target = e.target as HTMLElement;
            if (target.tagName !== 'INPUT') {
              e.preventDefault();
            }
          }}
          style={{
            position: 'fixed',
            top: `${selectionCoords.top}px`,
            left: `${selectionCoords.left}px`,
            zIndex: 60,
          }}
          className="w-[330px] rounded-full bg-[#242422] border border-white/[0.16] shadow-[0_14px_38px_rgba(0,0,0,0.62)] p-1.5 flex items-center gap-1.5"
        >
          <input
            type="text"
            value={inlinePrompt}
            onChange={(e) => setInlinePrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && inlinePrompt.trim()) {
                void handleRunAiTransform('inline_edit', inlinePrompt.trim());
              }
              if (e.key === 'Escape') clearSelectionPrompt();
            }}
            placeholder="Ask KIMA to edit selection..."
            className="flex-1 bg-transparent px-3 text-[12.5px] text-[#F5F5F4] placeholder:text-[#8E8E87] outline-none"
          />
          <button
            type="button"
            disabled={isAiBusy || !inlinePrompt.trim()}
            onClick={() =>
              void handleRunAiTransform('inline_edit', inlinePrompt.trim())
            }
            aria-label="Apply inline edit"
            className="w-7 h-7 rounded-full bg-[#F5F5F4] hover:bg-white disabled:opacity-40 text-[#191918] flex items-center justify-center cursor-pointer shrink-0"
          >
            {isAiBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ArrowUp className="w-3.5 h-3.5 stroke-[2.3]" />
            )}
          </button>
          <button
            type="button"
            onClick={clearSelectionPrompt}
            aria-label="Close selection prompt"
            className="w-6 h-6 rounded-full text-[#8E8E87] hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Bottom Floating Formatting Bar (clamped neatly inside panel without touching Magic Pill) */}
      {!selectionCoords && (
      <div className="absolute bottom-5 left-4 z-20 max-w-[calc(100%-80px)] overflow-x-auto flex items-center gap-1 px-2 py-1.5 rounded-2xl bg-[#222220] border border-white/[0.11] shadow-[0_14px_38px_rgba(0,0,0,0.58)]">
        <button
          type="button"
          title="Insert Heading"
          onClick={() => insertSnippet('## New Section')}
          className="w-8 h-8 rounded-xl flex items-center justify-center text-[#D4D4CE] hover:text-white hover:bg-[#32322F] cursor-pointer"
        >
          <Heading className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="Insert Table"
          onClick={() =>
            insertSnippet(
              '| Column A | Column B |\n| :--- | :--- |\n| Value 1 | Value 2 |'
            )
          }
          className="w-8 h-8 rounded-xl flex items-center justify-center text-[#D4D4CE] hover:text-white hover:bg-[#32322F] cursor-pointer"
        >
          <Table className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="Insert Image Placeholder"
          onClick={() => insertSnippet('![Visual Diagram](https://example.com/asset.png)')}
          className="w-8 h-8 rounded-xl flex items-center justify-center text-[#D4D4CE] hover:text-white hover:bg-[#32322F] cursor-pointer"
        >
          <ImageIcon className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="Insert Checklist"
          onClick={() => insertSnippet('- [ ] Action item\n- [ ] Follow-up item')}
          className="w-8 h-8 rounded-xl flex items-center justify-center text-[#D4D4CE] hover:text-white hover:bg-[#32322F] cursor-pointer"
        >
          <CheckSquare className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="Suggest Edits & Comments"
          onClick={() =>
            void handleRunAiTransform('suggest_edits', 'Suggest editorial improvements')
          }
          className="w-8 h-8 rounded-xl flex items-center justify-center text-[#D4D4CE] hover:text-white hover:bg-[#32322F] cursor-pointer"
        >
          <MessageSquarePlus className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-white/[0.10] mx-1" />

        <button
          type="button"
          onClick={() =>
            onAskKimaInChat(`Regarding the document "${artifact.title}": `)
          }
          className="h-8 px-3 rounded-xl bg-[#32322F] hover:bg-[#3E3E3A] text-[12.5px] font-medium text-[#F5F5F4] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <MessageSquarePlus className="w-3.5 h-3.5 text-[#F5F5F4]" />
          <span>Ask KIMA</span>
        </button>
      </div>
      )}

      {/* Bottom-Right Floating Magic Action Pill (5 Instant AI Shortcuts) */}
      <div className="absolute bottom-5 right-5 z-30">
        {magicMenuOpen && (
          <div
            role="menu"
            aria-label="Magic actions menu"
            className="absolute bottom-full right-0 mb-2.5 w-[235px] rounded-2xl bg-[#222220] border border-white/[0.11] p-1.5 shadow-[0_22px_55px_rgba(0,0,0,0.68)] space-y-0.5"
          >
            <button
              type="button"
              disabled={isAiBusy}
              onClick={() =>
                void handleRunAiTransform(
                  'suggest_edits',
                  'Suggest concrete edits with highlighted passages'
                )
              }
              className="w-full px-3 py-2 rounded-xl text-left text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] flex items-center justify-between cursor-pointer"
            >
              <span>Suggest edits</span>
              <span className="text-[10.5px] text-amber-300">Highlight</span>
            </button>

            <div className="px-3 py-1.5 rounded-xl hover:bg-[#353532] flex items-center justify-between text-[12.5px] text-[#F5F5F4]">
              <span>Adjust length</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={isAiBusy}
                  onClick={() => void handleRunAiTransform('shorter', 'Make shorter')}
                  className="px-1.5 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.16] text-[10.5px] cursor-pointer"
                >
                  Short
                </button>
                <button
                  type="button"
                  disabled={isAiBusy}
                  onClick={() => void handleRunAiTransform('longer', 'Expand length')}
                  className="px-1.5 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.16] text-[10.5px] cursor-pointer"
                >
                  Long
                </button>
              </div>
            </div>

            <div className="px-3 py-1.5 rounded-xl hover:bg-[#353532] flex items-center justify-between text-[12.5px] text-[#F5F5F4]">
              <span>Reading level</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={isAiBusy}
                  onClick={() => void handleRunAiTransform('simpler', 'Simplify reading level')}
                  className="px-1.5 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.16] text-[10.5px] cursor-pointer"
                >
                  Simple
                </button>
                <button
                  type="button"
                  disabled={isAiBusy}
                  onClick={() => void handleRunAiTransform('deeper', 'Academic / expert')}
                  className="px-1.5 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.16] text-[10.5px] cursor-pointer"
                >
                  Deep
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={isAiBusy}
              onClick={() =>
                void handleRunAiTransform('polish', 'Proofread and polish document')
              }
              className="w-full px-3 py-2 rounded-xl text-left text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
            >
              Add final polish
            </button>

            <div className="px-3 py-1.5 rounded-xl hover:bg-[#353532] flex items-center justify-between text-[12.5px] text-[#F5F5F4]">
              <span>Refine tone</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={isAiBusy}
                  onClick={() => void handleRunAiTransform('tone_formal', 'Formal tone')}
                  className="px-1.5 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.16] text-[10px] cursor-pointer"
                >
                  Formal
                </button>
                <button
                  type="button"
                  disabled={isAiBusy}
                  onClick={() => void handleRunAiTransform('tone_creative', 'Creative tone')}
                  className="px-1.5 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.16] text-[10px] cursor-pointer"
                >
                  Creative
                </button>
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setMagicMenuOpen((p) => !p)}
          aria-label="Magic actions"
          title="Magic actions (Suggest edits, Length, Level, Polish, Tone)"
          className="w-10 h-10 rounded-full bg-[#F5F5F4] hover:bg-white text-[#191918] shadow-[0_8px_24px_rgba(0,0,0,0.45)] flex items-center justify-center cursor-pointer transition-transform active:scale-95"
        >
          {isAiBusy ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Wand2 className="w-4 h-4" />
          )}
        </button>
      </div>
    </div>
  );
};
