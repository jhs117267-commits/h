import path from 'node:path';

const DANGEROUS_SHELL_CHARS = /(?:&&|\|\||[;|`]|[$][(])/;

export function redactSecrets(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(/\b(?:GOCSPX-[A-Za-z0-9_-]+|AIza[0-9A-Za-z_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]+|sk-[A-Za-z0-9_-]{16,}|sbp_[A-Za-z0-9]{16,})/g, '[REDACTED]')
    .replace(/((?:access_token|refresh_token|api_key|apikey|client_secret|authorization|password|token)=)[^\s&"']+/gi, '$1[REDACTED]');
}

const ALLOWED_BARE_EXECUTABLES = new Set([
  'node',
  'node.exe',
  'npx',
  'npx.cmd',
  'npm.cmd',
  'docker',
  'docker.exe',
  'uvx',
  'uvx.exe',
]);

export function validateStdioCommand(
  rawCommand: string,
  rawArgs: string[] = []
): { ok: true; command: string; args: string[] } | { ok: false; error: string } {
  const command = rawCommand.trim();
  if (!command) {
    return { ok: false, error: 'MCP executable command is required.' };
  }

  if (DANGEROUS_SHELL_CHARS.test(command)) {
    return {
      ok: false,
      error: 'Command contains disallowed shell control operators.',
    };
  }

  const base = path.basename(command).toLowerCase();
  const args = rawArgs.map((a) => String(a)).filter((a) => a.length > 0);

  for (const arg of args) {
    if (DANGEROUS_SHELL_CHARS.test(arg)) {
      return {
        ok: false,
        error: 'Command arguments contain disallowed shell control operators.',
      };
    }
  }

  // cmd.exe is permitted solely to launch Roblox Studio's official mcp.bat wrapper
  if (base === 'cmd.exe' || base === 'cmd') {
    const batArg = args[1] ?? '';
    if (
      args[0]?.toLowerCase() === '/c' &&
      batArg.toLowerCase().endsWith('\\roblox\\mcp.bat')
    ) {
      return { ok: true, command: 'cmd.exe', args };
    }
    return {
      ok: false,
      error:
        'Arbitrary cmd.exe shell invocation is blocked. Specify the MCP binary directly.',
    };
  }

  // Normalize Windows npx/uvx shims to avoid EINVAL without shell: true
  if (process.platform === 'win32') {
    if (base === 'npx') return { ok: true, command: 'npx.cmd', args };
    if (base === 'npm') return { ok: true, command: 'npm.cmd', args };
  }

  if (ALLOWED_BARE_EXECUTABLES.has(base)) {
    return { ok: true, command, args };
  }

  // Accept explicit absolute binary/script paths verified by user
  if (path.isAbsolute(command)) {
    const ext = path.extname(command).toLowerCase();
    if (ext === '.exe' || ext === '.js' || ext === '.mjs' || ext === '.cjs') {
      return { ok: true, command, args };
    }
  }

  return {
    ok: false,
    error: `Executable "${base}" is not an allowlisted MCP runtime (use node, npx.cmd, docker, uvx, or an absolute .exe/.js binary path).`,
  };
}

export function validateRemoteMcpUrl(
  rawUrl: string
): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Invalid MCP server URL format.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (host === '169.254.169.254' || host === 'metadata.google.internal') {
    return { ok: false, error: 'Blocked cloud metadata host for SSRF safety.' };
  }

  if (parsed.protocol === 'https:') {
    return { ok: true, url: parsed };
  }

  if (
    parsed.protocol === 'http:' &&
    (host === '127.0.0.1' || host === 'localhost' || host === '::1')
  ) {
    return { ok: true, url: parsed };
  }

  return {
    ok: false,
    error: 'Remote MCP endpoints must use HTTPS (or http://localhost / 127.0.0.1 for local bridges).',
  };
}
