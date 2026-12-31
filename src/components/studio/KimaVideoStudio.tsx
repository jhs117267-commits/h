import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bug,
  Camera,
  Clock,
  Film,
  Music,
  Pause,
  Play,
  Youtube,
} from 'lucide-react';
import { formatVideoTimestamp } from '../../services/videoFrameExtractor';
import type { AttachmentItem } from '../../types/app';

interface KimaVideoStudioProps {
  attachment: AttachmentItem;
  initialSec?: number;
  onAskAboutFrame: (payload: {
    prompt: string;
    frameAttachment?: AttachmentItem;
  }) => void;
}

const SPEED_OPTIONS = [0.5, 1, 1.25, 1.5, 2];

export const KimaVideoStudio: React.FC<KimaVideoStudioProps> = ({
  attachment,
  initialSec = 0,
  onAskAboutFrame,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentSec, setCurrentSec] = useState(initialSec);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoActivated, setVideoActivated] = useState(false);
  const [bugHunterMode, setBugHunterMode] = useState(false);

  const isAudio =
    attachment.type.startsWith('audio/') ||
    /\.(mp3|wav|m4a|ogg)$/i.test(attachment.name);
  const isYoutube = attachment.sourceType === 'youtube';

  const mediaSrc = attachment.filePath
    ? `file:///${attachment.filePath.replace(/\\/g, '/').replace(/^\/+/, '')}`
    : attachment.dataBase64
      ? `data:${attachment.type || (isAudio ? 'audio/mp3' : 'video/mp4')};base64,${attachment.dataBase64}`
      : '';

  const chapters = useMemo(() => {
    if (attachment.chapters && attachment.chapters.length > 0) {
      return attachment.chapters;
    }
    const total = Math.max(4, attachment.durationSec || 24);
    const kfs = attachment.keyframes || [];
    if (kfs.length > 0) {
      return kfs.map((kf, idx) => {
        const parts = kf.timeLabel.split(':').map(Number);
        const sec = parts.length === 2 ? parts[0] * 60 + parts[1] : idx * 3;
        return {
          timeSec: sec,
          timeLabel: kf.timeLabel,
          title: `Scene ${idx + 1}`,
        };
      });
    }
    return [0, Math.round(total * 0.35), Math.round(total * 0.7)].map((sec, idx) => ({
      timeSec: sec,
      timeLabel: formatVideoTimestamp(sec),
      title: `Chapter ${idx + 1}`,
    }));
  }, [attachment]);

  useEffect(() => {
    const el = isAudio ? audioRef.current : videoRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
  }, [playbackRate, isAudio]);

  useEffect(() => {
    const el = isAudio ? audioRef.current : videoRef.current;
    if (!el) return;
    const seek = () => {
      try {
        el.currentTime = initialSec;
      } catch {
        // ignore seek before ready
      }
    };
    if (el.readyState >= 1) seek();
    else el.addEventListener('loadedmetadata', seek, { once: true });
  }, [initialSec, attachment.id, isAudio]);

  const jumpToSec = (sec: number) => {
    setCurrentSec(sec);
    const el = isAudio ? audioRef.current : videoRef.current;
    if (el) {
      try {
        el.currentTime = sec;
      } catch {
        // ignore
      }
    }
  };

  const togglePlay = () => {
    const el = isAudio ? audioRef.current : videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleCaptureFramePrompt = async () => {
    const timeLabel = formatVideoTimestamp(currentSec);
    const vid = videoRef.current;

    if (vid && vid.videoWidth > 0 && vid.videoHeight > 0) {
      const targetW = Math.min(1280, vid.videoWidth);
      const targetH = Math.max(1, Math.round((vid.videoHeight / vid.videoWidth) * targetW));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        try {
          ctx.drawImage(vid, 0, 0, targetW, targetH);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
          const b64 = dataUrl.split(',')[1] || '';
          const frameAtt: AttachmentItem = {
            id: `frame-${Date.now()}`,
            name: `${attachment.name} [${timeLabel}].jpg`,
            size: Math.round((b64.length * 3) / 4),
            type: 'image/jpeg',
            category: 'image',
            badgeLabel: 'Frame',
            dataBase64: b64,
            width: targetW,
            height: targetH,
            sourceType: 'capture',
          };
          onAskAboutFrame({
            prompt: bugHunterMode
              ? `Inspect frame [${timeLabel}] of "${attachment.name}" as a Screen Recording Bug Hunter: what error, UI regression, or state change occurred around ${timeLabel}?`
              : `Inspect frame [${timeLabel}] of "${attachment.name}" in detail and explain everything visible on screen.`,
            frameAttachment: frameAtt,
          });
          return;
        } catch {
          // fallback below
        }
      }
    }

    onAskAboutFrame({
      prompt: bugHunterMode
        ? `Analyze "${attachment.name}" around [${timeLabel}] and pinpoint what changed before and after that timestamp.`
        : `Analyze "${attachment.name}" at timestamp [${timeLabel}].`,
    });
  };

  const filmstripFrames = attachment.keyframes || [];

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#191918] overflow-y-auto">
      {/* Studio Media Controls Header */}
      <div className="px-4 py-2.5 border-b border-white/[0.06] bg-[#161615] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {isYoutube ? (
            <Youtube className="w-4 h-4 text-[#E14D6A] shrink-0" />
          ) : isAudio ? (
            <Music className="w-4 h-4 text-[#8B5CF6] shrink-0" />
          ) : (
            <Film className="w-4 h-4 text-[#8B5CF6] shrink-0" />
          )}
          <span className="text-[13px] font-medium text-[#F5F5F4] truncate max-w-[260px]">
            {attachment.name}
          </span>
          <span className="px-2 py-0.5 rounded bg-[#8B5CF6]/18 text-[#DDD6FE] text-[11px] font-mono shrink-0">
            {formatVideoTimestamp(currentSec)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SPEED_OPTIONS.map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => setPlaybackRate(sp)}
              className={`h-7 px-2 rounded-lg text-[11px] font-mono cursor-pointer transition-colors ${
                playbackRate === sp
                  ? 'bg-[#353532] text-white border border-white/[0.14]'
                  : 'text-[#8E8E87] hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              {sp}x
            </button>
          ))}

          <button
            type="button"
            onClick={() => setBugHunterMode((b) => !b)}
            className={`h-7 px-2.5 rounded-lg text-[11.5px] inline-flex items-center gap-1 border cursor-pointer transition-colors ${
              bugHunterMode
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                : 'bg-[#222220] border-white/[0.08] text-[#B5B5AE] hover:text-white'
            }`}
          >
            <Bug className="w-3.5 h-3.5" />
            <span>Bug Hunter</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCaptureFramePrompt()}
            className="h-7 px-3 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Ask KIMA about this frame</span>
          </button>
        </div>
      </div>

      {/* Main Video / Audio / YouTube Surface */}
      <div className="p-4 space-y-4">
        {isAudio ? (
          <div className="rounded-2xl bg-[#141413] border border-white/[0.08] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="w-10 h-10 rounded-full bg-[#F5F5F4] text-[#191918] flex items-center justify-center cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
                <div>
                  <div className="text-[13.5px] font-medium text-[#F5F5F4]">
                    {attachment.name}
                  </div>
                  <div className="text-[11.5px] text-[#8E8E87]">
                    {attachment.extractedSummary || 'Audio source ready'}
                  </div>
                </div>
              </div>
              <span className="font-mono text-[12px] text-[#C8C8C2]">
                {formatVideoTimestamp(currentSec)}
              </span>
            </div>

            {/* Clean interactive waveform bars */}
            <div className="flex items-end gap-1 h-14 px-2">
              {Array.from({ length: 42 }, (_, idx) => {
                const dur = attachment.durationSec || 30;
                const barSec = (idx / 42) * dur;
                const active = barSec <= currentSec;
                const heightPct = 25 + ((idx * 37) % 72);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => jumpToSec(Math.round(barSec))}
                    style={{ height: `${heightPct}%` }}
                    className={`flex-1 rounded-full transition-colors cursor-pointer ${
                      active ? 'bg-[#8B5CF6]' : 'bg-white/[0.15] hover:bg-white/[0.3]'
                    }`}
                  />
                );
              })}
            </div>

            {mediaSrc && (
              <audio
                ref={audioRef}
                src={mediaSrc}
                onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                controls
                className="w-full h-8 opacity-85"
              />
            )}
          </div>
        ) : (
          <div className="relative rounded-2xl bg-black border border-white/[0.10] overflow-hidden flex items-center justify-center max-h-[300px]">
            {mediaSrc && videoActivated ? (
              <video
                ref={videoRef}
                src={mediaSrc}
                poster={attachment.thumbnailDataUrl || undefined}
                preload="metadata"
                autoPlay
                controls
                onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                className="w-full max-h-[300px] outline-none"
              />
            ) : (
              (() => {
                const matchedKf = filmstripFrames.find((kf, idx) => {
                  const parts = kf.timeLabel.split(':').map(Number);
                  const sec = parts.length === 2 ? parts[0] * 60 + parts[1] : idx * 3;
                  return Math.abs(currentSec - sec) <= 2.5;
                });
                const previewSrc = matchedKf
                  ? `data:image/jpeg;base64,${matchedKf.base64Jpeg}`
                  : attachment.thumbnailDataUrl || '';
                return previewSrc ? (
                  <div className="relative w-full flex items-center justify-center bg-black">
                    <img
                      src={previewSrc}
                      alt={attachment.name}
                      className="w-full max-h-[290px] object-contain"
                    />
                    {mediaSrc && (
                      <button
                        type="button"
                        onClick={() => setVideoActivated(true)}
                        aria-label="Play video"
                        className="absolute inset-0 flex items-center justify-center bg-black/20 hover:bg-black/35 transition-colors cursor-pointer group"
                      >
                        <span className="w-12 h-12 rounded-full bg-[#191918]/90 border border-white/[0.2] flex items-center justify-center text-[#F5F5F4] group-hover:scale-105 transition-transform shadow-lg">
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="py-16 text-[13px] text-[#8E8E87]">
                    Video source preview loaded
                  </div>
                );
              })()
            )}
          </div>
        )}

        {/* Visual Filmstrip Timeline */}
        {filmstripFrames.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] uppercase tracking-[0.06em] text-[#8E8E87] font-medium">
              Visual Filmstrip Timeline ({filmstripFrames.length} keyframes)
            </div>
            <div
              data-testid="video-filmstrip"
              className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 pb-1"
            >
              {filmstripFrames.map((kf, idx) => {
                const parts = kf.timeLabel.split(':').map(Number);
                const sec = parts.length === 2 ? parts[0] * 60 + parts[1] : idx * 3;
                const isNear = Math.abs(currentSec - sec) <= 2.5;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => jumpToSec(sec)}
                    className={`relative w-full aspect-video rounded-lg overflow-hidden border cursor-pointer transition-all ${
                      isNear
                        ? 'border-[#8B5CF6] ring-1 ring-[#8B5CF6]/60'
                        : 'border-white/[0.12] opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={`data:image/jpeg;base64,${kf.base64Jpeg}`}
                      alt={`Frame ${kf.timeLabel}`}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-1 right-1 px-1 rounded bg-black/75 text-[9.5px] font-mono text-white">
                      {kf.timeLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Clickable Chapters [MM:SS] */}
        <div className="space-y-1.5">
          <div className="text-[11px] uppercase tracking-[0.06em] text-[#8E8E87] font-medium flex items-center gap-1.5">
            <Clock className="w-3 h-3" />
            <span>Chapters &amp; Synced Timestamps</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {chapters.map((ch, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => jumpToSec(ch.timeSec)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#222220] hover:bg-[#32322F] border border-white/[0.08] text-[12px] text-[#E6E6E1] cursor-pointer"
              >
                <span className="font-mono text-[#C4B5FD]">[{ch.timeLabel}]</span>
                <span className="truncate max-w-[180px]">{ch.title}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Bug Hunter Screen Diff Hint or YouTube Transcript */}
        {bugHunterMode && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 p-3 text-[12px] text-amber-100 space-y-1">
            <div className="font-medium text-amber-300">
              Screen Recording Bug Hunter Ready
            </div>
            <p className="text-[#DEDED9]">
              Scrub to the exact moment an issue appears above, then click{' '}
              <strong>Ask KIMA about this frame</strong> to inspect UI state changes before and after{' '}
              <span className="font-mono">{formatVideoTimestamp(currentSec)}</span>.
            </p>
          </div>
        )}

        {attachment.textContent && (
          <div className="rounded-xl bg-[#141413] border border-white/[0.07] p-3 space-y-1.5">
            <div className="text-[11px] uppercase tracking-[0.06em] text-[#8E8E87]">
              Extracted Source Notes &amp; Transcript
            </div>
            <pre className="text-[11.5px] font-mono text-[#C8C8C2] whitespace-pre-wrap max-h-[160px] overflow-y-auto leading-relaxed">
              {attachment.textContent.slice(0, 3500)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
