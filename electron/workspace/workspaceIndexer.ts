import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { WorkspaceFileRecord, WorkspaceIndexSummary } from '../engine/types';
import type { LocalSqliteStorage } from '../storage';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-electron',
  'build',
  '.next',
  '.vite',
  'coverage',
  '.turbo',
]);

const INDEXABLE_EXTS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.css',
  '.html',
  '.cs',
  '.ps1',
  '.sql',
  '.bat',
  '.yaml',
  '.yml',
]);

const MAX_FILE_BYTES = 180 * 1024;
const MAX_INDEXED_FILES = 250;

function extractSymbolsAndSummary(
  relativePath: string,
  ext: string,
  content: string
): { summary: string; symbols: string; preview: string } {
  const lines = content.split(/\r?\n/);
  const symbolMatches: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const match =
      trimmed.match(
        /^(?:export\s+(?:async\s+)?(?:function|class|interface|type|const|enum)\s+|(?:public|private|internal)\s+(?:static\s+)?(?:class|interface|async\s+\w+|\w+)\s+)([A-Za-z0-9_]+)/
      ) ?? trimmed.match(/^#{1,3}\s+(.+)/);
    if (match?.[1]) {
      symbolMatches.push(match[1].trim());
    }
    if (symbolMatches.length >= 16) break;
  }

  const symbols = Array.from(new Set(symbolMatches)).join(', ');
  const preview = lines.slice(0, 65).join('\n').slice(0, 2600);
  const summary = symbols
    ? `${relativePath} (${ext || 'file'}) exports/defines: ${symbols}`
    : `${relativePath} (${lines.length} lines)`;

  return { summary, symbols, preview };
}

function detectProjectStack(rootDir: string, relativePaths: string[]): string[] {
  const stack = new Set<string>();
  const pkgPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const allDeps = {
        ...pkg.dependencies,
        ...pkg.devDependencies,
      };
      if (allDeps.electron) stack.add('Electron');
      if (allDeps.react) stack.add('React');
      if (allDeps.typescript) stack.add('TypeScript');
      if (allDeps.vite) stack.add('Vite');
      if (allDeps.tailwindcss) stack.add('Tailwind CSS');
    } catch {
      // ignore invalid package.json
    }
  }

  if (relativePaths.some((p) => p.endsWith('.cs'))) stack.add('C# Win32/UIA');
  if (relativePaths.some((p) => p.endsWith('.sql'))) stack.add('SQL');
  return Array.from(stack);
}

export function indexWorkspaceDirectory(
  storage: LocalSqliteStorage,
  rootDir: string
): WorkspaceIndexSummary {
  const absRoot = path.resolve(rootDir);
  const collected: WorkspaceFileRecord[] = [];
  const relativePaths: string[] = [];

  function walk(currentDir: string): void {
    if (collected.length >= MAX_INDEXED_FILES) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (collected.length >= MAX_INDEXED_FILES) break;
      if (entry.name.startsWith('.') && entry.name !== '.env') continue;

      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          walk(fullPath);
        }
        continue;
      }

      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!INDEXABLE_EXTS.has(ext)) continue;

      try {
        const stat = fs.statSync(fullPath);
        if (stat.size > MAX_FILE_BYTES) continue;
        const raw = fs.readFileSync(fullPath, 'utf-8');
        const rel = path.relative(absRoot, fullPath);
        relativePaths.push(rel);

        const { summary, symbols, preview } = extractSymbolsAndSummary(
          rel,
          ext,
          raw
        );
        const fileHash = crypto
          .createHash('sha1')
          .update(`${absRoot}\n${rel}`)
          .digest('hex')
          .slice(0, 24);

        collected.push({
          id: `ws-${fileHash}`,
          workspaceRoot: absRoot,
          relativePath: rel,
          extension: ext,
          summary,
          symbols,
          contentPreview: preview,
          sizeBytes: stat.size,
          updatedAt: Date.now(),
        });
      } catch {
        // skip unreadable files
      }
    }
  }

  walk(absRoot);
  storage.replaceWorkspaceFiles(absRoot, collected);

  const detectedStack = detectProjectStack(absRoot, relativePaths);
  const indexedAt = Date.now();

  storage.upsertMemory({
    category: 'project',
    factKey: 'indexed_workspace',
    factValue: absRoot,
  });
  if (detectedStack.length > 0) {
    storage.upsertMemory({
      category: 'project',
      factKey: 'project_stack',
      factValue: detectedStack.join(', '),
    });
  }

  return {
    workspaceRoot: absRoot,
    filesIndexed: collected.length,
    detectedStack,
    indexedAt,
  };
}

export function queryWorkspaceContext(
  storage: LocalSqliteStorage,
  query: string,
  limit = 5
): WorkspaceFileRecord[] {
  return storage.searchWorkspaceFiles(query, limit);
}
