import React, { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  ExternalLink,
  FileDiff,
  FilePlus2,
  FileText,
  FolderSearch,
  Globe,
  HelpCircle,
  History,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ApprovalDecisionChoice,
  ApprovalResolutionPayload,
  ClarificationCardData,
  ExecutionTraceSummary,
  ExplorationGroup,
  InlineDiffCardData,
  LensMode,
  LivePreviewCardData,
  LiveProgressChecklistItem,
  SkillAuditEntry,
  WorkedStepItem,
  WriteApprovalRequest,
} from '../types/app';

export const ExplorationCard: React.FC<{ explorations: ExplorationGroup }> = ({
  explorations,
}) => {
  const [open, setOpen] = useState(false);
  const items = Array.isArray(explorations?.items) ? explorations.items : [];
  if (!explorations || items.length === 0) return null;

  return (
    <div data-testid="exploration-tree" className="mb-2.5">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className="inline-flex items-center gap-1.5 text-[12px] text-[#9B9B96] hover:text-[#F5F5F4] py-0.5 cursor-pointer"
      >
        <FolderSearch className="w-3.5 h-3.5 text-[#8E8E87]" />
        <span>
          Exploring {explorations.filesCount ?? items.length} file(s),{' '}
          {explorations.foldersCount ?? 0} folder(s),{' '}
          {explorations.searchesCount ?? 0} search(es)
        </span>
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>

      {open && (
        <div className="mt-1 ml-2 pl-3.5 border-l border-white/[0.10] space-y-1 text-[12px] text-[#A8A8A1]">
          {items.map((item, idx) => (
            <div key={item.id || idx} className="truncate font-mono text-[11.5px]">
              {item.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const WorkedStepsCard: React.FC<{
  steps: WorkedStepItem[];
  totalDurationMs?: number;
  lensMode: LensMode;
  onZoomImage?: (url: string, title: string) => void;
}> = ({ steps, totalDurationMs, lensMode, onZoomImage }) => {
  const [open, setOpen] = useState(lensMode === 'developer');
  const [commandsOpen, setCommandsOpen] = useState(false);
  if (!steps || steps.length === 0) return null;

  const secs = Math.max(1, Math.round((totalDurationMs ?? 2000) / 1000));
  const commandSteps = steps.filter((s) => s.kind === 'command' || s.kind === 'check');
  const nonCommandSteps = steps.filter((s) => s.kind !== 'command' && s.kind !== 'check');
  const cmdDurationMs = commandSteps.reduce((acc, s) => acc + (s.durationMs || 0), 0);
  const cmdFailedCount = commandSteps.filter((s) => s.status === 'failed').length;

  const iconForStep = (st: WorkedStepItem) => {
    switch (st.kind) {
      case 'command':
        return <Terminal className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
      case 'check':
        return st.status === 'failed' ? (
          <X className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
        ) : (
          <CheckCircle2 className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
        );
      case 'created':
        return <FilePlus2 className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />;
      case 'edited':
        return <FileDiff className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />;
      case 'subagent':
        return <Bot className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
      case 'browser':
        return <Globe className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
      case 'checkpoint':
        return <History className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
      case 'read':
      default:
        return <FileText className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />;
    }
  };

  return (
    <div data-testid="worked-steps-card" className="mb-2.5">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className="inline-flex items-center gap-1.5 text-[12px] text-[#9B9B96] hover:text-[#F5F5F4] py-0.5 cursor-pointer"
      >
        <span>
          Worked for {steps.length} step{steps.length === 1 ? '' : 's'} · {secs}s
        </span>
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>

      {open && (
        <div className="mt-1.5 rounded-xl bg-[#1D1D1B] border border-white/[0.08] px-3 py-2 space-y-1.5">
          {nonCommandSteps.map((st) => (
            <div key={st.id} className="flex items-center justify-between gap-2 text-[12px]">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {iconForStep(st)}
                <span className="text-[#E6E6E1] truncate">{st.label}</span>
                {st.additions !== undefined && (
                  <span className="font-mono text-[11px] text-emerald-400 shrink-0">
                    +{st.additions}
                  </span>
                )}
                {st.deletions !== undefined && st.deletions > 0 && (
                  <span className="font-mono text-[11px] text-red-400 shrink-0">
                    -{st.deletions}
                  </span>
                )}
              </div>

              {st.thumbnailDataUrl && (
                <button
                  type="button"
                  onClick={() => onZoomImage?.(st.thumbnailDataUrl!, st.label)}
                  title="Zoom verification capture"
                  className="shrink-0 rounded-md overflow-hidden border border-white/[0.12] hover:border-white/[0.35] transition-colors cursor-pointer"
                >
                  <img
                    src={st.thumbnailDataUrl}
                    alt={st.label}
                    className="w-11 h-7 object-cover block"
                  />
                </button>
              )}
            </div>
          ))}

          {commandSteps.length > 0 && (
            <div className="pt-0.5">
              <button
                type="button"
                data-testid="collapsed-commands-toggle"
                onClick={() => setCommandsOpen((p) => !p)}
                className="w-full flex items-center justify-between gap-2 py-1 text-[12px] text-[#A8A29E] hover:text-[#F5F5F4] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Terminal className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                  <span className="text-[#E6E6E1]">
                    Ran {commandSteps.length} command{commandSteps.length === 1 ? '' : 's'}
                  </span>
                  <span className="font-mono text-[11px] text-[#787872]">
                    {Math.max(1, Math.round(cmdDurationMs / 1000))}s
                    {cmdFailedCount > 0 ? ` · ${cmdFailedCount} failed` : ''}
                  </span>
                </span>
                {commandsOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>

              {commandsOpen && (
                <div className="mt-1 pl-4 border-l border-white/[0.08] space-y-1">
                  {commandSteps.map((st) => (
                    <div key={st.id} className="flex items-center justify-between gap-2 text-[11.5px]">
                      <div className="flex items-center gap-2 min-w-0">
                        {iconForStep(st)}
                        <span className="text-[#DEDED9] truncate">{st.label}</span>
                        {st.command && (
                          <code className="font-mono text-[10.5px] text-[#8E8E87] bg-[#141413] px-1.5 py-0.5 rounded truncate max-w-[240px]">
                            {st.command}
                          </code>
                        )}
                      </div>
                      <span className="font-mono text-[10.5px] text-[#787872] shrink-0">
                        {st.durationMs ? `${st.durationMs}ms` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const ExecutionTraceCard: React.FC<{ trace: ExecutionTraceSummary }> = ({ trace }) => {
  const [open, setOpen] = useState(!trace.passed);
  return (
    <div
      data-testid="execution-trace-card"
      className="my-2.5 rounded-xl bg-[#222220] border border-white/[0.09] overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#2A2A27] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
          <span className="text-[12.5px] font-medium text-[#F5F5F4] truncate">
            Execution Trace · {trace.passed ? 'Verified' : 'Attention needed'}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-mono text-[#A8A29E] shrink-0">
          <span>{trace.totalDurationMs}ms</span>
          {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </div>
      </button>

      {open && (
        <div className="px-3.5 py-2.5 border-t border-white/[0.07] bg-[#191918] space-y-1.5">
          <div className="text-[11.5px] text-[#A8A29E] mb-1">{trace.verdict}</div>
          {trace.steps.map((st) => (
            <div key={st.id} className="flex items-center justify-between gap-2 text-[12px]">
              <div className="flex items-center gap-2 min-w-0">
                {st.status === 'passed' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
                ) : st.status === 'failed' ? (
                  <X className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                ) : (
                  <Circle className="w-3.5 h-3.5 text-[#787872] shrink-0" />
                )}
                <span className="text-[#E6E6E1] truncate">{st.label}</span>
              </div>
              <span className="font-mono text-[11px] text-[#787872] shrink-0">
                {st.durationMs}ms
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const InlineDiffCard: React.FC<{
  diff: InlineDiffCardData;
  defaultExpanded?: boolean;
}> = ({ diff, defaultExpanded = true }) => {
  const [open, setOpen] = useState(defaultExpanded);
  const fileName = diff.filePath.split(/[/\\]/).pop() || diff.filePath;

  return (
    <div
      data-testid="inline-diff-card"
      className="my-2.5 rounded-xl bg-[#161615] border border-white/[0.09] overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className="w-full px-3 py-2 bg-[#1D1D1B] hover:bg-[#232320] flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <FileDiff className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
          <span className="font-mono text-[12px] text-[#F5F5F4] truncate">
            {fileName}
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] shrink-0">
          <span className="text-emerald-400">+{diff.additions}</span>
          <span className="text-red-400">-{diff.deletions}</span>
          {open ? <ChevronDown className="w-3.5 h-3.5 text-[#8E8E87]" /> : <ChevronRight className="w-3.5 h-3.5 text-[#8E8E87]" />}
        </div>
      </button>

      {open && (
        <div className="max-h-[240px] overflow-y-auto font-mono text-[11.5px] leading-[1.5]">
          {(diff.hunks || []).map((h, hIdx) => (
            <div key={hIdx}>
              <div className="px-3 py-0.5 bg-[#1D1D1B] text-[#A8A29E] text-[11px] border-y border-white/[0.05]">
                {h.header || '@@ -1 +1 @@'}
              </div>
              {(h.lines || []).map((line, lIdx) => (
                <div
                  key={lIdx}
                  className={`px-3 py-0.5 flex gap-3 whitespace-pre ${
                    line.kind === 'add'
                      ? 'bg-emerald-500/12 text-emerald-200'
                      : line.kind === 'del'
                        ? 'bg-red-500/12 text-red-200'
                        : 'text-[#9B9B96]'
                  }`}
                >
                  <span className="w-8 text-right text-[#6E6E68] select-none shrink-0">
                    {line.kind === 'add' ? line.newNum : line.oldNum ?? ''}
                  </span>
                  <span className="select-none shrink-0">
                    {line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' '}
                  </span>
                  <span className="break-all whitespace-pre-wrap">{line.text}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const LivePreviewCard: React.FC<{
  preview: LivePreviewCardData;
  onOpenBrowser: (url: string) => void;
}> = ({ preview, onOpenBrowser }) => (
  <div
    data-testid="live-preview-card"
    className="my-3 rounded-2xl bg-[#222220] border border-white/[0.10] overflow-hidden max-w-[440px]"
  >
    {preview.screenshotDataUrl && (
      <div className="w-full h-[180px] bg-[#141413] overflow-hidden border-b border-white/[0.08]">
        <img
          src={preview.screenshotDataUrl}
          alt={preview.title}
          className="w-full h-full object-cover object-top"
        />
      </div>
    )}
    <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-[#F5F5F4] truncate">
          {preview.title}
        </div>
        <div className="text-[11.5px] font-mono text-[#8E8E87] truncate">
          {preview.url}
        </div>
      </div>
      <button
        type="button"
        onClick={() => onOpenBrowser(preview.url)}
        className="h-8 px-3.5 rounded-xl bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12px] font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
      >
        <span>Open</span>
        <ExternalLink className="w-3 h-3" />
      </button>
    </div>
  </div>
);

export const ClarificationCard: React.FC<{
  card: ClarificationCardData;
  onSubmit: (answers: Record<string, string>) => void;
  onSkip: () => void;
}> = ({ card, onSubmit, onSkip }) => {
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = { ...(card.submittedAnswers ?? {}) };
    if (!card.submittedAnswers) {
      for (const q of card.questions) {
        const rec = q.options.find((o) => o.recommended) ?? q.options[0];
        if (rec) initial[q.id] = rec.label;
      }
    }
    return initial;
  });

  const isDone = Boolean(card.submittedAnswers || card.skipped);

  return (
    <div
      data-testid="clarification-card"
      className="my-3 rounded-xl bg-[#222220] border border-white/[0.08] p-4 space-y-3"
    >
      <div className="flex items-center gap-2 text-[13.5px] font-medium text-[#F5F5F4]">
        <HelpCircle className="w-4 h-4 text-[#A8A29E]" />
        <span>{card.title}</span>
      </div>

      <div className="space-y-3">
        {card.questions.map((q) => (
          <div key={q.id} className="space-y-1.5">
            <div className="text-[12.5px] text-[#F5F5F4] font-medium">{q.prompt}</div>
            <div className="space-y-1">
              {q.options.map((opt) => {
                const selected = answers[q.id] === opt.label;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isDone}
                    onClick={() =>
                      setAnswers((prev) => ({ ...prev, [q.id]: opt.label }))
                    }
                    className={`w-full px-3 py-2 rounded-lg border text-left transition-colors flex items-center justify-between gap-2 ${
                      selected
                        ? 'bg-[#2A2A27] border-[#F5F5F4]/35 text-[#F5F5F4]'
                        : 'bg-[#191918] border-white/[0.08] text-[#A8A29E] hover:border-white/[0.16] hover:text-[#F5F5F4]'
                    } ${isDone ? 'opacity-75 cursor-default' : 'cursor-pointer'}`}
                  >
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium flex items-center gap-2 flex-wrap">
                        <span>{opt.label}</span>
                        {opt.recommended && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#2E2E2B] text-[#E7E5E4] font-medium">
                            Recommended
                          </span>
                        )}
                      </div>
                      {opt.description && (
                        <div className="text-[11px] text-[#A8A29E] mt-0.5">
                          {opt.description}
                        </div>
                      )}
                    </div>
                    {selected && <Check className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {!isDone && (
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onSkip}
            className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-[12px] text-[#D4D4CE] cursor-pointer"
          >
            Skip
          </button>
          <button
            type="button"
            onClick={() => onSubmit(answers)}
            className="h-8 px-4 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12.5px] font-medium cursor-pointer"
          >
            Submit
          </button>
        </div>
      )}
    </div>
  );
};

export const ChecklistCard: React.FC<{
  items: LiveProgressChecklistItem[];
  elapsedMs?: number;
}> = ({ items, elapsedMs }) => {
  if (!items || items.length === 0) return null;
  const active = items.find((i) => i.status === 'in_progress');
  const secs = elapsedMs ? `${(elapsedMs / 1000).toFixed(1)}s` : '';

  return (
    <div
      data-testid="live-progress-checklist"
      className="my-2.5 py-2 border-t border-white/[0.08] space-y-1.5"
    >
      {items.map((item) => (
        <div key={item.id} className="flex items-center justify-between gap-2 text-[12px]">
          <div className="flex items-center gap-2 min-w-0">
            {item.status === 'done' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
            ) : item.status === 'in_progress' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F5F5F4] shrink-0" />
            ) : (
              <Circle className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
            )}
            <span
              className={
                item.status === 'done' ? 'text-[#A8A29E] line-through' : 'text-[#F5F5F4]'
              }
            >
              {item.title}
            </span>
          </div>
        </div>
      ))}
      {active && secs && (
        <div className="pt-1 text-[11px] font-mono text-[#A8A29E]">
          Running {active.activeTool || active.title} · {secs}
        </div>
      )}
    </div>
  );
};

export const SkillsAuditCard: React.FC<{ entries: SkillAuditEntry[] }> = ({ entries }) => {
  const [open, setOpen] = useState(false);
  if (!entries || entries.length === 0) return null;

  return (
    <div
      data-testid="session-skills-audit"
      className="mt-2 pt-2 border-t border-white/[0.08]"
    >
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className="w-full py-1 flex items-center justify-between text-[12px] text-[#A8A29E] hover:text-[#F5F5F4] cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5">
          <Wrench className="w-3 h-3 text-[#A8A29E]" />
          <span>Session Skills &amp; Tools Audit ({entries.length})</span>
        </span>
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>

      {open && (
        <div className="mt-1 divide-y divide-white/[0.06] text-[11.5px]">
          {entries.map((e, i) => (
            <div key={i} className="py-1.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="font-medium text-[#F5F5F4]">{e.name}</span>
                <span className="text-[#A8A29E] ml-2">({e.whereUsed})</span>
                <div className="text-[#A8A29E] text-[11px]">{e.whatDid}</div>
              </div>
              <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-white/[0.06] text-[#A8A29E] shrink-0">
                {e.kind}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const SmartApprovalCard: React.FC<{
  request: WriteApprovalRequest;
  lensMode: LensMode;
  busy?: boolean;
  onResolve: (payload: ApprovalResolutionPayload) => void;
}> = ({ request, lensMode, busy = false, onResolve }) => {
  const [selectedChoice, setSelectedChoice] = useState<ApprovalDecisionChoice>('once');
  const [redirectText, setRedirectText] = useState('');
  const [showDetails, setShowDetails] = useState(lensMode === 'developer');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (busy) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === '1') setSelectedChoice('once');
      else if (e.key === '2') setSelectedChoice('conversation');
      else if (e.key === '3') setSelectedChoice('always');
      else if (e.key === '4') setSelectedChoice('deny_redirect');
      else if (e.key === 'Enter' && selectedChoice !== 'deny_redirect') {
        e.preventDefault();
        onResolve({ approved: true, choice: selectedChoice });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, selectedChoice, onResolve]);

  const choices: Array<{ id: ApprovalDecisionChoice; num: string; label: string }> = [
    { id: 'once', num: '1', label: 'Yes, allow this time' },
    {
      id: 'conversation',
      num: '2',
      label: 'Yes, and always allow this action in this conversation',
    },
    { id: 'always', num: '3', label: 'Yes, and always allow this action' },
    { id: 'deny_redirect', num: '4', label: 'No (tell KIMA what to do instead)' },
  ];

  return (
    <div
      role="region"
      data-testid="smart-approval-card"
      aria-label="Action confirmation required"
      className="my-3 rounded-xl bg-[#222220] border border-white/[0.12] p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/[0.08] flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4 h-4 text-[#F5F5F4]" />
          </div>
          <div className="min-w-0">
            <div className="text-[13.5px] font-medium text-[#F5F5F4]">
              {request.actionTitle}
            </div>
            <div className="text-[12px] text-[#A8A29E] break-words">
              {request.serverName} · {request.summary}
            </div>
          </div>
        </div>

        {lensMode === 'knowledge' && (
          <button
            type="button"
            onClick={() => setShowDetails((p) => !p)}
            className="text-[11px] px-2 py-0.5 rounded bg-white/[0.06] text-[#D4D4CE] hover:text-white shrink-0 cursor-pointer"
          >
            {showDetails ? 'Hide details' : 'Show details'}
          </button>
        )}
      </div>

      {showDetails && (request.commandPreview || request.details.length > 0) && (
        <div className="rounded-lg bg-[#191918] border border-white/[0.08] p-2.5 space-y-1 text-[11.5px] font-mono">
          {request.commandPreview && (
            <div className="text-[#F5F5F4] break-all">{request.commandPreview}</div>
          )}
          {request.details.map((d, idx) => (
            <div key={idx} className="flex gap-2 text-[#A8A29E]">
              <span className="text-[#787872] min-w-[78px] shrink-0">{d.label}:</span>
              <span className="break-all">{d.value}</span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1">
        {choices.map((ch) => {
          const active = selectedChoice === ch.id;
          return (
            <button
              key={ch.id}
              type="button"
              disabled={busy}
              onClick={() => setSelectedChoice(ch.id)}
              className={`w-full px-3 py-1.5 rounded-lg border text-left flex items-center gap-2.5 text-[12.5px] transition-colors cursor-pointer ${
                active
                  ? 'bg-[#2A2A27] border-[#F5F5F4]/35 text-[#F5F5F4]'
                  : 'bg-[#191918] border-white/[0.08] text-[#A8A29E] hover:border-white/[0.16] hover:text-[#F5F5F4]'
              }`}
            >
              <span className="w-5 h-5 rounded-md bg-white/[0.07] text-[11px] font-mono flex items-center justify-center shrink-0">
                {ch.num}
              </span>
              <span className="flex-1">{ch.label}</span>
              {active && <ShieldCheck className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />}
            </button>
          );
        })}
      </div>

      {selectedChoice === 'deny_redirect' && (
        <input
          type="text"
          value={redirectText}
          onChange={(e) => setRedirectText(e.target.value)}
          placeholder="Tell KIMA what to do instead..."
          className="w-full h-9 px-3 rounded-xl bg-[#191918] border border-white/[0.12] text-[12.5px] text-[#F5F5F4] outline-none"
        />
      )}

      <div className="flex items-center justify-end gap-2 pt-0.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => onResolve({ approved: false, choice: 'once' })}
          className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-[12px] text-[#D4D4CE] cursor-pointer"
        >
          Skip
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            onResolve(
              selectedChoice === 'deny_redirect'
                ? {
                    approved: false,
                    choice: 'deny_redirect',
                    redirectInstruction: redirectText.trim(),
                  }
                : { approved: true, choice: selectedChoice }
            )
          }
          className="h-8 px-4 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12.5px] font-medium cursor-pointer"
        >
          Submit
        </button>
      </div>
    </div>
  );
};
