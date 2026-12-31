import type { EffortLevel, EffortOption, ModelOption } from '../types/app';

export const COMPANY_NAME = 'KIMA';

export const PRIMARY_KIMA_MODELS: ModelOption[] = [
  {
    id: 'kima-apex',
    name: 'KIMA Apex',
    description: 'For your toughest challenges',
  },
  {
    id: 'kima-pro',
    name: 'KIMA Pro',
    description: 'For complex work and everyday tasks',
  },
  {
    id: 'kima-core',
    name: 'KIMA Core',
    description: 'Most efficient for daily tasks',
  },
  {
    id: 'kima-fast',
    name: 'KIMA Fast',
    description: 'Fastest for quick answers',
  },
];

export const MORE_KIMA_MODELS: ModelOption[] = [
  {
    id: 'kima-apex-1.0',
    name: 'KIMA Apex 1.0',
    description: 'Previous flagship reasoning',
  },
  {
    id: 'kima-pro-1.5',
    name: 'KIMA Pro 1.5',
    description: 'Balanced legacy workhorse',
  },
  {
    id: 'kima-core-1.5',
    name: 'KIMA Core 1.5',
    description: 'Reliable general assistant',
  },
  {
    id: 'kima-mini',
    name: 'KIMA Mini',
    description: 'Ultra-lightweight instant replies',
  },
];

export const KIMA_MODELS: ModelOption[] = [
  ...PRIMARY_KIMA_MODELS,
  ...MORE_KIMA_MODELS,
];

export const EFFORT_LEVELS: EffortOption[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium', recommended: true },
  { id: 'high', label: 'High' },
  { id: 'extra', label: 'Extra' },
  { id: 'max', label: 'Max' },
];

export const DEFAULT_MODEL_ID = 'kima-pro';
export const DEFAULT_EFFORT_LEVEL: EffortLevel = 'medium';
