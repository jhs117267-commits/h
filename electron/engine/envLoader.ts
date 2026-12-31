import fs from 'node:fs';
import path from 'node:path';
import type { ProviderConfig } from './types';

function parseEnvFile(content: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) vars[key] = value;
  }
  return vars;
}

export function loadLocalEnvVars(): Record<string, string> {
  const candidatePaths = [
    path.join(process.cwd(), '.env'),
    path.join(__dirname, '../../.env'),
    path.join(__dirname, '../../../.env'),
    path.join(process.resourcesPath || '', '.env'),
  ];

  const fileVars: Record<string, string> = {};
  for (const candidate of candidatePaths) {
    if (candidate && fs.existsSync(candidate)) {
      try {
        const parsed = parseEnvFile(fs.readFileSync(candidate, 'utf-8'));
        Object.assign(fileVars, parsed);
        break;
      } catch {
        // ignore unreadable .env candidate
      }
    }
  }

  return {
    ...fileVars,
    ...(process.env as Record<string, string>),
  };
}

export function getGoogleOAuthConfigFromEnv(): {
  clientId: string;
  clientSecret: string;
} {
  const env = loadLocalEnvVars();
  return {
    clientId: (env.GOOGLE_CLIENT_ID ?? '').trim(),
    clientSecret: (env.GOOGLE_CLIENT_SECRET ?? '').trim(),
  };
}

export function resolveActiveProvider(modelId: string): ProviderConfig {
  const env = loadLocalEnvVars();

  // Allow explicit provider selection if only one key is set or preferred
  if (env.GEMINI_API_KEY?.trim()) {
    const preferred =
      modelId === 'kima-fast' || modelId === 'kima-mini'
        ? 'gemini-3.5-flash-lite'
        : 'gemini-3-flash-preview';
    return {
      provider: 'gemini',
      apiKey: env.GEMINI_API_KEY.trim(),
      model: env.GEMINI_MODEL?.trim() || preferred,
    };
  }

  if (env.ANTHROPIC_API_KEY?.trim()) {
    return {
      provider: 'anthropic',
      apiKey: env.ANTHROPIC_API_KEY.trim(),
      model: env.ANTHROPIC_MODEL?.trim() || 'claude-sonnet-4-20250514',
    };
  }

  if (env.OPENAI_API_KEY?.trim()) {
    return {
      provider: 'openai',
      apiKey: env.OPENAI_API_KEY.trim(),
      model: env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
    };
  }

  if (env.OPENROUTER_API_KEY?.trim()) {
    return {
      provider: 'openrouter',
      apiKey: env.OPENROUTER_API_KEY.trim(),
      baseUrl: 'https://openrouter.ai/api/v1',
      model: env.OPENROUTER_MODEL?.trim() || 'deepseek/deepseek-r1',
    };
  }

  if (env.OLLAMA_URL?.trim()) {
    return {
      provider: 'ollama',
      apiKey: '',
      baseUrl: env.OLLAMA_URL.trim().replace(/\/$/, ''),
      model: env.OLLAMA_MODEL?.trim() || 'deepseek-r1:7b',
    };
  }

  return {
    provider: 'gemini',
    apiKey: '',
    model: modelId,
  };
}
