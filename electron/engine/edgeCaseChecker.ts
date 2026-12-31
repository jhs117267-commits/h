import type {
  ChatEngineAttachment,
  EdgeCaseReport,
  EffortProfile,
  IntentAnalysis,
} from './types';

export function checkEdgeCases(
  prompt: string,
  intent: IntentAnalysis,
  attachments: ChatEngineAttachment[],
  profile: EffortProfile
): EdgeCaseReport {
  const risks: string[] = [];
  const constraints: string[] = [];

  if (intent.requiresCode) {
    risks.push('Avoid unverified symbol names, missing error handling, or partial snippets.');
    constraints.push('Produce strict, type-safe, self-contained code.');
  }

  if (intent.requiresResearch) {
    risks.push('Verify recency and distinguish confirmed source facts from assumptions.');
    constraints.push('Cite verified source links concisely when grounded in live search.');
  }

  if (intent.requiresWorkspace) {
    constraints.push('Anchor reasoning strictly in observed workspace files and symbols.');
  }

  if (intent.requiresControl) {
    risks.push('UI automation depends on DPI scaling and foreground focus.');
    constraints.push('Verify active window state and preserve instant Esc/mouse abort.');
  }

  if (attachments.some((a) => a.dataBase64)) {
    constraints.push('Inspect attached visual context carefully before drawing conclusions.');
  }

  if (prompt.trim().length < 18 && profile.level !== 'low') {
    risks.push('Brief prompt may leave details open; state sensible defaults clearly.');
  }

  return { risks, constraints };
}
