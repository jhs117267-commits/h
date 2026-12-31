import fs from 'node:fs';
import path from 'node:path';

export interface WindowsToolPaths {
  nodeDir: string | null;
  npmDir: string | null;
  pnpmDir: string | null;
  gitDir: string | null;
  powershellExe: string;
}

export type CommandRiskLevel = 'safe' | 'caution' | 'blocked';

export interface CommandRiskAssessment {
  risk: CommandRiskLevel;
  reason: string;
}

let cachedToolPaths: WindowsToolPaths | null = null;

function findFirstExistingDir(dirs: Array<string | null | undefined>, exeName: string): string | null {
  for (const dir of dirs) {
    if (!dir) continue;
    const clean = dir.trim();
    if (!clean) continue;
    try {
      if (fs.existsSync(path.join(clean, exeName))) {
        return clean;
      }
    } catch {
      // skip inaccessible path
    }
  }
  return null;
}

export function discoverWindowsToolPaths(): WindowsToolPaths {
  if (cachedToolPaths) return cachedToolPaths;

  const pathDirs = (process.env.PATH || process.env.Path || '')
    .split(path.delimiter)
    .map((s) => s.trim())
    .filter(Boolean);

  const localApp = process.env.LOCALAPPDATA || '';
  const appData = process.env.APPDATA || '';
  const userProfile = process.env.USERPROFILE || '';
  const progFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const progFiles86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';

  const nvmSymlink = process.env.NVM_SYMLINK || 'C:\\Program Files\\nodejs';
  const nvmHome = process.env.NVM_HOME || path.join(appData, 'nvm');

  const nodeCandidates = [
    ...pathDirs,
    nvmSymlink,
    path.join(progFiles, 'nodejs'),
    path.join(progFiles86, 'nodejs'),
    path.join(localApp, 'Programs', 'nodejs'),
    path.join(localApp, 'Volta', 'bin'),
    path.join(localApp, 'fnm_multishells'),
    nvmHome,
  ];
  const nodeDir = findFirstExistingDir(nodeCandidates, 'node.exe');

  const npmCandidates = [
    nodeDir,
    ...pathDirs,
    path.join(appData, 'npm'),
    path.join(progFiles, 'nodejs'),
  ];
  const npmDir = findFirstExistingDir(npmCandidates, 'npm.cmd') || findFirstExistingDir(npmCandidates, 'npm');

  const pnpmCandidates = [
    ...pathDirs,
    path.join(localApp, 'pnpm'),
    path.join(appData, 'npm'),
    nodeDir,
  ];
  const pnpmDir = findFirstExistingDir(pnpmCandidates, 'pnpm.cmd') || findFirstExistingDir(pnpmCandidates, 'pnpm');

  const gitCandidates = [
    ...pathDirs,
    path.join(progFiles, 'Git', 'cmd'),
    path.join(progFiles, 'Git', 'bin'),
    path.join(progFiles86, 'Git', 'cmd'),
    path.join(localApp, 'Programs', 'Git', 'cmd'),
    path.join(userProfile, 'scoop', 'shims'),
    path.join(userProfile, '.qoder', 'bin', 'git', 'cmd'),
    path.join(userProfile, '.qoder', 'bin', 'git', 'bin'),
    'C:\\PortableGit\\cmd',
    'C:\\ProgramData\\chocolatey\\bin',
  ];
  const gitDir = findFirstExistingDir(gitCandidates, 'git.exe');

  const ps7 = path.join(progFiles, 'PowerShell', '7', 'pwsh.exe');
  const winPs = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  const powershellExe = fs.existsSync(ps7) ? ps7 : fs.existsSync(winPs) ? winPs : 'powershell.exe';

  cachedToolPaths = {
    nodeDir,
    npmDir,
    pnpmDir,
    gitDir,
    powershellExe,
  };
  return cachedToolPaths;
}

export function resolveWindowsToolEnv(base?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const discovered = discoverWindowsToolPaths();
  const env: NodeJS.ProcessEnv = {
    ...(base ?? process.env),
    FORCE_COLOR: '0',
    NO_COLOR: '1',
  };

  const extraDirs = [
    discovered.nodeDir,
    discovered.npmDir,
    discovered.pnpmDir,
    discovered.gitDir,
  ].filter((d): d is string => Boolean(d));

  const existing = (env.PATH || env.Path || '')
    .split(path.delimiter)
    .map((s) => s.trim())
    .filter(Boolean);

  const merged: string[] = [];
  for (const dir of [...extraDirs, ...existing]) {
    if (!merged.some((m) => m.toLowerCase() === dir.toLowerCase())) {
      merged.push(dir);
    }
  }
  const joined = merged.join(path.delimiter);
  env.PATH = joined;
  env.Path = joined;
  return env;
}

const HARD_BLOCKED_RE =
  /\b(?:format\s+[a-z]:|diskpart|bcdedit|reg\s+(?:delete|add)|schtasks|shutdown\s+\/[sr]|powershell\s+-enc(?:odedcommand)?|del\s+\/f\s+\/s\s+\/q\s+[a-z]:\\|rm\s+-rf\s+\/)\b/i;

const SECRET_PATH_REF_RE =
  /(?:\.env(?:\.[a-z0-9_-]+)?|kima_local\.db|kima_secrets|\\appdata\\roaming\\kima|id_rsa|id_ed25519)/i;

const CAUTION_RE =
  /\b(?:rm\s+-r|rm\s+-f|del\s+\/[sq]|rmdir\s+\/s|remove-item\b.*-recurse|taskkill|stop-process|curl\b|wget\b|invoke-webrequest|iwr\b|git\s+push|git\s+reset\s+--hard|git\s+clean\s+-fd|reg\s+|chmod|chown)\b/i;

const SAFE_DEV_CMD_RE =
  /^(?:(?:npm|pnpm|yarn)\s+(?:install|i|ci|run\s+(?:build|dev|test|lint|typecheck|preview)|test|exec|-v|--version)|npx\s+(?:tsc|vite|eslint|prettier|vitest)|node\s+(?:-v|--version|-e\s)|git\s+(?:status|diff|log|branch|rev-parse|show)|dir\b|ls\b|where\b|echo\b|type\b|powershell\s+-(?:NoProfile|Command)\s+"?(?:Get-ChildItem|Get-Process|Get-Date|Test-Path))/i;

export function classifyCommandRisk(
  rawCommand: string,
  activeFolder: string | null
): CommandRiskAssessment {
  const cmd = String(rawCommand || '').trim();
  if (!cmd) {
    return { risk: 'blocked', reason: 'Empty command is not allowed.' };
  }
  if (HARD_BLOCKED_RE.test(cmd)) {
    return {
      risk: 'blocked',
      reason: 'Destructive OS/registry/encoded command blocked for safety.',
    };
  }
  if (SECRET_PATH_REF_RE.test(cmd)) {
    return {
      risk: 'caution',
      reason: 'Command references sensitive environment or database paths.',
    };
  }

  // Flag explicit parent-traversal or external Windows drive/system paths
  if (/\.\.[/\\]\.\.[/\\]/.test(cmd) || /[c-z]:\\(?:windows|program files|users\\[^\\]+\\appdata)/i.test(cmd)) {
    const insideWorkspace =
      activeFolder &&
      cmd.toLowerCase().includes(path.resolve(activeFolder).toLowerCase());
    if (!insideWorkspace) {
      return {
        risk: 'caution',
        reason: 'Command targets paths outside the active workspace.',
      };
    }
  }

  if (CAUTION_RE.test(cmd)) {
    return {
      risk: 'caution',
      reason: 'Potentially mutating, network, or process-killing command.',
    };
  }

  // Split benign chained dev commands such as "npm install && npm run build"
  const parts = cmd.split(/&&|;/).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 0 && parts.every((part) => SAFE_DEV_CMD_RE.test(part))) {
    return {
      risk: 'safe',
      reason: 'Standard read-only or project build/install command inside workspace.',
    };
  }

  return {
    risk: 'caution',
    reason: 'General shell command outside safe allowlist requires approval unless Turbo is active.',
  };
}

export function truncateTerminalContextOutput(raw: string, maxTailLines = 40): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const lines = clean.split(/\r?\n/);
  if (lines.length <= maxTailLines + 8 && clean.length <= 3600) {
    return clean;
  }
  const errorLines = lines
    .filter((l) => /error\b|failed|exception|missing|cannot find|syntaxerror|typeerror/i.test(l))
    .slice(-15);
  const tail = lines.slice(-maxTailLines);
  const omittedCount = Math.max(0, lines.length - tail.length);
  const header = `[Output trimmed to last ${tail.length} of ${lines.length} lines (${omittedCount} earlier lines remain in Terminal tab)]`;
  const errSummary =
    errorLines.length > 0
      ? `[Detected error lines]\n${errorLines.join('\n')}\n\n`
      : '';
  return `${header}\n${errSummary}${tail.join('\n')}`.slice(0, 5200);
}
