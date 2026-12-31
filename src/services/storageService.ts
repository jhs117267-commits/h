import { DEFAULT_EFFORT_LEVEL, DEFAULT_MODEL_ID } from '../config/models';
import type {
  Conversation,
  KimaSettings,
  MemoryItem,
  WorkspaceOverview,
} from '../types/app';

const LS_CONVERSATIONS_KEY = 'kima.conversations.store';
const LS_SETTINGS_KEY = 'kima.settings.store';

export const DEFAULT_KIMA_SETTINGS: KimaSettings = {
  selectedModelId: DEFAULT_MODEL_ID,
  effortLevel: DEFAULT_EFFORT_LEVEL,
  lensPreference: 'developer',
  interfaceLayout: 'developer',
  autonomyLevel: 'default',
  strictSourcesOnly: false,
  reviewOutlineFirst: false,
  themeMode: 'dark',
  fontSize: 'default',
  language: 'en',
  enableChartsAndDiagrams: true,
  enableFileCreation: true,
  preferredMicDeviceId: 'default',
  voicePreference: 'Zephyr',
  muteLiveVoiceSpeech: false,
  globalHotkey: 'Alt+Space',
  appshotHotkey: 'Ctrl+Shift+Space',
  keepInTray: true,
  hasCompletedLaunch: false,
  toolPermissions: {},
  disabledTools: {},
};

export async function loadConversations(query = ''): Promise<Conversation[]> {
  if (window.kimaAPI?.storage) {
    return window.kimaAPI.storage.getConversations(query);
  }
  try {
    const raw = localStorage.getItem(LS_CONVERSATIONS_KEY);
    return raw ? (JSON.parse(raw) as Conversation[]) : [];
  } catch {
    return [];
  }
}

export async function saveConversation(conversation: Conversation): Promise<void> {
  if (conversation.isTemporary) return;
  if (window.kimaAPI?.storage) {
    await window.kimaAPI.storage.saveConversation(conversation);
    return;
  }
  const existing = await loadConversations();
  const next = [
    conversation,
    ...existing.filter((item) => item.id !== conversation.id),
  ];
  localStorage.setItem(LS_CONVERSATIONS_KEY, JSON.stringify(next));
}

export async function renameConversation(id: string, title: string): Promise<void> {
  if (window.kimaAPI?.storage) {
    await window.kimaAPI.storage.renameConversation(id, title);
  }
}

export async function togglePinConversation(
  id: string,
  pinned: boolean
): Promise<void> {
  if (window.kimaAPI?.storage) {
    await window.kimaAPI.storage.togglePinConversation(id, pinned);
  }
}

export async function deleteConversation(id: string): Promise<void> {
  if (window.kimaAPI?.storage) {
    await window.kimaAPI.storage.deleteConversation(id);
    return;
  }
  const existing = await loadConversations();
  const next = existing.filter((item) => item.id !== id);
  localStorage.setItem(LS_CONVERSATIONS_KEY, JSON.stringify(next));
}

export async function loadMemories(): Promise<MemoryItem[]> {
  if (window.kimaAPI?.storage) {
    return window.kimaAPI.storage.getMemories();
  }
  return [];
}

export async function loadWorkspaceOverview(): Promise<WorkspaceOverview | null> {
  if (window.kimaAPI?.workspace) {
    return window.kimaAPI.workspace.getOverview();
  }
  return null;
}

export async function loadSettings(): Promise<KimaSettings> {
  if (window.kimaAPI?.storage) {
    const loaded = await window.kimaAPI.storage.getSettings();
    return loaded ? { ...DEFAULT_KIMA_SETTINGS, ...loaded } : DEFAULT_KIMA_SETTINGS;
  }
  try {
    const raw = localStorage.getItem(LS_SETTINGS_KEY);
    return raw
      ? { ...DEFAULT_KIMA_SETTINGS, ...(JSON.parse(raw) as Partial<KimaSettings>) }
      : DEFAULT_KIMA_SETTINGS;
  } catch {
    return DEFAULT_KIMA_SETTINGS;
  }
}

export async function saveSettings(
  settings: Partial<KimaSettings>
): Promise<{ settings: KimaSettings | null; hotkeyApplied: boolean }> {
  if (window.kimaAPI?.storage) {
    return window.kimaAPI.storage.saveSettings(settings);
  }
  const merged = { ...DEFAULT_KIMA_SETTINGS, ...settings };
  localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(merged));
  return { settings: merged, hotkeyApplied: true };
}
