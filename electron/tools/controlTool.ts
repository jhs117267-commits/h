import type { ToolActionResult } from './types';

export function runControlTool(): ToolActionResult {
  return {
    ok: true,
    tool: 'control',
    openOverlay: true,
    message: 'KIMA Second Brain & Windows Control active.',
  };
}
