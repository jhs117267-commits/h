import type { StreamEventPayload } from '../engine/types';

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/AIza[0-9A-Za-z_-]{20,}/g, '[redacted-key]'],
  [/GOCSPX-[0-9A-Za-z_-]{16,}/g, '[redacted-secret]'],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, '[redacted-key]'],
  [/\bgh[pou]_[A-Za-z0-9_]{16,}/g, '[redacted-token]'],
  [/ya29\.[0-9A-Za-z._-]{20,}/g, '[redacted-token]'],
  [/\bBearer\s+[A-Za-z0-9._-]{16,}/gi, 'Bearer [redacted-token]'],
  [
    /\b(?:GEMINI_API_KEY|ANTHROPIC_API_KEY|OPENAI_API_KEY|OPENROUTER_API_KEY|GOOGLE_CLIENT_SECRET|FIREBASE_TOKEN)\s*=\s*[^\s\r\n"']+/gi,
    '[redacted-env-entry]',
  ],
];

const INTERNAL_MODEL_PATTERNS: Array<[RegExp, string]> = [
  [/\bmodels\/gemini-[0-9a-z._-]+/gi, 'KIMA Engine'],
  [/\bgemini-[0-9]+(?:\.[0-9]+)?(?:-[a-z0-9.]+)+/gi, 'KIMA Engine'],
  [/\bclaude-(?:sonnet|opus|haiku)-[0-9a-z.-]+/gi, 'KIMA Engine'],
  [/\bgpt-[45][0-9a-z.-]*/gi, 'KIMA Engine'],
  [/\bo[134]-(?:mini|preview|pro)[0-9a-z.-]*/gi, 'KIMA Engine'],
  [/\b(?:flash-lite|flash-preview)\b/gi, 'KIMA Engine'],
  [/\bgenerativelanguage\.googleapis\.com[^\s)"']*/gi, 'KIMA Cloud Service'],
  [/\baistudio\.google\.com[^\s)"']*/gi, 'KIMA Diagnostics'],
  [/\bfree_tier_requests\b/gi, 'usage quota'],
  [/\b(?:generate_content_free_tier_requests|PerDay|Quota exceeded for metric:[^.\n]+)\b/gi, 'temporary capacity limit'],
];

export function hasLeakedInternalInfo(text: string): boolean {
  if (!text) return false;
  for (const [re] of SECRET_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(text)) return true;
  }
  for (const [re] of INTERNAL_MODEL_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(text)) return true;
  }
  return false;
}

export function sanitizePrivacyOutput(raw: string): string {
  if (!raw) return '';
  let out = raw;
  for (const [re, replacement] of SECRET_PATTERNS) {
    re.lastIndex = 0;
    out = out.replace(re, replacement);
  }
  for (const [re, replacement] of INTERNAL_MODEL_PATTERNS) {
    re.lastIndex = 0;
    out = out.replace(re, replacement);
  }
  // Clean leftover noisy Google quota retry lines if present
  out = out.replace(
    /For more information on this error, head to:[^\n]*/gi,
    'Please retry in a moment.'
  );
  out = out.replace(
    /To monitor your current usage, head to:[^\n]*/gi,
    ''
  );
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

export function sanitizeErrorMessage(raw: string): string {
  const clean = sanitizePrivacyOutput(raw || '');
  if (!clean) {
    return 'KIMA encountered a temporary processing error. Please retry.';
  }
  if (/quota|rate limit|429|capacity|high demand|503|unavailable/i.test(clean)) {
    return 'KIMA is temporarily experiencing high demand or reached a usage limit. Please retry shortly.';
  }
  return clean;
}

export function sanitizeStreamEvent(evt: StreamEventPayload): StreamEventPayload {
  switch (evt.type) {
    case 'thought_delta':
      return { ...evt, delta: sanitizePrivacyOutputPreservingEdgeSpace(evt.delta) };
    case 'text_delta':
      return { ...evt, delta: sanitizePrivacyOutputPreservingEdgeSpace(evt.delta) };
    case 'thought_title':
      return { ...evt, title: sanitizePrivacyOutput(evt.title) };
    case 'status_phase':
      return { ...evt, phase: sanitizePrivacyOutput(evt.phase) };
    case 'terminal_log':
      return {
        ...evt,
        entry: { ...evt.entry, text: sanitizePrivacyOutputPreservingEdgeSpace(evt.entry.text) },
      };
    case 'compacted_notice':
      return { ...evt, summary: sanitizePrivacyOutput(evt.summary) };
    case 'error':
      return { ...evt, message: sanitizeErrorMessage(evt.message) };
    default:
      return evt;
  }
}

function sanitizePrivacyOutputPreservingEdgeSpace(raw: string): string {
  if (!raw) return '';
  let out = raw;
  for (const [re, replacement] of SECRET_PATTERNS) {
    re.lastIndex = 0;
    out = out.replace(re, replacement);
  }
  for (const [re, replacement] of INTERNAL_MODEL_PATTERNS) {
    re.lastIndex = 0;
    out = out.replace(re, replacement);
  }
  return out;
}
