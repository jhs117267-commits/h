import type { ToolActionResult } from './types';

export function runResearchTool(): ToolActionResult {
  return {
    ok: true,
    tool: 'research',
    modeHint: 'research',
    message: 'Live web research enabled with verified source citations.',
  };
}
