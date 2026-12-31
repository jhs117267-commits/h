import type { EffortProfile, IntentAnalysis, SubTask, TaskDecomposition } from './types';

export function decomposeTask(
  prompt: string,
  intent: IntentAnalysis,
  profile: EffortProfile,
  forceTeam = false
): TaskDecomposition {
  const sentences = prompt
    .replace(/^\/(?:research|code|workspace|control)\s*/i, '')
    .split(/(?<![\w/\\])\.(?=\s|$)|[\n!؟?]+|(?:\band\b|\bthen\b|،|؛|\s+و\s+)/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);

  const deepPlanning = profile.level === 'extra' || profile.level === 'max' || forceTeam;
  const subTasks: SubTask[] = [];

  if (sentences.length > 1) {
    sentences.slice(0, deepPlanning ? 6 : 4).forEach((part, idx) => {
      subTasks.push({
        id: `sub-${idx + 1}`,
        title: `Part ${idx + 1}`,
        objective: part.slice(0, 140),
      });
    });
  } else {
    subTasks.push({
      id: 'sub-1',
      title: 'Core objective',
      objective: prompt.trim().slice(0, 140) || 'Resolve user request cleanly',
    });
    if (intent.requiresCode || forceTeam) {
      subTasks.push({
        id: 'sub-2',
        title: 'Root cause & edge validation',
        objective: 'Analyze code structure, type boundaries, and failure cases cleanly',
      });
    }
    if (intent.requiresResearch) {
      subTasks.push({
        id: 'sub-3',
        title: 'Source synthesis',
        objective: 'Cross-reference live search findings and cite accurate references',
      });
    }
    if (deepPlanning) {
      subTasks.push({
        id: `sub-${subTasks.length + 1}`,
        title: 'Verification',
        objective: 'Verify factual, logical, and syntactic soundness before finalizing',
      });
    }
  }

  return {
    isMultiStep: subTasks.length > 1,
    subTasks,
  };
}
