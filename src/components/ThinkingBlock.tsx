import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { parseThoughtProse } from '../services/thinking/thoughtParser';
import type { ThinkingTrace } from '../types/app';

interface ThinkingBlockProps {
  trace?: ThinkingTrace;
  isStreaming?: boolean;
  elapsedMs?: number;
  statusPhase?: string;
  thoughtTitle?: string;
}

export const ThinkingBlock: React.FC<ThinkingBlockProps> = ({
  trace,
  isStreaming = false,
  elapsedMs,
  statusPhase,
  thoughtTitle,
}) => {
  const [userExpanded, setUserExpanded] = useState(false);

  const effectiveMs = elapsedMs ?? trace?.durationMs ?? 0;
  const formattedSeconds = (effectiveMs / 1000).toFixed(1).replace(/\.0$/, '');
  const rawThoughts = trace?.rawThoughts ?? '';

  const paragraphs = useMemo(
    () => parseThoughtProse(rawThoughts),
    [rawThoughts]
  );

  const hasThoughts = paragraphs.length > 0;
  if (!isStreaming && !hasThoughts) return null;

  const headerText = isStreaming
    ? statusPhase || thoughtTitle || `Thinking ${formattedSeconds}s`
    : thoughtTitle
      ? `Thought for ${formattedSeconds}s · ${thoughtTitle}`
      : `Thought for ${formattedSeconds}s`;

  const isOpen = isStreaming || userExpanded;

  return (
    <div className="mb-2.5">
      <button
        type="button"
        onClick={() => hasThoughts && setUserExpanded((prev) => !prev)}
        className={`inline-flex items-center gap-1.5 text-[12.5px] text-[#8E8E87] hover:text-[#F5F5F4] transition-colors py-1 select-none ${
          hasThoughts ? 'cursor-pointer' : 'cursor-default'
        }`}
      >
        <span>{headerText}</span>
        {hasThoughts &&
          (isOpen ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#8E8E87]" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[#8E8E87]" />
          ))}
      </button>

      {isOpen && hasThoughts && (
        <div className="mt-1 ml-1 pl-3.5 border-l border-white/[0.10] space-y-2.5 py-0.5 max-w-[660px]">
          {paragraphs.map((para) => (
            <p
              key={para.id}
              className="text-[12.5px] leading-[1.6] text-[#9B9B96] whitespace-pre-wrap"
            >
              {para.body}
            </p>
          ))}
        </div>
      )}
    </div>
  );
};
