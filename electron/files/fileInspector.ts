import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import type { AttachmentCategory, LocalSqliteStorage, StoredAttachment } from '../storage';

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function stripXmlTags(xmlFragment: string): string {
  return decodeXmlEntities(xmlFragment.replace(/<[^>]+>/g, ' '));
}

const MAX_INLINE_MEDIA_BYTES = 18 * 1024 * 1024; // 18MB Gemini inlineData safety guard
const MAX_READABLE_BYTES = 25 * 1024 * 1024;
const MAX_VIDEO_FILES_API_BYTES = 220 * 1024 * 1024; // Supports large MP4/MOV/WEBM via Gemini File API

interface MagicMatch {
  mime: string;
  verified: boolean;
  label: string;
}

function matchBytes(buf: Buffer, offset: number, sig: number[]): boolean {
  if (buf.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (buf[offset + i] !== sig[i]) return false;
  }
  return true;
}

function hasNullBytes(buf: Buffer): boolean {
  const limit = Math.min(buf.length, 4096);
  for (let i = 0; i < limit; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function detectMagicSignature(buf: Buffer, ext: string): MagicMatch {
  if (matchBytes(buf, 0, [0x25, 0x50, 0x44, 0x46])) {
    return { mime: 'application/pdf', verified: true, label: 'PDF' };
  }
  if (matchBytes(buf, 0, [0x50, 0x4b, 0x03, 0x04])) {
    if (ext === '.docx') {
      return {
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        verified: true,
        label: 'DOCX',
      };
    }
    if (ext === '.xlsx') {
      return {
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        verified: true,
        label: 'XLSX',
      };
    }
    if (ext === '.pptx') {
      return {
        mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        verified: true,
        label: 'PPTX',
      };
    }
    return { mime: 'application/zip', verified: true, label: 'ZIP' };
  }
  if (matchBytes(buf, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mime: 'image/png', verified: true, label: 'PNG' };
  }
  if (matchBytes(buf, 0, [0xff, 0xd8, 0xff])) {
    return { mime: 'image/jpeg', verified: true, label: 'JPG' };
  }
  if (
    matchBytes(buf, 0, [0x52, 0x49, 0x46, 0x46]) &&
    matchBytes(buf, 8, [0x57, 0x45, 0x42, 0x50])
  ) {
    return { mime: 'image/webp', verified: true, label: 'WEBP' };
  }
  if (matchBytes(buf, 4, [0x66, 0x74, 0x79, 0x70])) {
    const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
    if (brand.includes('qt')) {
      return { mime: 'video/quicktime', verified: true, label: 'MOV' };
    }
    return { mime: 'video/mp4', verified: true, label: 'MP4' };
  }
  if (matchBytes(buf, 0, [0x1a, 0x45, 0xdf, 0xa3])) {
    return {
      mime: ext === '.mkv' ? 'video/x-matroska' : 'video/webm',
      verified: true,
      label: ext === '.mkv' ? 'MKV' : 'WEBM',
    };
  }
  if (
    matchBytes(buf, 0, [0x49, 0x44, 0x33]) ||
    (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
  ) {
    return { mime: 'audio/mpeg', verified: true, label: 'MP3' };
  }
  if (
    matchBytes(buf, 0, [0x52, 0x49, 0x46, 0x46]) &&
    matchBytes(buf, 8, [0x57, 0x41, 0x56, 0x45])
  ) {
    return { mime: 'audio/wav', verified: true, label: 'WAV' };
  }

  const headText = buf.subarray(0, 512).toString('utf-8').trimStart();
  if (ext === '.svg' && (headText.startsWith('<svg') || headText.includes('<svg'))) {
    return { mime: 'image/svg+xml', verified: true, label: 'SVG' };
  }

  const textExt = ext.replace('.', '').toUpperCase() || 'FILE';
  return {
    mime: !hasNullBytes(buf) ? 'text/plain' : 'application/octet-stream',
    verified: !hasNullBytes(buf),
    label: textExt,
  };
}

function classifyByExtensionAndMime(
  ext: string,
  mime: string
): { category: AttachmentCategory; color: string; badge: string } {
  if (mime.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext)) {
    return {
      category: 'image',
      color: '#F4F4F5',
      badge: ext.replace('.', '').toUpperCase() || 'IMG',
    };
  }
  if (
    mime.startsWith('video/') ||
    mime.startsWith('audio/') ||
    ['.mp4', '.mov', '.webm', '.mkv', '.mp3', '.wav'].includes(ext)
  ) {
    return {
      category: 'media',
      color: '#8B5CF6',
      badge: ext.replace('.', '').toUpperCase() || 'MEDIA',
    };
  }
  if (['.pdf', '.docx', '.txt', '.md', '.rtf'].includes(ext) || mime === 'application/pdf') {
    return {
      category: 'document',
      color: '#E14D6A',
      badge: ext === '.pdf' ? 'PDF' : ext === '.docx' ? 'Document' : ext.replace('.', '').toUpperCase(),
    };
  }
  if (['.xlsx', '.csv', '.json', '.sql', '.tsv'].includes(ext)) {
    return {
      category: 'data',
      color: '#10B981',
      badge: ext.replace('.', '').toUpperCase(),
    };
  }
  if (ext === '.pptx') {
    return {
      category: 'presentation',
      color: '#F59E0B',
      badge: 'PPTX',
    };
  }
  return {
    category: 'code_archive',
    color: '#3B82F6',
    badge: ext === '.zip' ? 'ZIP' : ext.replace('.', '').toUpperCase() || 'CODE',
  };
}

function parseImageDimensions(buf: Buffer, mime: string): { width?: number; height?: number } {
  try {
    if (mime === 'image/png' && buf.length >= 24) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    if (mime === 'image/jpeg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) {
          i++;
          continue;
        }
        const marker = buf[i + 1];
        if (marker >= 0xc0 && marker <= 0xc3 && marker !== 0xc1) {
          return {
            height: buf.readUInt16BE(i + 5),
            width: buf.readUInt16BE(i + 7),
          };
        }
        const len = buf.readUInt16BE(i + 2);
        if (len < 2) break;
        i += 2 + len;
      }
    }
    if (mime === 'image/webp' && buf.length >= 30) {
      const chunk = buf.subarray(12, 16).toString('ascii');
      if (chunk === 'VP8X') {
        const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
        const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
        return { width: w, height: h };
      }
      if (chunk === 'VP8 ' && buf.length >= 30) {
        return {
          width: buf.readUInt16LE(26) & 0x3fff,
          height: buf.readUInt16LE(28) & 0x3fff,
        };
      }
    }
  } catch {
    // ignore malformed image header
  }
  return {};
}

function parseMp4DurationSec(buf: Buffer): number | undefined {
  try {
    const idx = buf.indexOf(Buffer.from('mvhd'));
    if (idx < 0 || idx + 24 >= buf.length) return undefined;
    const version = buf[idx + 4];
    if (version === 0 && idx + 24 <= buf.length) {
      const timescale = buf.readUInt32BE(idx + 16);
      const duration = buf.readUInt32BE(idx + 20);
      if (timescale > 0) return Math.round((duration / timescale) * 10) / 10;
    } else if (version === 1 && idx + 36 <= buf.length) {
      const timescale = buf.readUInt32BE(idx + 24);
      const high = buf.readUInt32BE(idx + 28);
      const low = buf.readUInt32BE(idx + 32);
      const duration = high * 4294967296 + low;
      if (timescale > 0) return Math.round((duration / timescale) * 10) / 10;
    }
  } catch {
    // ignore non-standard atom
  }
  return undefined;
}

async function extractPdfText(buf: Buffer): Promise<{ text: string; pages?: number }> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pdfParse = require('pdf-parse') as (
      b: Buffer
    ) => Promise<{ text: string; numpages: number }>;
    const parsed = await pdfParse(buf);
    return {
      text: (parsed.text || '').trim().slice(0, 28000),
      pages: parsed.numpages,
    };
  } catch {
    return { text: '[Could not extract selectable text from PDF]' };
  }
}

async function extractZipContainer(buf: Buffer, ext: string): Promise<{
  text: string;
  summary: string;
}> {
  const zip = await JSZip.loadAsync(buf);
  const fileNames = Object.keys(zip.files).filter((n) => !zip.files[n].dir);

  if (ext === '.docx' && zip.files['word/document.xml']) {
    const xml = await zip.files['word/document.xml'].async('string');
    const paras: string[] = [];
    const pRe = /<(?:w:)?p(?:\s[^>]*)?>([\s\S]*?)<\/(?:w:)?p>/gi;
    let m: RegExpExecArray | null;
    while ((m = pRe.exec(xml)) !== null) {
      const t = stripXmlTags(m[1]).replace(/\s+/g, ' ').trim();
      if (t) paras.push(t);
      if (paras.length >= 1200) break;
    }
    const text = paras.join('\n').slice(0, 28000);
    return {
      text,
      summary: `DOCX document (${paras.length} paragraphs)`,
    };
  }

  if (ext === '.xlsx' && zip.files['xl/workbook.xml']) {
    const sharedStrings: string[] = [];
    if (zip.files['xl/sharedStrings.xml']) {
      const sXml = await zip.files['xl/sharedStrings.xml'].async('string');
      const siRe = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/gi;
      let sm: RegExpExecArray | null;
      while ((sm = siRe.exec(sXml)) !== null) {
        sharedStrings.push(stripXmlTags(sm[1]).replace(/\s+/g, ' ').trim());
      }
    }
    const sheets = fileNames
      .filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(f))
      .sort()
      .slice(0, 5);
    const out: string[] = [];
    for (const sPath of sheets) {
      const shXml = await zip.files[sPath].async('string');
      const rows: string[] = [];
      const rowRe = /<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/gi;
      let rm: RegExpExecArray | null;
      while ((rm = rowRe.exec(shXml)) !== null && rows.length < 60) {
        const cells: string[] = [];
        const cellRe = /<c(?:\s([^>]*))?>([\s\S]*?)<\/c>/gi;
        let cm: RegExpExecArray | null;
        while ((cm = cellRe.exec(rm[1])) !== null) {
          const attrs = cm[1] || '';
          const body = cm[2] || '';
          const tAttr = attrs.match(/\bt=["']([^"']+)["']/i)?.[1] ?? '';
          const vRaw = body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/i)?.[1] ?? '';
          const vText = decodeXmlEntities(vRaw).trim();
          if (tAttr === 's' && sharedStrings[Number(vText)] !== undefined) {
            cells.push(sharedStrings[Number(vText)]);
          } else {
            const inlineRaw =
              body.match(/<is(?:\s[^>]*)?>[\s\S]*?<t(?:\s[^>]*)?>([\s\S]*?)<\/t>[\s\S]*?<\/is>/i)?.[1] ??
              '';
            cells.push(decodeXmlEntities(inlineRaw).trim() || vText || '');
          }
        }
        if (cells.some(Boolean)) rows.push(cells.join(' | '));
      }
      out.push(`[${path.basename(sPath)}]\n${rows.join('\n')}`);
    }
    const text = out.join('\n\n').slice(0, 28000);
    return {
      text,
      summary: `XLSX workbook (${sheets.length} sheet(s))`,
    };
  }

  if (ext === '.pptx' && zip.files['ppt/presentation.xml']) {
    const slides = fileNames
      .filter((f) => /^ppt\/slides\/slide\d+\.xml$/i.test(f))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)/i)?.[1] ?? 0);
        const nb = Number(b.match(/slide(\d+)/i)?.[1] ?? 0);
        return na - nb;
      })
      .slice(0, 30);
    const parts: string[] = [];
    for (let idx = 0; idx < slides.length; idx++) {
      const slXml = await zip.files[slides[idx]].async('string');
      const lines: string[] = [];
      const tRe = /<(?:a:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:a:)?t>/gi;
      let tm: RegExpExecArray | null;
      while ((tm = tRe.exec(slXml)) !== null) {
        const val = decodeXmlEntities(tm[1]).trim();
        if (val) lines.push(val);
      }
      parts.push(`Slide ${idx + 1}: ${lines.join(' — ')}`);
    }
    return {
      text: parts.join('\n').slice(0, 28000),
      summary: `PPTX deck (${slides.length} slide(s))`,
    };
  }

  // Generic ZIP archive inspection
  const previewEntries: string[] = [`ZIP Archive Entries (${fileNames.length} total):`];
  for (const name of fileNames.slice(0, 35)) {
    previewEntries.push(`- ${name}`);
  }
  for (const name of fileNames) {
    if (
      /\.(md|txt|json|ts|tsx|js|jsx|css|html|csv|xml|yaml|yml)$/i.test(name) &&
      previewEntries.join('\n').length < 22000
    ) {
      const raw = await zip.files[name].async('string').catch(() => '');
      if (raw && !raw.includes('\u0000')) {
        previewEntries.push(`\n--- ${name} ---\n${raw.slice(0, 3000)}`);
      }
    }
  }
  return {
    text: previewEntries.join('\n').slice(0, 28000),
    summary: `ZIP Archive (${fileNames.length} file(s))`,
  };
}

export async function inspectAndExtractAttachment(params: {
  storage: LocalSqliteStorage | null;
  name: string;
  mimeType: string;
  buffer: Buffer;
  totalSize?: number;
  filePath?: string;
  conversationId?: string | null;
  thumbnailDataUrl?: string;
  durationSec?: number;
  width?: number;
  height?: number;
  keyframes?: Array<{ timeLabel: string; base64Jpeg: string }>;
}): Promise<StoredAttachment> {
  const ext = path.extname(params.name).toLowerCase();
  const actualSize = params.totalSize ?? params.buffer.length;
  const magic = detectMagicSignature(params.buffer, ext);
  const effectiveMime =
    magic.mime !== 'application/octet-stream' && magic.mime !== 'text/plain'
      ? magic.mime
      : params.mimeType || magic.mime;

  const cls = classifyByExtensionAndMime(ext, effectiveMime);
  const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  let dataBase64: string | undefined;
  let textContent: string | undefined;
  let resolvedFilePath = params.filePath;
  let extractedSummary = `${cls.badge} (${Math.max(1, Math.round(actualSize / 1024))} KB)`;
  let width = params.width;
  let height = params.height;
  let durationSec = params.durationSec;

  if (cls.category === 'media') {
    if (!durationSec && (effectiveMime === 'video/mp4' || effectiveMime === 'video/quicktime')) {
      durationSec = parseMp4DurationSec(params.buffer);
    }
    if (actualSize <= MAX_INLINE_MEDIA_BYTES && params.buffer.length === actualSize) {
      dataBase64 = params.buffer.toString('base64');
    } else if (!resolvedFilePath && params.buffer.length > 0 && params.buffer.length <= MAX_VIDEO_FILES_API_BYTES) {
      //Persist dropped large buffer cleanly into temp folder so Gemini File API can upload without RAM bloat
      const tempDir = path.join(os.tmpdir(), 'kima-media-cache');
      await fs.mkdir(tempDir, { recursive: true });
      const safeName = params.name.replace(/[^\w.-]+/g, '_');
      const targetTemp = path.join(tempDir, `${id}-${safeName}`);
      await fs.writeFile(targetTemp, params.buffer);
      resolvedFilePath = targetTemp;
    }
    const sizeMb = (actualSize / (1024 * 1024)).toFixed(1);
    const dims = width && height ? ` · ${width}×${height}` : '';
    extractedSummary = durationSec
      ? `${cls.badge} · ${durationSec}s${dims} · ${sizeMb} MB`
      : `${cls.badge}${dims} · ${sizeMb} MB`;
  } else if (actualSize > MAX_READABLE_BYTES) {
    extractedSummary = `${cls.badge} exceeds 25 MB limit`;
  } else if (cls.category === 'image') {
    const dims = parseImageDimensions(params.buffer, effectiveMime);
    width = width ?? dims.width;
    height = height ?? dims.height;
    dataBase64 = params.buffer.toString('base64');
    if (width && height) {
      extractedSummary = `${cls.badge} image · ${width}×${height}`;
    }
    if (effectiveMime === 'image/svg+xml') {
      textContent = params.buffer.toString('utf-8').slice(0, 20000);
    }
  } else if (magic.mime === 'application/pdf' || ext === '.pdf') {
    const pdfRes = await extractPdfText(params.buffer);
    textContent = pdfRes.text;
    extractedSummary = pdfRes.pages
      ? `PDF Document · ${pdfRes.pages} page(s)`
      : 'PDF Document';
  } else if (
    matchBytes(params.buffer, 0, [0x50, 0x4b, 0x03, 0x04]) &&
    ['.zip', '.docx', '.xlsx', '.pptx'].includes(ext)
  ) {
    const zipRes = await extractZipContainer(params.buffer, ext);
    textContent = zipRes.text;
    extractedSummary = zipRes.summary;
  } else if (!hasNullBytes(params.buffer)) {
    const decoded = params.buffer.toString('utf-8');
    const lines = decoded.split(/\r?\n/).length;
    textContent = decoded.slice(0, 28000);
    extractedSummary = `${cls.badge} · ${lines} line(s)`;
  }

  if (params.storage) {
    params.storage.saveAttachmentRecord({
      id,
      conversationId: params.conversationId ?? null,
      name: params.name,
      extension: ext,
      mimeType: effectiveMime,
      category: cls.category,
      badgeLabel: cls.badge,
      sizeBytes: actualSize,
      width,
      height,
      durationSec,
      magicVerified: magic.verified,
      extractedSummary,
      createdAt: Date.now(),
    });
  }

  return {
    id,
    name: params.name,
    size: actualSize,
    type: effectiveMime,
    category: cls.category,
    badgeLabel: cls.badge,
    badgeColor: cls.color,
    extension: ext,
    dataBase64,
    thumbnailDataUrl: params.thumbnailDataUrl,
    keyframes: params.keyframes,
    textContent,
    extractedSummary,
    durationSec,
    width,
    height,
    magicVerified: magic.verified,
    filePath: resolvedFilePath,
  };
}

export async function inspectFileFromPath(params: {
  storage: LocalSqliteStorage | null;
  filePath: string;
  conversationId?: string | null;
  thumbnailDataUrl?: string;
  durationSec?: number;
  width?: number;
  height?: number;
  keyframes?: Array<{ timeLabel: string; base64Jpeg: string }>;
}): Promise<StoredAttachment> {
  const abs = path.resolve(params.filePath);
  const stat = await fs.stat(abs);
  if (!stat.isFile()) {
    throw new Error('Selected path is not a regular file.');
  }

  // For large >18MB files (such as HD videos), inspect header bytes without blocking heap
  let buffer: Buffer;
  if (stat.size > MAX_INLINE_MEDIA_BYTES) {
    const handle = await fs.open(abs, 'r');
    try {
      const headSize = Math.min(stat.size, 65536);
      buffer = Buffer.alloc(headSize);
      await handle.read(buffer, 0, headSize, 0);
    } finally {
      await handle.close();
    }
  } else {
    buffer = await fs.readFile(abs);
  }

  return inspectAndExtractAttachment({
    storage: params.storage,
    name: path.basename(abs),
    mimeType: '',
    buffer,
    totalSize: stat.size,
    filePath: abs,
    conversationId: params.conversationId,
    thumbnailDataUrl: params.thumbnailDataUrl,
    durationSec: params.durationSec,
    width: params.width,
    height: params.height,
    keyframes: params.keyframes,
  });
}
