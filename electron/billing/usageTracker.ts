import crypto from 'node:crypto';
import type { EffortLevel } from '../engine/types';
import type { LocalSqliteStorage } from '../storage';

export interface PlanDefinition {
  id: 'free_beta';
  name: string;
  badge: string;
  monthlyTokenLimit: number | null; // null = uncapped during Free Beta
}

export interface UsageLogInput {
  userId: string;
  modelId: string;
  effortLevel: EffortLevel;
  promptTokens: number;
  completionTokens: number;
}

export interface UsageSummary {
  plan: PlanDefinition;
  totalRequests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  byModel: Array<{
    modelId: string;
    requests: number;
    totalTokens: number;
  }>;
}

export const FREE_BETA_PLAN: PlanDefinition = {
  id: 'free_beta',
  name: 'Free Beta',
  badge: 'Free',
  monthlyTokenLimit: null,
};

export function estimateTokenCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  // ~3.8 chars per token heuristic covers mixed English/Arabic cleanly
  return Math.max(1, Math.ceil(trimmed.length / 3.8));
}

export class UsageTracker {
  constructor(private storage: LocalSqliteStorage) {}

  getCurrentPlan(): PlanDefinition {
    return FREE_BETA_PLAN;
  }

  recordUsage(input: UsageLogInput): void {
    const promptTokens = Math.max(0, Math.round(input.promptTokens));
    const completionTokens = Math.max(0, Math.round(input.completionTokens));
    const totalTokens = promptTokens + completionTokens;

    this.storage.insertUsageLog({
      id: `use-${crypto.randomUUID()}`,
      userId: input.userId || 'local-beta',
      modelId: input.modelId,
      effortLevel: input.effortLevel,
      tierId: FREE_BETA_PLAN.id,
      promptTokens,
      completionTokens,
      totalTokens,
      createdAt: Date.now(),
    });
  }

  getSummary(userId: string): UsageSummary {
    const stats = this.storage.getUsageStats(userId || 'local-beta');
    return {
      plan: FREE_BETA_PLAN,
      totalRequests: stats.totalRequests,
      promptTokens: stats.promptTokens,
      completionTokens: stats.completionTokens,
      totalTokens: stats.totalTokens,
      byModel: stats.byModel,
    };
  }
}
