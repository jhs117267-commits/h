import type { WebSearchResult } from '../engine/types';

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function stripHtmlTags(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function unwrapDuckDuckGoUrl(rawHref: string): string {
  if (!rawHref) return '';
  const normalized = rawHref.startsWith('//') ? `https:${rawHref}` : rawHref;
  if (normalized.includes('uddg=')) {
    try {
      const parsed = new URL(normalized);
      const target = parsed.searchParams.get('uddg');
      if (target) return decodeURIComponent(target);
    } catch {
      return normalized;
    }
  }
  return normalized;
}

async function searchDuckDuckGoHtml(
  query: string,
  limit: number,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);

  const combinedAbort = () => controller.abort();
  signal?.addEventListener('abort', combinedAbort, { once: true });

  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });

    if (!res.ok) return [];
    const html = await res.text();
    const results: WebSearchResult[] = [];
    const anchorRe = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;

    while ((m = anchorRe.exec(html)) !== null && results.length < limit) {
      const rawHref = decodeHtmlEntities(m[1] || '');
      const title = stripHtmlTags(m[2] || '');
      const windowSlice = html.slice(m.index, m.index + 2400);
      const snippetRaw =
        windowSlice.match(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/i)?.[1] ??
        '';
      const displayUrlRaw =
        windowSlice.match(/class="[^"]*result__url[^"]*"[^>]*>([\s\S]*?)<\/(?:a|span|div)>/i)?.[1] ??
        '';
      const snippet = stripHtmlTags(snippetRaw);
      const displayUrl = stripHtmlTags(displayUrlRaw);
      const cleanUrl = unwrapDuckDuckGoUrl(rawHref);

      if (
        title &&
        cleanUrl &&
        !cleanUrl.includes('duckduckgo.com/y.js') &&
        cleanUrl.startsWith('https://')
      ) {
        results.push({
          title,
          url: cleanUrl,
          displayUrl: displayUrl || cleanUrl,
          snippet,
        });
      }
    }

    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', combinedAbort);
  }
}

async function searchWikipediaFallback(
  query: string,
  limit: number,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=${limit}&format=json&utf8=1`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  const combinedAbort = () => controller.abort();
  signal?.addEventListener('abort', combinedAbort, { once: true });

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        search?: Array<{ title: string; snippet: string }>;
      };
    };

    return (data.query?.search ?? []).map((item) => {
      const cleanSnippet = stripHtmlTags(item.snippet || '');
      const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(
        item.title.replace(/\s+/g, '_')
      )}`;
      return {
        title: item.title,
        url: pageUrl,
        displayUrl: 'en.wikipedia.org',
        snippet: cleanSnippet,
      };
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', combinedAbort);
  }
}

export async function performLiveWebSearch(
  query: string,
  limit = 5,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery || signal?.aborted) return [];

  const ddgResults = await searchDuckDuckGoHtml(cleanQuery, limit, signal);
  if (ddgResults.length > 0) return ddgResults;

  return searchWikipediaFallback(cleanQuery, limit, signal);
}
