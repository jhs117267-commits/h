import fs from 'node:fs';
import path from 'node:path';
import type { LocalSqliteStorage, StoredCheckpointItem } from '../storage';

export interface SecurityAuditFinding {
  id: string;
  severity: 'high' | 'medium' | 'low';
  file: string;
  line: number;
  title: string;
  recommendation: string;
}

export interface SecurityAuditReport {
  folderPath: string;
  filesScanned: number;
  findings: SecurityAuditFinding[];
  scannedAt: number;
}

export interface WorkspaceTreeNode {
  name: string;
  relativePath: string;
  isDir: boolean;
  children?: WorkspaceTreeNode[];
}

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-electron',
  'build',
  '.next',
  '.turbo',
  'coverage',
]);

const CODE_EXTS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.html',
  '.css',
  '.cs',
  '.lua',
  '.luau',
]);

export function readWorkspaceTree(
  folderPath: string,
  maxDepth = 2
): WorkspaceTreeNode[] {
  const abs = path.resolve(folderPath);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return [];

  const walk = (dir: string, relBase: string, depth: number): WorkspaceTreeNode[] => {
    if (depth > maxDepth) return [];
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return [];
    }

    const sorted = entries
      .filter((e) => !SKIP_DIRS.has(e.name) && !e.name.startsWith('.git'))
      .sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 60);

    return sorted.map((e) => {
      const rel = relBase ? `${relBase}/${e.name}` : e.name;
      if (e.isDirectory()) {
        return {
          name: e.name,
          relativePath: rel,
          isDir: true,
          children: depth < maxDepth ? walk(path.join(dir, e.name), rel, depth + 1) : [],
        };
      }
      return {
        name: e.name,
        relativePath: rel,
        isDir: false,
      };
    });
  };

  return walk(abs, '', 0);
}

export function readKimaRulesFile(folderPath: string): string {
  const abs = path.resolve(folderPath);
  const parts: string[] = [];
  let totalChars = 0;
  const maxTotalChars = 8000;

  const appendFile = (label: string, filePath: string, maxSlice: number) => {
    if (totalChars >= maxTotalChars || !fs.existsSync(filePath)) return;
    try {
      const text = fs.readFileSync(filePath, 'utf-8').trim();
      if (!text) return;
      const chunk = text.slice(0, Math.min(maxSlice, maxTotalChars - totalChars));
      totalChars += chunk.length;
      parts.push(`[${label}]\n${chunk}`);
    } catch (err) {
      console.debug('[checkpointAndAudit] skipped rule file:', filePath, err);
    }
  };

  appendFile('AGENTS.md', path.join(abs, 'AGENTS.md'), 3500);
  appendFile('.kimarules', path.join(abs, '.kimarules'), 2500);

  const kimaRulesDir = path.join(abs, '.kima', 'rules');
  if (fs.existsSync(kimaRulesDir)) {
    try {
      const files = fs
        .readdirSync(kimaRulesDir)
        .filter((f) => /\.(?:md|txt)$/i.test(f))
        .sort()
        .slice(0, 6);
      for (const f of files) {
        appendFile(`.kima/rules/${f}`, path.join(kimaRulesDir, f), 1500);
      }
    } catch (err) {
      console.debug('[checkpointAndAudit] skipped .kima/rules:', err);
    }
  }

  return parts.join('\n\n');
}

export function createWorkspaceCheckpoint(
  storage: LocalSqliteStorage,
  folderPath: string,
  label?: string
): StoredCheckpointItem {
  const abs = path.resolve(folderPath);
  const snapshots: Record<string, string> = {};

  const collect = (dir: string, relBase: string) => {
    if (Object.keys(snapshots).length >= 120) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (Object.keys(snapshots).length >= 120) break;
      if (SKIP_DIRS.has(entry.name) || entry.name === '.env') continue;
      const full = path.join(dir, entry.name);
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        collect(full, rel);
      } else if (CODE_EXTS.has(path.extname(entry.name).toLowerCase())) {
        try {
          const stat = fs.statSync(full);
          if (stat.size <= 180_000) {
            snapshots[rel] = fs.readFileSync(full, 'utf-8');
          }
        } catch {
          // ignore unreadable file
        }
      }
    }
  };

  if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
    collect(abs, '');
  }

  return storage.saveWorkspaceCheckpoint({
    folderPath: abs,
    label: label?.trim() || `Checkpoint (${new Date().toLocaleTimeString()})`,
    snapshotJson: JSON.stringify(snapshots),
    filesCount: Object.keys(snapshots).length,
  });
}

export function rewindWorkspaceCheckpoint(
  storage: LocalSqliteStorage,
  checkpointId: string
): { ok: boolean; filesRestored: number; message: string } {
  const cp = storage.getWorkspaceCheckpoint(checkpointId);
  if (!cp) {
    return { ok: false, filesRestored: 0, message: 'Checkpoint not found.' };
  }
  let map: Record<string, string> = {};
  try {
    map = JSON.parse(cp.snapshotJson) as Record<string, string>;
  } catch {
    return { ok: false, filesRestored: 0, message: 'Checkpoint snapshot corrupted.' };
  }

  let restored = 0;
  for (const [rel, content] of Object.entries(map)) {
    const dest = path.resolve(cp.folderPath, rel);
    if (!dest.startsWith(path.resolve(cp.folderPath))) continue;
    try {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, content, 'utf-8');
      restored += 1;
    } catch {
      // skip locked file
    }
  }
  return {
    ok: true,
    filesRestored: restored,
    message: `Rewound ${restored} file(s) to "${cp.label}".`,
  };
}

export function runCodeSecurityAudit(folderPath: string): SecurityAuditReport {
  const abs = path.resolve(folderPath);
  const findings: SecurityAuditFinding[] = [];
  let filesScanned = 0;

  const rules: Array<{
    severity: 'high' | 'medium' | 'low';
    regex: RegExp;
    title: string;
    recommendation: string;
  }> = [
    {
      severity: 'high',
      regex: /(?:GOCSPX-[A-Za-z0-9_-]{8,}|AIzaSy[A-Za-z0-9_-]{12,}|sk-[A-Za-z0-9]{16,})/,
      title: 'Hardcoded API key or OAuth secret detected',
      recommendation: 'Move secret values into .env and load them strictly in Main process.',
    },
    {
      severity: 'high',
      regex: /\b(?:eval|new\s+Function)\s*\(/,
      title: 'Dynamic code execution (eval / new Function)',
      recommendation: 'Replace dynamic evaluation with structured JSON parsing or explicit dispatch.',
    },
    {
      severity: 'medium',
      regex: /dangerouslySetInnerHTML|\.innerHTML\s*=/,
      title: 'Unescaped HTML injection sink',
      recommendation: 'Sanitize HTML or render structured JSX components directly.',
    },
    {
      severity: 'medium',
      regex: /child_process.*shell:\s*true|execSync\s*\(\s*`[^`]*\$\{/,
      title: 'Shell command string interpolation risk',
      recommendation: 'Prefer execFile/spawn argument arrays without shell interpolation.',
    },
    {
      severity: 'low',
      regex: /\bTODO\b|\bFIXME\b/,
      title: 'Unresolved TODO / FIXME marker',
      recommendation: 'Verify incomplete implementation before merging or releasing.',
    },
  ];

  const scanDir = (dir: string, relBase: string) => {
    if (filesScanned >= 160) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (filesScanned >= 160) break;
      if (SKIP_DIRS.has(e.name) || e.name === '.env') continue;
      const full = path.join(dir, e.name);
      const rel = relBase ? `${relBase}/${e.name}` : e.name;
      if (e.isDirectory()) {
        scanDir(full, rel);
      } else if (CODE_EXTS.has(path.extname(e.name).toLowerCase())) {
        try {
          const text = fs.readFileSync(full, 'utf-8');
          if (text.length > 200_000) continue;
          filesScanned += 1;
          const lines = text.split(/\r?\n/);
          lines.forEach((lineText, idx) => {
            for (const rule of rules) {
              if (rule.regex.test(lineText) && findings.length < 40) {
                findings.push({
                  id: `sec-${findings.length + 1}`,
                  severity: rule.severity,
                  file: rel,
                  line: idx + 1,
                  title: rule.title,
                  recommendation: rule.recommendation,
                });
              }
            }
          });
        } catch {
          // ignore
        }
      }
    }
  };

  if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
    scanDir(abs, '');
  }

  return {
    folderPath: abs,
    filesScanned,
    findings,
    scannedAt: Date.now(),
  };
}
