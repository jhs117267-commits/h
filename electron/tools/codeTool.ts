import type { LocalSqliteStorage } from '../storage';
import type { ToolActionResult } from './types';

export function runCodeTool(storage: LocalSqliteStorage | null): ToolActionResult {
  const indexedCount = storage ? storage.searchWorkspaceFiles('', 50).length : 0;
  return {
    ok: true,
    tool: 'code',
    modeHint: 'code',
    message:
      indexedCount > 0
        ? `Code review & debugging mode enabled (${indexedCount} indexed project files available).`
        : 'Code review, vulnerability scan & debugging mode enabled.',
  };
}
