import type { WorkedStepItem } from '../engine/types';
import type { LocalSqliteStorage, StoredRecordedSkill } from '../storage';

export function saveWorkflowAsSkill(params: {
  storage: LocalSqliteStorage | null;
  name?: string;
  userPrompt: string;
  assistantReply: string;
  workedSteps?: WorkedStepItem[];
}): StoredRecordedSkill | null {
  const { storage, name, userPrompt, assistantReply, workedSteps = [] } = params;
  if (!storage) return null;

  const cleanTitle =
    name?.trim() ||
    userPrompt
      .replace(/[^\p{L}\p{N}\s_-]/gu, ' ')
      .trim()
      .split(/\s+/)
      .slice(0, 6)
      .join(' ') ||
    'Saved Workflow Skill';

  const stepLines: string[] = [];
  if (userPrompt.trim()) {
    stepLines.push(`Objective: ${userPrompt.trim().slice(0, 260)}`);
  }
  for (const ws of workedSteps.slice(0, 10)) {
    const line = ws.filePath
      ? `${ws.label} (${ws.filePath})`
      : ws.label;
    if (line.trim()) stepLines.push(line.trim());
  }
  if (stepLines.length < 2 && assistantReply.trim()) {
    const firstBullets = assistantReply
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 10)
      .slice(0, 4);
    stepLines.push(...firstBullets);
  }

  return storage.saveRecordedSkill({
    name: cleanTitle.slice(0, 64),
    description:
      assistantReply
        .replace(/[#*`]/g, '')
        .trim()
        .slice(0, 160) || 'Reusable workflow saved from verified session turn.',
    steps: stepLines.slice(0, 12),
  });
}
