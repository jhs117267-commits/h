import crypto from 'node:crypto';
import type { LocalSqliteStorage } from '../storage';

export interface GoalMilestone {
  id: string;
  title: string;
  status: 'pending' | 'in_progress' | 'done' | 'failed';
  note?: string;
}

export interface PersistentGoalRecord {
  id: string;
  conversationId: string;
  title: string;
  folderPath: string | null;
  status: 'active' | 'paused' | 'waiting_decision' | 'completed' | 'failed';
  milestones: GoalMilestone[];
  currentRound: number;
  maxRounds: number;
  maxMinutes: number;
  startedAt: number;
  updatedAt: number;
  resumeHint?: string;
}

export function startOrResumeGoal(params: {
  storage: LocalSqliteStorage | null;
  conversationId: string;
  prompt: string;
  folderPath: string | null;
  maxRounds?: number;
  maxMinutes?: number;
}): PersistentGoalRecord {
  const { storage, conversationId, prompt, folderPath } = params;
  const existing = storage?.getGoalByConversation(conversationId);
  if (
    existing &&
    (existing.status === 'active' || existing.status === 'paused' || existing.status === 'waiting_decision')
  ) {
    const resumed: PersistentGoalRecord = {
      ...existing,
      status: 'active',
      updatedAt: Date.now(),
    };
    storage?.saveGoal(resumed);
    return resumed;
  }

  const now = Date.now();
  const goal: PersistentGoalRecord = {
    id: `goal-${crypto.randomUUID().slice(0, 8)}`,
    conversationId,
    title: prompt.trim().slice(0, 88) || 'Autonomous Goal Execution',
    folderPath,
    status: 'active',
    milestones: [
      { id: 'ms-1', title: 'Map codebase & requirements', status: 'done' },
      { id: 'ms-2', title: 'Execute multi-step implementation', status: 'in_progress' },
      { id: 'ms-3', title: 'Verify build, CSS & live acceptance criteria', status: 'pending' },
    ],
    currentRound: 0,
    maxRounds: Math.max(8, Math.min(60, params.maxRounds ?? 28)),
    maxMinutes: Math.max(2, Math.min(30, params.maxMinutes ?? 10)),
    startedAt: now,
    updatedAt: now,
  };
  storage?.saveGoal(goal);
  return goal;
}

export function finalizeGoalProgress(params: {
  storage: LocalSqliteStorage | null;
  goal: PersistentGoalRecord | null;
  succeeded: boolean;
  needsDecision?: boolean;
  summaryNote?: string;
}): PersistentGoalRecord | null {
  const { storage, goal, succeeded, needsDecision, summaryNote } = params;
  if (!goal) return null;

  const updatedMilestones: GoalMilestone[] = goal.milestones.map((m, idx) => {
    if (idx === 0) return { ...m, status: 'done' };
    if (idx === 1) return { ...m, status: succeeded || needsDecision ? 'done' : 'failed' };
    return {
      ...m,
      status: succeeded ? 'done' : needsDecision ? 'in_progress' : 'failed',
      note: summaryNote,
    };
  });

  const next: PersistentGoalRecord = {
    ...goal,
    status: succeeded ? 'completed' : needsDecision ? 'waiting_decision' : 'paused',
    milestones: updatedMilestones,
    updatedAt: Date.now(),
    resumeHint: summaryNote,
  };
  storage?.saveGoal(next);
  return next;
}
