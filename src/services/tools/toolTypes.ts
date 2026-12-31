export type SlashToolName = 'research' | 'code' | 'workspace' | 'control';

export interface SlashToolItem {
  command: SlashToolName;
  tool: SlashToolName;
  label: string;
  description: string;
}
