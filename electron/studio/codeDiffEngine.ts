import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface DiffComputeResult {
  unifiedDiff: string;
  additions: number;
  deletions: number;
}

export function buildUnifiedDiff(
  filePath: string,
  originalContent: string,
  modifiedContent: string
): DiffComputeResult {
  const oldLines = originalContent.split(/\r?\n/);
  const newLines = modifiedContent.split(/\r?\n/);
  const m = oldLines.length;
  const n = newLines.length;

  // Guard LCS memory for very large files (>2000 lines) with prefix/suffix trim
  let prefix = 0;
  while (prefix < m && prefix < n && oldLines[prefix] === newLines[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < m - prefix &&
    suffix < n - prefix &&
    oldLines[m - 1 - suffix] === newLines[n - 1 - suffix]
  ) {
    suffix++;
  }

  const aMid = oldLines.slice(prefix, m - suffix);
  const bMid = newLines.slice(prefix, n - suffix);
  const ops: Array<{ op: ' ' | '-' | '+'; text: string }> = [];

  for (let i = 0; i < Math.min(3, prefix); i++) {
    const idx = prefix - Math.min(3, prefix) + i;
    ops.push({ op: ' ', text: oldLines[idx] });
  }

  if (aMid.length * bMid.length <= 250_000) {
    const am = aMid.length;
    const bn = bMid.length;
    const dp: number[][] = Array.from({ length: am + 1 }, () =>
      new Array<number>(bn + 1).fill(0)
    );
    for (let i = am - 1; i >= 0; i--) {
      for (let j = bn - 1; j >= 0; j--) {
        dp[i][j] =
          aMid[i] === bMid[j]
            ? dp[i + 1][j + 1] + 1
            : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < am && j < bn) {
      if (aMid[i] === bMid[j]) {
        ops.push({ op: ' ', text: aMid[i] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ op: '-', text: aMid[i] });
        i++;
      } else {
        ops.push({ op: '+', text: bMid[j] });
        j++;
      }
    }
    while (i < am) ops.push({ op: '-', text: aMid[i++] });
    while (j < bn) ops.push({ op: '+', text: bMid[j++] });
  } else {
    for (const line of aMid) ops.push({ op: '-', text: line });
    for (const line of bMid) ops.push({ op: '+', text: line });
  }

  for (let i = 0; i < Math.min(3, suffix); i++) {
    ops.push({ op: ' ', text: oldLines[m - suffix + i] });
  }

  let additions = 0;
  let deletions = 0;
  const headerStart = Math.max(1, prefix - 2);
  const bodyLines = [
    `--- ${path.basename(filePath)}`,
    `+++ ${path.basename(filePath)}`,
    `@@ -${headerStart},${aMid.length + Math.min(6, prefix + suffix)} +${headerStart},${bMid.length + Math.min(6, prefix + suffix)} @@`,
  ];

  for (const item of ops) {
    if (item.op === '+') additions++;
    if (item.op === '-') deletions++;
    bodyLines.push(`${item.op}${item.text}`);
  }

  return {
    unifiedDiff: bodyLines.join('\n'),
    additions,
    deletions,
  };
}

function getBackupDir(userDataDir: string): string {
  const dir = path.join(userDataDir, 'diff_backups');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function applyDiffToFileAtomic(params: {
  userDataDir: string;
  filePath: string;
  modifiedContent: string;
  allowedRoots?: string[];
}): { ok: boolean; backupId?: string; unifiedDiff?: string; error?: string } {
  const resolved = path.resolve(params.filePath);

  if (params.allowedRoots && params.allowedRoots.length > 0) {
    const inside = params.allowedRoots.some((root) => {
      const r = path.resolve(root);
      return resolved.toLowerCase().startsWith(r.toLowerCase());
    });
    if (!inside) {
      return {
        ok: false,
        error: 'Target file is outside any linked KIMA project workspace.',
      };
    }
  }

  const backupId = `bak-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const backupPath = path.join(getBackupDir(params.userDataDir), `${backupId}.bak`);
  const exists = fs.existsSync(resolved);
  const originalContent = exists ? fs.readFileSync(resolved, 'utf-8') : '';

  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  if (exists) {
    fs.copyFileSync(resolved, backupPath);
  } else {
    fs.writeFileSync(backupPath, '', 'utf-8');
  }

  const eol = originalContent.includes('\r\n') ? '\r\n' : '\n';
  const normalizedModified = params.modifiedContent.replace(/\r?\n/g, eol);

  const tmpPath = path.join(
    path.dirname(resolved),
    `.${path.basename(resolved)}.${crypto.randomBytes(4).toString('hex')}.tmp`
  );

  try {
    fs.writeFileSync(tmpPath, normalizedModified, 'utf-8');
    fs.renameSync(tmpPath, resolved);
    const diff = buildUnifiedDiff(resolved, originalContent, normalizedModified);
    return { ok: true, backupId, unifiedDiff: diff.unifiedDiff };
  } catch (err) {
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup
      }
    }
    if (exists && fs.existsSync(backupPath)) {
      fs.copyFileSync(backupPath, resolved);
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to apply diff.',
    };
  }
}

export function undoDiffFromBackup(params: {
  userDataDir: string;
  filePath: string;
  backupId: string;
}): { ok: boolean; restoredContent?: string; error?: string } {
  const safeId = path.basename(params.backupId).replace(/[^a-zA-Z0-9_-]/g, '');
  const backupPath = path.join(getBackupDir(params.userDataDir), `${safeId}.bak`);
  if (!fs.existsSync(backupPath)) {
    return { ok: false, error: 'Backup snapshot not found for undo.' };
  }
  try {
    const resolved = path.resolve(params.filePath);
    const restoredContent = fs.readFileSync(backupPath, 'utf-8');
    const tmpPath = path.join(
      path.dirname(resolved),
      `.${path.basename(resolved)}.undo.${crypto.randomBytes(3).toString('hex')}.tmp`
    );
    fs.writeFileSync(tmpPath, restoredContent, 'utf-8');
    fs.renameSync(tmpPath, resolved);
    return { ok: true, restoredContent };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Undo failed.',
    };
  }
}
