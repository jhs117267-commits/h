import { BrowserWindow, dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { LocalSqliteStorage } from '../storage';
import { indexWorkspaceDirectory } from '../workspace/workspaceIndexer';
import type { ToolActionResult, ToolRunOptions } from './types';

export async function runWorkspaceTool(
  mainWindow: BrowserWindow | null,
  storage: LocalSqliteStorage | null,
  options?: ToolRunOptions
): Promise<ToolActionResult> {
  if (!storage) {
    return {
      ok: false,
      tool: 'workspace',
      message: 'Local SQLite storage is not initialized.',
    };
  }

  let targetDir = options?.directoryPath?.trim();
  if (!targetDir) {
    const pickerOpts: Electron.OpenDialogOptions = {
      title: 'Select project folder to index for KIMA',
      properties: ['openDirectory'],
    };
    const res = mainWindow
      ? await dialog.showOpenDialog(mainWindow, pickerOpts)
      : await dialog.showOpenDialog(pickerOpts);

    if (res.canceled || res.filePaths.length === 0) {
      return {
        ok: false,
        tool: 'workspace',
        message: 'Workspace selection cancelled.',
      };
    }
    targetDir = res.filePaths[0];
  }

  const resolved = path.resolve(targetDir);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    return {
      ok: false,
      tool: 'workspace',
      message: 'Selected workspace path is not a valid directory.',
    };
  }

  const summary = indexWorkspaceDirectory(storage, resolved);
  const stackLabel =
    summary.detectedStack.length > 0
      ? ` (${summary.detectedStack.join(', ')})`
      : '';

  return {
    ok: true,
    tool: 'workspace',
    modeHint: 'workspace',
    workspaceSummary: summary,
    message: `Indexed ${summary.filesIndexed} files from ${path.basename(resolved)}${stackLabel}.`,
  };
}
