import crypto from 'node:crypto';
import type { LocalSqliteStorage } from '../storage';

export interface YoutubeChapter {
  timeSec: number;
  timeLabel: string;
  title: string;
}

export interface InspectedYoutubeAttachment {
  id: string;
  name: string;
  size: number;
  type: string;
  category: 'media';
  badgeLabel: string;
  badgeColor: string;
  extension: string;
  thumbnailDataUrl?: string;
  chapters: YoutubeChapter[];
  sourceType: 'youtube';
  checked: boolean;
  semanticLabel: string;
  textContent: string;
  extractedSummary: string;
  durationSec?: number;
  sourceUrl: string;
  magicVerified: boolean;
}

function formatSec(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function extractYoutubeId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl.trim());
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      return id && id.length >= 6 ? id : null;
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseChaptersFromDescription(desc: string): YoutubeChapter[] {
  const chapters: YoutubeChapter[] = [];
  for (const line of desc.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s+[-–—:]?\s*(.+)$/);
    if (!m) continue;
    const h = m[1] ? Number(m[1]) : 0;
    const min = Number(m[2]);
    const sec = Number(m[3]);
    const total = h * 3600 + min * 60 + sec;
    chapters.push({
      timeSec: total,
      timeLabel: formatSec(total),
      title: m[4].trim().slice(0, 80),
    });
  }
  return chapters.slice(0, 24);
}

export async function inspectYoutubeUrl(params: {
  storage: LocalSqliteStorage | null;
  url: string;
  conversationId?: string | null;
}): Promise<InspectedYoutubeAttachment> {
  const cleanUrl = params.url.trim();
  const videoId = extractYoutubeId(cleanUrl);
  if (!videoId) {
    throw new Error('Please enter a valid YouTube URL.');
  }

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const resp = await fetch(watchUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!resp.ok) {
    throw new Error(`YouTube fetch failed (${resp.status}).`);
  }
  const html = await resp.text();

  let title = `YouTube Video (${videoId})`;
  let author = 'YouTube Creator';
  let durationSec: number | undefined;
  let description = '';
  let transcriptText = '';
  let captionTrackUrl: string | null = null;

  const playerMatch = html.match(/var\s+ytInitialPlayerResponse\s*=\s*(\{.+?\})\s*;/s);
  if (playerMatch) {
    try {
      const parsed = JSON.parse(playerMatch[1]) as {
        videoDetails?: {
          title?: string;
          author?: string;
          lengthSeconds?: string;
          shortDescription?: string;
        };
        captions?: {
          playerCaptionsTracklistRenderer?: {
            captionTracks?: Array<{ baseUrl?: string; languageCode?: string }>;
          };
        };
      };
      if (parsed.videoDetails?.title) title = parsed.videoDetails.title;
      if (parsed.videoDetails?.author) author = parsed.videoDetails.author;
      if (parsed.videoDetails?.lengthSeconds) {
        const d = Number(parsed.videoDetails.lengthSeconds);
        if (Number.isFinite(d) && d > 0) durationSec = d;
      }
      description = parsed.videoDetails?.shortDescription || '';
      const tracks = parsed.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      if (tracks && tracks.length > 0) {
        const preferred =
          tracks.find((t) => t.languageCode === 'en') || tracks[0];
        captionTrackUrl = preferred?.baseUrl || null;
      }
    } catch {
      // ignore player JSON edge parse issues
    }
  }

  if (title.startsWith('YouTube Video')) {
    const ogTitle = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i);
    if (ogTitle) title = decodeHtmlEntities(ogTitle[1]);
  }

  if (captionTrackUrl) {
    try {
      const capResp = await fetch(captionTrackUrl, {
        signal: AbortSignal.timeout(8_000),
      });
      if (capResp.ok) {
        const xml = await capResp.text();
        const segs: string[] = [];
        const re = /<text\s+start="([^"]+)"[^>]*>([\s\S]*?)<\/text>/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(xml)) !== null) {
          const sec = Number(m[1]);
          const line = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
          if (line) {
            segs.push(`[${formatSec(sec)}] ${line}`);
          }
          if (segs.length >= 220) break;
        }
        transcriptText = segs.join('\n');
      }
    } catch {
      // captions optional
    }
  }

  const chapters = parseChaptersFromDescription(description);
  const fullText = [
    `YouTube Title: ${title}`,
    `Channel: ${author}`,
    `URL: ${watchUrl}`,
    durationSec ? `Duration: ${formatSec(durationSec)}` : '',
    chapters.length > 0
      ? `Chapters:\n${chapters.map((c) => `- [${c.timeLabel}] ${c.title}`).join('\n')}`
      : '',
    description ? `Description:\n${description.slice(0, 2000)}` : '',
    transcriptText ? `Transcript:\n${transcriptText.slice(0, 12000)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const summaryParts = [
    `YouTube · ${author}`,
    durationSec ? formatSec(durationSec) : '',
    transcriptText ? 'Transcript extracted' : 'Metadata extracted',
  ].filter(Boolean);

  const id = `yt-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
  if (params.storage) {
    params.storage.saveAttachmentRecord({
      id,
      conversationId: params.conversationId ?? null,
      name: title,
      extension: '.yt',
      mimeType: 'video/youtube',
      category: 'media',
      badgeLabel: 'YouTube',
      sizeBytes: Buffer.byteLength(fullText, 'utf-8'),
      durationSec,
      magicVerified: true,
      extractedSummary: summaryParts.join(' · '),
      createdAt: Date.now(),
    });
  }

  return {
    id,
    name: title,
    size: Buffer.byteLength(fullText, 'utf-8'),
    type: 'video/youtube',
    category: 'media',
    badgeLabel: 'YouTube',
    badgeColor: '#8B5CF6',
    extension: '.yt',
    thumbnailDataUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    chapters,
    sourceType: 'youtube',
    checked: true,
    semanticLabel: 'Video Transcript',
    textContent: fullText,
    extractedSummary: summaryParts.join(' · '),
    durationSec,
    sourceUrl: watchUrl,
    magicVerified: true,
  };
}
