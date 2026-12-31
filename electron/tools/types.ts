import type { WorkspaceIndexSummary } from '../engine/types';

export type ToolName = 'research' | 'code' | 'workspace' | 'control';

export interface ToolRunOptions {
  directoryPath?: string;
}

export interface ToolAttachmentResult {
  id: string;
  name: string;
  size: number;
  type: string;
  dataBase64?: string;
  textContent?: string;
}

export interface ToolActionResult {
  ok: boolean;
  tool: ToolName;
  message?: string;
  modeHint?: 'research' | 'code' | 'workspace';
  attachment?: ToolAttachmentResult;
  workspaceSummary?: WorkspaceIndexSummary;
  openOverlay?: boolean;
}
