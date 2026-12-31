import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  createWorkspaceCheckpoint,
  rewindWorkspaceCheckpoint,
} from '../code/checkpointAndAudit';
import {
  createGitWorktree,
  inspectGitWorkspaceStatus,
  resolveGitExecutable,
} from '../code/workspaceCodeService';
import { resolveWindowsToolEnv } from '../runtime/shellEnvResolver';
import type { LocalSqliteStorage, StoredCheckpointItem } from '../storage';
import { buildUnifiedDiff } from '../studio/codeDiffEngine';

const execFileAsync = promisify(execFile);

export interface RewindDiffFileItem {
  relativePath: string;
  action: 'restore' | 'delete_added' | 'unchanged';
  additions: number;
  deletions: number;
  unifiedDiff: string;
}

export interface RewindPreviewPayload {
  checkpointId: string;
  label: string;
  folderPath: string;
  createdAt: number;
  files: RewindDiffFileItem[];
}

export interface WorktreeArenaSession {
  id: string;
  repoRoot: string;
  baseBranch: string;
  laneA: { branch: string; path: string; label: string };
  laneB: { branch: string; path: string; label: string };
  createdAt: number;
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'dist-electron', '.next']);
const TRACKABLE_EXTS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.json',
  '.html',
  '.css',
  '.md',
  '.cs',
  '.sql',
]);

export function captureMessageTurnCheckpoint(params: {
  storage: LocalSqliteStorage | null;
  folderPath: string | null;
  label: string;
}): StoredCheckpointItem | null {
  const { storage, folderPath, label } = params;
  if (!storage || !folderPath || !fs.existsSync(folderPath)) return null;
  return createWorkspaceCheckpoint(storage, folderPath, label);
}

export function previewCheckpointRewindDiff(
  storage: LocalSqliteStorage | null,
  checkpointId: string
): RewindPreviewPayload | null {
  if (!storage) return null;
  const cp = storage.getWorkspaceCheckpoint(checkpointId);
  if (!cp) return null;

  let snapshotMap: Record<string, string> = {};
  try {
    snapshotMap = JSON.parse(cp.snapshotJson) as Record<string, string>;
  } catch (err) {
    console.debug('[checkpointService] invalid snapshotJson:', err);
    return null;
  }

  const root = path.resolve(cp.folderPath);
  const items: RewindDiffFileItem[] = [];
  const seen = new Set<string>();

  for (const [rel, savedContent] of Object.entries(snapshotMap)) {
    seen.add(rel.replace(/\\/g, '/'));
    const full = path.resolve(root, rel);
    const currentContent = fs.existsSync(full) ? fs.readFileSync(full, 'utf-8') : '';
    if (currentContent === savedContent) continue;
    const diff = buildUnifiedDiff(rel, currentContent, savedContent);
    items.push({
      relativePath: rel,
      action: 'restore',
      additions: diff.additions,
      deletions: diff.deletions,
      unifiedDiff: diff.unifiedDiff,
    });
  }

  // Detect files added after checkpoint snapshot so rewind preview stays transparent
  const scanAdded = (dir: string, relBase: string) => {
    if (!fs.existsSync(dir) || items.length >= 60) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      console.debug('[checkpointService] skipped dir during diff scan:', dir, err);
      return;
    }
    for (const e of entries) {
      if (items.length >= 60) break;
      if (SKIP_DIRS.has(e.name) || e.name.startsWith('.env')) continue;
      const full = path.join(dir, e.name);
      const rel = (relBase ? `${relBase}/${e.name}` : e.name).replace(/\\/g, '/');
      if (e.isDirectory()) {
        scanAdded(full, rel);
      } else if (TRACKABLE_EXTS.has(path.extname(e.name).toLowerCase()) && !seen.has(rel)) {
        const cur = fs.readFileSync(full, 'utf-8');
        const diff = buildUnifiedDiff(rel, cur, '');
        items.push({
          relativePath: rel,
          action: 'delete_added',
          additions: diff.additions,
          deletions: diff.deletions,
          unifiedDiff: diff.unifiedDiff,
        });
      }
    }
  };
  scanAdded(root, '');

  return {
    checkpointId: cp.id,
    label: cp.label,
    folderPath: cp.folderPath,
    createdAt: cp.createdAt,
    files: items,
  };
}

export function applyTimeTravelRewind(params: {
  storage: LocalSqliteStorage | null;
  checkpointId: string;
  removeAddedFiles?: boolean;
}): { ok: boolean; filesRestored: number; filesRemoved: number; message: string } {
  const { storage, checkpointId, removeAddedFiles = true } = params;
  if (!storage) {
    return { ok: false, filesRestored: 0, filesRemoved: 0, message: 'Storage unavailable.' };
  }
  const preview = previewCheckpointRewindDiff(storage, checkpointId);
  const res = rewindWorkspaceCheckpoint(storage, checkpointId);
  let removed = 0;

  if (res.ok && removeAddedFiles && preview) {
    const root = path.resolve(preview.folderPath);
    for (const f of preview.files) {
      if (f.action !== 'delete_added') continue;
      const abs = path.resolve(root, f.relativePath);
      if (abs.startsWith(root + path.sep) && fs.existsSync(abs)) {
        try {
          fs.rmSync(abs, { force: true });
          removed += 1;
        } catch (err) {
          console.debug('[checkpointService] failed removing added file:', abs, err);
        }
      }
    }
  }

  return {
    ok: res.ok,
    filesRestored: res.filesRestored,
    filesRemoved: removed,
    message:
      removed > 0
        ? `${res.message} Removed ${removed} newly added file(s).`
        : res.message,
  };
}

function copyWorkspaceForArena(srcDir: string, destDir: string): void {
  fs.mkdirSync(destDir, { recursive: true });
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(srcDir, { withFileTypes: true });
  } catch (err) {
    console.debug('[checkpointService] arena copy skipped unreadable dir:', srcDir, err);
    return;
  }
  for (const e of entries) {
    if (e.name === '.git' || e.name === 'dist' || e.name === 'dist-electron' || e.name === '.env') {
      continue;
    }
    const src = path.join(srcDir, e.name);
    const dst = path.join(destDir, e.name);
    if (e.name === 'node_modules' && e.isDirectory()) {
      try {
        fs.symlinkSync(src, dst, 'junction');
      } catch (err) {
        console.debug('[checkpointService] junction fallback skip:', err);
      }
      continue;
    }
    if (e.isDirectory()) {
      copyWorkspaceForArena(src, dst);
    } else if (e.isFile()) {
      fs.copyFileSync(src, dst);
    }
  }
}

export async function createWorktreeArena(params: {
  repoRoot: string;
  taskSlug?: string;
}): Promise<{ ok: boolean; arena?: WorktreeArenaSession; error?: string }> {
  const absRoot = path.resolve(params.repoRoot);
  if (!fs.existsSync(absRoot) || !fs.statSync(absRoot).isDirectory()) {
    return { ok: false, error: 'Workspace folder does not exist.' };
  }
  const status = await inspectGitWorkspaceStatus(absRoot);
  const stamp = Date.now().toString(36).slice(-4);
  const slug = (params.taskSlug || 'solution')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .slice(0, 18);
  const branchA = `arena-a-${slug}-${stamp}`;
  const branchB = `arena-b-${slug}-${stamp}`;

  if (status.isRepo) {
    const [wtA, wtB] = await Promise.all([
      createGitWorktree(absRoot, branchA),
      createGitWorktree(absRoot, branchB),
    ]);
    if (wtA.ok && wtA.worktreePath && wtB.ok && wtB.worktreePath) {
      return {
        ok: true,
        arena: {
          id: `arena-${stamp}`,
          repoRoot: absRoot,
          baseBranch: status.branch || 'main',
          laneA: { branch: branchA, path: wtA.worktreePath, label: 'Approach A' },
          laneB: { branch: branchB, path: wtB.worktreePath, label: 'Approach B' },
          createdAt: Date.now(),
        },
      };
    }
  }

  // Fallback isolated directory clones when Git is unavailable or workspace is uninitialized
  const laneAPath = path.join(path.dirname(absRoot), `${path.basename(absRoot)}-${branchA}`);
  const laneBPath = path.join(path.dirname(absRoot), `${path.basename(absRoot)}-${branchB}`);
  copyWorkspaceForArena(absRoot, laneAPath);
  copyWorkspaceForArena(absRoot, laneBPath);

  return {
    ok: true,
    arena: {
      id: `arena-${stamp}`,
      repoRoot: absRoot,
      baseBranch: 'local-workspace',
      laneA: { branch: branchA, path: laneAPath, label: 'Approach A' },
      laneB: { branch: branchB, path: laneBPath, label: 'Approach B' },
      createdAt: Date.now(),
    },
  };
}

export async function mergeWorktreeArenaWinner(params: {
  repoRoot: string;
  winnerBranch: string;
  winnerPath: string;
  loserBranch?: string;
  loserPath?: string;
}): Promise<{ ok: boolean; output: string }> {
  const absRoot = path.resolve(params.repoRoot);
  const status = await inspectGitWorkspaceStatus(absRoot);

  if (status.isRepo) {
    const gitBin = resolveGitExecutable();
    const env = resolveWindowsToolEnv();
    try {
      await execFileAsync(gitBin, ['add', '-A'], { cwd: params.winnerPath, env, timeout: 8000, windowsHide: true });
      try {
        await execFileAsync(
          gitBin,
          ['commit', '-m', `Merge Worktree Arena winner (${params.winnerBranch})`],
          { cwd: params.winnerPath, env, timeout: 8000, windowsHide: true }
        );
      } catch (err) {
        console.debug('[checkpointService] winner already clean or committed:', err);
      }
      const res = await execFileAsync(
        gitBin,
        ['merge', '--no-ff', params.winnerBranch, '-m', `Merge ${params.winnerBranch}`],
        { cwd: absRoot, env, timeout: 12000, windowsHide: true }
      );
      if (params.loserPath) {
        try {
          await execFileAsync(gitBin, ['worktree', 'remove', '--force', params.loserPath], {
            cwd: absRoot,
            env,
            timeout: 8000,
            windowsHide: true,
          });
        } catch (err) {
          console.debug('[checkpointService] loser worktree cleanup warning:', err);
        }
      }
      return {
        ok: true,
        output: String(res.stdout || `Merged ${params.winnerBranch} cleanly.`),
      };
    } catch (err) {
      return {
        ok: false,
        output: err instanceof Error ? err.message : 'Failed merging Worktree Arena winner.',
      };
    }
  }

  // Fallback sync for local-workspace directory arena
  const syncFiles = (srcDir: string, dstDir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(srcDir, { withFileTypes: true });
    } catch (err) {
      console.debug('[checkpointService] merge sync skipped dir:', srcDir, err);
      return;
    }
    for (const e of entries) {
      if (e.name === 'node_modules' || e.name === '.git' || e.name === '.env') continue;
      const s = path.join(srcDir, e.name);
      const d = path.join(dstDir, e.name);
      if (e.isDirectory()) {
        fs.mkdirSync(d, { recursive: true });
        syncFiles(s, d);
      } else if (e.isFile()) {
        fs.copyFileSync(s, d);
      }
    }
  };
  syncFiles(params.winnerPath, absRoot);
  for (const dirToClean of [params.winnerPath, params.loserPath]) {
    if (dirToClean && fs.existsSync(dirToClean)) {
      fs.rmSync(dirToClean, { recursive: true, force: true });
    }
  }
  return {
    ok: true,
    output: `Merged winning lane "${params.winnerBranch}" into workspace cleanly.`,
  };
}
