import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { LocalSqliteStorage } from '../storage';

export interface CodebaseSymbolRecord {
  id: string;
  workspaceRoot: string;
  relativePath: string;
  extension: string;
  components: string[];
  functions: string[];
  typesAndInterfaces: string[];
  routesOrHandlers: string[];
  summary: string;
  updatedAt: number;
}

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-electron',
  'build',
  '.next',
  '.vite',
  '.turbo',
  'coverage',
]);

const TARGET_EXTS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.cs',
  '.css',
  '.html',
  '.json',
]);

const MAX_FILE_BYTES = 200 * 1024;
const MAX_SCAN_FILES = 320;

export function extractSemanticSymbols(
  relativePath: string,
  ext: string,
  source: string
): Omit<CodebaseSymbolRecord, 'id' | 'workspaceRoot' | 'updatedAt'> {
  const components = new Set<string>();
  const functions = new Set<string>();
  const typesAndInterfaces = new Set<string>();
  const routesOrHandlers = new Set<string>();

  const lines = source.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//') || line.startsWith('*')) continue;

    // React components (PascalCase exported or arrow components)
    const reactMatch =
      line.match(
        /^(?:export\s+(?:default\s+)?)?(?:const|function)\s+([A-Z][A-Za-z0-9_]*)\s*(?::\s*React\.FC|[:=(])/
      ) ?? line.match(/^(?:export\s+)?class\s+([A-Z][A-Za-z0-9_]*)/);
    if (reactMatch?.[1]) {
      components.add(reactMatch[1]);
    }

    // Exported or module-level functions
    const fnMatch = line.match(
      /^(?:export\s+(?:async\s+)?)?(?:function\s+([a-z_$][A-Za-z0-9_$]*)|const\s+([a-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s+)?\([^)]*\)\s*=>)/
    );
    const fnName = fnMatch?.[1] || fnMatch?.[2];
    if (fnName) {
      functions.add(fnName);
    }

    // Interfaces, types, enums
    const typeMatch = line.match(
      /^(?:export\s+)?(?:interface|type|enum)\s+([A-Za-z0-9_]+)/
    );
    if (typeMatch?.[1]) {
      typesAndInterfaces.add(typeMatch[1]);
    }

    // IPC handlers / HTTP routes
    const routeMatch =
      line.match(/ipcMain\.(?:handle|on)\(\s*['"`]([^'"`]+)['"`]/) ??
      line.match(/\.(?:get|post|put|delete|patch)\(\s*['"`](\/[^'"`]+)['"`]/);
    if (routeMatch?.[1]) {
      routesOrHandlers.add(routeMatch[1]);
    }
  }

  const compArr = Array.from(components).slice(0, 14);
  const fnArr = Array.from(functions).slice(0, 18);
  const typeArr = Array.from(typesAndInterfaces).slice(0, 16);
  const routeArr = Array.from(routesOrHandlers).slice(0, 16);

  const parts: string[] = [];
  if (compArr.length > 0) parts.push(`components: ${compArr.join(', ')}`);
  if (fnArr.length > 0) parts.push(`fns: ${fnArr.join(', ')}`);
  if (typeArr.length > 0) parts.push(`types: ${typeArr.join(', ')}`);
  if (routeArr.length > 0) parts.push(`routes: ${routeArr.join(', ')}`);

  return {
    relativePath,
    extension: ext,
    components: compArr,
    functions: fnArr,
    typesAndInterfaces: typeArr,
    routesOrHandlers: routeArr,
    summary:
      parts.length > 0
        ? `${relativePath} -> ${parts.join(' | ')}`
        : `${relativePath} (${lines.length} lines)`,
  };
}

function makeSymbolId(workspaceRoot: string, relPath: string): string {
  const hash = crypto
    .createHash('sha1')
    .update(`${workspaceRoot}\n${relPath}`)
    .digest('hex')
    .slice(0, 20);
  return `sym-${hash}`;
}

export function indexCodebaseSemantics(
  storage: LocalSqliteStorage,
  folderPath: string
): { indexedCount: number; folderStructure: string[] } {
  const absRoot = path.resolve(folderPath);
  if (!fs.existsSync(absRoot) || !fs.statSync(absRoot).isDirectory()) {
    return { indexedCount: 0, folderStructure: [] };
  }

  const records: CodebaseSymbolRecord[] = [];
  const folders = new Set<string>();

  const walk = (dir: string) => {
    if (records.length >= MAX_SCAN_FILES) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      console.debug('[codebaseIndexer] skipped unreadable dir:', dir, err);
      return;
    }

    for (const entry of entries) {
      if (records.length >= MAX_SCAN_FILES) break;
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) {
          const relDir = path.relative(absRoot, full).replace(/\\/g, '/');
          if (relDir) folders.add(relDir);
          walk(full);
        }
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!TARGET_EXTS.has(ext)) continue;

      try {
        const st = fs.statSync(full);
        if (st.size > MAX_FILE_BYTES) continue;
        const raw = fs.readFileSync(full, 'utf-8');
        const rel = path.relative(absRoot, full).replace(/\\/g, '/');
        const sem = extractSemanticSymbols(rel, ext, raw);
        records.push({
          id: makeSymbolId(absRoot, rel),
          workspaceRoot: absRoot,
          updatedAt: Date.now(),
          ...sem,
        });
      } catch (err) {
        console.debug('[codebaseIndexer] skipped file:', full, err);
      }
    }
  };

  walk(absRoot);
  storage.replaceCodebaseSymbols(absRoot, records);
  return {
    indexedCount: records.length,
    folderStructure: Array.from(folders).sort().slice(0, 30),
  };
}

export function updateCodebaseSymbolFile(
  storage: LocalSqliteStorage | null,
  folderPath: string | null,
  targetFilePath: string
): void {
  if (!storage || !folderPath) return;
  try {
    const absRoot = path.resolve(folderPath);
    const absFile = path.resolve(targetFilePath);
    if (!absFile.startsWith(absRoot) || !fs.existsSync(absFile)) return;
    const ext = path.extname(absFile).toLowerCase();
    if (!TARGET_EXTS.has(ext)) return;
    const st = fs.statSync(absFile);
    if (st.size > MAX_FILE_BYTES) return;
    const rel = path.relative(absRoot, absFile).replace(/\\/g, '/');
    const raw = fs.readFileSync(absFile, 'utf-8');
    const sem = extractSemanticSymbols(rel, ext, raw);
    storage.upsertCodebaseSymbol({
      id: makeSymbolId(absRoot, rel),
      workspaceRoot: absRoot,
      updatedAt: Date.now(),
      ...sem,
    });
  } catch (err) {
    console.debug('[codebaseIndexer] incremental update error:', err);
  }
}

export function buildCodebaseMapDigest(
  storage: LocalSqliteStorage | null,
  folderPath: string | null,
  queryHint?: string
): string {
  if (!storage || !folderPath || !fs.existsSync(folderPath)) return '';
  const absRoot = path.resolve(folderPath);
  let records = storage.queryCodebaseSymbols(absRoot, queryHint, 28);
  if (records.length === 0) {
    indexCodebaseSemantics(storage, absRoot);
    records = storage.queryCodebaseSymbols(absRoot, queryHint, 28);
  }
  if (records.length === 0) return '';

  const dirs = new Set<string>();
  for (const r of records) {
    const d = path.dirname(r.relativePath).replace(/\\/g, '/');
    if (d && d !== '.') dirs.add(d);
  }

  const lines = records.map((r) => `- ${r.summary}`);
  return [
    `[Semantic Codebase Map]`,
    `Workspace Root: ${absRoot}`,
    dirs.size > 0 ? `Key Directories: ${Array.from(dirs).sort().slice(0, 16).join(', ')}` : '',
    `Indexed Files & Symbols (${records.length} top matches):`,
    ...lines,
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 6000);
}
