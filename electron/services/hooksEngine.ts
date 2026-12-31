import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Notification } from 'electron';
import { redactSecrets } from '../mcp/mcpSecurity';
import type { LocalSqliteStorage } from '../storage';

export type HookLifecycleEvent = 'PreToolUse' | 'PostToolUse' | 'OnStop';

export interface AgentHookRule {
  id: string;
  event: HookLifecycleEvent;
  name: string;
  toolPattern: string;
  matchPattern: string;
  action: 'block' | 'log' | 'notify';
  reason: string;
  enabled: boolean;
  builtIn?: boolean;
  updatedAt: number;
}

export interface HookAuditEntry {
  id: string;
  conversationId: string | null;
  event: HookLifecycleEvent;
  toolName: string;
  decision: 'allow' | 'block' | 'logged' | 'verified';
  ruleName?: string;
  reason?: string;
  createdAt: number;
}

const PROTECTED_TARGET_RE =
  /(?:^|[\\/])(?:\.env(?:\.[^\\/\s]+)?|kima_local\.db|kima_secrets[^\\/]*)$/i;
const DESTRUCTIVE_CMD_RE =
  /(?:rm\s+-rf\s+(?:\/|~|\*|c:\\)|del\s+\/f\s+\/s\s+\/q\s+c:\\|format\s+[a-z]:|git\s+push\s+(?:--force|-f)\b|git\s+reset\s+--hard\s+origin|powershell\s+-enc)/i;

export const DEFAULT_BUILTIN_HOOKS: AgentHookRule[] = [
  {
    id: 'builtin-protect-env',
    event: 'PreToolUse',
    name: 'Protect .env & Secret Databases',
    toolPattern: '.*',
    matchPattern: '(?:^|[\\\\/])(?:\\.env|kima_local\\.db|kima_secrets)',
    action: 'block',
    reason: 'Protected environment or local secret file cannot be read or modified by tools.',
    enabled: true,
    builtIn: true,
    updatedAt: 0,
  },
  {
    id: 'builtin-block-destructive',
    event: 'PreToolUse',
    name: 'Block Destructive Shell & Force Push',
    toolPattern: 'kima_run_command',
    matchPattern: '(?:rm\\s+-rf\\s+(?:\\/|~|\\*)|git\\s+push\\s+(?:--force|-f)|format\\s+[a-z]:)',
    action: 'block',
    reason: 'Destructive filesystem or force-push command is strictly blocked across all permission modes.',
    enabled: true,
    builtIn: true,
    updatedAt: 0,
  },
  {
    id: 'builtin-posttool-audit',
    event: 'PostToolUse',
    name: 'Record JSONL Tool Audit Trail',
    toolPattern: 'kima_write_file|kima_write_files|kima_edit_file|kima_run_command',
    matchPattern: '.*',
    action: 'log',
    reason: 'Records every workspace mutation and shell command into the session JSONL audit trail.',
    enabled: true,
    builtIn: true,
    updatedAt: 0,
  },
  {
    id: 'builtin-onstop-quality',
    event: 'OnStop',
    name: 'Deterministic Quality & Notification Gate',
    toolPattern: '.*',
    matchPattern: '.*',
    action: 'notify',
    reason: 'Checks build/console gates and sends native Windows notifications when long tasks conclude.',
    enabled: true,
    builtIn: true,
    updatedAt: 0,
  },
];

function loadWorkspaceHooksJson(folderPath: string | null): AgentHookRule[] {
  if (!folderPath) return [];
  try {
    const filePath = path.join(path.resolve(folderPath), '.kima', 'hooks.json');
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf-8').slice(0, 24_000);
    const parsed = JSON.parse(raw) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && 'hooks' in parsed && Array.isArray((parsed as { hooks: unknown[] }).hooks)
        ? (parsed as { hooks: unknown[] }).hooks
        : [];
    const out: AgentHookRule[] = [];
    for (let i = 0; i < Math.min(arr.length, 25); i += 1) {
      const item = arr[i];
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const ev = String(rec.event || 'PreToolUse');
      const event: HookLifecycleEvent =
        ev === 'PostToolUse' || ev === 'OnStop' ? ev : 'PreToolUse';
      out.push({
        id: `ws-hook-${i}`,
        event,
        name: String(rec.name || `Workspace Rule #${i + 1}`),
        toolPattern: String(rec.toolPattern || '.*'),
        matchPattern: String(rec.blockPattern || rec.matchPattern || ''),
        action: rec.action === 'log' ? 'log' : rec.action === 'notify' ? 'notify' : 'block',
        reason: String(rec.reason || 'Blocked by workspace .kima/hooks.json rule.'),
        enabled: rec.enabled !== false,
        updatedAt: Date.now(),
      });
    }
    return out;
  } catch (err) {
    console.debug('[hooksEngine] skipped invalid .kima/hooks.json:', err);
    return [];
  }
}

export function listEffectiveHooks(
  storage: LocalSqliteStorage | null,
  folderPath: string | null = null
): AgentHookRule[] {
  const saved = storage?.listAgentHooks() ?? [];
  const merged = new Map<string, AgentHookRule>();
  for (const def of DEFAULT_BUILTIN_HOOKS) {
    merged.set(def.id, def);
  }
  for (const s of saved) {
    merged.set(s.id, s);
  }
  for (const ws of loadWorkspaceHooksJson(folderPath)) {
    merged.set(ws.id, ws);
  }
  return Array.from(merged.values());
}

export function evaluatePreToolUseHook(params: {
  storage: LocalSqliteStorage | null;
  conversationId: string | null;
  folderPath: string | null;
  toolName: string;
  args: Record<string, unknown>;
}): { decision: 'allow' | 'block'; reason?: string; ruleName?: string } {
  const { storage, conversationId, folderPath, toolName, args } = params;
  const candidatePath = String(args?.filePath || args?.targetPath || '').trim();
  const cmdStr = String(args?.command || '').trim();
  const serializedArgs = JSON.stringify(args || {});

  const appendAudit = (
    decision: 'allow' | 'block',
    ruleName?: string,
    reason?: string
  ) => {
    const entry: HookAuditEntry = {
      id: `hk-${crypto.randomUUID().slice(0, 8)}`,
      conversationId,
      event: 'PreToolUse',
      toolName,
      decision,
      ruleName,
      reason,
      createdAt: Date.now(),
    };
    storage?.appendHookAuditLog(entry);
    writeSessionJsonlAudit(storage, conversationId, entry);
  };

  // Unconditional core safety rails (cannot be disabled in any mode including Turbo)
  if (candidatePath && PROTECTED_TARGET_RE.test(candidatePath)) {
    const reason = `Blocked by PreToolUse hook: protected file "${path.basename(candidatePath)}" cannot be accessed.`;
    appendAudit('block', 'Protect .env & Secret Databases', reason);
    return { decision: 'block', reason, ruleName: 'Protect .env & Secret Databases' };
  }

  if (toolName === 'kima_explore_files' && /(?:\.env\b|kima_local\.db)/i.test(serializedArgs)) {
    const reason = 'Blocked by PreToolUse hook: cannot inspect .env or database files.';
    appendAudit('block', 'Protect .env & Secret Databases', reason);
    return { decision: 'block', reason, ruleName: 'Protect .env & Secret Databases' };
  }

  if (
    toolName === 'kima_run_command' &&
    (DESTRUCTIVE_CMD_RE.test(cmdStr) || /(?:^|\s)(?:cat|type|get-content|more)\s+[^\n]*\.env\b/i.test(cmdStr))
  ) {
    const reason =
      'Blocked by PreToolUse hook: destructive command or direct secret-file read is prohibited even in Turbo mode.';
    appendAudit('block', 'Block Destructive Shell & Force Push', reason);
    return { decision: 'block', reason, ruleName: 'Block Destructive Shell & Force Push' };
  }

  const rules = listEffectiveHooks(storage, folderPath).filter(
    (r) => r.enabled && r.event === 'PreToolUse' && !r.builtIn
  );
  for (const rule of rules) {
    try {
      const toolRe = new RegExp(rule.toolPattern || '.*', 'i');
      if (!toolRe.test(toolName)) continue;
      if (!rule.matchPattern) continue;
      const matchRe = new RegExp(rule.matchPattern, 'i');
      if (matchRe.test(serializedArgs)) {
        if (rule.action === 'block') {
          const reason = rule.reason || `Blocked by PreToolUse rule "${rule.name}".`;
          appendAudit('block', rule.name, reason);
          return { decision: 'block', reason, ruleName: rule.name };
        }
      }
    } catch (err) {
      console.debug('[hooksEngine] invalid PreToolUse rule skipped:', rule.name, err);
    }
  }

  appendAudit('allow');
  return { decision: 'allow' };
}

export function runPostToolUseHook(params: {
  storage: LocalSqliteStorage | null;
  conversationId: string | null;
  folderPath: string | null;
  toolName: string;
  args: Record<string, unknown>;
  outputText: string;
  ok: boolean;
  durationMs: number;
}): { outputText: string; syntaxWarning?: string } {
  const { storage, conversationId, folderPath, toolName, args, outputText, ok } = params;
  const safeOut = redactSecrets(outputText || '').slice(0, 14_000);
  let syntaxWarning: string | undefined;

  if (
    ok &&
    folderPath &&
    (toolName === 'kima_write_file' || toolName === 'kima_edit_file')
  ) {
    const fp = String(args?.filePath || '').trim();
    if (fp.toLowerCase().endsWith('.json')) {
      try {
        const abs = path.isAbsolute(fp) ? fp : path.resolve(folderPath, fp);
        if (fs.existsSync(abs)) {
          JSON.parse(fs.readFileSync(abs, 'utf-8'));
        }
      } catch (err) {
        syntaxWarning = `PostToolUse JSON check warning in ${path.basename(fp)}: ${
          err instanceof Error ? err.message : 'invalid JSON'
        }`;
      }
    }
  }

  const entry: HookAuditEntry = {
    id: `hk-${crypto.randomUUID().slice(0, 8)}`,
    conversationId,
    event: 'PostToolUse',
    toolName,
    decision: 'logged',
    ruleName: 'Record JSONL Tool Audit Trail',
    reason: syntaxWarning || `${ok ? 'ok' : 'error'} (${params.durationMs}ms)`,
    createdAt: Date.now(),
  };
  storage?.appendHookAuditLog(entry);
  writeSessionJsonlAudit(storage, conversationId, entry);

  return {
    outputText: syntaxWarning ? `${safeOut}\n\n[Hook Notice] ${syntaxWarning}` : safeOut,
    syntaxWarning,
  };
}

export function runOnStopQualityHook(params: {
  storage: LocalSqliteStorage | null;
  conversationId: string | null;
  folderPath: string | null;
  taskTitle: string;
  buildIssuesCount: number;
  awaitingInput: boolean;
  durationMs: number;
  skipDesktopNotification?: boolean;
}): void {
  const {
    storage,
    conversationId,
    folderPath,
    taskTitle,
    buildIssuesCount,
    awaitingInput,
    durationMs,
    skipDesktopNotification,
  } = params;

  const decision: HookAuditEntry['decision'] =
    buildIssuesCount === 0 ? 'verified' : 'block';
  const entry: HookAuditEntry = {
    id: `hk-${crypto.randomUUID().slice(0, 8)}`,
    conversationId,
    event: 'OnStop',
    toolName: 'orchestrator:stop',
    decision,
    ruleName: 'Deterministic Quality & Notification Gate',
    reason:
      buildIssuesCount > 0
        ? `${buildIssuesCount} verification issue(s) remain`
        : `Completed cleanly in ${(durationMs / 1000).toFixed(1)}s`,
    createdAt: Date.now(),
  };
  storage?.appendHookAuditLog(entry);
  writeSessionJsonlAudit(storage, conversationId, entry);

  const hooks = listEffectiveHooks(storage, folderPath);
  const onStopEnabled = hooks.some(
    (h) => h.enabled && h.event === 'OnStop' && h.action === 'notify'
  );
  if (
    onStopEnabled &&
    !skipDesktopNotification &&
    (awaitingInput || durationMs >= 15_000) &&
    Notification.isSupported()
  ) {
    try {
      new Notification({
        title: awaitingInput ? 'KIMA is waiting for your input' : 'KIMA task completed',
        body: `${taskTitle.slice(0, 64) || 'Task'} — ${entry.reason || 'Ready'}`,
      }).show();
    } catch (err) {
      console.debug('[hooksEngine] notification skipped:', err);
    }
  }
}

function writeSessionJsonlAudit(
  storage: LocalSqliteStorage | null,
  conversationId: string | null,
  entry: HookAuditEntry
): void {
  if (!storage) return;
  try {
    const dir = path.join(storage.getUserDataDir(), 'audit_logs');
    fs.mkdirSync(dir, { recursive: true });
    const safeName = (conversationId || 'global').replace(/[^a-zA-Z0-9_-]/g, '_');
    fs.appendFileSync(
      path.join(dir, `${safeName}.jsonl`),
      `${JSON.stringify(entry)}\n`,
      'utf-8'
    );
  } catch (err) {
    console.debug('[hooksEngine] jsonl write failed:', err);
  }
}
