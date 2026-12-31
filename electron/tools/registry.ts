import type { BrowserWindow } from 'electron';
import type { LocalSqliteStorage } from '../storage';
import { runCodeTool } from './codeTool';
import { runControlTool } from './controlTool';
import { runResearchTool } from './researchTool';
import type { ToolActionResult, ToolName, ToolRunOptions } from './types';
import { runWorkspaceTool } from './workspaceTool';

export async function dispatchSlashTool(params: {
  tool: ToolName;
  mainWindow: BrowserWindow | null;
  storage: LocalSqliteStorage | null;
  options?: ToolRunOptions;
}): Promise<ToolActionResult> {
  switch (params.tool) {
    case 'research':
      return runResearchTool();
    case 'code':
      return runCodeTool(params.storage);
    case 'workspace':
      return runWorkspaceTool(params.mainWindow, params.storage, params.options);
    case 'control':
      return runControlTool();
  }
}
