import React, { useEffect, useRef, useState } from 'react';
import { BookmarkCheck, ChevronDown } from 'lucide-react';
import type { MemoryUpdateNotice } from '../types/app';

interface MemoryBadgeProps {
  updates: MemoryUpdateNotice[];
}

export const MemoryBadge: React.FC<MemoryBadgeProps> = ({ updates }) => {
  const [isOpen, setIsOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isOpen]);

  if (!updates || updates.length === 0) return null;

  return (
    <div className="mt-3">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.045] hover:bg-white/[0.08] border border-white/[0.08] text-[11.5px] text-[#C8C8C2] hover:text-[#F5F5F4] transition-colors cursor-pointer select-none"
      >
        <BookmarkCheck className="w-3.5 h-3.5 text-[#9B9B96]" />
        <span>Memory updated</span>
        <ChevronDown
          className={`w-3 h-3 text-[#9B9B96] transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          ref={panelRef}
          className="mt-2 p-3 rounded-xl bg-[#222220] border border-white/[0.09] text-[12px] space-y-1.5 max-w-[480px]"
        >
          {updates.map((u) => (
            <div key={u.id} className="flex items-start justify-between gap-3">
              <div className="min-w-0 leading-snug">
                <span className="text-[#8E8E87] mr-1.5">[{u.category}]</span>
                <span className="text-[#C8C8C2]">{u.factKey}: </span>
                <span className="text-[#F5F5F4]">{u.factValue}</span>
              </div>
              <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-white/[0.06] text-[#9B9B96] shrink-0">
                {u.action}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
