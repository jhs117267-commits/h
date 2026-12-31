import type { ParsedThoughtParagraph } from './thinkingTypes';

/**
 * Normalizes LLM thought stream markdown quirks (for instance, Gemini
 * occasionally emitting `**Section Title**Paragraph` with no whitespace)
 * without injecting synthetic checklist headers.
 */
export function normalizeThoughtMarkdown(rawThoughts: string): string {
  const clean = rawThoughts.trim();
  if (!clean) return '';

  return clean
    .replace(/(\*\*[^*\n]{2,80}\*\*)[ \t]*(?=[A-Z0-9\u0600-\u06FF])/g, '$1\n\n')
    .replace(/\n{3,}/g, '\n\n');
}

export function parseThoughtProse(rawThoughts: string): ParsedThoughtParagraph[] {
  const normalized = normalizeThoughtMarkdown(rawThoughts);
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  return blocks
    .map((block, index) => {
      const trimmed = block.trim();
      if (!trimmed) return null;

      const boldHeaderMatch = trimmed.match(/^\*\*([^*\n]+)\*\*\s*\n?([\s\S]*)$/);
      if (boldHeaderMatch && boldHeaderMatch[2]?.trim()) {
        return {
          id: `thought-p-${index}`,
          title: boldHeaderMatch[1].trim(),
          body: boldHeaderMatch[2].trim(),
        };
      }

      return {
        id: `thought-p-${index}`,
        body: trimmed,
      };
    })
    .filter((p): p is ParsedThoughtParagraph => Boolean(p && (p.body || p.title)));
}
