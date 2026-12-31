import { shell } from 'electron';
import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { promisify, stripVTControlCharacters } from 'node:util';
import type { StoredCodeDiffPayload } from '../storage';
import { sanitizePrivacyOutput } from '../runtime/privacySanitizer';
import { discoverWindowsToolPaths, resolveWindowsToolEnv } from '../runtime/shellEnvResolver';

export interface DevServerInfo {
  id: string;
  command: string;
  cwd: string;
  port: number;
  url: string;
  pid?: number;
  startedAt: number;
}

const execFileAsync = promisify(execFile);

let cachedGitExecutable: string | null | undefined;

export function resolveGitExecutable(): string {
  if (cachedGitExecutable !== undefined) {
    return cachedGitExecutable || 'git';
  }
  const discovered = discoverWindowsToolPaths();
  if (discovered.gitDir) {
    const exe = path.join(
      discovered.gitDir,
      process.platform === 'win32' ? 'git.exe' : 'git'
    );
    if (fs.existsSync(exe)) {
      cachedGitExecutable = exe;
      return exe;
    }
  }
  const pathEnv = process.env.PATH || '';
  for (const dir of pathEnv.split(path.delimiter)) {
    const trimmed = dir.trim();
    if (!trimmed) continue;
    const candidate = path.join(trimmed, process.platform === 'win32' ? 'git.exe' : 'git');
    if (fs.existsSync(candidate)) {
      cachedGitExecutable = candidate;
      return candidate;
    }
  }
  if (process.platform === 'win32') {
    const candidates = [
      'C:\\Program Files\\Git\\cmd\\git.exe',
      'C:\\Program Files\\Git\\bin\\git.exe',
      'C:\\Program Files (x86)\\Git\\cmd\\git.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Git', 'cmd', 'git.exe'),
      path.join(process.env.USERPROFILE || '', 'scoop', 'shims', 'git.exe'),
      path.join(process.env.USERPROFILE || '', '.qoder', 'bin', 'git', 'cmd', 'git.exe'),
      path.join(process.env.USERPROFILE || '', '.qoder', 'bin', 'git', 'bin', 'git.exe'),
      'C:\\PortableGit\\cmd\\git.exe',
      'C:\\ProgramData\\chocolatey\\bin\\git.exe',
    ];
    for (const c of candidates) {
      if (c && fs.existsSync(c)) {
        cachedGitExecutable = c;
        return c;
      }
    }
  }
  cachedGitExecutable = null;
  return 'git';
}

function buildToolEnv(): NodeJS.ProcessEnv {
  return resolveWindowsToolEnv();
}

export interface GitFileDelta {
  file: string;
  statusCode: string;
  additions: number;
  deletions: number;
}

export interface GitWorkspaceStatus {
  isRepo: boolean;
  folderPath: string;
  folderName: string;
  branch: string;
  totalAdditions: number;
  totalDeletions: number;
  dirtyCount: number;
  files: GitFileDelta[];
}

async function runGit(
  cwd: string,
  args: string[],
  timeoutMs = 5000
): Promise<{ ok: boolean; stdout: string }> {
  try {
    const res = await execFileAsync(resolveGitExecutable(), args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
      env: buildToolEnv(),
    });
    return { ok: true, stdout: String(res.stdout || '').trimEnd() };
  } catch {
    return { ok: false, stdout: '' };
  }
}

export async function inspectGitWorkspaceStatus(
  folderPath: string
): Promise<GitWorkspaceStatus> {
  const abs = path.resolve(folderPath || process.cwd());
  const folderName = path.basename(abs) || abs;
  if (!fs.existsSync(abs)) {
    return {
      isRepo: false,
      folderPath: abs,
      folderName,
      branch: '',
      totalAdditions: 0,
      totalDeletions: 0,
      dirtyCount: 0,
      files: [],
    };
  }

  const probe = await runGit(abs, ['rev-parse', '--is-inside-work-tree']);
  if (!probe.ok || probe.stdout.trim() !== 'true') {
    return {
      isRepo: false,
      folderPath: abs,
      folderName,
      branch: '',
      totalAdditions: 0,
      totalDeletions: 0,
      dirtyCount: 0,
      files: [],
    };
  }

  let branchRes = await runGit(abs, ['branch', '--show-current']);
  let branch = branchRes.stdout.trim();
  if (!branch) {
    branchRes = await runGit(abs, ['rev-parse', '--short', 'HEAD']);
    branch = branchRes.stdout.trim() || 'HEAD';
  }

  const statusRes = await runGit(abs, ['status', '--short']);
  const unstagedRes = await runGit(abs, ['diff', '--numstat']);
  const stagedRes = await runGit(abs, ['diff', '--cached', '--numstat']);

  const fileStats = new Map<string, { additions: number; deletions: number }>();
  const accumulateNumstat = (raw: string) => {
    if (!raw) return;
    for (const line of raw.split(/\r?\n/)) {
      const parts = line.split('\t');
      if (parts.length < 3) continue;
      const add = parts[0] === '-' ? 0 : parseInt(parts[0], 10) || 0;
      const del = parts[1] === '-' ? 0 : parseInt(parts[1], 10) || 0;
      const file = parts.slice(2).join('\t').trim();
      const prev = fileStats.get(file) ?? { additions: 0, deletions: 0 };
      fileStats.set(file, {
        additions: prev.additions + add,
        deletions: prev.deletions + del,
      });
    }
  };

  accumulateNumstat(unstagedRes.stdout);
  accumulateNumstat(stagedRes.stdout);

  const files: GitFileDelta[] = [];
  const seen = new Set<string>();
  if (statusRes.stdout) {
    for (const rawLine of statusRes.stdout.split(/\r?\n/)) {
      if (rawLine.length < 4) continue;
      const code = rawLine.slice(0, 2).trim() || 'M';
      const file = rawLine.slice(3).trim();
      seen.add(file);
      const st = fileStats.get(file) ?? { additions: 0, deletions: 0 };
      files.push({
        file,
        statusCode: code,
        additions: st.additions,
        deletions: st.deletions,
      });
    }
  }

  for (const [file, st] of fileStats.entries()) {
    if (!seen.has(file)) {
      files.push({
        file,
        statusCode: 'M',
        additions: st.additions,
        deletions: st.deletions,
      });
    }
  }

  const totalAdditions = files.reduce((acc, f) => acc + f.additions, 0);
  const totalDeletions = files.reduce((acc, f) => acc + f.deletions, 0);

  return {
    isRepo: true,
    folderPath: abs,
    folderName,
    branch,
    totalAdditions,
    totalDeletions,
    dirtyCount: files.length,
    files: files.slice(0, 60),
  };
}

export async function getGitWorkingDiffPayload(
  folderPath: string,
  targetFile?: string
): Promise<StoredCodeDiffPayload | null> {
  const abs = path.resolve(folderPath || process.cwd());
  const args = targetFile
    ? ['diff', '--unified=10', '--', targetFile]
    : ['diff', '--unified=10'];
  let res = await runGit(abs, args);
  if (!res.stdout.trim()) {
    const cachedArgs = targetFile
      ? ['diff', '--cached', '--unified=10', '--', targetFile]
      : ['diff', '--cached', '--unified=10'];
    res = await runGit(abs, cachedArgs);
  }
  if (!res.stdout.trim()) return null;

  let additions = 0;
  let deletions = 0;
  for (const line of res.stdout.split(/\r?\n/)) {
    if (line.startsWith('+') && !line.startsWith('+++')) additions += 1;
    else if (line.startsWith('-') && !line.startsWith('---')) deletions += 1;
  }

  const resolvedFile = targetFile
    ? path.join(abs, targetFile)
    : path.join(abs, '(working-tree)');
  let originalContent = '';
  let modifiedContent = '';
  if (targetFile && fs.existsSync(resolvedFile)) {
    modifiedContent = fs.readFileSync(resolvedFile, 'utf-8');
    const headRes = await runGit(abs, ['show', `HEAD:${targetFile.replace(/\\/g, '/')}`]);
    originalContent = headRes.ok ? headRes.stdout : '';
  }

  return {
    filePath: resolvedFile,
    originalContent,
    modifiedContent,
    unifiedDiff: res.stdout,
    additions,
    deletions,
    applied: false,
  };
}

export async function createGitCommit(params: {
  folderPath: string;
  message: string;
}): Promise<{ ok: boolean; output: string }> {
  const abs = path.resolve(params.folderPath);
  const msg = params.message.trim();
  if (!msg) return { ok: false, output: 'Commit message is required.' };

  const addRes = await runGit(abs, ['add', '-A'], 10000);
  if (!addRes.ok) {
    return { ok: false, output: 'Failed to stage workspace changes.' };
  }

  try {
    const res = await execFileAsync(resolveGitExecutable(), ['commit', '-m', msg], {
      cwd: abs,
      timeout: 12000,
      windowsHide: true,
      env: buildToolEnv(),
    });
    return { ok: true, output: String(res.stdout || '').trim() };
  } catch (err) {
    return {
      ok: false,
      output: err instanceof Error ? err.message : 'Git commit failed.',
    };
  }
}

export async function stageGitFile(
  folderPath: string,
  filePath: string
): Promise<{ ok: boolean; output: string }> {
  const abs = path.resolve(folderPath);
  try {
    const res = await execFileAsync(resolveGitExecutable(), ['add', '--', filePath], {
      cwd: abs,
      timeout: 6000,
      windowsHide: true,
      env: buildToolEnv(),
    });
    return { ok: true, output: String(res.stdout || 'Staged cleanly.') };
  } catch (err) {
    return { ok: false, output: err instanceof Error ? err.message : 'Git stage failed.' };
  }
}

export async function revertGitFile(
  folderPath: string,
  filePath: string
): Promise<{ ok: boolean; output: string }> {
  const abs = path.resolve(folderPath);
  const res = await runGit(abs, ['checkout', '--', filePath], 6000);
  if (res.ok) {
    return { ok: true, output: `Reverted ${filePath}` };
  }
  // If untracked file, remove cleanly after verifying it sits inside folderPath
  const target = path.resolve(abs, filePath);
  if (target.startsWith(abs + path.sep) && fs.existsSync(target)) {
    try {
      fs.rmSync(target, { recursive: true, force: true });
      return { ok: true, output: `Removed untracked ${filePath}` };
    } catch {
      // fall through
    }
  }
  return { ok: false, output: `Could not revert ${filePath}` };
}

export async function listGitWorktrees(
  folderPath: string
): Promise<Array<{ path: string; branch: string }>> {
  const abs = path.resolve(folderPath);
  const res = await runGit(abs, ['worktree', 'list', '--porcelain'], 5000);
  if (!res.ok || !res.stdout) return [];
  const items: Array<{ path: string; branch: string }> = [];
  let curPath = '';
  let curBranch = '';
  for (const line of res.stdout.split(/\r?\n/)) {
    if (line.startsWith('worktree ')) {
      if (curPath) items.push({ path: curPath, branch: curBranch || 'detached' });
      curPath = line.slice('worktree '.length).trim();
      curBranch = '';
    } else if (line.startsWith('branch ')) {
      curBranch = line.slice('branch '.length).replace(/^refs\/heads\//, '').trim();
    }
  }
  if (curPath) items.push({ path: curPath, branch: curBranch || 'detached' });
  return items;
}

export async function createGitWorktree(
  folderPath: string,
  branchName: string
): Promise<{ ok: boolean; worktreePath?: string; branch?: string; error?: string }> {
  const abs = path.resolve(folderPath);
  const cleanBranch = branchName.trim().replace(/[^a-zA-Z0-9/_-]+/g, '-');
  if (!cleanBranch) return { ok: false, error: 'Branch name is required.' };
  const slug = cleanBranch.replace(/\//g, '-');
  const wtRoot = path.join(path.dirname(abs), `${path.basename(abs)}-${slug}`);
  try {
    await execFileAsync(
      resolveGitExecutable(),
      ['worktree', 'add', '-b', cleanBranch, wtRoot],
      {
        cwd: abs,
        timeout: 12000,
        windowsHide: true,
        env: buildToolEnv(),
      }
    );
    return { ok: true, worktreePath: wtRoot, branch: cleanBranch };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed creating git worktree.',
    };
  }
}

const ALLOWED_DEV_SERVER_BINS = new Set([
  'npm',
  'npm.cmd',
  'npx',
  'npx.cmd',
  'pnpm',
  'pnpm.cmd',
  'node',
  'node.exe',
  'vite',
]);

function splitCommandArgs(command: string): string[] {
  const tokens: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(command)) !== null) {
    tokens.push(m[1] ?? m[2] ?? m[3]);
  }
  return tokens;
}

function findExecutableInPath(names: string[]): string | null {
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const n of names) {
      const cand = path.join(dir, n);
      if (fs.existsSync(cand)) return cand;
    }
  }
  return null;
}

const UNSAFE_CMD_METACHARS = /[&|><^%;\r\n\0]/;

function assertSafeCmdArg(arg: string): string {
  const clean = String(arg);
  if (UNSAFE_CMD_METACHARS.test(clean)) {
    throw new Error(`Unsafe shell metacharacter rejected in argument: ${clean.slice(0, 40)}`);
  }
  const quotes = (clean.match(/"/g) || []).length;
  if (quotes % 2 !== 0) {
    throw new Error('Unbalanced quotes rejected in command argument.');
  }
  return clean;
}

function killPidTreeSafe(pid: number | undefined): boolean {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return false;
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true,
        timeout: 3000,
        stdio: 'ignore',
      });
      return true;
    } catch (err) {
      console.debug('[workspaceCodeService] taskkill.exe fallback:', err);
      return false;
    }
  }
  try {
    process.kill(pid, 'SIGKILL');
    return true;
  } catch {
    return false;
  }
}

export async function openFolderInLocalIde(
  folderPath: string
): Promise<{ ok: boolean; ide?: string; error?: string }> {
  const abs = path.resolve(folderPath);
  if (!fs.existsSync(abs)) return { ok: false, error: 'Folder does not exist.' };
  const localApp = process.env.LOCALAPPDATA || '';
  const candidates = [
    {
      name: 'Cursor',
      exes: [
        path.join(localApp, 'Programs', 'cursor', 'Cursor.exe'),
        findExecutableInPath(['Cursor.exe', 'cursor.cmd', 'cursor']) || '',
      ],
    },
    {
      name: 'VS Code',
      exes: [
        path.join(localApp, 'Programs', 'Microsoft VS Code', 'Code.exe'),
        findExecutableInPath(['Code.exe', 'code.cmd', 'code']) || '',
      ],
    },
    {
      name: 'Antigravity',
      exes: [
        path.join(localApp, 'Programs', 'Antigravity', 'Antigravity.exe'),
        findExecutableInPath(['Antigravity.exe', 'antigravity.cmd', 'antigravity']) || '',
      ],
    },
  ];
  for (const c of candidates) {
    const exePath = c.exes.find((p) => p && fs.existsSync(p));
    if (!exePath) continue;
    try {
      const isCmd = /\.(?:cmd|bat)$/i.test(exePath);
      const child = isCmd
        ? spawn(
            process.env.ComSpec || 'cmd.exe',
            ['/d', '/c', assertSafeCmdArg(exePath), assertSafeCmdArg(abs)],
            {
              shell: false,
              detached: true,
              stdio: 'ignore',
              windowsHide: true,
            }
          )
        : spawn(exePath, [abs], {
            shell: false,
            detached: true,
            stdio: 'ignore',
            windowsHide: true,
          });
      child.unref();
      return { ok: true, ide: c.name };
    } catch {
      // try next IDE
    }
  }
  const openRes = await shell.openPath(abs);
  return openRes
    ? { ok: false, error: openRes }
    : { ok: true, ide: 'Explorer' };
}

async function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => {
      srv.close(() => resolve(true));
    });
    srv.listen(port, '127.0.0.1');
  });
}

export async function findAvailablePort(preferred = 5175): Promise<number> {
  for (let p = preferred; p < preferred + 40; p++) {
    if (await isPortFree(p)) return p;
  }
  return preferred + 45;
}

export class DevServerManager {
  private servers = new Map<string, { info: DevServerInfo; proc: ChildProcess }>();

  constructor(
    private onLog: (evt: {
      serverId: string;
      stream: 'stdout' | 'stderr' | 'system';
      text: string;
    }) => void
  ) {}

  listServers(): DevServerInfo[] {
    return Array.from(this.servers.values()).map((s) => s.info);
  }

  async startServer(params: {
    command: string;
    cwd: string;
    preferredPort?: number;
  }): Promise<{ ok: boolean; server?: DevServerInfo; error?: string }> {
    const workDir = path.resolve(params.cwd);
    if (!fs.existsSync(workDir)) {
      return { ok: false, error: 'Project directory does not exist.' };
    }

    const rawCmd = params.command.trim();
    if (!rawCmd || /(?:&&|\|\||[;|`]|[$][(])/.test(rawCmd)) {
      return { ok: false, error: 'Disallowed characters in dev server command.' };
    }
    if (/0\.0\.0\.0/.test(rawCmd)) {
      return { ok: false, error: 'Dev servers must bind to 127.0.0.1 only.' };
    }
    const tokens = splitCommandArgs(rawCmd);
    const binName = path.basename(tokens[0] || '').toLowerCase();
    if (!ALLOWED_DEV_SERVER_BINS.has(binName)) {
      return {
        ok: false,
        error: `Dev server executable "${binName}" is not in the allowlist (npm, npx, pnpm, node, vite).`,
      };
    }

    const port = await findAvailablePort(params.preferredPort ?? 5175);
    const id = `devsrv-${Date.now().toString(36)}`;
    const url = `http://127.0.0.1:${port}`;
    const env = {
      ...buildToolEnv(),
      PORT: String(port),
      HOST: '127.0.0.1',
      HOSTNAME: '127.0.0.1',
    };

    const resolvedBin =
      process.platform === 'win32' && (binName === 'npm' || binName === 'npx' || binName === 'pnpm' || binName === 'vite')
        ? `${binName}.cmd`
        : tokens[0];
    const args = tokens.slice(1);
    if (
      (binName === 'vite' || args.includes('vite') || args.includes('dev')) &&
      !args.includes('--host') &&
      !args.includes('-H')
    ) {
      if (binName === 'npm' || binName === 'npm.cmd') {
        args.push('--', '--host', '127.0.0.1', '--port', String(port));
      } else {
        args.push('--host', '127.0.0.1', '--port', String(port));
      }
    }

    const isWinCmd = process.platform === 'win32' && /\.(?:cmd|bat)$/i.test(resolvedBin);
    if (isWinCmd) {
      assertSafeCmdArg(resolvedBin);
      for (const a of args) assertSafeCmdArg(a);
    }

    const proc = isWinCmd
      ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', resolvedBin, ...args], {
          cwd: workDir,
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env,
        })
      : spawn(resolvedBin, args, {
          cwd: workDir,
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env,
        });

    const info: DevServerInfo = {
      id,
      command: params.command,
      cwd: workDir,
      port,
      url,
      pid: proc.pid,
      startedAt: Date.now(),
    };
    this.servers.set(id, { info, proc });

    let resolvedUrl = url;
    proc.stdout?.on('data', (chunk: Buffer) => {
      const clean = cleanTerminalText(chunk.toString('utf-8'));
      const urlMatch = clean.match(/https?:\/\/(?:localhost|127\.0\.0\.1):\d+/i);
      if (urlMatch) {
        resolvedUrl = urlMatch[0];
        info.url = resolvedUrl;
      }
      if (clean) this.onLog({ serverId: id, stream: 'stdout', text: clean });
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      const clean = cleanTerminalText(chunk.toString('utf-8'));
      if (clean) this.onLog({ serverId: id, stream: 'stderr', text: clean });
    });

    proc.on('close', () => {
      this.servers.delete(id);
      this.onLog({ serverId: id, stream: 'system', text: 'Dev server stopped.' });
    });

    // Wait briefly up to 3.5s for initial boot log or listen confirmation
    const startedAt = Date.now();
    while (Date.now() - startedAt < 3500) {
      if (!this.servers.has(id)) break;
      const busy = !(await isPortFree(port));
      if (busy || resolvedUrl !== url) break;
      await new Promise((r) => setTimeout(r, 250));
    }

    return { ok: true, server: info };
  }

  stopServer(serverId: string): boolean {
    const entry = this.servers.get(serverId);
    if (!entry) return false;
    const pid = entry.proc.pid;
    this.servers.delete(serverId);
    if (killPidTreeSafe(pid)) {
      return true;
    }
    try {
      entry.proc.kill('SIGTERM');
    } catch (err) {
      console.debug('[DevServerManager] stopServer kill fallback:', err);
    }
    return true;
  }

  stopAll(): void {
    for (const id of Array.from(this.servers.keys())) {
      this.stopServer(id);
    }
  }
}

export function cleanTerminalText(raw: string): string {
  const stripped =
    typeof stripVTControlCharacters === 'function'
      ? stripVTControlCharacters(raw)
      : raw;
  // Additional CSI/OSC control cleanup + CR normalization
  return stripped
    .replace(/\u001b\][^\u0007]*\u0007/g, '')
    .replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

export class KimaTerminalManager {
  private activeProcs = new Map<string, ChildProcess>();
  private outputBuffers = new Map<string, string>();
  private flushTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private onOutput: (evt: { sessionId: string; text: string }) => void,
    private onExit: (evt: {
      sessionId: string;
      code: number | null;
      durationMs: number;
    }) => void
  ) {}

  private ensureBatchTimer(): void {
    if (this.flushTimer) return;
    this.flushTimer = setInterval(() => {
      this.flushAllBuffers();
    }, 50);
  }

  private queueChunk(sessionId: string, rawText: string): void {
    const clean = sanitizePrivacyOutput(cleanTerminalText(rawText));
    if (!clean) return;
    const prev = this.outputBuffers.get(sessionId) ?? '';
    this.outputBuffers.set(sessionId, prev + clean);
    this.ensureBatchTimer();
  }

  private flushSessionBuffer(sessionId: string): void {
    const buffered = this.outputBuffers.get(sessionId);
    if (!buffered) return;
    this.outputBuffers.delete(sessionId);
    this.onOutput({ sessionId, text: buffered });
  }

  private flushAllBuffers(): void {
    for (const [sid, buf] of this.outputBuffers.entries()) {
      this.outputBuffers.delete(sid);
      if (buf) this.onOutput({ sessionId: sid, text: buf });
    }
    if (this.outputBuffers.size === 0 && this.activeProcs.size === 0 && this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
  }

  runCommand(params: {
    sessionId: string;
    command: string;
    cwd?: string;
  }): { started: boolean; pid?: number; error?: string } {
    const cleanCmd = params.command.trim();
    if (!cleanCmd) {
      return { started: false, error: 'Command cannot be empty.' };
    }

    const workDir =
      params.cwd && fs.existsSync(params.cwd) ? path.resolve(params.cwd) : process.cwd();

    this.stopSession(params.sessionId);

    const startedAt = Date.now();
    this.onOutput({
      sessionId: params.sessionId,
      text: `$ ${cleanCmd}\n`,
    });

    const child =
      process.platform === 'win32'
        ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', cleanCmd], {
            cwd: workDir,
            shell: false,
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'pipe'],
            env: buildToolEnv(),
          })
        : spawn('/bin/sh', ['-c', cleanCmd], {
            cwd: workDir,
            shell: false,
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'pipe'],
            env: buildToolEnv(),
          });

    this.activeProcs.set(params.sessionId, child);

    child.stdout?.on('data', (chunk: Buffer) => {
      this.queueChunk(params.sessionId, chunk.toString('utf-8'));
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      this.queueChunk(params.sessionId, chunk.toString('utf-8'));
    });

    child.on('error', (err) => {
      this.activeProcs.delete(params.sessionId);
      this.flushSessionBuffer(params.sessionId);
      this.onOutput({
        sessionId: params.sessionId,
        text: `Process error: ${sanitizePrivacyOutput(err.message)}\n`,
      });
      this.onExit({
        sessionId: params.sessionId,
        code: 1,
        durationMs: Date.now() - startedAt,
      });
    });

    child.on('close', (code) => {
      if (this.activeProcs.get(params.sessionId) === child) {
        this.activeProcs.delete(params.sessionId);
      }
      this.flushSessionBuffer(params.sessionId);
      this.onExit({
        sessionId: params.sessionId,
        code,
        durationMs: Date.now() - startedAt,
      });
    });

    return { started: true, pid: child.pid };
  }

  stopSession(sessionId: string): boolean {
    const child = this.activeProcs.get(sessionId);
    if (!child) return false;
    this.activeProcs.delete(sessionId);
    this.flushSessionBuffer(sessionId);
    this.killTree(child);
    return true;
  }

  private killTree(child: ChildProcess): void {
    const pid = child.pid;
    if (killPidTreeSafe(pid)) return;
    try {
      child.kill('SIGKILL');
    } catch (err) {
      console.debug('[KimaTerminalManager] kill fallback:', err);
    }
  }

  disposeAll(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    this.outputBuffers.clear();
    for (const [id, child] of this.activeProcs.entries()) {
      this.activeProcs.delete(id);
      this.killTree(child);
    }
  }
}
