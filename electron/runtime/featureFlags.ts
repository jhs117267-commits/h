import type { LocalSqliteStorage } from '../storage';

export interface KimaFeatureFlags {
  maxToolRounds: number;
  commandTimeoutSec: number;
  preventWeakModelFallback: boolean;
  enableAdversarialVerifier: boolean;
  enableParallelTeamMode: boolean;
  enableBrowserAgentTools: boolean;
}

export const DEFAULT_FEATURE_FLAGS: KimaFeatureFlags = {
  maxToolRounds: 28,
  commandTimeoutSec: 180,
  preventWeakModelFallback: false,
  enableAdversarialVerifier: true,
  enableParallelTeamMode: true,
  enableBrowserAgentTools: true,
};

export function sanitizeFeatureFlags(
  raw: Partial<KimaFeatureFlags> | null | undefined
): KimaFeatureFlags {
  const src = raw ?? {};
  const rounds = Number(src.maxToolRounds);
  const timeoutSec = Number(src.commandTimeoutSec);
  return {
    maxToolRounds:
      Number.isFinite(rounds) && rounds >= 8 && rounds <= 60
        ? Math.round(rounds)
        : DEFAULT_FEATURE_FLAGS.maxToolRounds,
    commandTimeoutSec:
      Number.isFinite(timeoutSec) && timeoutSec >= 30 && timeoutSec <= 600
        ? Math.round(timeoutSec)
        : DEFAULT_FEATURE_FLAGS.commandTimeoutSec,
    preventWeakModelFallback:
      typeof src.preventWeakModelFallback === 'boolean'
        ? src.preventWeakModelFallback
        : DEFAULT_FEATURE_FLAGS.preventWeakModelFallback,
    enableAdversarialVerifier:
      typeof src.enableAdversarialVerifier === 'boolean'
        ? src.enableAdversarialVerifier
        : DEFAULT_FEATURE_FLAGS.enableAdversarialVerifier,
    enableParallelTeamMode:
      typeof src.enableParallelTeamMode === 'boolean'
        ? src.enableParallelTeamMode
        : DEFAULT_FEATURE_FLAGS.enableParallelTeamMode,
    enableBrowserAgentTools:
      typeof src.enableBrowserAgentTools === 'boolean'
        ? src.enableBrowserAgentTools
        : DEFAULT_FEATURE_FLAGS.enableBrowserAgentTools,
  };
}

export function getFeatureFlags(storage: LocalSqliteStorage | null): KimaFeatureFlags {
  if (!storage) return { ...DEFAULT_FEATURE_FLAGS };
  return sanitizeFeatureFlags(storage.getFeatureFlags());
}

export function saveFeatureFlags(
  storage: LocalSqliteStorage | null,
  patch: Partial<KimaFeatureFlags>
): KimaFeatureFlags {
  if (!storage) return sanitizeFeatureFlags(patch);
  const current = getFeatureFlags(storage);
  const next = sanitizeFeatureFlags({ ...current, ...patch });
  storage.saveFeatureFlags(next);
  return next;
}
