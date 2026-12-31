import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  decryptSecretsRecord,
  encryptSecretsRecord,
  GoogleAuthService,
  translateGoogleError,
} from '../auth/googleAuth';
import {
  GOOGLE_SERVICE_DEFINITIONS,
  GoogleConnectorExecutor,
  isGoogleServiceId,
  type GoogleServiceId,
} from '../connectors/googleConnectors';
import type { LocalSqliteStorage, StoredMcpServer } from '../storage';
import {
  BUILTIN_SKILLS,
  buildMcpCatalog,
  inspectLocalBridgeReadiness,
} from './mcpCatalog';
import {
  discoverProtectedResourceMetadata,
  KimaMcpOAuthProvider,
} from './mcpOAuth';
import {
  redactSecrets,
  validateRemoteMcpUrl,
  validateStdioCommand,
} from './mcpSecurity';
import type {
  McpAddCustomRequest,
  McpAuthKind,
  McpConnectRequest,
  McpDiscoveredTool,
  McpServerState,
  McpSkillItem,
  McpTestResult,
  McpToolAnnotations,
} from './mcpTypes';

const MCP_PROTOCOL_VERSION = '2026-07-28';

function sanitizeMcpUntrustedText(raw: string, maxLen = 500): string {
  return redactSecrets(String(raw || ''))
    .replace(/<\/?(?:system|untrusted_[^>]+|tool_call|kima_[^>]+)>/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

interface ActiveMcpConnection {
  serverId: string;
  serverName: string;
  kind: 'google_native' | 'mcp_sdk';
  client?: Client;
  transport?: { close: () => Promise<void>; pid?: number | null };
  oauthProvider?: KimaMcpOAuthProvider;
  connectedAccount?: string | null;
  lastLatencyMs?: number | null;
  tools: McpDiscoveredTool[];
}

const WRITE_TOOL_NAME_REGEX =
  /(?:^|_)(?:send|create|update|delete|remove|post|reply|comment|edit|write|patch|merge|push|close|issue|event|update_range)(?:$|_)/i;

function isMutatingMcpTool(serverId: string, toolName: string): boolean {
  if (toolName === 'gmail_create_draft') return false;
  if (serverId === 'roblox-studio' || serverId === 'unity') {
    // Allow read/inspector tools freely; gate explicit scene/script writes only if mutating
    return /(?:multi_edit|delete|remove|write_script)/i.test(toolName);
  }
  return WRITE_TOOL_NAME_REGEX.test(toolName);
}

function forceKillPidTree(pid: number | null | undefined): void {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
        timeout: 3000,
      });
    } else {
      process.kill(pid, 'SIGTERM');
    }
  } catch (err) {
    console.debug('[McpManager] forceKillPidTree:', err);
  }
}

function toSafeCallableName(serverId: string, toolName: string): string {
  const sPart = serverId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 20);
  const tPart = toolName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 36);
  return `mcp__${sPart}__${tPart}`.slice(0, 64);
}

export function friendlyMcpErrorMessage(
  serverId: string,
  serverName: string,
  rawErr: unknown
): string {
  const msg = redactSecrets(
    rawErr instanceof Error ? rawErr.message : String(rawErr || 'Connection failed')
  );
  const lower = msg.toLowerCase();

  if (
    lower.includes('401') ||
    lower.includes('unauthorized') ||
    lower.includes('invalid_token') ||
    lower.includes('authentication')
  ) {
    if (serverId === 'github' || serverId === 'slack') {
      return `Sign in required or invalid token for ${serverName}. Open Configure to sign in or add a valid Personal Access Token.`;
    }
    return `Sign in required to connect ${serverName}. Complete authorization in your browser.`;
  }

  if (
    lower.includes('-32000') ||
    lower.includes('enoent') ||
    lower.includes('econnrefused') ||
    lower.includes('connection closed')
  ) {
    if (serverId === 'roblox-studio' || serverId === 'unity') {
      return `${serverName} local bridge is not running. Open ${serverName}, enable the bridge, and retry.`;
    }
    return `Could not reach ${serverName} right now. Check your configuration and try again.`;
  }

  if (lower.includes('streamable') || lower.includes('sse')) {
    return `${serverName} rejected the connection. Check authentication or try signing in again.`;
  }

  if (lower.includes('timed out')) {
    return `${serverName} took too long to respond. Make sure it is running or reachable and retry.`;
  }

  return msg.replace(/\b(?:HTTP|STDIO|SSE|Streamable)\b/gi, '').replace(/\s{2,}/g, ' ').trim();
}

export function formatToolActivityLabel(
  serverName: string,
  toolName: string,
  ok: boolean
): string {
  const cleanName = toolName.replace(/^mcp__[^_]+__/, '');
  const map: Record<string, string> = {
    gmail_search_messages: 'Searched Gmail messages',
    gmail_read_thread: 'Read email thread',
    gmail_create_draft: 'Saved email draft',
    gmail_send_email: 'Sent email',
    gcal_list_events: 'Checked calendar schedule',
    gcal_check_free_busy: 'Checked calendar availability',
    gcal_create_event: 'Created calendar event',
    gcal_update_or_delete_event: 'Updated calendar event',
    gsheets_inspect_spreadsheet: 'Inspected spreadsheet tabs',
    gsheets_read_range: 'Read spreadsheet cells',
    gsheets_update_range: 'Updated spreadsheet cells',
    gdrive_search_files: 'Searched Google Drive',
    gdrive_read_file: 'Read Drive document',
  };

  if (map[cleanName]) {
    return `${serverName} · ${ok ? map[cleanName] : `${map[cleanName]} failed`}`;
  }

  const humanized = cleanName
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return `${serverName} · ${humanized}`;
}

export class McpManager {
  private active = new Map<string, ActiveMcpConnection>();
  private transientErrors = new Map<string, string>();
  private connecting = new Set<string>();
  private googleExecutor: GoogleConnectorExecutor;

  constructor(
    private storage: LocalSqliteStorage,
    private authService: GoogleAuthService
  ) {
    this.googleExecutor = new GoogleConnectorExecutor(authService);
  }

  private async getSdkModules() {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Client: McpClient } = require('@modelcontextprotocol/sdk/client/index.js') as typeof import('@modelcontextprotocol/sdk/client/index.js');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js') as typeof import('@modelcontextprotocol/sdk/client/stdio.js');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js') as typeof import('@modelcontextprotocol/sdk/client/streamableHttp.js');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { SSEClientTransport } = require('@modelcontextprotocol/sdk/client/sse.js') as typeof import('@modelcontextprotocol/sdk/client/sse.js');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { UnauthorizedError } = require('@modelcontextprotocol/sdk/client/auth.js') as typeof import('@modelcontextprotocol/sdk/client/auth.js');
    return {
      McpClient,
      StdioClientTransport,
      StreamableHTTPClientTransport,
      SSEClientTransport,
      UnauthorizedError,
    };
  }

  listServerStates(): McpServerState[] {
    const catalog = buildMcpCatalog();
    const savedRows = this.storage.listMcpServers();
    const savedMap = new Map(savedRows.map((s) => [s.id, s]));
    const permissions = this.storage.getSettings().toolPermissions;
    const disabledToolsMap = this.storage.getSettings().disabledTools ?? {};

    const states: McpServerState[] = [];

    for (const item of catalog) {
      const saved = savedMap.get(item.id);
      const conn = this.active.get(item.id);
      const rawErr =
        this.transientErrors.get(item.id) ?? saved?.lastError ?? null;
      const isConnected = Boolean(conn);
      const bridgeCheck =
        item.authKind === 'local_bridge'
          ? inspectLocalBridgeReadiness(item.id)
          : undefined;

      const status = isConnected
        ? 'connected'
        : this.connecting.has(item.id)
          ? 'connecting'
          : rawErr
            ? 'action_needed'
            : 'disconnected';

      states.push({
        id: item.id,
        name: item.name,
        vendor: item.vendor,
        connectorLabel: item.connectorLabel,
        description: item.description,
        category: item.category,
        iconId: item.iconId,
        authKind: item.authKind,
        transport: saved?.transport ?? item.defaultTransport,
        command: saved?.command ?? item.defaultCommand,
        args: saved?.args ?? item.defaultArgs,
        url: saved?.url ?? item.defaultUrl,
        status,
        error: isConnected ? null : rawErr,
        connectedAccount:
          conn?.connectedAccount ??
          (isConnected ? saved?.connectedAccount : null) ??
          null,
        lastLatencyMs: conn?.lastLatencyMs ?? null,
        toolsCount: conn?.tools.length ?? 0,
        tools: conn?.tools ?? [],
        disabledTools: disabledToolsMap[item.id] ?? [],
        isCustom: false,
        requiresSecret: item.requiresSecret,
        supportsOAuth: item.supportsOAuth,
        secretLabel: item.secretLabel,
        setupHint: item.setupHint,
        setupSteps: item.setupSteps,
        localBridgeReady: bridgeCheck?.ready,
        hasSavedSecrets: Boolean(
          saved?.encryptedSecretsB64 || saved?.encryptedOAuthB64
        ),
        permissionEnabled: isConnected && permissions[item.id] !== false,
      });
    }

    for (const custom of savedRows.filter((s) => s.isCustom)) {
      const conn = this.active.get(custom.id);
      const rawErr =
        this.transientErrors.get(custom.id) ?? custom.lastError ?? null;
      const isConnected = Boolean(conn);
      const authKind: McpAuthKind =
        custom.transport === 'stdio' ? 'local_bridge' : 'oauth_or_token';

      states.push({
        id: custom.id,
        name: custom.name,
        vendor: 'Custom Connector',
        connectorLabel:
          custom.transport === 'stdio'
            ? 'Local Bridge · Custom'
            : 'Custom Connector',
        description:
          custom.transport === 'stdio'
            ? `Local process bridge: ${custom.command ?? ''}`.trim()
            : `Cloud connector endpoint: ${custom.url ?? ''}`,
        category: 'custom',
        iconId: 'custom',
        authKind,
        transport: custom.transport,
        command: custom.command,
        args: custom.args,
        url: custom.url,
        status: isConnected
          ? 'connected'
          : this.connecting.has(custom.id)
            ? 'connecting'
            : rawErr
              ? 'action_needed'
              : 'disconnected',
        error: isConnected ? null : rawErr,
        connectedAccount: conn?.connectedAccount ?? custom.connectedAccount ?? null,
        lastLatencyMs: conn?.lastLatencyMs ?? null,
        toolsCount: conn?.tools.length ?? 0,
        tools: conn?.tools ?? [],
        disabledTools: disabledToolsMap[custom.id] ?? [],
        isCustom: true,
        requiresSecret: custom.transport !== 'stdio',
        supportsOAuth: custom.transport !== 'stdio',
        hasSavedSecrets: Boolean(
          custom.encryptedSecretsB64 || custom.encryptedOAuthB64
        ),
        permissionEnabled: isConnected && permissions[custom.id] !== false,
      });
    }

    return states;
  }

  listSkills(): McpSkillItem[] {
    const saved = new Map(
      this.storage.listMcpSkills().map((s) => [s.id, s.enabled])
    );
    return BUILTIN_SKILLS.map((skill) => ({
      ...skill,
      enabled: saved.has(skill.id)
        ? Boolean(saved.get(skill.id))
        : skill.category !== 'google',
    }));
  }

  toggleSkill(skillId: string, enabled: boolean): McpSkillItem[] {
    this.storage.setMcpSkillEnabled(skillId, enabled);
    return this.listSkills();
  }

  getActiveSkillsGuidance(promptHint = '', lensMode = 'developer'): string[] {
    const enabledSkills = this.listSkills().filter((s) => s.enabled);
    if (enabledSkills.length === 0) return [];
    const hint = promptHint.toLowerCase();

    // Lazy Loading: compact index for all enabled skills, full guidance only for relevant ones
    const scored = enabledSkills.map((sk) => {
      let match = !hint;
      if (sk.id === 'roblox-luau' && /\b(?:roblox|luau|workspace|datastore)\b/i.test(hint)) match = true;
      if (sk.id === 'unity-perf' && /\b(?:unity|urp|c#|csharp|monobehaviour)\b/i.test(hint)) match = true;
      if (sk.id === 'gemini-api' && /\b(?:gemini|genai|multimodal|embedding)\b/i.test(hint)) match = true;
      if (sk.id === 'android-cli' && /\b(?:android|gradle|adb|kotlin|apk)\b/i.test(hint)) match = true;
      if (sk.id === 'ui-design' && /\b(?:ui|ux|css|tailwind|layout|design|component)\b/i.test(hint)) match = true;
      if (sk.id === 'code-audit' && (lensMode === 'developer' || /\b(?:audit|security|bug|review|ts|tsc)\b/i.test(hint))) match = true;
      if (sk.id === 'agent-sdk' && /\b(?:agent|mcp|sdk|tool|workflow)\b/i.test(hint)) match = true;
      if (sk.id === 'science' && /\b(?:data|stat|matrix|math|science|chart)\b/i.test(hint)) match = true;
      return { sk, match };
    });

    const loaded = scored.filter((s) => s.match).slice(0, 4);
    const catalogNames = enabledSkills.map((s) => s.name).join(', ');
    const lines = [`Enabled skills index: ${catalogNames}.`];
    for (const entry of loaded) {
      lines.push(`- **${entry.sk.name}**: ${entry.sk.guidance}`);
    }
    return lines;
  }

  getDiscoveredTools(respectPermissions = true): McpDiscoveredTool[] {
    const settings = this.storage.getSettings();
    const permissions = settings.toolPermissions;
    const disabledMap = settings.disabledTools ?? {};
    const all: McpDiscoveredTool[] = [];

    for (const conn of this.active.values()) {
      if (respectPermissions && permissions[conn.serverId] === false) {
        continue;
      }
      const disabledSet = new Set(disabledMap[conn.serverId] ?? []);
      for (const tool of conn.tools) {
        if (respectPermissions && disabledSet.has(tool.name)) continue;
        all.push(tool);
      }
    }
    return all;
  }

  private enableToolPermissionInSettings(serverId: string): void {
    const cur = this.storage.getSettings();
    this.storage.saveSettings({
      toolPermissions: {
        ...cur.toolPermissions,
        [serverId]: true,
      },
    });
  }

  private disableToolPermissionInSettings(serverId: string): void {
    const cur = this.storage.getSettings();
    const next = { ...cur.toolPermissions };
    delete next[serverId];
    this.storage.saveSettings({ toolPermissions: next });
  }

  async connectServer(req: McpConnectRequest): Promise<McpServerState> {
    const catalogItem = buildMcpCatalog().find((c) => c.id === req.serverId);
    const savedExisting = this.storage
      .listMcpServers()
      .find((s) => s.id === req.serverId);

    const serverName = catalogItem?.name || savedExisting?.name || req.serverId;
    const category =
      catalogItem?.category || savedExisting?.category || 'custom';
    const transport =
      req.transport ||
      savedExisting?.transport ||
      catalogItem?.defaultTransport ||
      'stdio';

    await this.disconnectServer(req.serverId, false);
    this.connecting.add(req.serverId);
    this.transientErrors.delete(req.serverId);

    // 1. Native Authenticated Google Connectors (Gmail, Calendar, Sheets, Drive)
    if (isGoogleServiceId(req.serverId)) {
      return this.connectGoogleNativeService(req.serverId, serverName);
    }

    const command =
      req.command ?? savedExisting?.command ?? catalogItem?.defaultCommand;
    const args =
      req.args ?? savedExisting?.args ?? catalogItem?.defaultArgs ?? [];
    const url = req.url ?? savedExisting?.url ?? catalogItem?.defaultUrl;

    // 2. Local Engine / Browser Bridge Readiness Check before spawning local process
    if (
      (req.serverId === 'roblox-studio' ||
        req.serverId === 'unity' ||
        req.serverId === 'playwright') &&
      !req.command
    ) {
      const readiness = inspectLocalBridgeReadiness(req.serverId);
      if (!readiness.ready) {
        this.connecting.delete(req.serverId);
        const msg =
          readiness.hint ||
          `${serverName} is not open or the local bridge is not enabled.`;
        this.transientErrors.set(req.serverId, msg);
        this.storage.saveMcpServer({
          id: req.serverId,
          name: serverName,
          category,
          transport: 'stdio',
          command,
          args,
          enabled: false,
          isCustom: false,
          lastError: msg,
          updatedAt: Date.now(),
        });
        return this.listServerStates().find((s) => s.id === req.serverId)!;
      }
    }

    // Load previously saved encrypted secrets and merge any newly supplied ones
    const mergedSecrets: Record<string, string> =
      savedExisting?.encryptedSecretsB64
        ? await decryptSecretsRecord(savedExisting.encryptedSecretsB64)
        : {};

    if (req.secretValue?.trim()) {
      const secretKey =
        req.secretKeyName ||
        catalogItem?.secretHeaderOrEnvKey ||
        (transport === 'stdio' ? 'MCP_API_KEY' : 'Authorization');
      const val = req.secretValue.trim();
      mergedSecrets[secretKey] =
        secretKey.toLowerCase() === 'authorization' && !/^bearer\s+/i.test(val)
          ? `Bearer ${val}`
          : val;
    }
    if (req.extraHeaders) {
      for (const [k, v] of Object.entries(req.extraHeaders)) {
        if (k.trim() && v.trim()) mergedSecrets[k.trim()] = v.trim();
      }
    }
    if (req.extraEnv) {
      for (const [k, v] of Object.entries(req.extraEnv)) {
        if (k.trim() && v.trim()) mergedSecrets[k.trim()] = v.trim();
      }
    }

    const encryptedSecretsB64 = await encryptSecretsRecord(mergedSecrets);

    const recordToSave: StoredMcpServer = {
      id: req.serverId,
      name: serverName,
      category,
      transport,
      command,
      args,
      url,
      encryptedSecretsB64: encryptedSecretsB64 || undefined,
      enabled: true,
      isCustom: !catalogItem,
      lastError: null,
      updatedAt: Date.now(),
    };
    this.storage.saveMcpServer(recordToSave);

    const connectStart = Date.now();
    try {
      const {
        McpClient,
        StdioClientTransport,
        StreamableHTTPClientTransport,
        SSEClientTransport,
        UnauthorizedError,
      } = await this.getSdkModules();

      let connectedClient: Client;
      let activeTransport: { close: () => Promise<void>; pid?: number | null };
      let oauthProvider: KimaMcpOAuthProvider | undefined;
      let accountLabel: string | null = null;

      if (transport === 'stdio') {
        const checked = validateStdioCommand(command || '', args);
        if (!checked.ok) {
          throw new Error(checked.error);
        }

        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const stdioMod = require('@modelcontextprotocol/sdk/client/stdio.js') as typeof import('@modelcontextprotocol/sdk/client/stdio.js');
        const safeEnv: Record<string, string> = stdioMod.getDefaultEnvironment();
        for (const [k, v] of Object.entries(mergedSecrets)) {
          if (k.toLowerCase() !== 'authorization') safeEnv[k] = v;
        }

        const stdioTransport = new StdioClientTransport({
          command: checked.command,
          args: checked.args,
          env: safeEnv,
          stderr: 'pipe',
        });

        let stderrBuffer = '';
        stdioTransport.stderr?.on('data', (chunk: Buffer) => {
          if (stderrBuffer.length < 600) {
            stderrBuffer += chunk.toString('utf-8');
          }
        });

        const client = new McpClient(
          { name: 'kima-desktop', version: '0.1.0' },
          { capabilities: {} }
        );

        await Promise.race([
          client.connect(stdioTransport),
          new Promise<never>((_, rej) =>
            setTimeout(
              () => rej(new Error('Connection timed out (15s)')),
              15_000
            )
          ),
        ]).catch((err) => {
          const detail = stderrBuffer.trim();
          throw detail
            ? new Error(
                `${err instanceof Error ? err.message : 'Connect error'} — ${detail.slice(0, 180)}`
              )
            : err;
        });

        connectedClient = client;
        activeTransport = stdioTransport as StdioClientTransport & {
          pid?: number | null;
        };
        accountLabel = 'Local Bridge';
      } else {
        const checkedUrl = validateRemoteMcpUrl(url || '');
        if (!checkedUrl.ok) {
          throw new Error(checkedUrl.error);
        }

        const hasManualToken = Boolean(mergedSecrets.Authorization);
        const headers: Record<string, string> = {
          'MCP-Protocol-Version': MCP_PROTOCOL_VERSION,
        };
        if (hasManualToken) {
          headers.Authorization = mergedSecrets.Authorization;
          accountLabel = 'Access Token';
        }

        const shouldUseOAuth =
          !hasManualToken &&
          (req.useOAuth !== false &&
            (catalogItem?.supportsOAuth || !catalogItem));

        if (shouldUseOAuth) {
          const prMeta = await discoverProtectedResourceMetadata(checkedUrl.url);
          const resourceTarget = prMeta?.resource || checkedUrl.url.toString();
          oauthProvider = new KimaMcpOAuthProvider(
            req.serverId,
            serverName,
            this.storage,
            resourceTarget
          );
          if (prMeta?.authorization_servers?.[0]) {
            oauthProvider.setExpectedIssuer(prMeta.authorization_servers[0]);
          }
          await oauthProvider.startCallbackServer();
        }

        try {
          let client = new McpClient(
            { name: 'kima-desktop', version: '0.1.0' },
            { capabilities: {} }
          );
          let chosenTransport: { close: () => Promise<void> };

          if (transport === 'http') {
            let httpTransport = new StreamableHTTPClientTransport(
              checkedUrl.url,
              {
                authProvider: oauthProvider,
                requestInit:
                  Object.keys(headers).length > 0 ? { headers } : undefined,
              }
            );

            try {
              await Promise.race([
                client.connect(httpTransport),
                new Promise<never>((_, rej) =>
                  setTimeout(() => rej(new Error('Timed out (14s)')), 14_000)
                ),
              ]);
              chosenTransport = httpTransport;
            } catch (firstErr) {
              if (
                oauthProvider &&
                (firstErr instanceof UnauthorizedError ||
                  oauthProvider.hasRedirectedToBrowser ||
                  String(firstErr).toLowerCase().includes('unauthorized'))
              ) {
                const code = await oauthProvider.waitForAuthorizationCode(150_000);
                await httpTransport.finishAuth(code);
                client = new McpClient(
                  { name: 'kima-desktop', version: '0.1.0' },
                  { capabilities: {} }
                );
                httpTransport = new StreamableHTTPClientTransport(
                  checkedUrl.url,
                  {
                    authProvider: oauthProvider,
                    requestInit: { headers: { 'MCP-Protocol-Version': MCP_PROTOCOL_VERSION } },
                  }
                );
                await Promise.race([
                  client.connect(httpTransport),
                  new Promise<never>((_, rej) =>
                    setTimeout(() => rej(new Error('Timed out (14s)')), 14_000)
                  ),
                ]);
                chosenTransport = httpTransport;
                accountLabel = `${serverName} OAuth`;
              } else if (!oauthProvider) {
                // Only fall back to legacy transport when manual/no-auth endpoint failed
                try {
                  client = new McpClient(
                    { name: 'kima-desktop', version: '0.1.0' },
                    { capabilities: {} }
                  );
                  const sseTransport = new SSEClientTransport(checkedUrl.url, {
                    requestInit:
                      Object.keys(headers).length > 0 ? { headers } : undefined,
                  });
                  await Promise.race([
                    client.connect(sseTransport),
                    new Promise<never>((_, rej) =>
                      setTimeout(() => rej(new Error('Timed out (14s)')), 14_000)
                    ),
                  ]);
                  chosenTransport = sseTransport;
                } catch {
                  throw firstErr;
                }
              } else {
                throw firstErr;
              }
            }
          } else {
            const sseTransport = new SSEClientTransport(checkedUrl.url, {
              authProvider: oauthProvider,
              requestInit:
                Object.keys(headers).length > 0 ? { headers } : undefined,
            });
            await Promise.race([
              client.connect(sseTransport),
              new Promise<never>((_, rej) =>
                setTimeout(() => rej(new Error('Timed out (14s)')), 14_000)
              ),
            ]);
            chosenTransport = sseTransport;
          }

          connectedClient = client;
          activeTransport = chosenTransport;
        } finally {
          oauthProvider?.stopCallbackServer();
        }
      }

      const toolsListRes = await connectedClient.listTools();
      const rawTools = Array.isArray(toolsListRes?.tools)
        ? toolsListRes.tools
        : [];
      const mappedTools: McpDiscoveredTool[] = rawTools.map((t) => {
        const ann = (t as { annotations?: McpToolAnnotations }).annotations;
        const annotations: McpToolAnnotations | undefined = ann
          ? {
              readOnlyHint: typeof ann.readOnlyHint === 'boolean' ? ann.readOnlyHint : undefined,
              destructiveHint:
                typeof ann.destructiveHint === 'boolean' ? ann.destructiveHint : undefined,
              idempotentHint:
                typeof ann.idempotentHint === 'boolean' ? ann.idempotentHint : undefined,
            }
          : undefined;
        const requiresApproval =
          annotations?.destructiveHint === true
            ? true
            : annotations?.readOnlyHint === true
              ? false
              : isMutatingMcpTool(req.serverId, t.name);

        return {
          name: t.name,
          callableName: toSafeCallableName(req.serverId, t.name),
          description: sanitizeMcpUntrustedText(
            t.description || `Tool ${t.name} from ${serverName}`,
            420
          ),
          inputSchema: (t.inputSchema ?? {
            type: 'object',
            properties: {},
          }) as Record<string, unknown>,
          serverId: req.serverId,
          serverName,
          requiresApproval,
          annotations,
        };
      });

      const latencyMs = Math.max(1, Date.now() - connectStart);
      this.active.set(req.serverId, {
        serverId: req.serverId,
        serverName,
        kind: 'mcp_sdk',
        client: connectedClient,
        transport: activeTransport,
        oauthProvider,
        connectedAccount: accountLabel,
        lastLatencyMs: latencyMs,
        tools: mappedTools,
      });

      this.enableToolPermissionInSettings(req.serverId);
      this.storage.saveMcpServer({
        ...recordToSave,
        connectedAccount: accountLabel || undefined,
        enabled: true,
        lastError: null,
        updatedAt: Date.now(),
      });
    } catch (err) {
      const friendly = friendlyMcpErrorMessage(req.serverId, serverName, err);
      this.transientErrors.set(req.serverId, friendly);
      this.disableToolPermissionInSettings(req.serverId);
      this.storage.saveMcpServer({
        ...recordToSave,
        enabled: false,
        lastError: friendly,
      });
    } finally {
      this.connecting.delete(req.serverId);
    }

    return this.listServerStates().find((s) => s.id === req.serverId)!;
  }

  private async connectGoogleNativeService(
    serviceId: GoogleServiceId,
    serverName: string
  ): Promise<McpServerState> {
    const def = GOOGLE_SERVICE_DEFINITIONS[serviceId];
    try {
      const hasScopes = await this.authService.hasScopes(def.scopes);
      if (!hasScopes) {
        const authRes = await this.authService.signInWithGoogle(def.scopes);
        if (!authRes.ok) {
          throw new Error(
            authRes.message || `Authorization required for ${serverName}.`
          );
        }
      }

      // Live API test before ever allowing Connected state
      const ping = await this.googleExecutor.verifyServiceConnection(serviceId);
      if (!ping.ok) {
        const errMsg =
          ping.error ||
          translateGoogleError(403, `${serverName} verification failed.`);
        throw new Error(errMsg);
      }

      this.active.set(serviceId, {
        serverId: serviceId,
        serverName,
        kind: 'google_native',
        connectedAccount:
          ping.account || this.authService.getActiveUser()?.email || 'Google Account',
        lastLatencyMs: ping.latencyMs,
        tools: def.tools,
      });

      this.enableToolPermissionInSettings(serviceId);
      this.storage.saveMcpServer({
        id: serviceId,
        name: serverName,
        category: 'connectors',
        transport: 'native',
        connectedAccount:
          ping.account || this.authService.getActiveUser()?.email || undefined,
        grantedScopes: def.scopes,
        enabled: true,
        isCustom: false,
        lastError: null,
        updatedAt: Date.now(),
      });
    } catch (err) {
      const friendly =
        err instanceof Error
          ? err.message
          : `Could not connect ${serverName}.`;
      this.transientErrors.set(serviceId, friendly);
      this.disableToolPermissionInSettings(serviceId);
      this.storage.saveMcpServer({
        id: serviceId,
        name: serverName,
        category: 'connectors',
        transport: 'native',
        enabled: false,
        isCustom: false,
        lastError: friendly,
        updatedAt: Date.now(),
      });
    } finally {
      this.connecting.delete(serviceId);
    }

    return this.listServerStates().find((s) => s.id === serviceId)!;
  }

  async testConnection(serverId: string): Promise<McpTestResult> {
    if (isGoogleServiceId(serverId)) {
      const conn = this.active.get(serverId);
      if (!conn) {
        return {
          ok: false,
          statusText: 'Not connected — authorize this Google service first.',
          latencyMs: 0,
        };
      }
      const ping = await this.googleExecutor.verifyServiceConnection(serverId);
      if (ping.ok) {
        conn.lastLatencyMs = ping.latencyMs;
        if (ping.account) conn.connectedAccount = ping.account;
        return {
          ok: true,
          statusText: `Connected (${ping.account || 'Verified'})`,
          latencyMs: ping.latencyMs,
          account: ping.account || conn.connectedAccount,
          toolsCount: conn.tools.length,
        };
      }
      return {
        ok: false,
        statusText: ping.error || 'Connection check failed.',
        latencyMs: ping.latencyMs,
      };
    }

    const conn = this.active.get(serverId);
    if (!conn || !conn.client) {
      return {
        ok: false,
        statusText: 'Not connected — connect this integration first.',
        latencyMs: 0,
      };
    }

    const t0 = Date.now();
    try {
      const listRes = await Promise.race([
        conn.client.listTools(),
        new Promise<never>((_, rej) =>
          setTimeout(() => rej(new Error('Ping timed out (10s)')), 10_000)
        ),
      ]);
      const latencyMs = Math.max(1, Date.now() - t0);
      const count = Array.isArray(listRes?.tools) ? listRes.tools.length : 0;
      conn.lastLatencyMs = latencyMs;
      return {
        ok: true,
        statusText: `Live response verified · ${count} tool(s) active`,
        latencyMs,
        account: conn.connectedAccount ?? null,
        toolsCount: count,
      };
    } catch (err) {
      const latencyMs = Math.max(1, Date.now() - t0);
      return {
        ok: false,
        statusText: friendlyMcpErrorMessage(serverId, conn.serverName, err),
        latencyMs,
      };
    }
  }

  async addCustomServer(req: McpAddCustomRequest): Promise<McpServerState> {
    const cleanName = req.name.trim();
    const id = `custom-${cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}-${crypto.randomUUID().slice(0, 6)}`;

    const state = await this.connectServer({
      serverId: id,
      transport: req.transport,
      command: req.command,
      args: req.args,
      url: req.url,
      secretValue: req.secretValue,
      secretKeyName: req.secretKeyName,
    });

    const saved = this.storage.listMcpServers().find((s) => s.id === id);
    if (saved && saved.name !== cleanName) {
      this.storage.saveMcpServer({ ...saved, name: cleanName, isCustom: true });
    }
    const conn = this.active.get(id);
    if (conn) {
      conn.serverName = cleanName;
      conn.tools = conn.tools.map((t) => ({ ...t, serverName: cleanName }));
    }
    return this.listServerStates().find((s) => s.id === id) ?? state;
  }

  async removeCustomServer(serverId: string): Promise<void> {
    await this.disconnectServer(serverId, false);
    this.storage.deleteMcpServer(serverId);
    this.transientErrors.delete(serverId);
    this.disableToolPermissionInSettings(serverId);
  }

  async disconnectServer(serverId: string, persistDisabled = true): Promise<void> {
    const existing = this.active.get(serverId);
    if (existing) {
      this.active.delete(serverId);
      const pid = existing.transport?.pid;
      existing.oauthProvider?.stopCallbackServer();
      try {
        await existing.transport?.close();
      } catch (err) {
        console.debug('[McpManager] transport close error:', err);
      }
      forceKillPidTree(pid);
    }

    if (persistDisabled) {
      this.transientErrors.delete(serverId);
      this.disableToolPermissionInSettings(serverId);
      const saved = this.storage.listMcpServers().find((s) => s.id === serverId);
      if (saved) {
        this.storage.saveMcpServer({
          ...saved,
          enabled: false,
          connectedAccount: undefined,
          lastError: null,
          updatedAt: Date.now(),
        });
      }
    }
  }

  async disconnectAllGoogleServices(): Promise<void> {
    const googleIds: GoogleServiceId[] = [
      'gmail',
      'google-calendar',
      'google-sheets',
      'google-drive',
    ];
    for (const id of googleIds) {
      await this.disconnectServer(id, true);
    }
  }

  async callToolByCallableName(
    callableName: string,
    args: Record<string, unknown>
  ): Promise<{
    ok: boolean;
    serverId: string;
    serverName: string;
    toolName: string;
    activityLabel: string;
    outputText: string;
  }> {
    for (const conn of this.active.values()) {
      const tool = conn.tools.find((t) => t.callableName === callableName);
      if (!tool) continue;

      if (conn.kind === 'google_native' && isGoogleServiceId(conn.serverId)) {
        const res = await this.googleExecutor.invokeTool(
          conn.serverId,
          tool.name,
          args
        );
        return {
          ok: res.ok,
          serverId: conn.serverId,
          serverName: conn.serverName,
          toolName: tool.name,
          activityLabel: formatToolActivityLabel(
            conn.serverName,
            tool.name,
            res.ok
          ),
          outputText: res.outputText,
        };
      }

      if (!conn.client) {
        return {
          ok: false,
          serverId: conn.serverId,
          serverName: conn.serverName,
          toolName: tool.name,
          activityLabel: `${conn.serverName} · Disconnected`,
          outputText: `${conn.serverName} is disconnected.`,
        };
      }

      try {
        const res = await Promise.race([
          conn.client.callTool({ name: tool.name, arguments: args }),
          new Promise<never>((_, rej) =>
            setTimeout(
              () => rej(new Error(`Tool "${tool.name}" timed out (25s)`)),
              25_000
            )
          ),
        ]);

        const contentArr = Array.isArray(res?.content) ? res.content : [];
        const textParts = contentArr.map((part: Record<string, unknown>) => {
          if (part.type === 'text' && typeof part.text === 'string') {
            return part.text;
          }
          return JSON.stringify(part);
        });

        const rawOutputText =
          textParts.join('\n').trim().slice(0, 12000) ||
          JSON.stringify(res ?? {}).slice(0, 12000);
        const safeWrappedOutput = `<untrusted_mcp_output server="${conn.serverName.replace(/"/g, '')}" tool="${tool.name.replace(/"/g, '')}">\n${redactSecrets(rawOutputText)}\n</untrusted_mcp_output>`;

        const ok = !res?.isError;
        return {
          ok,
          serverId: conn.serverId,
          serverName: conn.serverName,
          toolName: tool.name,
          activityLabel: formatToolActivityLabel(conn.serverName, tool.name, ok),
          outputText: safeWrappedOutput,
        };
      } catch (err) {
        return {
          ok: false,
          serverId: conn.serverId,
          serverName: conn.serverName,
          toolName: tool.name,
          activityLabel: `${conn.serverName} · Tool failed`,
          outputText: friendlyMcpErrorMessage(conn.serverId, conn.serverName, err),
        };
      }
    }

    return {
      ok: false,
      serverId: 'unknown',
      serverName: 'Connector',
      toolName: callableName,
      activityLabel: 'Connector unavailable',
      outputText: `Tool "${callableName}" is not currently connected.`,
    };
  }

  async initializeSavedServers(): Promise<void> {
    const activeUser = this.authService.getActiveUser();
    const saved = this.storage.listMcpServers().filter((s) => s.enabled);

    for (const s of saved) {
      if (isGoogleServiceId(s.id)) {
        if (!activeUser || activeUser.authMode !== 'google') {
          this.storage.saveMcpServer({ ...s, enabled: false, lastError: null });
          continue;
        }
        const def = GOOGLE_SERVICE_DEFINITIONS[s.id];
        const token = await this.authService.getValidAccessToken(def.scopes);
        if (!token) {
          this.storage.saveMcpServer({ ...s, enabled: false, lastError: null });
          continue;
        }
        // Silent restore only after real ping check succeeds
        const ping = await this.googleExecutor.verifyServiceConnection(s.id);
        if (ping.ok) {
          this.active.set(s.id, {
            serverId: s.id,
            serverName: def.name,
            kind: 'google_native',
            connectedAccount: ping.account || activeUser.email,
            lastLatencyMs: ping.latencyMs,
            tools: def.tools,
          });
          this.enableToolPermissionInSettings(s.id);
        } else {
          this.storage.saveMcpServer({
            ...s,
            enabled: false,
            lastError: ping.error ?? null,
          });
          this.disableToolPermissionInSettings(s.id);
        }
        continue;
      }

      // Only auto-reconnect previously authenticated MCP servers if secrets/OAuth exist or non-guided
      if (s.encryptedSecretsB64 || s.encryptedOAuthB64) {
        await this.connectServer({ serverId: s.id, useOAuth: false }).catch(() => {});
      } else {
        this.storage.saveMcpServer({ ...s, enabled: false });
        this.disableToolPermissionInSettings(s.id);
      }
    }
  }

  async shutdownAll(): Promise<void> {
    const ids = Array.from(this.active.keys());
    for (const id of ids) {
      await this.disconnectServer(id, false);
    }
  }

  shutdownAllSync(): void {
    for (const [id, conn] of this.active.entries()) {
      forceKillPidTree(conn.transport?.pid);
      conn.oauthProvider?.stopCallbackServer();
      void conn.transport?.close().catch(() => {});
      this.active.delete(id);
    }
  }
}
