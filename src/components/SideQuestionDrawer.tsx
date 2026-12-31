import React, { useRef, useState } from 'react';
import { ArrowUp, Loader2, MessageSquarePlus, Trash2, X } from 'lucide-react';
import { executeStreamingChat } from '../services/thinking/streamClient';
import type { EffortLevel, LensMode } from '../types/app';
import { MarkdownRenderer } from './MarkdownRenderer';

interface SideTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

interface SideQuestionDrawerProps {
  isOpen: boolean;
  modelId: string;
  effortLevel: EffortLevel;
  lensMode: LensMode;
  folderPath: string | null;
  projectId?: string | null;
  onClose: () => void;
}

export const SideQuestionDrawer: React.FC<SideQuestionDrawerProps> = ({
  isOpen,
  modelId,
  effortLevel,
  lensMode,
  folderPath,
  projectId,
  onClose,
}) => {
  const [turns, setTurns] = useState<SideTurn[]>([]);
  const [input, setInput] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [streamingReply, setStreamingReply] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q || isAsking) return;

    const userTurn: SideTurn = { id: `sq-u-${Date.now()}`, role: 'user', content: q };
    const nextHistory = [...turns, userTurn];
    setTurns(nextHistory);
    setInput('');
    setStreamingReply('');
    setIsAsking(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const res = await executeStreamingChat({
        prompt: q,
        modelId,
        effortLevel: effortLevel === 'max' ? 'high' : effortLevel,
        conversationId: null,
        projectId,
        workspaceMode: 'chat',
        lensMode,
        autonomyLevel: 'request_review',
        folderPath,
        isTemporary: true,
        attachments: [],
        history: turns.map((t) => ({ role: t.role, content: t.content })),
        signal: ctrl.signal,
        handlers: {
          onTextDelta: (delta) => setStreamingReply((prev) => prev + delta),
        },
      });
      setTurns((prev) => [
        ...prev,
        {
          id: `sq-a-${Date.now()}`,
          role: 'assistant',
          content: res.reply || streamingReply || 'No answer returned.',
        },
      ]);
    } catch {
      setTurns((prev) => [
        ...prev,
        {
          id: `sq-e-${Date.now()}`,
          role: 'assistant',
          content: 'Side question was cancelled or interrupted.',
        },
      ]);
    } finally {
      abortRef.current = null;
      setStreamingReply('');
      setIsAsking(false);
    }
  };

  return (
    <aside
      data-testid="side-question-drawer"
      aria-label="Parallel Side Question"
      className="w-[340px] shrink-0 h-full bg-[#141413] border-l border-white/[0.08] flex flex-col min-w-0"
    >
      <div className="h-[42px] px-3 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquarePlus className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
          <span className="text-[12.5px] font-medium text-[#F5F5F4] truncate">
            Side Question
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => setTurns([])}
              title="Clear side conversation"
              className="w-7 h-7 rounded-lg hover:bg-white/[0.06] text-[#A8A29E] hover:text-[#F5F5F4] flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            aria-label="Close Side Question"
            className="w-7 h-7 rounded-lg hover:bg-white/[0.06] text-[#A8A29E] hover:text-[#F5F5F4] flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {turns.length === 0 && !isAsking && (
          <div className="rounded-xl bg-[#191918] border border-white/[0.07] p-3 text-[12px] text-[#A8A29E] leading-relaxed">
            Ask a quick side question about your code or workspace here without interrupting or mixing context with the main task.
          </div>
        )}

        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`rounded-xl px-3 py-2 text-[12.5px] ${
              turn.role === 'user'
                ? 'bg-[#242422] border border-white/[0.09] text-[#F5F5F4] ml-4'
                : 'bg-[#191918] border border-white/[0.07] text-[#E6E6E1]'
            }`}
          >
            {turn.role === 'user' ? (
              turn.content
            ) : (
              <MarkdownRenderer content={turn.content} />
            )}
          </div>
        ))}

        {isAsking && (
          <div className="rounded-xl px-3 py-2 bg-[#191918] border border-white/[0.07] text-[12.5px] text-[#E6E6E1]">
            {streamingReply ? (
              <MarkdownRenderer content={streamingReply} isStreaming />
            ) : (
              <div className="flex items-center gap-2 text-[#A8A29E]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Thinking independently...</span>
              </div>
            )}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="p-2.5 border-t border-white/[0.08] flex items-center gap-1.5 shrink-0 bg-[#191918]"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about code without interrupting..."
          className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#242422] border border-white/[0.09] text-[12.5px] text-[#F5F5F4] placeholder:text-[#787872] outline-none"
        />
        <button
          type="submit"
          disabled={!input.trim() || isAsking}
          aria-label="Send side question"
          className="w-8 h-8 rounded-lg bg-[#F5F5F4] hover:bg-white disabled:opacity-40 text-[#191918] flex items-center justify-center shrink-0 cursor-pointer"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
      </form>
    </aside>
  );
};
