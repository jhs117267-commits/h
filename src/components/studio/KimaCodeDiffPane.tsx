import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, FileDiff, RotateCcw, ShieldCheck } from 'lucide-react';
import type {
  ArtifactVersion,
  CodeDiffPayload,
  StudioArtifact,
} from '../../types/app';

interface KimaCodeDiffPaneProps {
  artifact: StudioArtifact;
  activeVersion: ArtifactVersion;
  onUpdateDiffArtifact: (nextDiff: CodeDiffPayload, summary: string) => Promise<void>;
}

export const KimaCodeDiffPane: React.FC<KimaCodeDiffPaneProps> = ({
  artifact,
  activeVersion,
  onUpdateDiffArtifact,
}) => {
  const initialDiff: CodeDiffPayload = activeVersion.codeDiff || {
    filePath: artifact.title,
    originalContent: '',
    modifiedContent: activeVersion.content,
    unifiedDiff: activeVersion.content
      .split(/\r?\n/)
      .map((l) => `+${l}`)
      .join('\n'),
    additions: activeVersion.content.split(/\r?\n/).length,
    deletions: 0,
    applied: false,
  };

  const [diffState, setDiffState] = useState<CodeDiffPayload>(initialDiff);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [awaitingApproval, setAwaitingApproval] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDiffState(initialDiff);
    setStatusMessage(null);
    setAwaitingApproval(false);
  }, [activeVersion.id]);

  const lines = (diffState.unifiedDiff || '').split(/\r?\n/);

  const handleApplyToFile = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await window.kimaAPI?.studio.applyDiff({
        filePath: diffState.filePath,
        modifiedContent: diffState.modifiedContent,
        projectId: artifact.projectId,
      });
      if (!res?.ok) {
        setStatusMessage(res?.error || 'Could not apply patch to file.');
        return;
      }
      const next: CodeDiffPayload = {
        ...diffState,
        applied: true,
        backupId: res.backupId,
        unifiedDiff: res.unifiedDiff || diffState.unifiedDiff,
      };
      setDiffState(next);
      setAwaitingApproval(false);
      setStatusMessage('Applied to disk with atomic backup.');
      await onUpdateDiffArtifact(next, 'Applied patch to disk');
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    if (busy || !diffState.backupId) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await window.kimaAPI?.studio.undoDiff({
        filePath: diffState.filePath,
        backupId: diffState.backupId,
      });
      if (!res?.ok) {
        setStatusMessage(res?.error || 'Undo failed.');
        return;
      }
      const next: CodeDiffPayload = {
        ...diffState,
        applied: false,
      };
      setDiffState(next);
      setStatusMessage('Reverted file back to backup.');
      await onUpdateDiffArtifact(next, 'Undid applied patch');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#191918]">
      <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <FileDiff className="w-4 h-4 text-[#A8A29E] shrink-0" />
          <span className="text-[12.5px] font-mono text-[#E6E6E1] truncate">
            {diffState.filePath}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[11px] font-mono shrink-0">
            +{diffState.additions}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-red-500/15 text-red-300 text-[11px] font-mono shrink-0">
            -{diffState.deletions}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {diffState.applied && diffState.backupId && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleUndo()}
              className="h-7 px-2.5 rounded-lg bg-[#222220] hover:bg-[#32322F] border border-white/[0.10] text-[12px] text-[#F5F5F4] inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Undo</span>
            </button>
          )}
          <button
            type="button"
            disabled={busy || diffState.applied}
            onClick={() => setAwaitingApproval(true)}
            className={`h-7 px-3 rounded-lg text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              diffState.applied
                ? 'bg-white/[0.08] text-[#F5F5F4] border border-white/[0.14]'
                : 'bg-[#F5F5F4] hover:bg-white text-[#191918]'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>{diffState.applied ? 'Applied' : 'Apply to File'}</span>
          </button>
        </div>
      </div>

      {awaitingApproval && !diffState.applied && (
        <div className="px-4 py-2 bg-[#222220] border-b border-white/[0.12] flex items-center justify-between gap-3 text-[12px]">
          <div className="flex items-center gap-2 text-[#E6E6E1] min-w-0">
            <ShieldCheck className="w-4 h-4 text-[#A8A29E] shrink-0" />
            <span className="truncate">
              Write approval: write updated contents to{' '}
              <span className="font-mono text-[#F5F5F4]">
                {diffState.filePath}
              </span>{' '}
              (creates atomic backup)?
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setAwaitingApproval(false)}
              className="h-7 px-2.5 rounded-lg bg-[#2C2C29] hover:bg-[#353532] text-[#D4D4CE] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleApplyToFile()}
              className="h-7 px-3 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] font-medium cursor-pointer"
            >
              {busy ? 'Applying...' : 'Approve & Apply'}
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="px-4 py-1.5 bg-[#222220] border-b border-white/[0.06] text-[11.5px] text-[#E7E5E4] flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="flex-1 overflow-auto p-3 font-mono text-[12.5px] leading-[1.6]">
        <div className="rounded-xl border border-white/[0.08] bg-[#141413] overflow-hidden">
          {lines.map((line, i) => {
            const isAdd = line.startsWith('+') && !line.startsWith('+++');
            const isDel = line.startsWith('-') && !line.startsWith('---');
            const isHeader = line.startsWith('@@') || line.startsWith('---') || line.startsWith('+++');

            return (
              <div
                key={i}
                className={`px-3.5 py-0.5 whitespace-pre-wrap break-all border-l-2 ${
                  isAdd
                    ? 'bg-emerald-500/12 text-emerald-200 border-emerald-400'
                    : isDel
                      ? 'bg-red-500/12 text-red-200 border-red-400'
                      : isHeader
                        ? 'bg-white/[0.04] text-[#A8A29E] border-transparent font-semibold'
                        : 'text-[#C8C8C2] border-transparent'
                }`}
              >
                {line || ' '}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
