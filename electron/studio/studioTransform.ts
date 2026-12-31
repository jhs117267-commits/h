import { resolveActiveProvider } from '../engine/envLoader';
import { streamModelResponse } from '../engine/apiStreamer';
import { resolveEffortProfile } from '../engine/effortProfile';
import type {
  LocalSqliteStorage,
  StoredArtifactComment,
  StoredSlideCardItem,
} from '../storage';

export type StudioTransformAction =
  | 'inline_edit'
  | 'suggest_edits'
  | 'shorter'
  | 'longer'
  | 'simpler'
  | 'deeper'
  | 'polish'
  | 'tone_formal'
  | 'tone_creative'
  | 'tone_concise'
  | 'slide_comment';

export interface StudioTransformRequest {
  artifactId: string;
  action: StudioTransformAction;
  instruction: string;
  selectedText?: string;
  fullContent: string;
  slideIndex?: number;
  slides?: StoredSlideCardItem[];
}

export interface StudioTransformResponse {
  ok: boolean;
  updatedContent?: string;
  updatedSlides?: StoredSlideCardItem[];
  suggestions?: StoredArtifactComment[];
  error?: string;
}

function buildInstructionPrompt(req: StudioTransformRequest): string {
  switch (req.action) {
    case 'inline_edit':
      return `Rewrite ONLY the selected excerpt below according to the user instruction while matching the tone and formatting of the surrounding document. Return ONLY the rewritten replacement text (no quotes, no explanations).\n\nSelected text:\n"""\n${req.selectedText || ''}\n"""\n\nInstruction: ${req.instruction}\n\nSurrounding context (for reference only):\n${req.fullContent.slice(0, 3500)}`;

    case 'suggest_edits':
      return `Analyze the document below and return a JSON array (up to 4 items) of concrete high-value editorial improvements. Each item must match an exact substring present in the document under "targetText", provide a brief "body" explaining why, and provide "suggestedReplacement".\nOutput ONLY valid JSON array: [{"targetText":"exact substring","body":"short reason","suggestedReplacement":"improved text"}]\n\nDocument:\n${req.fullContent.slice(0, 6000)}`;

    case 'shorter':
      return `Condense and tighten this Markdown document so it is clearer and roughly 35% shorter without losing key facts. Return ONLY the revised Markdown.\n\n${req.fullContent}`;
    case 'longer':
      return `Expand this Markdown document with clearer supporting detail, examples, and practical structure. Return ONLY the revised Markdown.\n\n${req.fullContent}`;
    case 'simpler':
      return `Simplify the reading level so it is crisp, accessible, and easy to scan for any reader. Return ONLY the revised Markdown.\n\n${req.fullContent}`;
    case 'deeper':
      return `Elevate the depth and technical/executive precision of this document while keeping clear headings. Return ONLY the revised Markdown.\n\n${req.fullContent}`;
    case 'polish':
      return `Perform final proofreading, fix grammar/punctuation, strengthen transitions, and ensure formatting consistency. Return ONLY the revised Markdown.\n\n${req.fullContent}`;
    case 'tone_formal':
      return `Rewrite this document in a polished, executive formal tone. Return ONLY the revised Markdown.\n\n${req.fullContent}`;
    case 'tone_creative':
      return `Rewrite this document in an engaging, vivid creative tone. Return ONLY the revised Markdown.\n\n${req.fullContent}`;
    case 'tone_concise':
      return `Rewrite this document in an ultra-concise, direct style with sharp bullet points. Return ONLY the revised Markdown.\n\n${req.fullContent}`;

    case 'slide_comment': {
      const idx = req.slideIndex ?? 0;
      const targetSlide = req.slides?.[idx];
      return `Update ONLY this presentation slide JSON object according to the user's @KIMA comment. Preserve the schema { "id", "title", "subtitle", "bullets", "layout", "theme", "speakerNotes" } and return ONLY valid JSON for the updated slide.\n\nCurrent Slide:\n${JSON.stringify(
        targetSlide ?? {},
        null,
        2
      )}\n\nComment Instruction: ${req.instruction}`;
    }
  }
}

export async function runStudioAiTransform(params: {
  storage: LocalSqliteStorage | null;
  modelId: string;
  req: StudioTransformRequest;
}): Promise<StudioTransformResponse> {
  const { storage, modelId, req } = params;
  const provider = resolveActiveProvider(modelId);
  const profile = resolveEffortProfile('medium');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);

  let rawOutput = '';
  try {
    const execRes = await streamModelResponse({
      provider,
      modelId,
      profile: { ...profile, includeThoughts: false, maxOutputTokens: 4096 },
      systemPrompt:
        'You are KIMA Studio Editor. Follow instructions precisely and output clean requested Markdown or strict JSON without conversational filler.',
      prompt: buildInstructionPrompt(req),
      history: [],
      attachments: [],
      signal: controller.signal,
      onThoughtDelta: () => {},
      onTextDelta: (delta) => {
        rawOutput += delta;
      },
    });

    const output = (execRes.draftText || rawOutput).trim();
    if (!output) {
      return {
        ok: false,
        error: execRes.errorMessage || 'Studio transform returned empty output.',
      };
    }

    if (req.action === 'inline_edit') {
      const replacement = output
        .replace(/^```[\w]*\s*\n?/i, '')
        .replace(/\n?```\s*$/i, '')
        .trim();
      const target = req.selectedText || '';
      const updatedContent =
        target && req.fullContent.includes(target)
          ? req.fullContent.replace(target, replacement)
          : `${req.fullContent}\n\n${replacement}`;
      return { ok: true, updatedContent };
    }

    if (req.action === 'suggest_edits') {
      const jsonMatch = output.match(/\[[\s\S]*\]/);
      const arr = jsonMatch
        ? (JSON.parse(jsonMatch[0]) as Array<{
            targetText?: string;
            body?: string;
            suggestedReplacement?: string;
          }>)
        : [];

      const artifact = storage?.getStudioArtifact(req.artifactId);
      const versionNumber = artifact?.currentVersion ?? 1;
      const savedComments: StoredArtifactComment[] = [];

      const resolveVerbatimTarget = (rawTarget: string): string | null => {
        if (!rawTarget) return null;
        if (req.fullContent.includes(rawTarget)) return rawTarget;
        const idx = req.fullContent.toLowerCase().indexOf(rawTarget.toLowerCase());
        if (idx >= 0) {
          return req.fullContent.slice(idx, idx + rawTarget.length);
        }
        // Try normalizing smart quotes or stripping surrounding markdown punctuation
        const clean = rawTarget.replace(/^[#>*\s"'`]+|[#>*\s"'`]+$/g, '');
        if (clean.length >= 4) {
          const cleanIdx = req.fullContent.toLowerCase().indexOf(clean.toLowerCase());
          if (cleanIdx >= 0) {
            return req.fullContent.slice(cleanIdx, cleanIdx + clean.length);
          }
        }
        return null;
      };

      for (const item of arr.slice(0, 5)) {
        const rawTarget = String(item.targetText || '').trim();
        const body = String(item.body || '').trim();
        const suggestedReplacement = String(item.suggestedReplacement || '').trim();
        if (!body) continue;

        let resolvedTarget = resolveVerbatimTarget(rawTarget);
        if (!resolvedTarget && savedComments.length === 0) {
          // Attach first concrete suggestion to first readable non-heading line if LLM rephrased targetText slightly
          const fallbackLine = req.fullContent
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find((l) => l.length > 24 && !l.startsWith('#'));
          if (fallbackLine) resolvedTarget = fallbackLine;
        }
        if (!resolvedTarget) continue;

        if (storage) {
          savedComments.push(
            storage.addArtifactComment({
              artifactId: req.artifactId,
              versionNumber,
              targetText: resolvedTarget,
              author: 'KIMA',
              body,
              suggestedReplacement: suggestedReplacement || undefined,
            })
          );
        } else {
          savedComments.push({
            id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            artifactId: req.artifactId,
            versionNumber,
            targetText: resolvedTarget,
            author: 'KIMA',
            body,
            suggestedReplacement: suggestedReplacement || undefined,
            status: 'pending',
            createdAt: Date.now(),
          });
        }
      }

      return { ok: true, suggestions: savedComments };
    }

    if (req.action === 'slide_comment') {
      const jsonMatch = output.match(/\{[\s\S]*\}/);
      if (!jsonMatch || !req.slides) {
        return { ok: false, error: 'Could not parse updated slide JSON.' };
      }
      const parsed = JSON.parse(jsonMatch[0]) as Partial<StoredSlideCardItem>;
      const idx = req.slideIndex ?? 0;
      const nextSlides = req.slides.map((sl, i) =>
        i === idx
          ? {
              ...sl,
              title: parsed.title ?? sl.title,
              subtitle: parsed.subtitle ?? sl.subtitle,
              bullets: Array.isArray(parsed.bullets)
                ? parsed.bullets.map(String)
                : sl.bullets,
              layout: parsed.layout ?? sl.layout,
              theme: parsed.theme ?? sl.theme,
              speakerNotes: parsed.speakerNotes ?? sl.speakerNotes,
            }
          : sl
      );
      return { ok: true, updatedSlides: nextSlides };
    }

    // Full document polish / tone / length / reading level transform
    const cleanDoc = output
      .replace(/^```(?:markdown|md)?\s*\n?/i, '')
      .replace(/\n?```\s*$/i, '')
      .trim();
    return { ok: true, updatedContent: cleanDoc };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Studio transform failed.',
    };
  } finally {
    clearTimeout(timeout);
  }
}
