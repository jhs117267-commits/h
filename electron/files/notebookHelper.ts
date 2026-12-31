import { resolveActiveProvider } from '../engine/envLoader';

export interface NotebookBriefResult {
  title: string;
  summary: string;
  suggestedQuestions: string[];
  labels: Record<string, string>;
}

export function autoClassifyAttachmentLabel(att: {
  name: string;
  extension?: string;
  category?: string;
  sourceType?: string;
}): string {
  const lower = att.name.toLowerCase();
  const ext = (att.extension || '').toLowerCase();
  if (att.sourceType === 'youtube') return 'Video Transcript';
  if (att.sourceType === 'sketch') return 'UI Sketch';
  if (att.sourceType === 'screen_recording') return 'Screen Capture';
  if (att.category === 'data' || ext === '.xlsx' || ext === '.csv') return 'Dataset';
  if (att.category === 'presentation' || ext === '.pptx') return 'Slide Deck';
  if (ext === '.ts' || ext === '.tsx' || ext === '.js' || ext === '.json') return 'Codebase';
  if (lower.includes('spec') || lower.includes('architecture') || lower.includes('plan')) {
    return 'Specification';
  }
  if (att.category === 'media') return 'Media Source';
  return 'Reference';
}

export async function generateNotebookSourceBrief(
  attachments: Array<{
    id: string;
    name: string;
    extension?: string;
    category?: string;
    sourceType?: string;
    textContent?: string;
    extractedSummary?: string;
  }>
): Promise<NotebookBriefResult> {
  const labels: Record<string, string> = {};
  for (const att of attachments) {
    labels[att.id] = autoClassifyAttachmentLabel(att);
  }

  const names = attachments.map((a) => a.name).join(', ');
  const combinedExcerpt = attachments
    .map(
      (a) =>
        `Source "${a.name}" [${labels[a.id]}]:\n${(
          a.textContent ||
          a.extractedSummary ||
          ''
        ).slice(0, 1800)}`
    )
    .join('\n\n')
    .slice(0, 7000);

  const fallback: NotebookBriefResult = {
    title:
      attachments.length === 1
        ? attachments[0].name
        : `${attachments.length} Grounded Sources`,
    summary:
      attachments.length > 0
        ? `Ready to analyze ${attachments.length} source(s) (${names.slice(0, 90)}). Every claim and number stays grounded to checked items.`
        : 'Attach files, YouTube links, or notes to ground responses.',
    suggestedQuestions: [
      `Summarize the key facts and metrics across ${attachments[0]?.name || 'these sources'}`,
      'What contradictions, risks, or action items stand out?',
      'Build an interactive Mind Map and Flashcards from the selected sources',
    ],
    labels,
  };

  const provider = resolveActiveProvider('kima-fast');
  if (!provider.apiKey || attachments.length === 0) {
    return fallback;
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      provider.model || 'gemini-2.5-flash'
    )}:generateContent?key=${encodeURIComponent(provider.apiKey)}`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Return STRICT compact JSON ONLY with keys {"title": string, "summary": string (2 concise sentences max), "suggestedQuestions": [3 crisp questions]} grounded in these sources:\n\n${combinedExcerpt}`,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!resp.ok) return fallback;
    const json = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(raw) as Partial<NotebookBriefResult>;
    return {
      title: parsed.title?.trim() || fallback.title,
      summary: parsed.summary?.trim() || fallback.summary,
      suggestedQuestions:
        Array.isArray(parsed.suggestedQuestions) &&
        parsed.suggestedQuestions.length >= 2
          ? parsed.suggestedQuestions.slice(0, 3).map(String)
          : fallback.suggestedQuestions,
      labels,
    };
  } catch {
    return fallback;
  }
}
