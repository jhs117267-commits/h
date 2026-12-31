import type { AttachmentItem, VideoKeyframe } from '../types/app';

export interface VideoExtractionResult {
  durationSec?: number;
  width?: number;
  height?: number;
  thumbnailDataUrl?: string;
  keyframes: VideoKeyframe[];
}

const VIDEO_EXT_RE = /\.(mp4|mov|webm|mkv|m4v)$/i;
const INLINE_THRESHOLD_BYTES = 18 * 1024 * 1024;

export function formatVideoTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export async function extractVideoThumbnailAndKeyframes(
  file: File,
  maxFrames = 6
): Promise<VideoExtractionResult> {
  if (
    !file.type.startsWith('video/') &&
    !VIDEO_EXT_RE.test(file.name)
  ) {
    return { keyframes: [] };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    let finished = false;
    const finalize = (res: VideoExtractionResult) => {
      if (finished) return;
      finished = true;
      URL.revokeObjectURL(objectUrl);
      video.remove();
      resolve(res);
    };

    const guardTimer = window.setTimeout(() => {
      finalize({ keyframes: [] });
    }, 9000);

    video.onerror = () => {
      window.clearTimeout(guardTimer);
      finalize({ keyframes: [] });
    };

    const extractFrames = async () => {
      const durationSec = Number.isFinite(video.duration)
        ? Math.max(1, Math.round(video.duration))
        : undefined;
      const width = video.videoWidth || undefined;
      const height = video.videoHeight || undefined;

      if (!video.videoWidth || !video.videoHeight) {
        window.clearTimeout(guardTimer);
        finalize({ durationSec, width, height, keyframes: [] });
        return;
      }

      const targetW = Math.min(480, video.videoWidth);
      const targetH = Math.max(
        1,
        Math.round((video.videoHeight / video.videoWidth) * targetW)
      );
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        window.clearTimeout(guardTimer);
        finalize({ durationSec, width, height, keyframes: [] });
        return;
      }

      const seekOnce = (t: number) =>
        new Promise<void>((res) => {
          let settled = false;
          const finishSeek = () => {
            if (settled) return;
            settled = true;
            video.removeEventListener('seeked', onSeeked);
            requestAnimationFrame(() => requestAnimationFrame(() => res()));
          };
          const onSeeked = () => finishSeek();
          video.addEventListener('seeked', onSeeked);
          window.setTimeout(finishSeek, 1200);
          try {
            video.currentTime = t;
          } catch {
            finishSeek();
          }
        });

      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
      const fractions =
        dur <= 2
          ? [0.25, 0.6]
          : Array.from({ length: maxFrames }, (_, idx) =>
              idx === 0 ? Math.min(2.2, dur * 0.18) / dur : idx / maxFrames
            );

      const keyframes: VideoKeyframe[] = [];
      let thumbnailDataUrl: string | undefined;
      let bestBrightness = -1;

      for (let i = 0; i < fractions.length; i++) {
        const ts = Math.max(0.05, Math.min(dur - 0.1, fractions[i] * dur));
        await seekOnce(ts);
        try {
          ctx.drawImage(video, 0, 0, targetW, targetH);
          const sample = ctx.getImageData(0, 0, targetW, targetH).data;
          let lumSum = 0;
          const step = Math.max(16, Math.floor(sample.length / 400) * 4);
          let count = 0;
          for (let p = 0; p < sample.length; p += step) {
            lumSum += sample[p] * 0.299 + sample[p + 1] * 0.587 + sample[p + 2] * 0.114;
            count += 1;
          }
          const avgLum = count > 0 ? lumSum / count : 0;
          const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
          if (!thumbnailDataUrl || avgLum > bestBrightness) {
            bestBrightness = avgLum;
            thumbnailDataUrl = dataUrl;
          }
          const b64 = dataUrl.split(',')[1];
          if (b64) {
            keyframes.push({
              timeLabel: formatVideoTimestamp(ts),
              base64Jpeg: b64,
            });
          }
        } catch {
          // ignore unreadable frame
        }
      }

      window.clearTimeout(guardTimer);
      finalize({
        durationSec,
        width,
        height,
        thumbnailDataUrl,
        keyframes,
      });
    };

    let startedExtract = false;
    const triggerExtract = () => {
      if (startedExtract) return;
      startedExtract = true;
      void extractFrames();
    };
    video.onloadeddata = triggerExtract;
    video.oncanplay = triggerExtract;
  });
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function inspectAttachedFileSmart(
  file: File,
  conversationId?: string | null
): Promise<AttachmentItem> {
  const api = window.kimaAPI?.files;
  const isVideo =
    file.type.startsWith('video/') || VIDEO_EXT_RE.test(file.name);

  let videoMeta: VideoExtractionResult = { keyframes: [] };
  if (isVideo) {
    videoMeta = await extractVideoThumbnailAndKeyframes(file, 8);
  }

  const nativePath = api?.getPathForFile ? api.getPathForFile(file) : '';

  if (api?.inspectPath && nativePath && (file.size >= INLINE_THRESHOLD_BYTES || isVideo)) {
    return api.inspectPath({
      filePath: nativePath,
      conversationId: conversationId ?? null,
      thumbnailDataUrl: videoMeta.thumbnailDataUrl,
      durationSec: videoMeta.durationSec,
      width: videoMeta.width,
      height: videoMeta.height,
      keyframes: videoMeta.keyframes,
    });
  }

  if (api?.inspectBuffer) {
    const arrayBuf = await file.arrayBuffer();
    const base64Data = arrayBufferToBase64(arrayBuf);
    return api.inspectBuffer({
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
      base64Data,
      filePath: nativePath || undefined,
      conversationId: conversationId ?? null,
      thumbnailDataUrl: videoMeta.thumbnailDataUrl,
      durationSec: videoMeta.durationSec,
      width: videoMeta.width,
      height: videoMeta.height,
      keyframes: videoMeta.keyframes,
    });
  }

  return {
    id: `${file.name}-${Date.now()}`,
    name: file.name,
    size: file.size,
    type: file.type || 'application/octet-stream',
    thumbnailDataUrl: videoMeta.thumbnailDataUrl,
    durationSec: videoMeta.durationSec,
    width: videoMeta.width,
    height: videoMeta.height,
    keyframes: videoMeta.keyframes,
  };
}
