export type McpTransportKind = 'native' | 'stdio' | 'http' | 'sse';
export type McpCategory =
  | 'google_workspace'
  | 'build_with_google'
  | 'design'
  | 'cloud_dev'
  | 'games'
  | 'connectors'
  | 'custom';
export type McpConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'action_needed'
  | 'error';

export type McpAuthKind = 'google_native' | 'oauth' | 'oauth_or_token' | 'local_bridge';

export interface McpToolAnnotations {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
}

export interface McpDiscoveredTool {
  name: string;
  callableName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  serverId: string;
  serverName: string;
  requiresApproval?: boolean;
  annotations?: McpToolAnnotations;
}

export interface McpCatalogItem {
  id: string;
  name: string;
  vendor: string;
  connectorLabel: string;
  description: string;
  category: Exclude<McpCategory, 'custom'>;
  iconId: string;
  authKind: McpAuthKind;
  defaultTransport: McpTransportKind;
  defaultCommand?: string;
  defaultArgs?: string[];
  defaultUrl?: string;
  requiresSecret?: boolean;
  supportsOAuth?: boolean;
  secretLabel?: string;
  secretHeaderOrEnvKey?: string;
  secretKind?: 'bearer' | 'env';
  setupHint: string;
  setupSteps?: string[];
}

export interface McpServerState {
  id: string;
  name: string;
  vendor: string;
  connectorLabel: string;
  description: string;
  category: McpCategory;
  iconId: string;
  authKind: McpAuthKind;
  transport: McpTransportKind;
  command?: string;
  args?: string[];
  url?: string;
  status: McpConnectionStatus;
  error?: string | null;
  connectedAccount?: string | null;
  lastLatencyMs?: number | null;
  toolsCount: number;
  tools: McpDiscoveredTool[];
  disabledTools: string[];
  isCustom: boolean;
  requiresSecret?: boolean;
  supportsOAuth?: boolean;
  secretLabel?: string;
  setupHint?: string;
  setupSteps?: string[];
  localBridgeReady?: boolean;
  hasSavedSecrets?: boolean;
  permissionEnabled: boolean;
}

export interface McpSkillItem {
  id: string;
  name: string;
  description: string;
  category: 'google' | 'coding' | 'design' | 'games';
  enabled: boolean;
  guidance: string;
}

export interface McpConnectRequest {
  serverId: string;
  transport?: McpTransportKind;
  command?: string;
  args?: string[];
  url?: string;
  secretValue?: string;
  secretKeyName?: string;
  useOAuth?: boolean;
  extraHeaders?: Record<string, string>;
  extraEnv?: Record<string, string>;
}

export interface McpAddCustomRequest {
  name: string;
  transport: Exclude<McpTransportKind, 'native'>;
  command?: string;
  args?: string[];
  url?: string;
  secretValue?: string;
  secretKind?: 'bearer' | 'env';
  secretKeyName?: string;
}

export interface McpTestResult {
  ok: boolean;
  statusText: string;
  latencyMs: number;
  account?: string | null;
  toolsCount?: number;
}

export interface McpToolInvocationRecord {
  id: string;
  serverId: string;
  serverName: string;
  toolName: string;
  activityLabel: string;
  durationMs: number;
  ok: boolean;
  preview: string;
}

export interface WriteApprovalRequest {
  approvalId: string;
  requestId: string;
  serverId: string;
  serverName: string;
  toolName: string;
  actionSignature?: string;
  commandPreview?: string;
  targetPath?: string;
  actionTitle: string;
  summary: string;
  details: Array<{ label: string; value: string }>;
}
