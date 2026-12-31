import React, { useEffect } from 'react';
import { Film, X } from 'lucide-react';
import { formatVideoTimestamp } from '../services/videoFrameExtractor';
import type { AttachmentItem } from '../types/app';
import { KimaVideoStudio } from './studio/KimaVideoStudio';

interface VideoPlayerModalProps {
  attachment: AttachmentItem | null;
  startSec: number;
  onClose: () => void;
  onAskAboutFrame?: (payload: {
    prompt: string;
    frameAttachment?: AttachmentItem;
  }) => void;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  attachment,
  startSec,
  onClose,
  onAskAboutFrame,
}) => {
  useEffect(() => {
    if (!attachment) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [attachment, onClose]);

  if (!attachment) return null;

  return (
    <div
      role="dialog"
      aria-label="Video timestamp preview"
      onClick={onClose}
      className="fixed inset-0 z-70 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[820px] max-w-full max-h-[88vh] flex flex-col rounded-2xl bg-[#191918] border border-white/[0.12] shadow-[0_24px_65px_rgba(0,0,0,0.78)] overflow-hidden"
      >
        <div className="px-4 py-2 border-b border-white/[0.08] bg-[#161615] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Film className="w-4 h-4 text-[#8B5CF6] shrink-0" />
            <span className="text-[12.5px] font-medium text-[#F5F5F4] truncate">
              KIMA Video &amp; Audio Studio
            </span>
            <span className="px-2 py-0.5 rounded bg-[#8B5CF6]/20 text-[#DDD6FE] text-[10.5px] font-mono shrink-0">
              {formatVideoTimestamp(startSec)}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close video preview"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <KimaVideoStudio
          attachment={attachment}
          initialSec={startSec}
          onAskAboutFrame={(payload) => {
            onAskAboutFrame?.(payload);
            onClose();
          }}
        />
      </div>
    </div>
  );
};
