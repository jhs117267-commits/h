import React from 'react';
import {
  Database,
  FileArchive,
  FileCode2,
  FileText,
  Film,
  Image as ImageIcon,
  Music,
  Play,
  Presentation,
  X,
} from 'lucide-react';
import type { AttachmentItem } from '../types/app';

interface AttachmentCardsProps {
  attachments: AttachmentItem[];
  onRemove?: (id: string) => void;
  onToggleChecked?: (id: string) => void;
  onPreviewMedia?: (attachment: AttachmentItem, startSec?: number) => void;
  compact?: boolean;
}

function getCardStyle(att: AttachmentItem) {
  const cat = att.category || (att.type.startsWith('image/') ? 'image' : 'document');
  const ext = (att.extension || '').toLowerCase();

  switch (cat) {
    case 'document':
      return {
        color: '#F5F5F4',
        bgTint: 'bg-white/[0.06]',
        borderTint: 'border-white/[0.10]',
        label: att.badgeLabel || 'Document',
        icon: <FileText className="w-4 h-4 text-[#A8A29E]" />,
      };
    case 'data':
      return {
        color: '#F5F5F4',
        bgTint: 'bg-white/[0.06]',
        borderTint: 'border-white/[0.10]',
        label: att.badgeLabel || 'Data',
        icon: <Database className="w-4 h-4 text-[#A8A29E]" />,
      };
    case 'presentation':
      return {
        color: '#F5F5F4',
        bgTint: 'bg-white/[0.06]',
        borderTint: 'border-white/[0.10]',
        label: att.badgeLabel || 'PPTX',
        icon: <Presentation className="w-4 h-4 text-[#A8A29E]" />,
      };
    case 'media': {
      const isAudio = att.type.startsWith('audio/') || ext === '.mp3' || ext === '.wav';
      return {
        color: '#F5F5F4',
        bgTint: 'bg-white/[0.06]',
        borderTint: 'border-white/[0.10]',
        label: att.badgeLabel || (isAudio ? 'Audio' : 'Video'),
        icon: isAudio ? (
          <Music className="w-4 h-4 text-[#A8A29E]" />
        ) : (
          <Film className="w-4 h-4 text-[#A8A29E]" />
        ),
      };
    }
    case 'image':
      return {
        color: '#F5F5F4',
        bgTint: 'bg-white/[0.06]',
        borderTint: 'border-white/[0.10]',
        label: att.badgeLabel || 'Image',
        icon: <ImageIcon className="w-4 h-4 text-[#F5F5F4]" />,
      };
    case 'code_archive':
    default: {
      const isZip = ext === '.zip' || att.badgeLabel === 'ZIP';
      return {
        color: '#F5F5F4',
        bgTint: 'bg-white/[0.06]',
        borderTint: 'border-white/[0.10]',
        label: att.badgeLabel || (isZip ? 'ZIP' : 'Code'),
        icon: isZip ? (
          <FileArchive className="w-4 h-4 text-[#A8A29E]" />
        ) : (
          <FileCode2 className="w-4 h-4 text-[#A8A29E]" />
        ),
      };
    }
  }
}

export const AttachmentCards: React.FC<AttachmentCardsProps> = ({
  attachments,
  onRemove,
  onToggleChecked,
  onPreviewMedia,
  compact = false,
}) => {
  if (attachments.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {attachments.map((att) => {
        const style = getCardStyle(att);
        const isImage =
          (att.category === 'image' || att.type.startsWith('image/')) &&
          Boolean(att.dataBase64);
        const isVideoThumb =
          att.category === 'media' && Boolean(att.thumbnailDataUrl);
        const sizeKb = Math.max(1, Math.round(att.size / 1024));
        const subText =
          att.extractedSummary ||
          (att.durationSec ? `${att.durationSec}s · ${sizeKb} KB` : `${style.label} · ${sizeKb} KB`);

        return (
          <div
            key={att.id}
            data-attachment-category={att.category || 'document'}
            style={{ borderColor: `${style.color}40` }}
            onClick={() => {
              if (att.category === 'media' && onPreviewMedia) {
                onPreviewMedia(att, 0);
              }
            }}
            className={`group relative flex items-center gap-2 rounded-xl bg-[#1D1D1B] border px-2.5 py-2 ${
              att.category === 'media' && onPreviewMedia ? 'cursor-pointer hover:bg-[#232320]' : ''
            } ${compact ? 'max-w-[310px]' : 'max-w-[370px]'} ${
              att.checked === false ? 'opacity-55' : ''
            } shadow-[0_4px_14px_rgba(0,0,0,0.28)]`}
          >
            {onToggleChecked && (
              <input
                type="checkbox"
                aria-label={`Use source ${att.name}`}
                checked={att.checked !== false}
                onClick={(e) => e.stopPropagation()}
                onChange={() => onToggleChecked(att.id)}
                className="w-3.5 h-3.5 rounded accent-[#F5F5F4] cursor-pointer shrink-0"
              />
            )}
            {isImage ? (
              <img
                src={`data:${att.type || 'image/png'};base64,${att.dataBase64}`}
                alt={att.name}
                className="w-9 h-9 rounded-lg object-cover border border-white/[0.12] shrink-0"
              />
            ) : isVideoThumb ? (
              <div className="relative w-11 h-9 rounded-lg overflow-hidden border border-white/[0.16] shrink-0 bg-black">
                <img
                  src={att.thumbnailDataUrl}
                  alt={att.name}
                  className="w-full h-full object-cover opacity-90"
                />
                <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                  <Play className="w-3.5 h-3.5 text-white fill-white drop-shadow" />
                </div>
              </div>
            ) : (
              <div
                className={`w-9 h-9 rounded-lg ${style.bgTint} border ${style.borderTint} flex items-center justify-center shrink-0`}
              >
                {style.icon}
              </div>
            )}

            <div className="min-w-0 flex-1 pr-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[12.5px] font-medium text-[#F5F5F4] truncate max-w-[225px]">
                  {att.name}
                </span>
                <span
                  style={{ color: style.color, borderColor: `${style.color}45` }}
                  className="text-[9.5px] font-semibold px-1.5 py-0.2 rounded border bg-white/[0.03] uppercase shrink-0"
                >
                  {att.semanticLabel || style.label}
                </span>
              </div>
              <div className="text-[11px] text-[#8E8E87] truncate mt-0.5">
                {subText}
              </div>
            </div>

            {onRemove && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(att.id);
                }}
                aria-label={`Remove ${att.name}`}
                className="w-5 h-5 rounded-md flex items-center justify-center text-[#8E8E87] hover:text-white hover:bg-white/[0.08] cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
