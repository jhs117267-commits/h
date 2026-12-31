import type { LocalSqliteStorage } from '../storage';
import type {
  IntentAnalysis,
  MemoryCategory,
  MemoryItem,
  MemoryUpdateNotice,
} from './types';

interface CandidateFact {
  category: MemoryCategory;
  factKey: string;
  factValue: string;
}

const MAX_FACT_LEN = 180;

function extractAutonomousCandidates(
  prompt: string,
  assistantReply: string,
  intent: IntentAnalysis
): CandidateFact[] {
  const clean = prompt.trim();
  if (clean.length < 6) return [];

  const candidates: CandidateFact[] = [];

  // 1. Explicit remember directive
  const explicitMatch =
    clean.match(/(?:remember(?:\s+that)?|save\s+this(?:\s+fact)?)\s*[:\-]?\s*(.+)/i) ??
    clean.match(/(?:تذكر(?:\s+أن)?|احفظ(?:\s+أن)?)\s*[:\-]?\s*(.+)/i);
  if (explicitMatch?.[1]) {
    const val = explicitMatch[1].trim().slice(0, MAX_FACT_LEN);
    const keySlug = val
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    candidates.push({
      category: 'context',
      factKey: `note_${keySlug || 'user'}`,
      factValue: val,
    });
  }

  // 2. Identity statement
  const nameMatch =
    clean.match(
      /\bmy name is\s+([A-Za-z\u0600-\u06FF]{2,20}(?:\s+(?!(?:and|with|working|building|my|in|from|on|for|is|who|that)\b)[A-Za-z\u0600-\u06FF]{2,20}){0,2})/i
    ) ??
    clean.match(
      /(?:اسمي|أنا اسمي)\s+([\u0600-\u06FFA-Za-z]{2,20}(?:\s+(?!(?:و|في|من|على|مشروعي|أعمل)\b)[\u0600-\u06FFA-Za-z]{2,20}){0,2})/i
    );
  if (nameMatch?.[1]) {
    const name = nameMatch[1].trim();
    if (name.length >= 2) {
      candidates.push({
        category: 'identity',
        factKey: 'user_name',
        factValue: name,
      });
    }
  }

  // 3. Language / formatting / workflow preference
  const prefMatch =
    clean.match(
      /\b(?:i prefer|always reply|always answer|please respond|use\s+(?:typescript|strict|clean|minimal))\s*([^.!?\n]{4,110})/i
    ) ?? clean.match(/(?:أفضل|دائماً أجب|رد علي|تكلم)\s+([^\n.!؟]{4,110})/i);
  if (prefMatch?.[1]) {
    candidates.push({
      category: 'preference',
      factKey: 'response_preference',
      factValue: prefMatch[1].trim().slice(0, MAX_FACT_LEN),
    });
  }

  // 4. Local project workspace path referenced in conversation
  const pathMatch = clean.match(/([A-Za-z]:\\[^\s"'<>|]{2,90})/);
  if (pathMatch?.[1]) {
    const cleanPath = pathMatch[1].replace(/[.,;:!?)\]]+$/, '').trim();
    if (cleanPath.length >= 4) {
      candidates.push({
        category: 'project',
        factKey: 'workspace_path',
        factValue: cleanPath,
      });
    }
  }

  // 5. Active project summary
  const projectMatch =
    clean.match(
      /\b(?:my project|working on|building)\s+(?:is\s+)?([A-Za-z0-9\u0600-\u06FF._-]{2,40}(?:\s+[A-Za-z0-9\u0600-\u06FF._-]{2,30}){0,3})(?=\s+(?:in|at|on|using|with|for)\b|[.,!?:;؟\n]|$)/i
    ) ?? clean.match(/(?:مشروعي|أعمل على|نبني)\s+([^\n.!؟]{2,80})/i);
  if (projectMatch?.[1]) {
    candidates.push({
      category: 'project',
      factKey: 'active_project',
      factValue: projectMatch[1].trim().slice(0, MAX_FACT_LEN),
    });
  }

  // 6. Autonomous debugging / bugfix lesson learned
  if (intent.kind === 'debugging' && assistantReply.trim().length > 40) {
    const firstSentence = clean
      .split(/[\n.!؟?]/)[0]
      ?.trim()
      .slice(0, 120);
    if (firstSentence && firstSentence.length >= 12) {
      const slug = firstSentence
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 28);
      if (slug) {
        candidates.push({
          category: 'bugfix',
          factKey: `debug_${slug}`,
          factValue: `Addressed issue: ${firstSentence}`.slice(0, MAX_FACT_LEN),
        });
      }
    }
  }

  return candidates;
}

export function recallRelevantMemories(
  storage: LocalSqliteStorage,
  prompt: string,
  limit = 6
): MemoryItem[] {
  return storage.searchMemories(prompt, limit);
}

export function extractAndPersistMemories(params: {
  storage: LocalSqliteStorage;
  prompt: string;
  assistantReply: string;
  intent: IntentAnalysis;
  conversationId: string | null;
  isTemporary: boolean;
}): MemoryUpdateNotice[] {
  const { storage, prompt, assistantReply, intent, conversationId, isTemporary } =
    params;
  if (isTemporary) return [];

  const candidates = extractAutonomousCandidates(prompt, assistantReply, intent);
  const updates: MemoryUpdateNotice[] = [];

  for (const candidate of candidates) {
    const res = storage.upsertMemory({
      category: candidate.category,
      factKey: candidate.factKey,
      factValue: candidate.factValue,
      sourceConversationId: conversationId ?? undefined,
    });
    if (res.action === 'created' || res.action === 'updated') {
      updates.push({
        id: res.item.id,
        factKey: res.item.factKey,
        factValue: res.item.factValue,
        category: res.item.category,
        action: res.action,
      });
    }
  }

  return updates;
}
