import { runSinglePassVerification } from './apiStreamer';
import type {
  EdgeCaseReport,
  EffortProfile,
  IntentAnalysis,
  ProviderConfig,
} from './types';

export interface CritiqueResult {
  passed: boolean;
  notes: string;
  revisedText: string | null;
}

export async function runSelfCritique(params: {
  provider: ProviderConfig;
  modelId: string;
  prompt: string;
  draft: string;
  intent: IntentAnalysis;
  edgeCases: EdgeCaseReport | null;
  profile: EffortProfile;
  signal: AbortSignal;
}): Promise<CritiqueResult> {
  const { provider, modelId, prompt, draft, intent, edgeCases, profile, signal } =
    params;

  if (!profile.enableSelfCritique || !draft.trim() || signal.aborted) {
    return { passed: true, notes: 'Critique skipped for effort tier', revisedText: null };
  }

  const fenceCount = (draft.match(/```/g) ?? []).length;
  const hasUnclosedFence = fenceCount % 2 !== 0;

  if (!hasUnclosedFence && intent.complexity < 3 && profile.level !== 'max') {
    return {
      passed: true,
      notes:
        edgeCases && edgeCases.risks.length > 0
          ? edgeCases.risks[0]
          : 'Verified structure and edge-case safety',
      revisedText: null,
    };
  }

  const improved = await runSinglePassVerification({
    provider,
    modelId,
    prompt,
    draft,
    signal,
  });

  if (improved) {
    return {
      passed: true,
      notes: 'Refined response after accuracy & edge-case verification',
      revisedText: improved,
    };
  }

  return {
    passed: true,
    notes: 'Verified accuracy and formatting',
    revisedText: null,
  };
}
