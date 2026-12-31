import type { EffortLevel, EffortProfile } from './types';

const EFFORT_PROFILES: Record<EffortLevel, EffortProfile> = {
  low: {
    level: 'low',
    label: 'Low',
    geminiThinkingLevel: 'minimal',
    includeThoughts: false,
    temperature: 0.35,
    maxOutputTokens: 2048,
    enableMemoryRecall: false,
    enableWorkspaceRecall: false,
    enableAutoResearch: false,
    enableSelfCritique: false,
  },
  medium: {
    level: 'medium',
    label: 'Medium',
    geminiThinkingLevel: 'low',
    includeThoughts: true,
    temperature: 0.65,
    maxOutputTokens: 8192,
    enableMemoryRecall: true,
    enableWorkspaceRecall: true,
    enableAutoResearch: false,
    enableSelfCritique: false,
  },
  high: {
    level: 'high',
    label: 'High',
    geminiThinkingLevel: 'medium',
    includeThoughts: true,
    temperature: 0.72,
    maxOutputTokens: 12288,
    enableMemoryRecall: true,
    enableWorkspaceRecall: true,
    enableAutoResearch: false,
    enableSelfCritique: false,
  },
  extra: {
    level: 'extra',
    label: 'Extra',
    geminiThinkingLevel: 'high',
    includeThoughts: true,
    temperature: 0.78,
    maxOutputTokens: 16384,
    enableMemoryRecall: true,
    enableWorkspaceRecall: true,
    enableAutoResearch: false,
    enableSelfCritique: true,
  },
  max: {
    level: 'max',
    label: 'Max',
    geminiThinkingLevel: 'high',
    includeThoughts: true,
    temperature: 0.82,
    maxOutputTokens: 16384,
    enableMemoryRecall: true,
    enableWorkspaceRecall: true,
    enableAutoResearch: true,
    enableSelfCritique: true,
  },
};

export function resolveEffortProfile(level: EffortLevel): EffortProfile {
  return EFFORT_PROFILES[level] ?? EFFORT_PROFILES.medium;
}
