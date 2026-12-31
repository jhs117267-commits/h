import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  FileDiff,
  FileText,
  Folder,
  GitBranch,
  GitMerge,
  History,
  LayoutGrid,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
  Terminal,
  Undo2,
  X,
} from 'lucide-react';
import type {
  BrowserAgentActionLog,
  BrowserPageContext,
  CodeCheckpointItem,
  CodeDiffPayload,
  DevTerminalLogEntry,
  GitWorkspaceStatus,
  InlineDiffCardData,
  SecurityAuditReport,
  StudioArtifact,
  WorkspaceTreeNode,
  WorktreeArenaSession,
} from '../../types/app';
import { KimaBrowserPane } from '../studio/KimaBrowserPane';

export type CodePanelKind = 'preview' | 'diff' | 'terminal' | 'tasks' | 'plan' | 'files';
export type DevMainTab = 'changes' | 'files' | 'terminal' | 'browser';

export interface CodeTaskEntry {
  id: string;
  label: string;
  status: 'running' | 'completed';
  startedAt: number;
  finishedAt?: number;
}

export interface CodePlanStep {
  id: string;
  title: string;
  status: 'pending' | 'in_progress' | 'done';
}

interface CodeWorkspacePaneProps {
  folderPath: string | null;
  gitStatus: GitWorkspaceStatus | null;
  openPanels: CodePanelKind[];
  previewHtml: string;
  previewUrl: string;
  sessionDiffs?: InlineDiffCardData[];
  devLogs?: DevTerminalLogEntry[];
  artifacts?: StudioArtifact[];
  browserActions?: BrowserAgentActionLog[];
  tasks: CodeTaskEntry[];
  planSteps: CodePlanStep[];
  onTogglePanel: (panel: CodePanelKind) => void;
  onChangePreviewUrl: (url: string) => void;
  onClosePane: () => void;
  onRefreshGit: () => Promise<void>;
  onFixSecurityFinding?: (prompt: string) => void;
  onAttachFileRef?: (relPath: string) => void;
  onOpenFile?: (relPath: string) => void;
  onOpenArtifact?: (artifactId: string) => void;
  onOpenSideQuestion?: () => void;
  onOpenTeamMonitor?: () => void;
  onPlanStepComment?: (stepTitle: string, comment: string) => void;
  onAskAboutBrowserPage?: (ctx: BrowserPageContext) => void;
  onAttachCapture?: () => void;
}

function groupDiffChunks(unifiedDiff: string): Array<
  | { kind: 'context_block'; lines: string[] }
  | { kind: 'line'; text: string }
> {
  const raw = (unifiedDiff || '').split(/\r?\n/);
  const result: Array<
    { kind: 'context_block'; lines: string[] } | { kind: 'line'; text: string }
  > = [];
  let ctxBuf: string[] = [];

  const flushCtx = () => {
    if (ctxBuf.length >= 6) {
      result.push({ kind: 'line', text: ctxBuf[0] });
      result.push({
        kind: 'context_block',
        lines: ctxBuf.slice(1, ctxBuf.length - 1),
      });
      result.push({ kind: 'line', text: ctxBuf[ctxBuf.length - 1] });
    } else {
      for (const l of ctxBuf) result.push({ kind: 'line', text: l });
    }
    ctxBuf = [];
  };

  for (const line of raw) {
    if (line.startsWith('diff --git ') || line.startsWith('index ')) continue;
    const isCtx = line.startsWith(' ') && !line.startsWith('@@');
    if (isCtx) ctxBuf.push(line);
    else {
      if (ctxBuf.length > 0) flushCtx();
      result.push({ kind: 'line', text: line });
    }
  }
  if (ctxBuf.length > 0) flushCtx();
  return result;
}

export const CodeWorkspacePane: React.FC<CodeWorkspacePaneProps> = ({
  folderPath,
  gitStatus,
  previewUrl,
  sessionDiffs = [],
  devLogs = [],
  artifacts = [],
  browserActions = [],
  onClosePane,
  onRefreshGit,
  onFixSecurityFinding,
  onAttachFileRef,
  onOpenFile,
  onOpenArtifact,
  onOpenSideQuestion,
  onOpenTeamMonitor,
  onAskAboutBrowserPage,
  onAttachCapture,
}) => {
  const [activeTab, setActiveTab] = useState<DevMainTab>('changes');

  useEffect(() => {
    if (previewUrl && previewUrl.trim()) {
      setActiveTab('browser');
    }
  }, [previewUrl]);
  const [checkpoints, setCheckpoints] = useState<CodeCheckpointItem[]>([]);
  const [cpMenuOpen, setCpMenuOpen] = useState(false);
  const [overviewMenuOpen, setOverviewMenuOpen] = useState(false);
  const [auditReport, setAuditReport] = useState<SecurityAuditReport | null>(null);

  // Files tree + Worktree Arena
  const [fileTree, setFileTree] = useState<WorkspaceTreeNode[]>([]);
  const [fileFilter, setFileFilter] = useState('');
  const [arenaOpen, setArenaOpen] = useState(false);
  const [arenaSession, setArenaSession] = useState<WorktreeArenaSession | null>(null);
  const [arenaStatusMsg, setArenaStatusMsg] = useState<string | null>(null);

  // Diff & Stage / Revert state
  const [activeDiff, setActiveDiff] = useState<CodeDiffPayload | null>(null);
  const [selectedFile, setSelectedFile] = useState<string | undefined>(undefined);
  const [expandedBlocks, setExpandedBlocks] = useState<Record<number, boolean>>({});
  const [diffFeedback, setDiffFeedback] = useState<string | null>(null);

  // Terminal state
  const termSessionId = 'code-term-main';
  const [termOutput, setTermOutput] = useState('');
  const [termCommand, setTermCommand] = useState('git status --short');
  const [isTermRunning, setIsTermRunning] = useState(false);
  const termScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!folderPath) return;
    void window.kimaAPI?.code
      .getGitDiff({ folderPath, targetFile: selectedFile })
      .then((res) => {
        setActiveDiff(res);
        setExpandedBlocks({});
      })
      .catch(() => setActiveDiff(null));
  }, [folderPath, selectedFile, gitStatus?.dirtyCount, activeTab]);

  useEffect(() => {
    if (!folderPath) {
      setCheckpoints([]);
      setFileTree([]);
      return;
    }
    void window.kimaAPI?.workspace
      .listTree(folderPath, 3)
      .then((nodes) => setFileTree(nodes || []))
      .catch(() => {});
    void window.kimaAPI?.code
      .listCheckpoints(folderPath)
      .then((list) => setCheckpoints(list || []))
      .catch(() => {});
  }, [folderPath, gitStatus?.dirtyCount, sessionDiffs.length, activeTab]);

  useEffect(() => {
    const api = window.kimaAPI?.code;
    if (!api) return;
    const unsubData = api.onTerminalData((evt) => {
      setTermOutput((prev) => (prev + evt.text).slice(-32000));
    });
    const unsubExit = api.onTerminalExit((evt) => {
      if (evt.sessionId !== termSessionId) return;
      setIsTermRunning(false);
      setTermOutput((prev) =>
        `${prev}\n[Exited (${evt.code ?? 0}) in ${(evt.durationMs / 1000).toFixed(1)}s]\n`.slice(
          -32000
        )
      );
      void onRefreshGit();
    });
    return () => {
      unsubData();
      unsubExit();
    };
  }, [onRefreshGit]);

  useEffect(() => {
    if (termScrollRef.current) {
      termScrollRef.current.scrollTop = termScrollRef.current.scrollHeight;
    }
  }, [termOutput]);

  const isGitRepo = Boolean(gitStatus?.isRepo);

  const nonGitSessionEntries = useMemo(() => {
    if (isGitRepo || sessionDiffs.length === 0) return [];
    const normFolder = (folderPath || '').replace(/[\\/]+$/, '').toLowerCase();
    const map = new Map<
      string,
      { file: string; statusCode: string; additions: number; deletions: number; unifiedDiff: string }
    >();
    for (const d of sessionDiffs) {
      const cleanPath = d.filePath || '';
      const lower = cleanPath.toLowerCase();
      const rel =
        normFolder && lower.startsWith(normFolder)
          ? cleanPath.slice(normFolder.length).replace(/^[\\/]+/, '').replace(/\\/g, '/')
          : cleanPath.replace(/\\/g, '/');
      const existing = map.get(rel);
      const unified =
        d.unifiedDiff ||
        d.hunks.map((h) => h.lines.map((l) => `${l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' '}${l.text}`).join('\n')).join('\n');
      if (existing) {
        existing.additions += d.additions;
        existing.deletions += d.deletions;
        existing.unifiedDiff = unified || existing.unifiedDiff;
      } else {
        map.set(rel, {
          file: rel,
          statusCode: 'S',
          additions: d.additions,
          deletions: d.deletions,
          unifiedDiff: unified,
        });
      }
    }
    return Array.from(map.values());
  }, [isGitRepo, sessionDiffs, folderPath]);

  const displayedChangedFiles = isGitRepo
    ? gitStatus?.files || []
    : nonGitSessionEntries;

  const effectiveDiff = useMemo<CodeDiffPayload | null>(() => {
    if (isGitRepo) return activeDiff;
    if (nonGitSessionEntries.length === 0) return null;
    const filtered = selectedFile
      ? nonGitSessionEntries.filter((f) => f.file === selectedFile)
      : nonGitSessionEntries;
    if (filtered.length === 0) return null;
    return {
      branch: 'session',
      filePath: selectedFile || `${filtered.length} session file(s)`,
      additions: filtered.reduce((acc, f) => acc + f.additions, 0),
      deletions: filtered.reduce((acc, f) => acc + f.deletions, 0),
      unifiedDiff: filtered
        .map((f) => `--- a/${f.file}\n+++ b/${f.file}\n${f.unifiedDiff}`)
        .join('\n\n'),
      originalContent: '',
      modifiedContent: '',
    };
  }, [isGitRepo, activeDiff, nonGitSessionEntries, selectedFile]);

  const diffChunks = useMemo(
    () => (effectiveDiff ? groupDiffChunks(effectiveDiff.unifiedDiff) : []),
    [effectiveDiff]
  );

  const handleRunTermCommand = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cmd = termCommand.trim();
    if (!cmd) return;
    setIsTermRunning(true);
    const res = await window.kimaAPI?.code.runTerminal({
      sessionId: termSessionId,
      command: cmd,
      cwd: folderPath || undefined,
    });
    if (!res?.started) {
      setIsTermRunning(false);
      if (res?.error) setTermOutput((prev) => `${prev}\n${res.error}\n`);
    }
  };

  const handleCreateCheckpoint = async () => {
    if (!folderPath || !window.kimaAPI?.code) return;
    const cp = await window.kimaAPI.code.createCheckpoint({ folderPath });
    setCheckpoints((prev) => [cp, ...prev]);
    setDiffFeedback(`Saved "${cp.label}" (${cp.filesCount} files).`);
  };

  const handleRewindCheckpoint = async (cpId: string) => {
    const res = await window.kimaAPI?.code.rewindCheckpoint(cpId);
    setCpMenuOpen(false);
    if (res) {
      setDiffFeedback(res.message);
      await onRefreshGit();
    }
  };

  const handleStageFile = async (relFile: string) => {
    if (!folderPath || !window.kimaAPI?.code) return;
    const res = await window.kimaAPI.code.stageFile({ folderPath, filePath: relFile });
    setDiffFeedback(res.ok ? `Staged ${relFile}` : res.output);
    await onRefreshGit();
  };

  const handleRevertFile = async (relFile: string) => {
    if (!folderPath || !window.kimaAPI?.code) return;
    const res = await window.kimaAPI.code.revertFile({ folderPath, filePath: relFile });
    setDiffFeedback(res.ok ? `Reverted ${relFile}` : res.output);
    await onRefreshGit();
  };

  const dirtyCount = isGitRepo
    ? gitStatus?.dirtyCount ?? 0
    : nonGitSessionEntries.length;

  const renderDiffBlock = () => (
    <div data-code-panel="diff" className="flex flex-col min-w-0 bg-[#191918]">
      <div className="px-3 py-1.5 bg-[#1D1D1B] border-b border-white/[0.06] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileDiff className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
          <select
            aria-label="Changed file filter"
            value={selectedFile || ''}
            onChange={(e) => setSelectedFile(e.target.value || undefined)}
            className="h-6 px-2 rounded bg-[#141413] border border-white/[0.08] text-[11.5px] font-mono text-[#F5F5F4] outline-none max-w-[200px]"
          >
            <option value="">All changed files ({dirtyCount})</option>
            {displayedChangedFiles.map((f) => (
              <option key={f.file} value={f.file}>
                {f.file} (+{f.additions} -{f.deletions})
              </option>
            ))}
          </select>
          {effectiveDiff && (
            <span className="text-[11px] font-mono shrink-0">
              <span className="text-emerald-400">+{effectiveDiff.additions}</span>{' '}
              <span className="text-red-400">-{effectiveDiff.deletions}</span>
            </span>
          )}
        </div>
      </div>

      {/* Per-file Stage / Revert controls (or Session file list on non-Git folders) */}
      {displayedChangedFiles.length > 0 && (
        <div className="px-2.5 py-1.5 border-b border-white/[0.05] space-y-1 max-h-[120px] overflow-y-auto bg-[#161615]">
          {displayedChangedFiles.slice(0, 12).map((f) => (
            <div
              key={f.file}
              className="flex items-center justify-between gap-2 text-[11.5px] px-1.5 py-0.5 rounded hover:bg-white/[0.04]"
            >
              <button
                type="button"
                onClick={() => setSelectedFile(f.file)}
                className="flex items-center gap-1.5 min-w-0 text-left font-mono text-[#F5F5F4] cursor-pointer"
              >
                <span className="text-[10px] px-1 rounded bg-white/[0.08] text-[#A8A29E] shrink-0">
                  {f.statusCode}
                </span>
                <span className="truncate">{f.file}</span>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <span className="font-mono text-[10.5px] text-emerald-400">+{f.additions}</span>
                <span className="font-mono text-[10.5px] text-red-400">-{f.deletions}</span>
                {isGitRepo ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleStageFile(f.file)}
                      title="Stage file"
                      className="h-5 px-1.5 rounded bg-white/[0.07] hover:bg-white/[0.14] text-[10.5px] text-[#F5F5F4] cursor-pointer"
                    >
                      Stage
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRevertFile(f.file)}
                      title="Revert changes"
                      className="h-5 px-1.5 rounded bg-white/[0.07] hover:bg-white/[0.14] text-[10.5px] text-[#A8A29E] hover:text-[#F5F5F4] inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Undo2 className="w-2.5 h-2.5" />
                      <span>Revert</span>
                    </button>
                  </>
                ) : (
                  <span className="h-5 px-1.5 rounded bg-white/[0.06] text-[10px] text-[#A8A29E] inline-flex items-center">
                    Session
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {diffFeedback && (
        <div className="px-3 py-1 bg-[#222220] text-[11px] text-[#F5F5F4] border-b border-white/[0.05]">
          {diffFeedback}
        </div>
      )}

      <div className="flex-1 overflow-auto font-mono text-[11.5px] leading-[1.45] p-2 bg-[#141413]">
        {!effectiveDiff ? (
          <div className="py-5 text-center text-[#A8A29E]">
            No uncommitted working-tree changes in this folder.
          </div>
        ) : (
          diffChunks.map((chunk, idx) => {
            if (chunk.kind === 'context_block') {
              const isExpanded = Boolean(expandedBlocks[idx]);
              if (!isExpanded) {
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setExpandedBlocks((p) => ({ ...p, [idx]: true }))}
                    className="w-full px-3 py-0.5 text-left text-[11px] text-[#A8A29E] hover:text-[#F5F5F4] bg-white/[0.025] cursor-pointer"
                  >
                    ... {chunk.lines.length} unmodified lines (Click to expand)
                  </button>
                );
              }
              return (
                <div key={idx}>
                  {chunk.lines.map((l, li) => (
                    <div key={li} className="px-2.5 text-[#A8A29E] whitespace-pre-wrap break-all">
                      {l}
                    </div>
                  ))}
                </div>
              );
            }
            const line = chunk.text;
            const isAdd = line.startsWith('+') && !line.startsWith('+++');
            const isDel = line.startsWith('-') && !line.startsWith('---');
            const isHdr = line.startsWith('@@');
            return (
              <div
                key={idx}
                className={`px-2.5 whitespace-pre-wrap break-all ${
                  isAdd
                    ? 'bg-emerald-500/12 text-emerald-200 border-l-2 border-emerald-400'
                    : isDel
                      ? 'bg-red-500/12 text-red-200 border-l-2 border-red-400'
                      : isHdr
                        ? 'text-[#A8A29E] bg-white/[0.04]'
                        : 'text-[#F5F5F4]/80'
                }`}
              >
                {line || ' '}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  const filteredFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    if (!q) return fileTree;
    return fileTree
      .map((node) => {
        const selfMatch =
          node.name.toLowerCase().includes(q) ||
          node.relativePath.toLowerCase().includes(q);
        const matchingChildren = (node.children || []).filter(
          (ch) =>
            ch.name.toLowerCase().includes(q) ||
            ch.relativePath.toLowerCase().includes(q)
        );
        if (selfMatch) return node;
        if (matchingChildren.length > 0) {
          return { ...node, children: matchingChildren };
        }
        return null;
      })
      .filter((n): n is WorkspaceTreeNode => Boolean(n));
  }, [fileTree, fileFilter]);

  const filteredArtifacts = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    if (!q) return artifacts;
    return artifacts.filter(
      (a) =>
        a.title.toLowerCase().includes(q) || a.kind.toLowerCase().includes(q)
    );
  }, [artifacts, fileFilter]);

  const renderFilesBlock = () => (
    <div data-code-panel="files" className="p-3 bg-[#191918] space-y-2.5 min-w-0">
      <div className="flex items-center justify-between text-[12px] font-medium text-[#F5F5F4]">
        <span>Project Files</span>
        <span className="text-[11px] font-mono text-[#787872]">
          {folderPath ? folderPath.split(/[/\\]/).pop() : 'No folder'}
        </span>
      </div>
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-[#8E8E87] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={fileFilter}
          onChange={(e) => setFileFilter(e.target.value)}
          placeholder="Filter files..."
          aria-label="Filter files"
          className="w-full h-7 pl-8 pr-2.5 rounded-lg bg-[#141413] border border-white/[0.08] focus:border-white/[0.20] text-[12px] text-[#F5F5F4] placeholder-[#787872] outline-none"
        />
      </div>
      {filteredFiles.length === 0 ? (
        <p className="text-[11.5px] text-[#8E8E87]">
          {fileTree.length === 0
            ? 'Select a workspace folder to browse files cleanly.'
            : 'No matching workspace files.'}
        </p>
      ) : (
        <div className="space-y-0.5 max-h-[260px] overflow-y-auto font-mono text-[11.5px]">
          {filteredFiles.map((node) => (
            <div key={node.relativePath} className="space-y-0.5">
              <div className="group flex items-center gap-1 rounded hover:bg-white/[0.05] pr-1">
                <button
                  type="button"
                  onClick={() => {
                    if (node.isDir) return;
                    if (onOpenFile) onOpenFile(node.relativePath);
                    else onAttachFileRef?.(node.relativePath);
                  }}
                  className="flex-1 min-w-0 px-2 py-1 flex items-center gap-2 text-left text-[#DEDED9] cursor-pointer"
                >
                  {node.isDir ? (
                    <Folder className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-[#9B9B96] shrink-0" />
                  )}
                  <span className="truncate">{node.name}</span>
                </button>
                {!node.isDir && onAttachFileRef && (
                  <button
                    type="button"
                    onClick={() => onAttachFileRef(node.relativePath)}
                    title="Reference in chat (@)"
                    className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded text-[10px] text-[#A8A29E] hover:text-[#F5F5F4] cursor-pointer"
                  >
                    @
                  </button>
                )}
              </div>
              {node.children &&
                node.children.slice(0, 12).map((ch) => (
                  <div
                    key={ch.relativePath}
                    className="group flex items-center gap-1 rounded hover:bg-white/[0.05] pr-1"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (ch.isDir) return;
                        if (onOpenFile) onOpenFile(ch.relativePath);
                        else onAttachFileRef?.(ch.relativePath);
                      }}
                      className="flex-1 min-w-0 pl-6 pr-2 py-0.5 flex items-center gap-2 text-left text-[#A8A8A1] cursor-pointer"
                    >
                      {ch.isDir ? (
                        <Folder className="w-3 h-3 text-[#A8A29E] shrink-0" />
                      ) : (
                        <FileText className="w-3 h-3 text-[#787872] shrink-0" />
                      )}
                      <span className="truncate">{ch.name}</span>
                    </button>
                    {!ch.isDir && onAttachFileRef && (
                      <button
                        type="button"
                        onClick={() => onAttachFileRef(ch.relativePath)}
                        title="Reference in chat (@)"
                        className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded text-[10px] text-[#A8A29E] hover:text-[#F5F5F4] cursor-pointer"
                      >
                        @
                      </button>
                    )}
                  </div>
                ))}
            </div>
          ))}
        </div>
      )}

      {filteredArtifacts.length > 0 && (
        <div className="pt-2 border-t border-white/[0.07] space-y-1">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#8E8E87]">
            Artifacts ({filteredArtifacts.length})
          </div>
          <div className="space-y-0.5 max-h-[150px] overflow-y-auto">
            {filteredArtifacts.map((art) => (
              <button
                key={art.id}
                type="button"
                onClick={() => onOpenArtifact?.(art.id)}
                className="w-full px-2 py-1 rounded hover:bg-white/[0.05] flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <span className="text-[11.5px] text-[#E7E5E4] truncate">
                  {art.title}
                </span>
                <span className="text-[10px] font-mono text-[#8E8E87] shrink-0">
                  {art.tag || art.kind}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const renderTerminalBlock = () => (
    <div data-code-panel="terminal" className="flex flex-col min-w-0 flex-1 bg-[#141413]">
      <div className="px-3 py-1.5 bg-[#1D1D1B] border-b border-white/[0.06] flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#F5F5F4]">
          <Terminal className="w-3.5 h-3.5 text-[#A8A29E]" />
          <span>Terminal</span>
        </span>
        <div className="flex items-center gap-1">
          {isTermRunning && (
            <button
              type="button"
              onClick={() => void window.kimaAPI?.code.stopTerminal(termSessionId)}
              className="h-6 px-2 rounded bg-[#2A2A27] text-[#F5F5F4] text-[11px] inline-flex items-center gap-1 cursor-pointer"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              <span>Stop</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setTermOutput('')}
            className="h-6 px-2 rounded bg-[#262624] text-[11px] text-[#A8A29E] hover:text-[#F5F5F4] cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      <div
        ref={termScrollRef}
        className="flex-1 min-h-[220px] overflow-y-auto px-3 pt-3 pb-2.5 font-mono text-[11.5px] leading-[1.45] text-[#F5F5F4]/90 whitespace-pre-wrap break-all"
      >
        {termOutput || 'Run a build, test, or git command below...'}
      </div>

      <form
        onSubmit={(e) => void handleRunTermCommand(e)}
        className="px-2.5 py-2 border-t border-white/[0.06] flex items-center gap-1.5 bg-[#191918] shrink-0"
      >
        <ChevronRight className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
        <input
          type="text"
          aria-label="Terminal command"
          value={termCommand}
          onChange={(e) => setTermCommand(e.target.value)}
          placeholder="npm run dev, npx tsc --noEmit, git status..."
          className="flex-1 min-w-0 bg-transparent text-[12px] font-mono text-[#F5F5F4] outline-none"
        />
        <button
          type="submit"
          aria-label="Run command"
          className="h-6 px-2.5 rounded bg-[#F5F5F4] hover:bg-white text-[#191918] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
        >
          <Play className="w-2.5 h-2.5 fill-current" />
          <span>Run</span>
        </button>
      </form>
    </div>
  );

  return (
    <section
      aria-label="KIMA Developer Workspace"
      className="h-full flex flex-col bg-[#191918] border-l border-white/[0.08] min-w-0 overflow-hidden"
    >
      {/* Single Clean Tab Bar + Monochrome Checkpoint, Audit, Close */}
      <div className="h-[42px] px-2 border-b border-white/[0.08] bg-[#161615] flex items-center justify-between gap-1.5 shrink-0 min-w-0">
        <div
          role="tablist"
          aria-label="Developer workspace tabs"
          className="no-scrollbar flex items-center gap-0.5 overflow-x-auto min-w-0"
        >
          {(
            [
              ['changes', `Changes (${dirtyCount})`],
              ['files', 'Files'],
              ['terminal', 'Terminal'],
              ['browser', 'Browser'],
            ] as Array<[DevMainTab, string]>
          ).map(([tabId, label]) => (
            <button
              key={tabId}
              type="button"
              role="tab"
              aria-selected={activeTab === tabId}
              onClick={() => setActiveTab(tabId)}
              className={`h-7 px-2 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === tabId
                  ? 'bg-[#2A2A27] text-[#F5F5F4]'
                  : 'text-[#A8A29E] hover:text-[#F5F5F4] hover:bg-white/[0.04]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 relative shrink-0">
          <div className="relative">
            <button
              type="button"
              onClick={() => setCpMenuOpen((o) => !o)}
              aria-label="Checkpoints and Rewind"
              title="Shadow Checkpoints & Rewind"
              className="w-7 h-7 rounded-lg hover:bg-white/[0.06] text-[#A8A29E] hover:text-[#F5F5F4] inline-flex items-center justify-center cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
            </button>

            {cpMenuOpen && (
              <div
                role="menu"
                aria-label="Workspace checkpoints"
                className="absolute right-0 top-full mt-1.5 w-64 rounded-xl bg-[#222220] border border-white/[0.11] shadow-[0_20px_48px_rgba(0,0,0,0.68)] p-1.5 z-50 space-y-1"
              >
                <button
                  type="button"
                  onClick={() => void handleCreateCheckpoint()}
                  className="w-full px-2.5 h-8 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12px] font-medium flex items-center justify-center cursor-pointer"
                >
                  + Save Shadow Checkpoint
                </button>
                <div className="max-h-40 overflow-y-auto space-y-0.5 pt-1">
                  {checkpoints.length === 0 ? (
                    <div className="px-2 py-2 text-[11px] text-[#A8A29E]">
                      No saved checkpoints yet.
                    </div>
                  ) : (
                    checkpoints.map((cp) => (
                      <button
                        key={cp.id}
                        type="button"
                        onClick={() => void handleRewindCheckpoint(cp.id)}
                        className="w-full px-2 py-1.5 rounded-lg hover:bg-[#353532] flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-[11.5px] text-[#F5F5F4] truncate">
                            {cp.label}
                          </div>
                          <div className="text-[10px] text-[#A8A29E]">
                            {cp.filesCount} files
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[10.5px] text-[#A8A29E] shrink-0">
                          <RotateCcw className="w-3 h-3" />
                          Rewind
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setOverviewMenuOpen((o) => !o)}
              aria-label="Workspace overview"
              title="Overview"
              className="h-7 px-2 rounded-lg hover:bg-white/[0.06] text-[#A8A29E] hover:text-[#F5F5F4] inline-flex items-center gap-1 text-[11px] cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Overview</span>
            </button>
            {overviewMenuOpen && (
              <div
                role="menu"
                aria-label="Workspace quick overview"
                className="absolute right-0 top-full mt-1.5 w-48 rounded-xl bg-[#222220] border border-white/[0.11] shadow-[0_20px_48px_rgba(0,0,0,0.68)] p-1 z-50 space-y-0.5"
              >
                {(
                  [
                    ['changes', 'Review Changes'],
                    ['files', 'Project Files'],
                    ['terminal', 'Terminal'],
                    ['browser', 'Live Preview'],
                  ] as Array<[DevMainTab, string]>
                ).map(([tId, tLabel]) => (
                  <button
                    key={tId}
                    type="button"
                    onClick={() => {
                      setActiveTab(tId);
                      setOverviewMenuOpen(false);
                    }}
                    className={`w-full px-2.5 h-7 rounded-lg text-left text-[12px] cursor-pointer ${
                      activeTab === tId
                        ? 'bg-[#353532] text-[#F5F5F4]'
                        : 'text-[#C8C8C2] hover:bg-white/[0.06]'
                    }`}
                  >
                    {tLabel}
                  </button>
                ))}
                {(onOpenSideQuestion || onOpenTeamMonitor) && (
                  <div className="my-1 border-t border-white/[0.08]" />
                )}
                {onOpenSideQuestion && (
                  <button
                    type="button"
                    onClick={() => {
                      setOverviewMenuOpen(false);
                      onOpenSideQuestion();
                    }}
                    className="w-full px-2.5 h-7 rounded-lg text-left text-[12px] text-[#C8C8C2] hover:bg-white/[0.06] cursor-pointer"
                  >
                    Side Question
                  </button>
                )}
                {onOpenTeamMonitor && (
                  <button
                    type="button"
                    onClick={() => {
                      setOverviewMenuOpen(false);
                      onOpenTeamMonitor();
                    }}
                    className="w-full px-2.5 h-7 rounded-lg text-left text-[12px] text-[#C8C8C2] hover:bg-white/[0.06] cursor-pointer"
                  >
                    Team Monitor
                  </button>
                )}
                <button
                  type="button"
                  data-testid="open-worktree-arena-btn"
                  onClick={() => {
                    setOverviewMenuOpen(false);
                    setArenaOpen((p) => !p);
                  }}
                  className="w-full px-2.5 h-7 rounded-lg text-left text-[12px] text-[#C8C8C2] hover:bg-white/[0.06] cursor-pointer flex items-center gap-1.5"
                >
                  <GitBranch className="w-3 h-3 text-[#A8A29E]" />
                  <span>Worktree Arena</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={async () => {
              if (!folderPath || !window.kimaAPI?.code) return;
              const rep = await window.kimaAPI.code.securityAudit(folderPath);
              setAuditReport(rep);
            }}
            aria-label="Security Audit"
            title="Security & Code Review Audit"
            className="w-7 h-7 rounded-lg hover:bg-white/[0.06] text-[#A8A29E] hover:text-[#F5F5F4] inline-flex items-center justify-center cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClosePane}
            aria-label="Close developer panels"
            className="w-7 h-7 rounded-lg text-[#A8A29E] hover:text-[#F5F5F4] hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {arenaOpen && (
        <div
          data-testid="worktree-arena-panel"
          className="px-3 py-2.5 border-b border-white/[0.08] bg-[#222220] space-y-2 shrink-0"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#F5F5F4]">
              <GitBranch className="w-3.5 h-3.5 text-[#A8A29E]" />
              <span>Worktree Arena (Parallel Approaches)</span>
            </div>
            <div className="flex items-center gap-1.5">
              {!arenaSession && (
                <button
                  type="button"
                  data-testid="start-worktree-arena-btn"
                  onClick={async () => {
                    if (!folderPath || !window.kimaAPI?.code?.createWorktreeArena) return;
                    const res = await window.kimaAPI.code.createWorktreeArena({
                      repoRoot: folderPath,
                    });
                    if (res.ok && res.arena) {
                      setArenaSession(res.arena);
                      setArenaStatusMsg(null);
                    } else {
                      setArenaStatusMsg(res.error || 'Could not start Worktree Arena.');
                    }
                  }}
                  className="h-6 px-2.5 rounded-md bg-[#F5F5F4] hover:bg-white text-[#191918] text-[11px] font-medium cursor-pointer"
                >
                  Create 2 Lanes
                </button>
              )}
              <button
                type="button"
                onClick={() => setArenaOpen(false)}
                aria-label="Close Worktree Arena"
                className="text-[#A8A29E] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {arenaSession && (
            <div className="grid grid-cols-2 gap-2">
              {[arenaSession.laneA, arenaSession.laneB].map((lane, idx) => {
                const other = idx === 0 ? arenaSession.laneB : arenaSession.laneA;
                return (
                  <div
                    key={lane.branch}
                    className="rounded-lg bg-[#191918] border border-white/[0.08] p-2 space-y-1.5"
                  >
                    <div className="text-[11.5px] font-medium text-[#F5F5F4]">
                      {lane.label}
                    </div>
                    <div className="text-[10.5px] font-mono text-[#A8A29E] truncate">
                      {lane.branch}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.kimaAPI?.code?.mergeArenaWinner) return;
                        const r = await window.kimaAPI.code.mergeArenaWinner({
                          repoRoot: arenaSession.repoRoot,
                          winnerBranch: lane.branch,
                          winnerPath: lane.path,
                          loserBranch: other.branch,
                          loserPath: other.path,
                        });
                        setArenaStatusMsg(r.output);
                        if (r.ok) {
                          setArenaSession(null);
                          void onRefreshGit();
                        }
                      }}
                      data-testid={`merge-winner-btn-${idx}`}
                      className="w-full h-6 rounded bg-[#2E2E2B] hover:bg-[#3A3A36] border border-white/[0.10] text-[11px] text-[#F5F5F4] inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <GitMerge className="w-3 h-3" />
                      <span>Merge Winner</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {arenaStatusMsg && (
            <div className="text-[11px] text-[#A8A29E]">{arenaStatusMsg}</div>
          )}
        </div>
      )}

      {auditReport && (
        <div
          data-testid="security-audit-banner"
          className="px-3 py-2 border-b border-white/[0.08] bg-[#222220] space-y-1.5 shrink-0"
        >
          <div className="flex items-center justify-between text-[11.5px]">
            <span className="font-medium text-[#F5F5F4]">
              Security &amp; Code Review ({auditReport.filesScanned} files ·{' '}
              {auditReport.findings.length} finding(s))
            </span>
            <button
              type="button"
              onClick={() => setAuditReport(null)}
              className="text-[#A8A29E] hover:text-[#F5F5F4] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {auditReport.findings.length === 0 ? (
            <div className="text-[11px] text-[#A8A29E]">
              No high/medium security issues detected.
            </div>
          ) : (
            <div className="space-y-1 max-h-24 overflow-y-auto">
              {auditReport.findings.slice(0, 5).map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-2 text-[11px] bg-[#191918] px-2 py-1 rounded border border-white/[0.06]"
                >
                  <span className="truncate text-[#F5F5F4]">
                    <strong className="text-[#A8A29E] uppercase mr-1">
                      [{f.severity}]
                    </strong>
                    {f.file}:{f.line} — {f.title}
                  </span>
                  {onFixSecurityFinding && (
                    <button
                      type="button"
                      onClick={() =>
                        onFixSecurityFinding(
                          `Fix security finding in ${f.file}:${f.line} (${f.title}). Recommendation: ${f.recommendation}`
                        )
                      }
                      className="text-[#F5F5F4] hover:underline shrink-0 cursor-pointer"
                    >
                      Fix
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Single Clean Content Area */}
      {activeTab === 'browser' ? (
        <KimaBrowserPane
          initialUrl={previewUrl}
          logs={devLogs}
          browserActions={browserActions}
          onAskAboutPage={(ctx) => onAskAboutBrowserPage?.(ctx)}
          onAttachScreenshot={onAttachCapture}
        />
      ) : activeTab === 'files' ? (
        <div className="flex-1 overflow-y-auto">{renderFilesBlock()}</div>
      ) : activeTab === 'terminal' ? (
        <div className="flex-1 flex flex-col min-h-0">{renderTerminalBlock()}</div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">{renderDiffBlock()}</div>
      )}
    </section>
  );
};
