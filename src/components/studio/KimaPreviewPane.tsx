import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Globe,
  MessageSquarePlus,
  Send,
  X,
} from 'lucide-react';
import type {
  ArtifactVersion,
  PinCommentItem,
  StudioArtifact,
} from '../../types/app';

interface KimaPreviewPaneProps {
  artifact: StudioArtifact;
  activeVersion: ArtifactVersion;
  onAskKimaInChat?: (prefill: string) => void;
}

function buildSafeSrcDoc(raw: string): string {
  const stripped = raw
    .trim()
    .replace(/<meta[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/\b(?:window\.top|top\.location|parent\.location)\b/g, 'void');
  if (/<!doctype|<html/i.test(stripped)) {
    return stripped;
  }
  if (stripped.startsWith('<svg')) {
    return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#191918;color:#f5f5f4}</style></head>
<body>${stripped}</body></html>`;
  }
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>body{margin:20px;font-family:Segoe UI,system-ui,sans-serif;background:#191918;color:#f5f5f4}</style></head>
<body>${stripped}</body></html>`;
}

export const KimaPreviewPane: React.FC<KimaPreviewPaneProps> = ({
  artifact,
  activeVersion,
  onAskKimaInChat,
}) => {
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [copied, setCopied] = useState(false);

  // Direct Element Pin Comment Mode (blue selection frame + anchored popover)
  const [pinMode, setPinMode] = useState(false);
  const [pinTarget, setPinTarget] = useState<{
    x: number;
    y: number;
    label: string;
  } | null>(null);
  const [pinCommentDraft, setPinCommentDraft] = useState('');
  const [pinComments, setPinComments] = useState<PinCommentItem[]>([]);
  const iframeRef = React.useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    void window.kimaAPI?.studio
      .listPinComments(artifact.id)
      .then((list) => setPinComments(list || []))
      .catch(() => {});
  }, [artifact.id]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const d = event.data as { type?: unknown; x?: unknown; y?: unknown; label?: unknown } | null;
      if (!d || typeof d !== 'object' || d.type !== 'kima:pin') return;
      if (typeof d.x !== 'number' || typeof d.y !== 'number' || !Number.isFinite(d.x) || !Number.isFinite(d.y)) {
        return;
      }
      const x = Math.max(0.12, Math.min(0.88, d.x));
      const y = Math.max(0.12, Math.min(0.88, d.y));
      const label = typeof d.label === 'string' && d.label.trim() ? d.label.trim().slice(0, 64) : 'Selected Element';
      setPinTarget({ x, y, label });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const srcDoc = useMemo(
    () => buildSafeSrcDoc(activeVersion.content),
    [activeVersion.content]
  );

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeVersion.content).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleSaveToDisk = async () => {
    const clean =
      artifact.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'kima-preview';
    await window.kimaAPI?.studio.saveHtmlExport({
      defaultFileName: `${clean}.html`,
      content: srcDoc,
    });
  };

  const handleCanvasPinClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pinMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0.12, Math.min(0.88, (e.clientX - rect.left) / rect.width));
    const relY = Math.max(0.12, Math.min(0.88, (e.clientY - rect.top) / rect.height));
    const regionLabel =
      relY < 0.35
        ? 'Hero / Header Element'
        : relY < 0.68
          ? 'Main Content Card'
          : 'Footer / Action Section';
    setPinTarget({ x: relX, y: relY, label: regionLabel });
  };

  const handleSubmitPinComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinTarget || !pinCommentDraft.trim()) return;
    const saved = await window.kimaAPI?.studio.addPinComment({
      artifactId: artifact.id,
      elementLabel: pinTarget.label,
      elementSelector: `[data-region="${pinTarget.label}"]`,
      anchorX: pinTarget.x,
      anchorY: pinTarget.y,
      commentText: pinCommentDraft.trim(),
    });
    if (saved) setPinComments((prev) => [saved, ...prev]);

    onAskKimaInChat?.(
      `@KIMA Update "${artifact.title}" (${pinTarget.label}): ${pinCommentDraft.trim()}`
    );
    setPinCommentDraft('');
    setPinTarget(null);
    setPinMode(false);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#191918]">
      <div className="px-4 py-2 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
        <div className="inline-flex items-center gap-1.5 text-[11.5px] text-[#A8A29E] min-w-0">
          <Globe className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
          <span className="truncate">Interactive Artifact Preview</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setPinMode((p) => !p);
              if (pinMode) setPinTarget(null);
            }}
            aria-pressed={pinMode}
            data-testid="pin-comment-toggle"
            className={`h-7 px-2.5 rounded-lg border text-[12px] inline-flex items-center gap-1 cursor-pointer ${
              pinMode
                ? 'bg-[#2E2E2B] border-white/[0.22] text-[#F5F5F4]'
                : 'bg-[#222220] hover:bg-[#2A2A27] border-white/[0.08] text-[#F5F5F4]'
            }`}
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>Pin Comment</span>
          </button>

          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#222220] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`px-2.5 py-1 rounded-md text-[12px] inline-flex items-center gap-1 cursor-pointer ${
                viewMode === 'preview'
                  ? 'bg-[#353532] text-white font-medium'
                  : 'text-[#9B9B96] hover:text-white'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>Preview</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('code')}
              className={`px-2.5 py-1 rounded-md text-[12px] inline-flex items-center gap-1 cursor-pointer ${
                viewMode === 'code'
                  ? 'bg-[#353532] text-white font-medium'
                  : 'text-[#9B9B96] hover:text-white'
              }`}
            >
              <Code2 className="w-3 h-3" />
              <span>Source</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="h-7 px-2.5 rounded-lg bg-[#222220] hover:bg-[#32322F] border border-white/[0.08] text-[12px] text-[#E6E6E1] inline-flex items-center gap-1 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-[#F5F5F4]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveToDisk()}
            className="h-7 px-2.5 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Save to Disk</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 p-3 relative">
        {viewMode === 'preview' ? (
          <div className="w-full h-full relative rounded-xl border border-white/[0.09] overflow-hidden bg-[#191918]">
            <iframe
              ref={iframeRef}
              title={artifact.title}
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              srcDoc={srcDoc}
              className="w-full h-full border-0 bg-[#191918]"
            />

            {pinMode && (
              <div
                onClick={handleCanvasPinClick}
                className="absolute inset-0 cursor-crosshair bg-transparent z-20"
              />
            )}

            {/* Warm Monochrome Dashed Element Frame + Clean Pin Popover */}
            {pinTarget && (
              <div
                data-testid="pin-comment-popover"
                style={{
                  left: `${Math.round(pinTarget.x * 100)}%`,
                  top: `${Math.round(pinTarget.y * 100)}%`,
                }}
                className="absolute -translate-x-1/2 -mt-8 z-30"
              >
                <div className="w-48 h-16 border border-dashed border-[#F5F5F4]/45 rounded-lg pointer-events-none bg-[#F5F5F4]/[0.04] mx-auto" />

                <form
                  onSubmit={(e) => void handleSubmitPinComment(e)}
                  className="mt-2 w-72 rounded-xl bg-[#222220] border border-white/[0.12] px-3 py-2.5 shadow-[0_16px_40px_rgba(0,0,0,0.65)] space-y-2"
                >
                  <div className="flex items-center justify-between text-[11px] text-[#A8A29E]">
                    <span>{pinTarget.label}</span>
                    <button
                      type="button"
                      onClick={() => setPinTarget(null)}
                      className="text-[#A8A29E] hover:text-[#F5F5F4] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    autoFocus
                    type="text"
                    value={pinCommentDraft}
                    onChange={(e) => setPinCommentDraft(e.target.value)}
                    placeholder="@KIMA adjust color, spacing, or copy..."
                    className="w-full bg-transparent text-[12.5px] text-[#F5F5F4] placeholder:text-[#787872] outline-none"
                  />
                  <div className="flex justify-end pt-1 border-t border-white/[0.06]">
                    <button
                      type="submit"
                      className="h-7 px-3 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      <span>Send to KIMA</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Existing unresolved pin markers */}
            {pinComments
              .filter((c) => !c.resolved)
              .slice(0, 5)
              .map((c) => (
                <div
                  key={c.id}
                  style={{
                    left: `${Math.round(c.anchorX * 100)}%`,
                    top: `${Math.round(c.anchorY * 100)}%`,
                  }}
                  title={`${c.elementLabel}: ${c.commentText}`}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[#F5F5F4] text-[#191918] text-[10px] font-bold flex items-center justify-center shadow border border-black/20 z-10 pointer-events-none"
                >
                  @
                </div>
              ))}
          </div>
        ) : (
          <pre className="w-full h-full rounded-xl border border-white/[0.09] bg-[#141413] p-4 text-[12.5px] font-mono text-[#E6E6E1] overflow-auto">
            {activeVersion.content}
          </pre>
        )}
      </div>
    </div>
  );
};
