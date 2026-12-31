import fs from 'node:fs';
import path from 'node:path';
import { redactSecrets } from '../mcp/mcpSecurity';
import type { McpToolAnnotations } from '../mcp/mcpTypes';
import type { AutonomyLevel } from './types';

export interface PreToolUseHookInput {
  toolName: string;
  serverId: string;
  args: Record<string, unknown>;
  folderPath: string | null;
  autonomyLevel: AutonomyLevel;
  annotations?: McpToolAnnotations;
}

export interface PreToolUseHookResult {
  allowed: boolean;
  onFailure: 'block';
  blockedReason?: string;
}

export interface PostToolUseHookInput {
  toolName: string;
  serverId: string;
  outputText: string;
  ok: boolean;
  durationMs: number;
}

export interface PostToolUseHookResult {
  outputText: string;
}

interface DeclarativeHookRule {
  event?: string;
  toolPattern?: string;
  blockPattern?: string;
  reason?: string;
  onFailure?: string;
}

const PROTECTED_TARGET_RE =
  /(?:^|[\\/])(?:\.env(?:\.[^\\/\s]+)?|kima_local\.db|kima_secrets[^\\/]*)$/i;
const SHELL_BYPASS_RE = /\b(?:powershell\s+-enc|cmd\s+\/c\s+format|del\s+\/f\s+\/s\s+\/q\s+c:\\|rm\s+-rf\s+\/)\b/i;

function loadProjectHookRules(folderPath: string | null): DeclarativeHookRule[] {
  if (!folderPath) return [];
  try {
    const hooksPath = path.join(path.resolve(folderPath), '.kima', 'hooks.json');
    if (!fs.existsSync(hooksPath)) return [];
    const raw = fs.readFileSync(hooksPath, 'utf-8').slice(0, 16000);
    const parsed = JSON.parse(raw) as DeclarativeHookRule[] | { hooks?: DeclarativeHookRule[] };
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.hooks)
        ? parsed.hooks
        : [];
    return list.slice(0, 20);
  } catch (err) {
    console.debug('[toolHooks] failed to parse .kima/hooks.json:', err);
    return [];
  }
}

export function runPreToolUseHooks(
  input: PreToolUseHookInput
): PreToolUseHookResult {
  const serializedArgs = JSON.stringify(input.args || {});

  const candidatePath = String(
    input.args?.filePath || input.args?.targetPath || ''
  ).trim();
  if (candidatePath && PROTECTED_TARGET_RE.test(candidatePath)) {
    return {
      allowed: false,
      onFailure: 'block',
      blockedReason: `Blocked by PreToolUse security hook: access to protected file "${path.basename(candidatePath)}" is prohibited.`,
    };
  }

  if (input.toolName === 'kima_run_command') {
    const cmd = String(input.args?.command || '');
    if (SHELL_BYPASS_RE.test(cmd)) {
      return {
        allowed: false,
        onFailure: 'block',
        blockedReason:
          'Blocked by PreToolUse hook: dangerous destructive system command rejected.',
      };
    }
  }

  // Evaluate project-defined PreToolUse blocking rules (.kima/hooks.json)
  const rules = loadProjectHookRules(input.folderPath);
  for (const rule of rules) {
    if (rule.event && rule.event !== 'PreToolUse') continue;
    if (rule.toolPattern) {
      try {
        const toolRe = new RegExp(rule.toolPattern, 'i');
        if (!toolRe.test(input.toolName)) continue;
      } catch (err) {
        console.debug('[toolHooks] invalid toolPattern regex skipped:', err);
        continue;
      }
    }
    if (rule.blockPattern) {
      try {
        const blockRe = new RegExp(rule.blockPattern, 'i');
        if (blockRe.test(serializedArgs)) {
          return {
            allowed: false,
            onFailure: 'block',
            blockedReason:
              rule.reason ||
              `Blocked by workspace PreToolUse rule for ${input.toolName}.`,
          };
        }
      } catch (err) {
        console.debug('[toolHooks] invalid blockPattern regex skipped:', err);
      }
    }
  }

  return { allowed: true, onFailure: 'block' };
}

export function runPostToolUseHooks(
  input: PostToolUseHookInput
): PostToolUseHookResult {
  const safeOutput = redactSecrets(input.outputText || '').slice(0, 14000);
  return { outputText: safeOutput };
}
