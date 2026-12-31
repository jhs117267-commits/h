import React from 'react';
import { History, RotateCcw, Trash2, X } from 'lucide-react';
import type { RewindPreviewPayload } from '../types/app';

interface RewindDiffModalProps {
  preview: RewindPreviewPayload | null;
  isApplying?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export const RewindDiffModal: React.FC<RewindDiffModalProps> = ({
  preview,
  isApplying = false,
  onConfirm,
  onClose,
}) => {
  if (!preview) return null;

  return (
    <div className="fixed inset-0 z-[95] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Time-Travel Rewind Preview"
        data-testid="rewind-diff-modal"
        className="w-[740px] max-w-[96vw] max-h-[84vh] rounded-2xl bg-[#191918] border border-white/[0.12] shadow-[0_28px_80px_rgba(0,0,0,0.82)] flex flex-col overflow-hidden text-[#F5F5F4]"
      >
        <div className="h-12 px-4 bg-[#141413] border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-4 h-4 text-[#A8A29E] shrink-0" />
            <span className="text-[13.5px] font-medium truncate">
              Time-Travel Rewind · {preview.label}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rewind preview"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#A8A29E] hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
          <p className="text-[12px] text-[#A8A29E]">
            Rewinding restores workspace files and conversation history to the snapshot captured before this turn.
          </p>

          {preview.files.length === 0 ? (
            <div className="rounded-xl bg-[#222220] border border-white/[0.08] p-4 text-[12.5px] text-[#A8A29E]">
              Workspace files currently match this checkpoint snapshot. Confirm to rewind conversation messages to this point.
            </div>
          ) : (
            preview.files.map((f) => (
              <div
                key={f.relativePath}
                className="rounded-xl bg-[#141413] border border-white/[0.08] overflow-hidden"
              >
                <div className="px-3 py-2 bg-[#222220] border-b border-white/[0.07] flex items-center justify-between gap-2 text-[12px] font-mono">
                  <span className="truncate text-[#F5F5F4]">{f.relativePath}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {f.action === 'delete_added' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#A8A29E]">
                        <Trash2 className="w-3 h-3" />
                        Remove new file
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#A8A29E]">
                        <RotateCcw className="w-3 h-3" />
                        Restore (+{f.additions} -{f.deletions})
                      </span>
                    )}
                  </div>
                </div>
                <div className="max-h-44 overflow-y-auto p-2.5 font-mono text-[11px] leading-[1.45]">
                  {f.unifiedDiff.split(/\r?\n/).slice(0, 60).map((line, idx) => {
                    const isAdd = line.startsWith('+') && !line.startsWith('+++');
                    const isDel = line.startsWith('-') && !line.startsWith('---');
                    return (
                      <div
                        key={idx}
                        className={`px-1.5 whitespace-pre-wrap break-all ${
                          isAdd
                            ? 'bg-emerald-500/12 text-emerald-200'
                            : isDel
                              ? 'bg-red-500/12 text-red-200'
                              : 'text-[#8E8E87]'
                        }`}
                      >
                        {line || ' '}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-3 bg-[#141413] border-t border-white/[0.08] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3.5 rounded-lg text-[12.5px] text-[#A8A29E] hover:text-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isApplying}
            onClick={onConfirm}
            data-testid="confirm-rewind-btn"
            className="h-8 px-4 rounded-lg bg-[#F5F5F4] hover:bg-white disabled:opacity-60 text-[#191918] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isApplying ? 'Rewinding...' : 'Confirm Rewind'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
