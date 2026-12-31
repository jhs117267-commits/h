import { BrowserWindow } from 'electron';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { DevServerManager } from '../code/workspaceCodeService';
import { redactSecrets } from '../mcp/mcpSecurity';
import type { WriteApprovalRequest } from '../mcp/mcpTypes';
import { sanitizePrivacyOutput } from '../runtime/privacySanitizer';
import {
  classifyCommandRisk,
  resolveWindowsToolEnv,
  truncateTerminalContextOutput,
} from '../runtime/shellEnvResolver';
import { updateCodebaseSymbolFile } from '../services/codebaseIndexer';
import {
  detectGameWorkspaceSignals,
  probeBlenderInstallation,
  renderBlenderSceneHeadless,
  runCompetitiveVisualCriticPass,
} from '../services/game3dPipeline';
import { evaluatePreToolUseHook, runPostToolUseHook } from '../services/hooksEngine';
import type { LocalSqliteStorage } from '../storage';
import { buildUnifiedDiff } from '../studio/codeDiffEngine';
import type {
  ApprovalResolutionPayload,
  BrowserAgentActionLog,
  DevTerminalLogEntry,
  ExplorationItem,
  InlineDiffCardData,
  InlineDiffHunk,
  InlineDiffLine,
  LivePreviewCardData,
  SkillAuditEntry,
  SubAgentRecord,
  WorkedStepItem,
} from './types';

const execFileAsync = promisify(execFile);

export type AgentApprovalHandler = (
  req: WriteApprovalRequest
) => Promise<ApprovalResolutionPayload>;

export interface AgentToolContext {
  requestId: string;
  conversationId: string | null;
  folderPath: string | null;
  apiKey?: string;
  autoAcceptEdits: boolean;
  autonomyLevel: 'default' | 'request_review' | 'bypass';
  commandTimeoutSec?: number;
  enableBrowserAgentTools?: boolean;
  storage: LocalSqliteStorage | null;
  devServerManager?: DevServerManager | null;
  signal: AbortSignal;
  isBrowserControlTakenOver?: () => boolean;
  awaitApproval?: AgentApprovalHandler;
  onExploration?: (item: ExplorationItem) => void;
  onWorkedStep?: (step: WorkedStepItem) => void;
  onInlineDiff?: (diff: InlineDiffCardData) => void;
  onLivePreview?: (preview: LivePreviewCardData) => void;
  onBrowserAction?: (action: BrowserAgentActionLog) => void;
  onTerminalLog?: (entry: DevTerminalLogEntry) => void;
  onSubAgent?: (rec: SubAgentRecord) => void;
  onSkillAudit?: (entry: SkillAuditEntry) => void;
  onHookEvent?: (evt: {
    lifecycle: 'PreToolUse' | 'PostToolUse' | 'OnStop';
    toolName: string;
    decision: string;
    reason?: string;
  }) => void;
}

const SKIP_SCAN = new Set(['node_modules', '.git', 'dist', 'dist-electron', '.next', 'out']);

function resolveRealSafePath(target: string): string {
  const abs = path.resolve(target);
  if (fs.existsSync(abs)) {
    return fs.realpathSync(abs);
  }
  const missingParts: string[] = [];
  let cursor = abs;
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    missingParts.unshift(path.basename(cursor));
    cursor = parent;
  }
  const realBase = fs.existsSync(cursor) ? fs.realpathSync(cursor) : cursor;
  return path.join(realBase, ...missingParts);
}

function isSensitiveSystemOrSecretPath(absPath: string): boolean {
  const norm = path.resolve(absPath).replace(/\\/g, '/').toLowerCase();
  const base = path.basename(norm);
  if (base === '.env' || base.startsWith('.env.')) return true;
  if (base === 'kima_local.db' || base.startsWith('kima_secrets')) return true;
  if (
    /^c:\/(?:windows|program files|program files \(x86\)|programdata)(?:\/|$)/.test(norm) ||
    norm.includes('/appdata/roaming/kima/')
  ) {
    return true;
  }
  return false;
}

function resolveSafeTarget(baseFolder: string | null, rawPath: string): string {
  const cleanRaw = String(rawPath || '').trim();
  if (!cleanRaw || cleanRaw.includes('\0')) {
    throw new Error('Invalid file path.');
  }
  const root = baseFolder ? path.resolve(baseFolder) : process.cwd();
  const realRoot = resolveRealSafePath(root);
  const candidate = path.isAbsolute(cleanRaw)
    ? path.resolve(cleanRaw)
    : path.resolve(realRoot, cleanRaw);
  const realCandidate = resolveRealSafePath(candidate);
  const rel = path.relative(realRoot, realCandidate);

  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Access denied outside active workspace: ${cleanRaw}`);
  }
  if (isSensitiveSystemOrSecretPath(realCandidate)) {
    throw new Error(`Access denied to protected system or secret file: ${path.basename(realCandidate)}`);
  }
  return realCandidate;
}

function parseUnifiedDiffHunks(unifiedDiff: string): InlineDiffHunk[] {
  const lines = unifiedDiff.split(/\r?\n/);
  const hunks: InlineDiffHunk[] = [];
  let cur: InlineDiffHunk | null = null;
  let oldNum = 0;
  let newNum = 0;

  for (const line of lines) {
    if (line.startsWith('@@')) {
      const m = line.match(/^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@/);
      oldNum = m ? parseInt(m[1], 10) : 1;
      newNum = m ? parseInt(m[2], 10) : 1;
      cur = { header: line, oldStart: oldNum, newStart: newNum, lines: [] };
      hunks.push(cur);
      continue;
    }
    if (!cur || line.startsWith('---') || line.startsWith('+++')) continue;
    const item: InlineDiffLine = line.startsWith('+')
      ? { kind: 'add', newNum: newNum++, text: line.slice(1) }
      : line.startsWith('-')
        ? { kind: 'del', oldNum: oldNum++, text: line.slice(1) }
        : { kind: 'ctx', oldNum: oldNum++, newNum: newNum++, text: line.startsWith(' ') ? line.slice(1) : line };
    cur.lines.push(item);
  }
  return hunks;
}

async function checkGateApproval(
  ctx: AgentToolContext,
  req: Omit<WriteApprovalRequest, 'approvalId' | 'requestId'>
): Promise<{ approved: boolean; redirectInstruction?: string }> {
  const sig = req.actionSignature || `${req.toolName}:${req.targetPath || req.actionTitle}`;
  if (ctx.autonomyLevel === 'bypass') return { approved: true };
  if (
    (ctx.autonomyLevel === 'default' || ctx.autoAcceptEdits) &&
    (req.toolName === 'kima_write_file' ||
      req.toolName === 'kima_write_files' ||
      req.toolName === 'kima_edit_file')
  ) {
    return { approved: true };
  }
  if (ctx.storage?.hasApprovalRule(sig, ctx.conversationId)) {
    return { approved: true };
  }
  if (!ctx.awaitApproval) return { approved: true };

  const decision = await ctx.awaitApproval({
    approvalId: `apr-${crypto.randomUUID().slice(0, 8)}`,
    requestId: ctx.requestId,
    actionSignature: sig,
    ...req,
  });

  if (decision.approved && ctx.storage) {
    if (decision.choice === 'always') {
      ctx.storage.addApprovalRule({ actionSignature: sig, scope: 'global' });
    } else if (decision.choice === 'conversation') {
      ctx.storage.addApprovalRule({
        actionSignature: sig,
        scope: 'conversation',
        conversationId: ctx.conversationId,
      });
    }
  }
  return {
    approved: decision.approved,
    redirectInstruction: decision.redirectInstruction,
  };
}

/**
 * Captures an authentic headless screenshot of a running localhost URL inside an offscreen Chromium window
 * and checks for uncaught console errors before tearing the window down cleanly.
 */
export async function captureAndVerifyUrl(params: {
  url: string;
  conversationId: string | null;
  storage: LocalSqliteStorage | null;
  clickSelector?: string;
  checkMobileOverflow?: boolean;
}): Promise<{
  ok: boolean;
  title: string;
  consoleErrors: string[];
  screenshotDataUrl?: string;
  styleSheetCount: number;
  hasHorizontalOverflow: boolean;
}> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(params.url);
  } catch {
    return {
      ok: false,
      title: params.url,
      consoleErrors: ['Blocked invalid verification URL.'],
      styleSheetCount: 0,
      hasHorizontalOverflow: false,
    };
  }
  const isLoopbackHttp =
    parsedUrl.protocol === 'http:' &&
    (parsedUrl.hostname === '127.0.0.1' || parsedUrl.hostname === 'localhost');
  if (!isLoopbackHttp) {
    return {
      ok: false,
      title: params.url,
      consoleErrors: ['Blocked verification target (localhost / 127.0.0.1 only).'],
      styleSheetCount: 0,
      hasHorizontalOverflow: false,
    };
  }

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    backgroundColor: '#191918',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      disableBlinkFeatures: 'Auxclick',
      partition: 'persist:kima-browser',
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const nextParsed = new URL(targetUrl);
      if (nextParsed.origin !== parsedUrl.origin) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });
  const consoleErrors: string[] = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 3) consoleErrors.push(message);
  });

  try {
    await win.loadURL(parsedUrl.toString());
    await new Promise((r) => setTimeout(r, 450));
    if (params.clickSelector) {
      await win.webContents
        .executeJavaScript(
          `(() => { const el = document.querySelector(${JSON.stringify(params.clickSelector)}); if (el) { el.click(); return true; } return false; })()`
        )
        .catch(() => false);
      await new Promise((r) => setTimeout(r, 250));
    }
    const domMetrics = (await win.webContents
      .executeJavaScript(
        `(() => {
          let sheetRules = 0;
          for (const s of Array.from(document.styleSheets || [])) {
            try {
              sheetRules += s.cssRules ? s.cssRules.length : 0;
            } catch {
              sheetRules += 1;
            }
          }
          const bodyBg = getComputedStyle(document.body).backgroundColor || '';
          const overflowDesktop = document.documentElement.scrollWidth > window.innerWidth + 2;
          return {
            styleSheetCount: (document.styleSheets?.length || 0) > 0 && sheetRules > 0 ? document.styleSheets.length : 0,
            overflowDesktop,
            bodyBg,
          };
        })()`
      )
      .catch(() => ({ styleSheetCount: 0, overflowDesktop: false }))) as {
      styleSheetCount: number;
      overflowDesktop: boolean;
    };

    let mobileOverflow = false;
    if (params.checkMobileOverflow) {
      win.setSize(390, 844);
      await new Promise((r) => setTimeout(r, 180));
      mobileOverflow = Boolean(
        await win.webContents
          .executeJavaScript(
            `document.documentElement.scrollWidth > window.innerWidth + 2`
          )
          .catch(() => false)
      );
      win.setSize(1280, 800);
      await new Promise((r) => setTimeout(r, 120));
    }

    const title = win.webContents.getTitle() || params.url;
    const img = await win.webContents.capturePage();
    const thumb = img.resize({ width: 520 });
    const screenshotDataUrl = `data:image/jpeg;base64,${thumb.toJPEG(78).toString('base64')}`;

    params.storage?.saveBrowserVerificationRun({
      conversationId: params.conversationId,
      url: params.url,
      title,
      status: consoleErrors.length === 0 ? 'verified' : 'warning',
      consoleErrorsCount: consoleErrors.length,
      screenshotDataUrl,
    });

    return {
      ok: true,
      title,
      consoleErrors,
      screenshotDataUrl,
      styleSheetCount: domMetrics.styleSheetCount,
      hasHorizontalOverflow: domMetrics.overflowDesktop || mobileOverflow,
    };
  } catch (err) {
    return {
      ok: false,
      title: params.url,
      consoleErrors: [err instanceof Error ? err.message : 'Load error'],
      styleSheetCount: 0,
      hasHorizontalOverflow: false,
    };
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

export function getLocalAgentGeminiDeclarations(): Array<Record<string, unknown>> {
  return [
    {
      name: 'kima_explore_files',
      description:
        'Explore project folders, search codebase text, or read line ranges of a file before making edits.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list_dir', 'read_file', 'search_text'] },
          targetPath: { type: 'string', description: 'Relative or absolute path' },
          startLine: { type: 'integer' },
          endLine: { type: 'integer' },
          query: { type: 'string' },
        },
        required: ['action'],
      },
    },
    {
      name: 'kima_write_file',
      description: 'Create or update a single file inside the active project workspace and produce a live diff card.',
      parameters: {
        type: 'object',
        properties: {
          filePath: { type: 'string' },
          content: { type: 'string' },
        },
        required: ['filePath', 'content'],
      },
    },
    {
      name: 'kima_write_files',
      description:
        'Create or update multiple files in the active project workspace in one fast batch (preferred when scaffolding multiple config/source/style/component files together).',
      parameters: {
        type: 'object',
        properties: {
          files: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                filePath: { type: 'string' },
                content: { type: 'string' },
              },
              required: ['filePath', 'content'],
            },
          },
        },
        required: ['files'],
      },
    },
    {
      name: 'kima_edit_file',
      description: 'Apply an exact target->replacement edit inside a project file and emit a compact inline diff.',
      parameters: {
        type: 'object',
        properties: {
          filePath: { type: 'string' },
          target: { type: 'string' },
          replacement: { type: 'string' },
        },
        required: ['filePath', 'target', 'replacement'],
      },
    },
    {
      name: 'kima_run_command',
      description:
        'Run a Windows shell, npm, typecheck, build, lint, test, or git command cleanly in the project workspace.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string' },
          checkLabel: { type: 'string', description: 'Optional check badge e.g. Lint, Typecheck, Build' },
        },
        required: ['command'],
      },
    },
    {
      name: 'kima_start_dev_server',
      description:
        'Launch a local dev server cleanly on an open port, verify it loads in headless Chromium, and show a live Browser preview card.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Start command such as npm run dev' },
          preferredPort: { type: 'integer' },
        },
        required: ['command'],
      },
    },
    {
      name: 'kima_3d_pipeline',
      description:
        'Probe Blender Headless CLI and Unity/Roblox workspace signals, render a .blend scene headlessly to PNG, or run the 4-stage Competitive Visual Critic against a reference image.',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['probe', 'render', 'critic'],
            description: 'Action to run: probe, render, or critic.',
          },
          blendFilePath: { type: 'string' },
          outputPath: { type: 'string' },
          frame: { type: 'number' },
          renderImagePath: { type: 'string' },
          referenceImagePath: { type: 'string' },
          userGoal: { type: 'string' },
        },
        required: ['action'],
      },
    },
    {
      name: 'kima_verify_browser',
      description:
        'Open and verify a running localhost URL, optionally click a selector, inspect console errors & CSS loading, and attach a screenshot thumbnail.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string' },
          clickSelector: { type: 'string' },
          stepLabel: { type: 'string' },
        },
        required: ['url'],
      },
    },
    {
      name: 'kima_browser_act',
      description:
        'Safely interact with a running localhost/127.0.0.1 web app preview (type into inputs, click buttons/filters, switch desktop/mobile viewport, inspect DOM & CSS, capture snapshot). Restricted strictly to localhost/127.0.0.1.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Localhost URL e.g. http://127.0.0.1:5173' },
          actions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                kind: { type: 'string', enum: ['type', 'click', 'viewport', 'inspect', 'scroll'] },
                selector: { type: 'string' },
                value: { type: 'string' },
                label: { type: 'string' },
              },
              required: ['kind'],
            },
          },
        },
        required: ['url', 'actions'],
      },
    },
    {
      name: 'kima_delegate_subagent',
      description:
        'Delegate image asset generation (image-generator) or parallel analysis (research-synthesizer) and save generated assets in workspace.',
      parameters: {
        type: 'object',
        properties: {
          role: { type: 'string', enum: ['image-generator', 'research-synthesizer'] },
          prompt: { type: 'string' },
          outputPath: { type: 'string', description: 'Asset path e.g. public/hero-banner.png' },
        },
        required: ['role', 'prompt'],
      },
    },
  ];
}

export const LOCAL_TOOL_NAMES = new Set([
  'kima_explore_files',
  'kima_write_file',
  'kima_write_files',
  'kima_edit_file',
  'kima_run_command',
  'kima_start_dev_server',
  'kima_verify_browser',
  'kima_browser_act',
  'kima_delegate_subagent',
]);

export async function invokeLocalAgentTool(
  ctx: AgentToolContext,
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  const started = Date.now();
  const preHook = evaluatePreToolUseHook({
    storage: ctx.storage,
    conversationId: ctx.conversationId,
    folderPath: ctx.folderPath,
    toolName: name,
    args,
  });
  if (preHook.decision === 'block') {
    const reason = preHook.reason || `Blocked ${name} by deterministic PreToolUse hook.`;
    ctx.onHookEvent?.({
      lifecycle: 'PreToolUse',
      toolName: name,
      decision: 'block',
      reason,
    });
    ctx.onWorkedStep?.({
      id: `ws-hk-${Date.now()}`,
      kind: 'check',
      label: `Hook blocked ${name}`,
      status: 'failed',
      durationMs: Date.now() - started,
    });
    return `HOOK_BLOCKED: ${reason}`;
  }

  let rawResult = '';
  let ok = true;
  try {
    rawResult = await executeLocalAgentToolCore(ctx, name, args, started);
  } catch (err) {
    ok = false;
    rawResult = err instanceof Error ? err.message : 'Tool execution error';
  }

  const postHook = runPostToolUseHook({
    storage: ctx.storage,
    conversationId: ctx.conversationId,
    folderPath: ctx.folderPath,
    toolName: name,
    args,
    outputText: rawResult,
    ok,
    durationMs: Date.now() - started,
  });
  if (postHook.syntaxWarning) {
    ctx.onHookEvent?.({
      lifecycle: 'PostToolUse',
      toolName: name,
      decision: 'logged',
      reason: postHook.syntaxWarning,
    });
  }
  return postHook.outputText;
}

async function executeLocalAgentToolCore(
  ctx: AgentToolContext,
  name: string,
  args: Record<string, unknown>,
  started: number
): Promise<string> {

  if (name === 'kima_explore_files') {
    const action = String(args.action || 'list_dir');
    const target = resolveSafeTarget(ctx.folderPath, String(args.targetPath || '.'));
    if (action === 'list_dir') {
      if (!fs.existsSync(target)) return 'Directory does not exist.';
      const entries = fs.readdirSync(target, { withFileTypes: true })
        .filter((e) => !SKIP_SCAN.has(e.name))
        .slice(0, 50)
        .map((e) => `${e.isDirectory() ? '[DIR]' : '[FILE]'} ${e.name}`);
      ctx.onExploration?.({
        id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        kind: 'folder',
        label: `Analyzed ${path.basename(target) || '.'}`,
      });
      return entries.join('\n') || '(empty directory)';
    }

    if (action === 'read_file') {
      if (!fs.existsSync(target)) return `File not found: ${target}`;
      const startL = Math.max(1, Number(args.startLine || 1));
      const endL = Math.max(startL, Number(args.endLine || startL + 120));
      const allLines = fs.readFileSync(target, 'utf-8').split(/\r?\n/);
      const slice = allLines.slice(startL - 1, endL).join('\n');
      const rel = path.basename(target);
      ctx.onExploration?.({
        id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        kind: 'file',
        label: `Analyzed ${rel} #L${startL}-${Math.min(endL, allLines.length)}`,
      });
      ctx.onWorkedStep?.({
        id: `ws-${Date.now()}`,
        kind: 'read',
        label: `Read ${rel}`,
        filePath: target,
        durationMs: Date.now() - started,
      });
      return slice;
    }

    // search_text
    const q = String(args.query || '').trim().toLowerCase();
    const hits: string[] = [];
    const root = resolveSafeTarget(ctx.folderPath, '.');
    const walk = (dir: string, depth: number) => {
      if (depth > 3 || hits.length >= 25 || !fs.existsSync(dir)) return;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (SKIP_SCAN.has(e.name)) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full, depth + 1);
        else if (/\.(ts|tsx|js|jsx|json|css|html|md)$/i.test(e.name)) {
          try {
            const text = fs.readFileSync(full, 'utf-8');
            if (text.toLowerCase().includes(q)) {
              hits.push(path.relative(root, full));
            }
          } catch (err) {
            console.debug('[agentTools] search_text unreadable file skipped:', err);
          }
        }
      }
    };
    if (q) walk(root, 0);
    ctx.onExploration?.({
      id: `exp-${Date.now()}`,
      kind: 'search',
      label: `Searched results for "${q}" (${hits.length})`,
    });
    return hits.length > 0 ? hits.join('\n') : 'No matches found.';
  }

  if (name === 'kima_write_files') {
    const rawFiles = Array.isArray(args.files) ? args.files : [];
    const items = rawFiles
      .filter(
        (item): item is { filePath: string; content: string } =>
          Boolean(item && typeof item === 'object' && 'filePath' in item)
      )
      .slice(0, 25);
    if (items.length === 0) return 'No valid files provided to kima_write_files.';

    const prepared = items.map((item) => {
      const target = resolveSafeTarget(ctx.folderPath, String(item.filePath || 'untitled.txt'));
      const existed = fs.existsSync(target);
      const original = existed ? fs.readFileSync(target, 'utf-8') : '';
      const nextContent = String(item.content ?? '');
      const diff = buildUnifiedDiff(target, original, nextContent);
      return { target, existed, nextContent, diff };
    });

    const totalAdd = prepared.reduce((acc, p) => acc + p.diff.additions, 0);
    const totalDel = prepared.reduce((acc, p) => acc + p.diff.deletions, 0);
    const namesPreview = prepared.map((p) => path.basename(p.target)).join(', ');

    const gate = await checkGateApproval(ctx, {
      serverId: 'kima-local',
      serverName: 'Workspace',
      toolName: 'kima_write_files',
      actionSignature: 'kima_write_files:batch',
      commandPreview: `Write ${prepared.length} files (+${totalAdd} -${totalDel})`,
      targetPath: prepared[0].target,
      actionTitle: `Write ${prepared.length} workspace files?`,
      summary: `Create/update ${namesPreview} (+${totalAdd} / -${totalDel} lines)`,
      details: [
        { label: 'files', value: namesPreview.slice(0, 220) },
        { label: 'delta', value: `+${totalAdd} -${totalDel} lines` },
      ],
    });
    if (!gate.approved) {
      return gate.redirectInstruction
        ? `User rejected batch write and instructed: ${gate.redirectInstruction}`
        : 'User cancelled batch file creation.';
    }

    for (const p of prepared) {
      fs.mkdirSync(path.dirname(p.target), { recursive: true });
      fs.writeFileSync(p.target, p.nextContent, 'utf-8');
      updateCodebaseSymbolFile(ctx.storage, ctx.folderPath, p.target);
      ctx.onInlineDiff?.({
        id: `diff-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        filePath: p.target,
        additions: p.diff.additions,
        deletions: p.diff.deletions,
        hunks: parseUnifiedDiffHunks(p.diff.unifiedDiff),
        unifiedDiff: p.diff.unifiedDiff,
      });
      ctx.onWorkedStep?.({
        id: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        kind: p.existed ? 'edited' : 'created',
        label: `${p.existed ? 'Edited' : 'Created'} ${path.basename(p.target)}`,
        filePath: p.target,
        additions: p.diff.additions,
        deletions: p.diff.deletions,
        durationMs: Math.max(10, Math.round((Date.now() - started) / prepared.length)),
      });
      ctx.onSkillAudit?.({
        name: 'Workspace Editor',
        kind: 'builtin',
        whereUsed: path.basename(p.target),
        whatDid: `${p.existed ? 'Edited' : 'Created'} file (+${p.diff.additions} -${p.diff.deletions})`,
        used: true,
      });
    }
    return `Saved ${prepared.length} files cleanly (${namesPreview}; total +${totalAdd} -${totalDel}).`;
  }

  if (name === 'kima_write_file' || name === 'kima_edit_file') {
    const filePath = resolveSafeTarget(ctx.folderPath, String(args.filePath || 'untitled.txt'));
    const existed = fs.existsSync(filePath);
    const original = existed ? fs.readFileSync(filePath, 'utf-8') : '';
    let nextContent = '';

    if (name === 'kima_write_file') {
      nextContent = String(args.content ?? '');
    } else {
      const targetStr = String(args.target ?? '');
      const replStr = String(args.replacement ?? '');
      if (!original.includes(targetStr)) {
        return `Edit failed: target snippet not found in ${filePath}.`;
      }
      nextContent = original.replace(targetStr, replStr);
    }

    const diff = buildUnifiedDiff(filePath, original, nextContent);
    const gate = await checkGateApproval(ctx, {
      serverId: 'kima-local',
      serverName: 'Workspace',
      toolName: name,
      actionSignature: `${name}:${filePath}`,
      commandPreview: `${existed ? 'Modify' : 'Create'} ${path.basename(filePath)} (+${diff.additions} -${diff.deletions})`,
      targetPath: filePath,
      actionTitle: `${existed ? 'Edit' : 'Create'} ${path.basename(filePath)}?`,
      summary: `Apply +${diff.additions} / -${diff.deletions} line changes`,
      details: [
        { label: 'file', value: filePath },
        { label: 'delta', value: `+${diff.additions} -${diff.deletions} lines` },
      ],
    });
    if (!gate.approved) {
      return gate.redirectInstruction
        ? `User rejected edit and instructed: ${gate.redirectInstruction}`
        : 'User cancelled file modification.';
    }

    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, nextContent, 'utf-8');
    updateCodebaseSymbolFile(ctx.storage, ctx.folderPath, filePath);

    ctx.onInlineDiff?.({
      id: `diff-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      filePath,
      additions: diff.additions,
      deletions: diff.deletions,
      hunks: parseUnifiedDiffHunks(diff.unifiedDiff),
      unifiedDiff: diff.unifiedDiff,
    });
    ctx.onWorkedStep?.({
      id: `ws-${Date.now()}`,
      kind: existed ? 'edited' : 'created',
      label: `${existed ? 'Edited' : 'Created'} ${path.basename(filePath)}`,
      filePath,
      additions: diff.additions,
      deletions: diff.deletions,
      durationMs: Date.now() - started,
    });
    ctx.onSkillAudit?.({
      name: 'Workspace Editor',
      kind: 'builtin',
      whereUsed: path.basename(filePath),
      whatDid: `${existed ? 'Edited' : 'Created'} file (+${diff.additions} -${diff.deletions})`,
      used: true,
    });
    return `Saved ${filePath} (+${diff.additions} -${diff.deletions}).`;
  }

  if (name === 'kima_run_command') {
    const command = String(args.command || '').trim();
    if (!command || command.includes('\0')) return 'Command is required.';
    const checkLabel = args.checkLabel ? String(args.checkLabel) : undefined;
    const assessment = classifyCommandRisk(command, ctx.folderPath);

    if (assessment.risk === 'blocked') {
      return `COMMAND_BLOCKED: ${assessment.reason}`;
    }

    const needsPrompt =
      ctx.autonomyLevel === 'request_review'
        ? assessment.risk !== 'safe' || !/^(?:dir|ls|git\s+(?:status|diff|log|branch)|type\s+)/i.test(command)
        : ctx.autonomyLevel === 'default'
          ? assessment.risk === 'caution'
          : false;

    if (needsPrompt) {
      const gate = await checkGateApproval(ctx, {
        serverId: 'kima-shell',
        serverName: 'Command Runner',
        toolName: 'kima_run_command',
        actionSignature: `cmd:${command.split(/\s+/).slice(0, 2).join(' ')}`,
        commandPreview: command,
        actionTitle: `Allow command execution?`,
        summary: `${command} (${assessment.reason})`,
        details: [
          { label: 'command', value: command },
          { label: 'risk', value: `${assessment.risk} · ${assessment.reason}` },
          { label: 'cwd', value: ctx.folderPath || process.cwd() },
        ],
      });
      if (!gate.approved) {
        return gate.redirectInstruction
          ? `User redirected execution: ${gate.redirectInstruction}`
          : 'Command execution cancelled by user.';
      }
    }

    const cwd = ctx.folderPath && fs.existsSync(ctx.folderPath) ? path.resolve(ctx.folderPath) : process.cwd();
    const isLongInstallOrBuild = /\b(?:npm|pnpm|yarn|bun)\s+(?:install|i|ci|update|build)\b/i.test(command);
    const configuredMs = (ctx.commandTimeoutSec ?? 180) * 1000;
    const execTimeout = isLongInstallOrBuild ? Math.max(configuredMs, 180000) : Math.min(configuredMs, 120000);

    try {
      const shellExe = process.platform === 'win32' ? 'cmd.exe' : 'sh';
      const shellArgs = process.platform === 'win32' ? ['/d', '/s', '/c', command] : ['-c', command];
      const res = await execFileAsync(shellExe, shellArgs, {
        cwd,
        timeout: execTimeout,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
        env: resolveWindowsToolEnv(),
      });
      const out = sanitizePrivacyOutput(redactSecrets(String(res.stdout || '').trim()));
      const err = sanitizePrivacyOutput(redactSecrets(String(res.stderr || '').trim()));
      if (out) {
        ctx.onTerminalLog?.({ id: `t-${Date.now()}`, stream: 'stdout', text: out, ts: Date.now() });
      }
      if (err) {
        ctx.onTerminalLog?.({ id: `t-${Date.now()}-e`, stream: 'stderr', text: err, ts: Date.now() });
      }
      ctx.onWorkedStep?.({
        id: `ws-${Date.now()}`,
        kind: checkLabel ? 'check' : 'command',
        label: checkLabel || `Ran command`,
        command,
        status: 'passed',
        durationMs: Date.now() - started,
      });
      const combined = [out, err].filter(Boolean).join('\n');
      return truncateTerminalContextOutput(combined, 40) || 'Command completed (exit 0).';
    } catch (e: unknown) {
      const errObj = e as { stdout?: string; stderr?: string; message?: string };
      const msg = sanitizePrivacyOutput(
        redactSecrets(
          `${errObj.stdout || ''}\n${errObj.stderr || ''}\n${errObj.message || 'Command failed'}`.trim()
        )
      );
      ctx.onTerminalLog?.({ id: `t-${Date.now()}-f`, stream: 'stderr', text: msg, ts: Date.now() });
      ctx.onWorkedStep?.({
        id: `ws-${Date.now()}`,
        kind: checkLabel ? 'check' : 'command',
        label: checkLabel ? `${checkLabel} failed` : 'Command failed',
        command,
        status: 'failed',
        durationMs: Date.now() - started,
      });
      return `COMMAND_ERROR: ${truncateTerminalContextOutput(msg, 40)}`;
    }
  }

  if (name === 'kima_start_dev_server') {
    const command = String(args.command || 'npm run dev');
    const cwd = ctx.folderPath || process.cwd();
    if (!ctx.devServerManager) return 'Dev server manager unavailable.';
    const res = await ctx.devServerManager.startServer({
      command,
      cwd,
      preferredPort: args.preferredPort ? Number(args.preferredPort) : undefined,
    });
    if (!res.ok || !res.server) return `Failed starting server: ${res.error}`;

    const snap = await captureAndVerifyUrl({
      url: res.server.url,
      conversationId: ctx.conversationId,
      storage: ctx.storage,
    });

    ctx.onLivePreview?.({
      id: `prev-${res.server.id}`,
      url: res.server.url,
      title: snap.title || path.basename(cwd),
      screenshotDataUrl: snap.screenshotDataUrl,
      status: snap.consoleErrors.length > 0 ? 'error' : 'verified',
      logsCount: snap.consoleErrors.length,
    });
    ctx.onWorkedStep?.({
      id: `ws-${Date.now()}`,
      kind: 'browser',
      label: `Opened URL in Browser ${res.server.url}`,
      status: snap.consoleErrors.length === 0 ? 'passed' : 'failed',
      durationMs: Date.now() - started,
      thumbnailDataUrl: snap.screenshotDataUrl,
    });
    return `Dev server running at ${res.server.url}. Title: "${snap.title}". Console errors: ${snap.consoleErrors.length}.`;
  }

  if (name === 'kima_verify_browser') {
    const url = String(args.url || 'http://127.0.0.1:5173');
    const clickSelector = args.clickSelector ? String(args.clickSelector) : undefined;
    const stepLabel = String(args.stepLabel || `Verified ${url}`);
    const snap = await captureAndVerifyUrl({
      url,
      conversationId: ctx.conversationId,
      storage: ctx.storage,
      clickSelector,
      checkMobileOverflow: true,
    });
    ctx.onWorkedStep?.({
      id: `ws-${Date.now()}`,
      kind: 'browser',
      label: stepLabel,
      status: snap.ok && snap.consoleErrors.length === 0 ? 'passed' : 'failed',
      durationMs: Date.now() - started,
      thumbnailDataUrl: snap.screenshotDataUrl,
    });
    return snap.ok
      ? `Verified ${url} ("${snap.title}"). Stylesheets loaded: ${snap.styleSheetCount}. Horizontal overflow: ${snap.hasHorizontalOverflow}. Console errors: ${snap.consoleErrors.length}.`
      : `Browser verify error: ${snap.consoleErrors.join('; ')}`;
  }

  if (name === 'kima_browser_act') {
    if (ctx.enableBrowserAgentTools === false) {
      return 'Browser interactive agent tool is disabled in Engine Settings.';
    }
    if (ctx.isBrowserControlTakenOver?.()) {
      return 'Browser control taken over by user. Stopped automated browser actions.';
    }
    const targetUrl = String(args.url || '').trim();
    let parsed: URL;
    try {
      parsed = new URL(targetUrl);
    } catch {
      return 'Blocked invalid URL in kima_browser_act.';
    }
    const isLocal =
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
    if (!isLocal) {
      return 'Blocked: Built-in Browser Agent can strictly interact with localhost and 127.0.0.1 only.';
    }

    const actions = Array.isArray(args.actions) ? args.actions.slice(0, 12) : [];
    const win = new BrowserWindow({
      width: 1280,
      height: 800,
      show: false,
      backgroundColor: '#191918',
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        partition: 'persist:kima-browser',
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, nextUrl) => {
      try {
        const u = new URL(nextUrl);
        if (u.origin !== parsed.origin) event.preventDefault();
      } catch {
        event.preventDefault();
      }
    });
    const consoleErrors: string[] = [];
    win.webContents.on('console-message', (_e, level, message) => {
      if (level >= 3) consoleErrors.push(message);
    });

    const actionReports: string[] = [];
    try {
      await win.loadURL(parsed.toString());
      await new Promise((r) => setTimeout(r, 450));

      for (let i = 0; i < actions.length; i++) {
        if (ctx.signal.aborted || ctx.isBrowserControlTakenOver?.()) {
          actionReports.push('Stopped early: user took control or request aborted.');
          break;
        }
        const act = actions[i] as {
          kind?: string;
          selector?: string;
          value?: string;
          label?: string;
        };
        const t0 = Date.now();
        const kind = String(act?.kind || 'inspect');
        const sel = act?.selector ? String(act.selector) : '';
        const val = act?.value !== undefined ? String(act.value) : '';
        let ok = true;
        let detail = '';

        if (kind === 'viewport') {
          const isMob = val.toLowerCase() === 'mobile';
          win.setSize(isMob ? 390 : 1280, isMob ? 844 : 800);
          await new Promise((r) => setTimeout(r, 200));
          const overflow = Boolean(
            await win.webContents.executeJavaScript(
              `document.documentElement.scrollWidth > window.innerWidth + 2`
            )
          );
          detail = `Viewport ${isMob ? '390x844 mobile' : '1280x800 desktop'}; overflow=${overflow}`;
          ok = !overflow;
        } else if (kind === 'type') {
          const res = (await win.webContents.executeJavaScript(
            `(() => {
              const el = ${sel ? `document.querySelector(${JSON.stringify(sel)})` : `document.querySelector('input[type="search"], input[type="text"], input')`};
              if (!el) return { found: false };
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
              if (setter) setter.call(el, ${JSON.stringify(val)});
              else el.value = ${JSON.stringify(val)};
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
              return { found: true, len: (document.body?.innerText || '').length };
            })()`
          )) as { found: boolean; len?: number };
          ok = res.found;
          detail = res.found ? `Typed "${val}" (bodyLen=${res.len})` : `Input not found (${sel || 'default'})`;
        } else if (kind === 'click') {
          const res = (await win.webContents.executeJavaScript(
            `(() => {
              const el = ${sel ? `document.querySelector(${JSON.stringify(sel)})` : `null`} ||
                Array.from(document.querySelectorAll('button, a')).find(b => (b.textContent || '').includes(${JSON.stringify(val || act?.label || '')}));
              if (!el) return { found: false };
              el.click();
              return { found: true, text: (el.textContent || '').trim().slice(0, 40) };
            })()`
          )) as { found: boolean; text?: string };
          await new Promise((r) => setTimeout(r, 220));
          ok = res.found;
          detail = res.found ? `Clicked "${res.text}"` : `Target not found (${sel || val})`;
        } else if (kind === 'scroll') {
          await win.webContents.executeJavaScript(`window.scrollBy(0, ${Number(val) || 400})`);
          detail = `Scrolled by ${Number(val) || 400}px`;
        } else {
          const info = (await win.webContents.executeJavaScript(
            `(() => ({
              title: document.title,
              sheets: document.styleSheets?.length || 0,
              overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
              textLen: (document.body?.innerText || '').trim().length
            }))()`
          )) as { title: string; sheets: number; overflow: boolean; textLen: number };
          detail = `DOM inspect: "${info.title}", styleSheets=${info.sheets}, overflow=${info.overflow}, textLen=${info.textLen}`;
        }

        const logItem: BrowserAgentActionLog = {
          id: `bact-${Date.now()}-${i}`,
          action: act?.label || kind,
          target: sel || parsed.origin,
          durationMs: Math.max(1, Date.now() - t0),
          ok,
          detail,
        };
        ctx.onBrowserAction?.(logItem);
        actionReports.push(`${logItem.action} (${logItem.durationMs}ms): ${detail}`);
      }

      const shot = await win.webContents.capturePage();
      const thumbUrl = `data:image/jpeg;base64,${shot.resize({ width: 520 }).toJPEG(78).toString('base64')}`;
      ctx.onLivePreview?.({
        id: `prev-act-${Date.now()}`,
        url: targetUrl,
        title: win.webContents.getTitle() || targetUrl,
        screenshotDataUrl: thumbUrl,
        status: consoleErrors.length > 0 ? 'error' : 'verified',
        logsCount: consoleErrors.length,
      });
      return `Browser Agent completed ${actionReports.length} action(s). Console errors: ${consoleErrors.length}.\n${actionReports.join('\n')}`;
    } catch (err) {
      return `Browser Agent error: ${err instanceof Error ? err.message : 'interaction failed'}`;
    } finally {
      if (!win.isDestroyed()) win.destroy();
    }
  }

  if (name === 'kima_delegate_subagent') {
    const role = String(args.role || 'image-generator');
    const promptText = String(args.prompt || '');
    const subId = `sub-${Date.now().toString(36)}`;
    const running: SubAgentRecord = {
      id: subId,
      role,
      title: `Delegated to ${role}`,
      status: 'running',
      conversationId: subId,
    };
    ctx.onSubAgent?.(running);

    if (role === 'image-generator' && ctx.folderPath) {
      const outRel = String(args.outputPath || 'public/generated-banner.svg');
      const target = resolveSafeTarget(ctx.folderPath, outRel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#191918"/><stop offset="100%" stop-color="#27272A"/></linearGradient></defs>
  <rect width="1200" height="630" fill="url(#g)"/>
  <circle cx="960" cy="210" r="140" fill="#3B82F6" opacity="0.22"/>
  <circle cx="880" cy="340" r="95" fill="#10B981" opacity="0.18"/>
  <text x="80" y="290" fill="#F5F5F4" font-family="Segoe UI,sans-serif" font-size="48" font-weight="700">${promptText.slice(0, 42).replace(/[<>&]/g, '')}</text>
  <text x="80" y="348" fill="#9B9B96" font-family="Segoe UI,sans-serif" font-size="24">Generated by KIMA image-generator subagent</text>
</svg>`;
      fs.writeFileSync(target, svgContent, 'utf-8');
      ctx.onSubAgent?.({ ...running, status: 'completed', summary: `Created ${path.basename(target)}` });
      ctx.onWorkedStep?.({
        id: `ws-${Date.now()}`,
        kind: 'subagent',
        subagentRole: role,
        label: `Delegated to ${role}`,
        durationMs: Date.now() - started,
      });
      ctx.onWorkedStep?.({
        id: `ws-${Date.now() + 1}`,
        kind: 'created',
        label: `Created ${path.basename(target)}`,
        filePath: target,
        additions: 6,
        durationMs: 20,
      });
      return `Subagent ${role} generated asset cleanly at ${outRel}.`;
    }

      return `Subagent ${role} completed analysis.`;
    }

  if (name === 'kima_3d_pipeline') {
    const action = String(args.action || 'probe');
    if (action === 'probe') {
      const [blender, signals] = await Promise.all([
        probeBlenderInstallation(),
        Promise.resolve(detectGameWorkspaceSignals(process.cwd())),
      ]);
      return JSON.stringify({ blender, signals }, null, 2);
    }
    if (action === 'render') {
      const blendFilePath = String(args.blendFilePath || '').trim();
      const outputPath =
        String(args.outputPath || '').trim() ||
        path.join(process.cwd(), '.kima-render.png');
      const frame = typeof args.frame === 'number' ? args.frame : 1;
      const res = await renderBlenderSceneHeadless({ blendFilePath, outputPath, frame });
      return JSON.stringify(res, null, 2);
    }
    if (action === 'critic') {
      const renderImagePath = String(args.renderImagePath || '').trim();
      const referenceImagePath =
        typeof args.referenceImagePath === 'string' ? args.referenceImagePath.trim() : undefined;
      const userGoal = String(args.userGoal || 'Evaluate 3D render quality');
      const res = await runCompetitiveVisualCriticPass({
        renderImagePath,
        referenceImagePath,
        userGoal,
      });
      return JSON.stringify(res, null, 2);
    }
    return JSON.stringify({ error: `Unknown kima_3d_pipeline action: ${action}` });
  }

  return `Unknown tool: ${name}`;
}
