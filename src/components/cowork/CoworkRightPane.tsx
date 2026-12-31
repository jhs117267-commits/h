import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  ExternalLink,
  FileText,
  Film,
  Folder,
  FolderOpen,
  GitBranch,
  Globe,
  Laptop,
  Plug,
  Presentation,
  Table,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  GitWorkspaceStatus,
  McpServerState,
  StudioArtifact,
  StudioArtifactKind,
  StyleProfiles,
  WorkspaceTreeNode,
} from '../../types/app';

function renderMonoArtifactIcon(kind: StudioArtifactKind) {
  switch (kind) {
    case 'video':
      return <Film className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'slides':
      return <Presentation className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'sheet':
      return <Table className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'browser':
      return <Globe className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    case 'preview':
    case 'diff':
      return <Code2 className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    default:
      return <FileText className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
  }
}

export interface CoworkProgressStep {
  id: string;
  label: string;
  done: boolean;
}

type KnowledgeTab = 'overview' | 'folders' | 'extensions';

interface CoworkRightPaneProps {
  steps: CoworkProgressStep[];
  outputs: StudioArtifact[];
  servers?: McpServerState[];
  activeFolder: string | null;
  gitStatus?: GitWorkspaceStatus | null;
  contextPct?: number;
  onCompactContext?: () => void;
  onOpenArtifact: (artifactId: string) => void;
  onOpenCustomizations?: () => void;
  onClose: () => void;
}

function stripHtmlBrief(raw: string): string {
  return raw
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatArtifactPreview(artifact: StudioArtifact): {
  summary: string;
  meta: string | null;
  highlights: string[];
} {
  const latest = artifact.versions[artifact.versions.length - 1];
  const raw = (latest?.content || '').trim();
  if (!raw) {
    return {
      summary: `${artifact.kind.replace('_', ' ')} ready in KIMA Studio.`,
      meta: null,
      highlights: [],
    };
  }

  if (artifact.kind === 'sheet') {
    try {
      const parsed = JSON.parse(raw) as {
        title?: string;
        sheets?: Array<{
          name?: string;
          columns?: string[];
          rows?: unknown[][];
        }>;
      };
      const first = parsed.sheets?.[0];
      const cols = Array.isArray(first?.columns) ? first.columns : [];
      const rows = Array.isArray(first?.rows) ? first.rows : [];
      const previewRows = rows
        .slice(0, 2)
        .map((r) => (Array.isArray(r) ? r.slice(0, 3).map(String).join(' · ') : String(r)));
      return {
        summary: parsed.title || `${first?.name || 'Workbook'} (${rows.length} rows)`,
        meta: cols.length > 0 ? cols.slice(0, 4).join(' | ') : `${parsed.sheets?.length ?? 1} sheet(s)`,
        highlights: previewRows,
      };
    } catch (err) {
      console.debug('[CoworkRightPane] sheet parse fallback:', err);
    }
  }

  if (artifact.kind === 'slides') {
    const slides = latest?.slides ?? [];
    if (slides.length > 0) {
      return {
        summary: `${slides.length} slide${slides.length === 1 ? '' : 's'} prepared`,
        meta: slides[0]?.title || null,
        highlights: slides.slice(0, 3).map((s, i) => `${i + 1}. ${s.title}`),
      };
    }
  }

  if (raw.startsWith('{') || raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const title = typeof parsed.title === 'string' ? parsed.title : null;
      const subtitle = typeof parsed.subtitle === 'string' ? parsed.subtitle : null;
      const items = Array.isArray(parsed.stats)
        ? `${parsed.stats.length} key metrics`
        : Array.isArray(parsed.turns)
          ? `${parsed.turns.length} dialogue segments`
          : Array.isArray(parsed.children)
            ? `${parsed.children.length} mind map branches`
            : Array.isArray(parsed)
              ? `${parsed.length} structured items`
              : null;
      return {
        summary: title || subtitle || `${artifact.kind.replace('_', ' ')} digest ready`,
        meta: items,
        highlights: subtitle && title ? [subtitle] : [],
      };
    } catch (err) {
      console.debug('[CoworkRightPane] structured artifact parse fallback:', err);
    }
  }

  if (artifact.kind === 'preview' || /<!doctype|<html|<div/i.test(raw)) {
    const plain = stripHtmlBrief(raw);
    return {
      summary: plain.slice(0, 180) || 'Interactive HTML preview ready.',
      meta: 'Interactive Preview',
      highlights: [],
    };
  }

  const cleanText = raw
    .replace(/^#+\s*/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    summary: cleanText.slice(0, 200),
    meta: null,
    highlights: [],
  };
}

export const CoworkRightPane: React.FC<CoworkRightPaneProps> = ({
  steps,
  outputs,
  servers = [],
  activeFolder,
  gitStatus = null,
  contextPct = 15,
  onCompactContext,
  onOpenArtifact,
  onOpenCustomizations,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<KnowledgeTab>('overview');
  const [tree, setTree] = useState<WorkspaceTreeNode[]>([]);
  const [profiles, setProfiles] = useState<StyleProfiles>({
    aboutMe: '',
    brandVoice: '',
    workingPreferences: '',
  });
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!activeFolder || !window.kimaAPI?.workspace) {
      setTree([]);
      return;
    }
    void window.kimaAPI.workspace
      .listTree(activeFolder, 2)
      .then((nodes) => setTree(nodes || []))
      .catch(() => setTree([]));
  }, [activeFolder]);

  useEffect(() => {
    void window.kimaAPI?.styles
      .getProfiles()
      .then((p) => p && setProfiles(p))
      .catch(() => {});
  }, []);

  const handleSaveProfiles = async () => {
    const saved = await window.kimaAPI?.styles.saveProfiles(profiles);
    if (saved) setProfiles(saved);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const connectedServers = servers.filter((s) => s.status === 'connected');
  const featuredArtifact = outputs[0] ?? null;
  const folderName = activeFolder
    ? activeFolder.split(/[/\\]/).filter(Boolean).pop() || activeFolder
    : 'Local computer';

  return (
    <aside
      aria-label="Knowledge Work workspace details"
      className="w-[340px] max-w-[40vw] shrink-0 h-full bg-[#171716] border-l border-white/[0.08] flex flex-col min-w-0 overflow-hidden"
    >
      {/* Clean 3-Tab Header: Overview | Folders | Extensions */}
      <div className="h-[42px] px-3 border-b border-white/[0.07] bg-[#161615] flex items-center justify-between gap-2 shrink-0">
        <div role="tablist" aria-label="Knowledge workspace tabs" className="flex items-center gap-1">
          {(
            [
              ['overview', 'Overview'],
              ['folders', 'Folders'],
              ['extensions', 'Extensions'],
            ] as Array<[KnowledgeTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={`h-7 px-2.5 rounded-lg text-[12px] font-medium transition-colors cursor-pointer ${
                activeTab === id
                  ? 'bg-[#2C2C2A] text-[#F5F5F4]'
                  : 'text-[#8E8E87] hover:text-[#DEDED9]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close workspace overview"
          className="w-6 h-6 rounded-md text-[#9B9B96] hover:text-white hover:bg-white/[0.06] flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 py-2 divide-y divide-white/[0.08] min-w-0">
        {activeTab === 'overview' && (
          <>
            {/* Live Artifact Preview */}
            {featuredArtifact && (() => {
              const previewInfo = formatArtifactPreview(featuredArtifact);
              return (
                <div
                  data-testid="knowledge-artifact-preview"
                  className="py-3 space-y-2 first:pt-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10.5px] uppercase tracking-[0.06em] text-[#A8A29E]">
                        Active Artifact Preview
                      </div>
                      <div className="text-[13.5px] font-medium text-[#F5F5F4] truncate mt-0.5">
                        {featuredArtifact.title}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenArtifact(featuredArtifact.id)}
                      className="h-7 px-2.5 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <span>Open</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                  <p className="text-[12px] text-[#E7E5E4] leading-relaxed line-clamp-2">
                    {previewInfo.summary}
                  </p>
                  {previewInfo.meta && (
                    <div className="text-[11px] font-mono text-[#A8A29E] truncate">
                      {previewInfo.meta}
                    </div>
                  )}
                  {previewInfo.highlights.length > 0 && (
                    <div className="space-y-0.5 pt-0.5 border-t border-white/[0.06]">
                      {previewInfo.highlights.map((hl, idx) => (
                        <div key={idx} className="text-[11.5px] text-[#A8A29E] truncate">
                          {hl}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* DOCUMENTS AND ARTIFACTS */}
            <section className="py-3 space-y-2 first:pt-1">
              <div className="text-[10.5px] uppercase tracking-[0.07em] text-[#A8A29E] font-medium">
                Documents and Artifacts
              </div>
              {outputs.length === 0 ? (
                <p className="text-[11.5px] text-[#A8A29E]">
                  Generated docs, slide decks, sheets, mind maps, and sites appear here.
                </p>
              ) : (
                <div className="space-y-0.5">
                  {outputs.slice(0, 6).map((art) => (
                    <button
                      key={art.id}
                      type="button"
                      onClick={() => onOpenArtifact(art.id)}
                      className="w-full px-2 py-1.5 rounded-lg hover:bg-white/[0.04] flex items-center justify-between gap-2 text-left text-[12px] text-[#F5F5F4] cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {renderMonoArtifactIcon(art.kind)}
                        <span className="truncate">{art.title}</span>
                      </span>
                      <span className="text-[10.5px] text-[#A8A29E] capitalize shrink-0">
                        {art.kind.replace('_', ' ')}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Progress & Outputs */}
            {(steps.length > 0 || outputs.length > 0) && (
              <section className="py-3 space-y-2">
                <div className="text-[10.5px] uppercase tracking-[0.07em] text-[#A8A29E] font-medium">
                  Outputs &amp; Progress
                </div>
                {steps.slice(-4).map((st, idx) => (
                  <div
                    key={st.id}
                    className="flex items-start gap-2 text-[12px] text-[#F5F5F4]"
                  >
                    {st.done ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#A8A29E] shrink-0 mt-0.5" />
                    ) : (
                      <span className="w-4 h-4 rounded-full border border-white/25 text-[10px] font-mono flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                    )}
                    <span className="leading-snug break-words min-w-0">{st.label}</span>
                  </div>
                ))}
              </section>
            )}

            {/* Changes Summary */}
            {gitStatus?.isRepo && (
              <section className="py-3 flex items-center justify-between text-[12px]">
                <span className="text-[#A8A29E] uppercase tracking-[0.06em] text-[10.5px]">
                  Changes
                </span>
                <span className="font-mono text-[12px] text-[#F5F5F4]">
                  {gitStatus.dirtyCount} file(s) changed
                </span>
              </section>
            )}

            {/* LINKS, UPLOADS & EXTENSIONS */}
            <section className="py-3 space-y-2">
              <div className="text-[10.5px] uppercase tracking-[0.07em] text-[#A8A29E] font-medium">
                Links, Uploads &amp; Extensions
              </div>
              <div className="flex flex-wrap gap-1.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#222220] border border-white/[0.08] text-[11.5px] text-[#F5F5F4]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F5F5F4]" />
                  <span>Local Workspace</span>
                </span>
                {connectedServers.map((srv) => (
                  <span
                    key={srv.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#222220] border border-white/[0.08] text-[11.5px] text-[#F5F5F4]"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F5F5F4]" />
                    <span>{srv.name}</span>
                  </span>
                ))}
              </div>
            </section>

            {/* Environment Block (Flat, zero Remote Control, zero blue/green) */}
            <section
              data-testid="knowledge-environment-card"
              className="py-3 space-y-2 text-[12px]"
            >
              <div className="text-[10.5px] uppercase tracking-[0.07em] text-[#A8A29E] font-medium">
                Environment
              </div>
              <div className="flex items-center justify-between text-[#F5F5F4]">
                <span className="flex items-center gap-2 min-w-0">
                  <Laptop className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                  <span className="truncate">{folderName}</span>
                </span>
              </div>
              {gitStatus?.isRepo && (
                <div className="flex items-center gap-2 text-[#A8A29E] font-mono text-[11.5px]">
                  <GitBranch className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                  <span>{gitStatus.branch}</span>
                </div>
              )}
              {contextPct >= 75 && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[#A8A29E]">Context: {contextPct}%</span>
                  {onCompactContext && (
                    <button
                      type="button"
                      onClick={onCompactContext}
                      className="h-6 px-2 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-[#F5F5F4] cursor-pointer"
                    >
                      Compact
                    </button>
                  )}
                </div>
              )}
              <div className="flex items-center justify-between text-[#A8A29E]">
                <span>Connectors</span>
                <button
                  type="button"
                  onClick={onOpenCustomizations}
                  className="text-[11px] text-[#A8A29E] hover:text-[#F5F5F4] transition-colors cursor-pointer"
                >
                  {connectedServers.length} connected
                </button>
              </div>
            </section>
          </>
        )}

        {activeTab === 'folders' && (
          <>
            <section className="py-3 space-y-2 first:pt-1">
              <div className="text-[12.5px] font-medium text-[#F5F5F4]">
                Working Folders
              </div>
              {!activeFolder ? (
                <p className="text-[11.5px] text-[#A8A29E]">
                  Select a workspace folder to view files and Output/ exports.
                </p>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 text-[11.5px] text-[#F5F5F4] font-mono pb-1">
                    <FolderOpen className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
                    <span className="truncate" title={activeFolder}>
                      {folderName}
                    </span>
                  </div>
                  {tree.length === 0 ? (
                    <p className="text-[11px] text-[#A8A29E]">Empty folder</p>
                  ) : (
                    <div className="space-y-0.5 max-h-[220px] overflow-y-auto">
                      {tree.map((node) => (
                        <div key={node.relativePath} className="space-y-0.5">
                          <div className="flex items-center gap-1.5 text-[11.5px] text-[#F5F5F4] px-1 py-0.5 rounded hover:bg-white/[0.04]">
                            {node.isDir ? (
                              <Folder className="w-3 h-3 text-[#A8A29E] shrink-0" />
                            ) : (
                              <FileText className="w-3 h-3 text-[#A8A29E] shrink-0" />
                            )}
                            <span className="truncate">{node.name}</span>
                          </div>
                          {node.children &&
                            node.children.slice(0, 8).map((child) => (
                              <div
                                key={child.relativePath}
                                className="pl-5 flex items-center gap-1.5 text-[11px] text-[#A8A29E]"
                              >
                                {child.isDir ? (
                                  <Folder className="w-2.5 h-2.5 text-[#A8A29E] shrink-0" />
                                ) : (
                                  <FileText className="w-2.5 h-2.5 text-[#A8A29E] shrink-0" />
                                )}
                                <span className="truncate">{child.name}</span>
                              </div>
                            ))}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Preserved Identity & Style Files */}
            <section className="py-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#F5F5F4]">
                <UserCheck className="w-3.5 h-3.5 text-[#A8A29E]" />
                <span>Identity &amp; Style Files</span>
              </div>
              <div>
                <div className="text-[10.5px] text-[#8E8E87] mb-1">About Me</div>
                <textarea
                  rows={2}
                  value={profiles.aboutMe}
                  onChange={(e) =>
                    setProfiles((p) => ({ ...p, aboutMe: e.target.value }))
                  }
                  placeholder="Role, goals, technical background..."
                  className="w-full rounded-lg bg-[#191918] border border-white/[0.08] p-2 text-[11.5px] text-[#F5F5F4] outline-none resize-none"
                />
              </div>
              <div>
                <div className="text-[10.5px] text-[#8E8E87] mb-1">Brand Voice</div>
                <textarea
                  rows={2}
                  value={profiles.brandVoice}
                  onChange={(e) =>
                    setProfiles((p) => ({ ...p, brandVoice: e.target.value }))
                  }
                  placeholder="Executive, concise, minimalist tone..."
                  className="w-full rounded-lg bg-[#191918] border border-white/[0.08] p-2 text-[11.5px] text-[#F5F5F4] outline-none resize-none"
                />
              </div>
              <div>
                <div className="text-[10.5px] text-[#8E8E87] mb-1">Working Preferences</div>
                <textarea
                  rows={2}
                  value={profiles.workingPreferences}
                  onChange={(e) =>
                    setProfiles((p) => ({
                      ...p,
                      workingPreferences: e.target.value,
                    }))
                  }
                  placeholder="Default checks, file formatting rules..."
                  className="w-full rounded-lg bg-[#191918] border border-white/[0.08] p-2 text-[11.5px] text-[#F5F5F4] outline-none resize-none"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#A8A29E]">
                  {savedNotice ? 'Saved to local style memory' : ''}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSaveProfiles()}
                  className="h-7 px-3 rounded-lg bg-[#F5F5F4] text-[#191918] text-[11.5px] font-medium cursor-pointer"
                >
                  Save Profiles
                </button>
              </div>
            </section>
          </>
        )}

        {activeTab === 'extensions' && (
          <section className="py-3 space-y-2.5 first:pt-1">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-[#F5F5F4]">
                Connected Extensions
              </span>
              {onOpenCustomizations && (
                <button
                  type="button"
                  onClick={onOpenCustomizations}
                  className="text-[11px] text-[#A8A29E] hover:text-[#F5F5F4] transition-colors cursor-pointer"
                >
                  Open Marketplace
                </button>
              )}
            </div>
            {connectedServers.length === 0 ? (
              <div className="py-4 text-center space-y-2">
                <Plug className="w-5 h-5 text-[#A8A29E] mx-auto" />
                <p className="text-[12px] text-[#A8A29E]">
                  No external extensions active yet.
                </p>
                {onOpenCustomizations && (
                  <button
                    type="button"
                    onClick={onOpenCustomizations}
                    className="h-7 px-3 rounded-lg bg-[#F5F5F4] text-[#191918] text-[11.5px] font-medium cursor-pointer"
                  >
                    Browse Customizations
                  </button>
                )}
              </div>
            ) : (
              connectedServers.map((srv) => (
                <div
                  key={srv.id}
                  className="py-2 flex items-center justify-between gap-2 border-b border-white/[0.06] last:border-b-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F5F5F4] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-[#F5F5F4] truncate">
                        {srv.name}
                      </div>
                      <div className="text-[11px] text-[#A8A29E]">
                        {srv.toolsCount} tool(s) ready
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </section>
        )}
      </div>
    </aside>
  );
};
