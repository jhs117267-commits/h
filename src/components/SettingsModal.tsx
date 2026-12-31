import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Check,
  Loader2,
  LogOut,
  Monitor,
  Palette,
  Plug,
  Plus,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  AgentHookRule,
  FontScale,
  HookAuditEntry,
  HookLifecycleEvent,
  KimaFeatureFlags,
  KimaSettings,
  LensMode,
  McpServerState,
  ThemeSurface,
  UsageSummary,
  UserProfile,
  WorkType,
} from '../types/app';
import { ConnectorIcon } from './ConnectorIcon';

export type SettingsSectionId =
  | 'account'
  | 'appearance'
  | 'capabilities'
  | 'hooks'
  | 'mcp'
  | 'desktop';

interface SettingsModalProps {
  isOpen: boolean;
  initialSection?: SettingsSectionId;
  user: UserProfile | null;
  settings: KimaSettings;
  servers: McpServerState[];
  onClose: () => void;
  onUpdateAccount: (patch: {
    callName?: string;
    greetByName?: boolean;
    workType?: WorkType;
  }) => Promise<void>;
  onUpdateSettings: (patch: Partial<KimaSettings>) => Promise<{
    hotkeyApplied: boolean;
  }>;
  onConnectServer: (serverId: string) => Promise<void>;
  onNavigatePlugins: () => void;
  onLogout: () => void;
}

const WORK_TYPES: WorkType[] = [
  'Software engineer',
  'Game developer',
  'Designer',
  'Other',
];

const HOTKEY_PRESETS = [
  'Alt+Space',
  'Ctrl+Shift+K',
  'Alt+Shift+Space',
  'Ctrl+Alt+K',
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  initialSection = 'account',
  user,
  settings,
  servers,
  onClose,
  onUpdateAccount,
  onUpdateSettings,
  onConnectServer,
  onNavigatePlugins,
  onLogout,
}) => {
  const [section, setSection] = useState<SettingsSectionId>(initialSection);
  const [callNameDraft, setCallNameDraft] = useState(user?.callName || '');
  const [usageSummary, setUsageSummary] = useState<UsageSummary | null>(null);
  const [connectingServerId, setConnectingServerId] = useState<string | null>(null);
  const [microphones, setMicrophones] = useState<
    Array<{ deviceId: string; label: string }>
  >([]);
  const [hotkeyDraft, setHotkeyDraft] = useState(settings.globalHotkey);
  const [hotkeyFeedback, setHotkeyFeedback] = useState<string | null>(null);
  const [appshotDraft, setAppshotDraft] = useState(settings.appshotHotkey || 'Ctrl+Shift+Space');
  const [appshotFeedback, setAppshotFeedback] = useState<string | null>(null);
  const [featureFlags, setFeatureFlags] = useState<KimaFeatureFlags | null>(null);
  const [hooksList, setHooksList] = useState<AgentHookRule[]>([]);
  const [hookAuditLogs, setHookAuditLogs] = useState<HookAuditEntry[]>([]);
  const [newHookName, setNewHookName] = useState('');
  const [newHookEvent, setNewHookEvent] = useState<HookLifecycleEvent>('PreToolUse');
  const [newHookToolPattern, setNewHookToolPattern] = useState('kima_run_command');
  const [newHookMatchPattern, setNewHookMatchPattern] = useState('');
  const [newHookReason, setNewHookReason] = useState('');

  const refreshHooksData = async () => {
    const [rules, logs] = await Promise.all([
      window.kimaAPI?.hooks?.list?.().catch(() => []) ?? [],
      window.kimaAPI?.hooks?.auditLogs?.(20).catch(() => []) ?? [],
    ]);
    setHooksList(rules || []);
    setHookAuditLogs(logs || []);
  };

  useEffect(() => {
    if (!isOpen) return;
    setSection(initialSection);
    setCallNameDraft(user?.callName || user?.name || '');
    setHotkeyDraft(settings.globalHotkey);
    setHotkeyFeedback(null);
    setAppshotDraft(settings.appshotHotkey || 'Ctrl+Shift+Space');
    setAppshotFeedback(null);

    void window.kimaAPI?.usage.getSummary().then((summary) => {
      if (summary) setUsageSummary(summary);
    });
    void window.kimaAPI?.engine?.getFeatureFlags?.().then((flags) => {
      if (flags) setFeatureFlags(flags);
    });
    void refreshHooksData();

    if (navigator.mediaDevices?.enumerateDevices) {
      void navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => {
          const inputs = devices
            .filter((d) => d.kind === 'audioinput')
            .map((d, idx) => ({
              deviceId: d.deviceId,
              label: d.label || `Microphone ${idx + 1}`,
            }));
          setMicrophones(inputs);
        })
        .catch(() => setMicrophones([]));
    }
  }, [isOpen, initialSection, user?.callName, user?.name, settings.globalHotkey]);

  useEffect(() => {
    if (!isOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const displayName = user?.name || 'KIMA User';
  const avatarInitial = (
    (user?.callName || displayName).trim()[0] || 'K'
  ).toUpperCase();

  const handleSaveCallName = () => {
    const clean = callNameDraft.trim();
    if (clean && clean !== user?.callName) {
      void onUpdateAccount({ callName: clean });
    }
  };

  const handleApplyHotkey = async () => {
    const trimmed = hotkeyDraft.trim();
    if (!trimmed) return;
    const res = await onUpdateSettings({ globalHotkey: trimmed });
    setHotkeyFeedback(
      res.hotkeyApplied
        ? `Registered "${trimmed}" cleanly.`
        : `Could not bind "${trimmed}" (already claimed by Windows or invalid).`
    );
  };

  const handleApplyAppshotHotkey = async () => {
    const trimmed = appshotDraft.trim();
    if (!trimmed) return;
    await onUpdateSettings({ appshotHotkey: trimmed });
    setAppshotFeedback(`Active window Appshot shortcut set to "${trimmed}".`);
  };

  const handleCreateCustomHook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHookName.trim() || !window.kimaAPI?.hooks?.save) return;
    await window.kimaAPI.hooks.save({
      id: `hook-${Date.now().toString(36)}`,
      event: newHookEvent,
      name: newHookName.trim(),
      toolPattern: newHookToolPattern.trim() || '.*',
      matchPattern: newHookMatchPattern.trim() || '.*',
      action: newHookEvent === 'PostToolUse' ? 'log' : newHookEvent === 'OnStop' ? 'notify' : 'block',
      reason: newHookReason.trim() || 'Blocked by custom KIMA Agent Hook rule.',
      enabled: true,
    });
    setNewHookName('');
    setNewHookMatchPattern('');
    setNewHookReason('');
    await refreshHooksData();
  };

  const handleToggleToolPermission = (serverId: string, enabled: boolean) => {
    void onUpdateSettings({
      toolPermissions: {
        ...settings.toolPermissions,
        [serverId]: enabled,
      },
    });
  };

  const navItems: Array<{
    id: SettingsSectionId;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'account', label: 'Account', icon: <User className="w-4 h-4" /> },
    {
      id: 'appearance',
      label: 'Appearance',
      icon: <Palette className="w-4 h-4" />,
    },
    {
      id: 'capabilities',
      label: 'Capabilities',
      icon: <Briefcase className="w-4 h-4" />,
    },
    {
      id: 'hooks',
      label: 'Agent Hooks',
      icon: <ShieldCheck className="w-4 h-4" />,
    },
    {
      id: 'mcp',
      label: 'Customizations',
      icon: <Plug className="w-4 h-4" />,
    },
    {
      id: 'desktop',
      label: 'Desktop App',
      icon: <Monitor className="w-4 h-4" />,
    },
  ];

  const robloxServer = servers.find((s) => s.id === 'roblox-studio');
  const unityServer = servers.find((s) => s.id === 'unity');
  const sortedServers = [...servers].sort((a, b) => {
    const score = (s: McpServerState) =>
      (s.status === 'connected' ? 4 : 0) + (s.isCustom ? 2 : 0);
    return score(b) - score(a);
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="w-[780px] max-w-full h-[645px] max-h-[92vh] rounded-2xl bg-[#222220] border border-white/[0.10] shadow-[0_26px_70px_rgba(0,0,0,0.72)] flex flex-col overflow-hidden text-[#F5F5F4]"
      >
        {/* Top Modal Header */}
        <div className="h-12 px-5 border-b border-white/[0.07] flex items-center justify-between shrink-0">
          <h2 className="text-[15.5px] font-semibold">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 flex min-h-0">
          {/* Left Nav */}
          <aside className="w-[205px] shrink-0 border-r border-white/[0.07] p-2.5 space-y-0.5 bg-[#1D1D1B]">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full h-9 px-3 rounded-lg flex items-center gap-2.5 text-[13px] transition-colors cursor-pointer ${
                  section === item.id
                    ? 'bg-[#353532] text-white font-medium'
                    : 'text-[#B5B5AE] hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <span className="text-[#9B9B96]">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </aside>

          {/* Right Pane */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {section === 'account' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-[15px] font-semibold">Profile</h3>
                    <p className="text-[12px] text-[#9B9B96]">
                      Personalize how KIMA addresses you across your workspace
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-white/[0.07] border border-white/[0.10] text-[11.5px] font-medium text-[#E6E6E1]">
                    {usageSummary?.plan.name?.replace(/\s*Beta/i, '') || 'Free'}
                  </span>
                </div>

                {/* Profile photo + Full name + Email + Sign out */}
                <div className="flex items-center justify-between py-2 border-b border-white/[0.06]">
                  <div className="flex items-center gap-3 min-w-0">
                    {user?.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={displayName}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover border border-white/[0.15] shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-[#353532] border border-white/[0.15] flex items-center justify-center text-[15px] font-semibold shrink-0">
                        {avatarInitial}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium text-[#F5F5F4] truncate">
                        {displayName}
                      </div>
                      <div className="text-[12px] text-[#9B9B96] truncate">
                        {user?.email || 'Not signed in'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onLogout}
                    className="h-8 px-3 rounded-lg bg-[#191918] hover:bg-[#32322F] border border-white/[0.10] text-[12px] text-[#f87171] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-[13px] text-[#D4D4CE]">Full name</span>
                  <div className="w-[260px] h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.08] flex items-center justify-between text-[13px] text-[#B5B5AE]">
                    <span className="truncate">{displayName}</span>
                    <span className="text-[10.5px] text-[#787872] uppercase ml-2">
                      Google
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-[13px] text-[#D4D4CE]">
                    What should KIMA call you?
                  </span>
                  <div className="flex items-center gap-1.5 w-[260px]">
                    <input
                      type="text"
                      value={callNameDraft}
                      onChange={(e) => setCallNameDraft(e.target.value)}
                      onBlur={handleSaveCallName}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveCallName();
                      }}
                      className="flex-1 h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] focus:border-white/[0.22] text-[13px] text-[#F5F5F4] outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSaveCallName}
                      aria-label="Save call name"
                      className="w-9 h-9 rounded-lg bg-[#353532] hover:bg-[#40403C] flex items-center justify-center text-[#F5F5F4] cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[13px] text-[#D4D4CE]">
                      Greet you by name in this app
                    </div>
                    <div className="text-[11.5px] text-[#8E8E87]">
                      Updates your home welcome greeting dynamically
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={user?.greetByName ?? true}
                    aria-label="Greet you by name in this app"
                    onClick={() =>
                      void onUpdateAccount({
                        greetByName: !(user?.greetByName ?? true),
                      })
                    }
                    className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer ${
                      user?.greetByName ?? true ? 'bg-[#F5F5F4]' : 'bg-[#353532]'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full transition-transform ${
                        user?.greetByName ?? true
                          ? 'translate-x-5 bg-[#191918]'
                          : 'translate-x-0 bg-[#A8A29E]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-[13px] text-[#D4D4CE]">
                    What best describes your work?
                  </span>
                  <select
                    aria-label="Work type"
                    value={user?.workType || 'Software engineer'}
                    onChange={(e) =>
                      void onUpdateAccount({ workType: e.target.value as WorkType })
                    }
                    className="w-[260px] h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] text-[#F5F5F4] outline-none cursor-pointer"
                  >
                    {WORK_TYPES.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Free Beta Token Telemetry Card (Zero payment UI) */}
                <div className="rounded-xl bg-[#191918] border border-white/[0.08] p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-medium text-[#F5F5F4]">
                      Plan &amp; Token Usage
                    </span>
                    <span className="text-[11.5px] text-[#A8A29E]">
                      Active
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="rounded-lg bg-[#222220] px-3 py-2">
                      <div className="text-[11px] text-[#8E8E87]">Requests</div>
                      <div className="text-[15px] font-semibold tabular-nums mt-0.5">
                        {usageSummary?.totalRequests ?? 0}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#222220] px-3 py-2">
                      <div className="text-[11px] text-[#8E8E87]">Prompt Tokens</div>
                      <div className="text-[15px] font-semibold tabular-nums mt-0.5">
                        {(usageSummary?.promptTokens ?? 0).toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#222220] px-3 py-2">
                      <div className="text-[11px] text-[#8E8E87]">Total Tokens</div>
                      <div className="text-[15px] font-semibold tabular-nums mt-0.5">
                        {(usageSummary?.totalTokens ?? 0).toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {section === 'appearance' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-[15px] font-semibold">Appearance</h3>
                  <p className="text-[12px] text-[#9B9B96]">
                    Fine-tune surface depth and typography readability
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="block text-[13px] text-[#D4D4CE]">
                    Surface Theme
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['dark', 'Warm Charcoal'],
                        ['graphite', 'Deep Graphite'],
                        ['contrast', 'High Contrast'],
                      ] as Array<[ThemeSurface, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => void onUpdateSettings({ themeMode: id })}
                        className={`h-10 px-3 rounded-xl border text-[12.5px] font-medium transition-colors cursor-pointer ${
                          settings.themeMode === id
                            ? 'bg-[#353532] border-white/[0.24] text-white'
                            : 'bg-[#191918] border-white/[0.08] text-[#B5B5AE] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-[13px] text-[#D4D4CE]">
                    Chat Font Scale
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['compact', 'Compact'],
                        ['default', 'Default'],
                        ['comfortable', 'Comfortable'],
                      ] as Array<[FontScale, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => void onUpdateSettings({ fontSize: id })}
                        className={`h-10 px-3 rounded-xl border text-[12.5px] font-medium transition-colors cursor-pointer ${
                          settings.fontSize === id
                            ? 'bg-[#353532] border-white/[0.24] text-white'
                            : 'bg-[#191918] border-white/[0.08] text-[#B5B5AE] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                  <label className="block text-[13px] text-[#D4D4CE]">
                    Interface Layout
                  </label>
                  <p className="text-[11.5px] text-[#8E8E87]">
                    Controls default right-panel structure across engineering and knowledge tasks
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['developer', 'Developer Workspace'],
                        ['knowledge', 'Knowledge Work'],
                      ] as Array<[LensMode, string]>
                    ).map(([id, label]) => {
                      const activeLayout =
                        settings.interfaceLayout || settings.lensPreference;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() =>
                            void onUpdateSettings({
                              interfaceLayout: id,
                              lensPreference: id,
                            })
                          }
                          className={`h-10 px-3 rounded-xl border text-[12.5px] font-medium transition-colors cursor-pointer ${
                            activeLayout === id
                              ? 'bg-[#353532] border-white/[0.24] text-white'
                              : 'bg-[#191918] border-white/[0.08] text-[#B5B5AE] hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {section === 'capabilities' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-[15px] font-semibold">Capabilities</h3>
                  <p className="text-[12px] text-[#9B9B96]">
                    Control visual rendering, code file tools, and voice hardware
                  </p>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[13px] text-[#F5F5F4]">
                      Charts and diagrams in chat
                    </div>
                    <div className="text-[11.5px] text-[#8E8E87]">
                      Enables structured Mermaid flowcharts and Markdown data tables
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.enableChartsAndDiagrams}
                    aria-label="Charts and diagrams in chat"
                    onClick={() =>
                      void onUpdateSettings({
                        enableChartsAndDiagrams: !settings.enableChartsAndDiagrams,
                      })
                    }
                    className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer ${
                      settings.enableChartsAndDiagrams
                        ? 'bg-[#F5F5F4]'
                        : 'bg-[#353532]'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full transition-transform ${
                        settings.enableChartsAndDiagrams
                          ? 'translate-x-5 bg-[#191918]'
                          : 'translate-x-0 bg-[#A8A29E]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[13px] text-[#F5F5F4]">
                      Create and edit files
                    </div>
                    <div className="text-[11.5px] text-[#8E8E87]">
                      Allows full multi-file code output and workspace patch generation
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.enableFileCreation}
                    aria-label="Create and edit files"
                    onClick={() =>
                      void onUpdateSettings({
                        enableFileCreation: !settings.enableFileCreation,
                      })
                    }
                    className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer ${
                      settings.enableFileCreation
                        ? 'bg-[#F5F5F4]'
                        : 'bg-[#353532]'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full transition-transform ${
                        settings.enableFileCreation
                          ? 'translate-x-5 bg-[#191918]'
                          : 'translate-x-0 bg-[#A8A29E]'
                      }`}
                    />
                  </button>
                </div>

                <div className="pt-2 border-t border-white/[0.07] space-y-2">
                  <div>
                    <div className="text-[13px] text-[#F5F5F4]">
                      Local Permissions
                    </div>
                    <div className="text-[11.5px] text-[#A8A29E]">
                      Controls when KIMA pauses for confirmation before modifying files or running system commands
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['request_review', 'Request Review'],
                        ['default', 'Auto'],
                        ['bypass', 'Turbo'],
                      ] as const
                    ).map(([lvl, label]) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => void onUpdateSettings({ autonomyLevel: lvl })}
                        className={`h-9 px-3 rounded-xl border text-[12px] font-medium transition-colors cursor-pointer ${
                          settings.autonomyLevel === lvl
                            ? 'bg-[#2E2E2B] border-white/[0.25] text-[#F5F5F4]'
                            : 'bg-[#191918] border-white/[0.08] text-[#A8A29E] hover:text-[#F5F5F4]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {featureFlags && (
                  <div className="pt-3 border-t border-white/[0.07] space-y-3">
                    <div>
                      <div className="text-[13px] text-[#F5F5F4]">
                        Engine &amp; Execution Controls
                      </div>
                      <div className="text-[11.5px] text-[#A8A29E]">
                        Runtime budgets and verification passes persisted locally
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11.5px] text-[#A8A29E] mb-1">
                          Max Tool Rounds
                        </label>
                        <input
                          type="number"
                          min={6}
                          max={60}
                          aria-label="Max Tool Rounds"
                          value={featureFlags.maxToolRounds}
                          onChange={(e) => {
                            const val = Math.max(
                              6,
                              Math.min(60, Number(e.target.value) || 28)
                            );
                            const next = { ...featureFlags, maxToolRounds: val };
                            setFeatureFlags(next);
                            void window.kimaAPI?.engine?.saveFeatureFlags?.({
                              maxToolRounds: val,
                            });
                          }}
                          className="w-full h-8 px-2.5 rounded-lg bg-[#191918] border border-white/[0.10] text-[12.5px] font-mono text-[#F5F5F4] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11.5px] text-[#A8A29E] mb-1">
                          Command Timeout (sec)
                        </label>
                        <input
                          type="number"
                          min={30}
                          max={600}
                          aria-label="Command Timeout (sec)"
                          value={featureFlags.commandTimeoutSec}
                          onChange={(e) => {
                            const val = Math.max(
                              30,
                              Math.min(600, Number(e.target.value) || 180)
                            );
                            const next = { ...featureFlags, commandTimeoutSec: val };
                            setFeatureFlags(next);
                            void window.kimaAPI?.engine?.saveFeatureFlags?.({
                              commandTimeoutSec: val,
                            });
                          }}
                          className="w-full h-8 px-2.5 rounded-lg bg-[#191918] border border-white/[0.10] text-[12.5px] font-mono text-[#F5F5F4] outline-none"
                        />
                      </div>
                    </div>

                    {(
                      [
                        [
                          'preventWeakModelFallback',
                          'Prevent weak model fallback',
                          'Avoids stepping down to lighter models on heavy tasks',
                        ],
                        [
                          'enableAdversarialVerifier',
                          'Adversarial verification pass',
                          'Runs build, style, and claim checks before concluding',
                        ],
                        [
                          'enableParallelTeamMode',
                          'Parallel Team Mode',
                          'Enables multi-worker parallel task coordination',
                        ],
                        [
                          'enableBrowserAgentTools',
                          'Browser Agent tools',
                          'Allows KIMA to click, inspect, and verify local previews',
                        ],
                      ] as const
                    ).map(([flagKey, title, desc]) => {
                      const active = featureFlags[flagKey];
                      return (
                        <div
                          key={flagKey}
                          className="flex items-center justify-between gap-4"
                        >
                          <div>
                            <div className="text-[12.5px] text-[#F5F5F4]">{title}</div>
                            <div className="text-[11px] text-[#8E8E87]">{desc}</div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={active}
                            aria-label={title}
                            onClick={() => {
                              const nextVal = !active;
                              setFeatureFlags((prev) =>
                                prev ? { ...prev, [flagKey]: nextVal } : prev
                              );
                              void window.kimaAPI?.engine?.saveFeatureFlags?.({
                                [flagKey]: nextVal,
                              });
                            }}
                            className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                              active ? 'bg-[#F5F5F4]' : 'bg-[#353532]'
                            }`}
                          >
                            <div
                              className={`w-4 h-4 rounded-full transition-transform ${
                                active
                                  ? 'translate-x-5 bg-[#191918]'
                                  : 'translate-x-0 bg-[#A8A29E]'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="pt-2 border-t border-white/[0.07] space-y-2">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-[13px] text-[#D4D4CE]">Microphone</span>
                    <select
                      aria-label="Microphone device"
                      value={settings.preferredMicDeviceId}
                      onChange={(e) =>
                        void onUpdateSettings({
                          preferredMicDeviceId: e.target.value,
                        })
                      }
                      className="w-[270px] h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] text-[#F5F5F4] outline-none cursor-pointer"
                    >
                      <option value="default">Same as system</option>
                      {microphones.map((mic) => (
                        <option key={mic.deviceId} value={mic.deviceId}>
                          {mic.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {section === 'hooks' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold">Agent Hooks</h3>
                    <p className="text-[11.5px] text-[#9B9B96]">
                      Deterministic PreToolUse, PostToolUse, and OnStop lifecycle gates enforced locally across all permission levels
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#191918] border border-white/[0.09] px-2.5 py-1 text-right shrink-0">
                    <div className="text-[10px] tracking-wide text-[#8E8E87]">
                      Global Appshot Shortcut
                    </div>
                    <div className="text-[11.5px] font-mono text-[#F5F5F4]">
                      {appshotDraft}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {hooksList.map((hk) => (
                    <div
                      key={hk.id}
                      className="rounded-xl bg-[#191918] border border-white/[0.08] px-3 py-2 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.07] font-mono text-[10px] text-[#F5F5F4]">
                            {hk.event}
                          </span>
                          <span className="text-[12.5px] font-medium text-[#F5F5F4] truncate">
                            {hk.name}
                          </span>
                          {hk.builtIn && (
                            <span className="text-[10px] text-[#787872]">Core</span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#8E8E87] mt-0.5 truncate">
                          {hk.reason}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!hk.builtIn && (
                          <button
                            type="button"
                            onClick={async () => {
                              await window.kimaAPI?.hooks?.delete(hk.id);
                              await refreshHooksData();
                            }}
                            aria-label={`Delete ${hk.name}`}
                            className="p-1 text-[#8E8E87] hover:text-white cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          role="switch"
                          aria-checked={hk.enabled}
                          onClick={async () => {
                            await window.kimaAPI?.hooks?.save({
                              id: hk.id,
                              event: hk.event,
                              name: hk.name,
                              toolPattern: hk.toolPattern,
                              matchPattern: hk.matchPattern,
                              action: hk.action,
                              reason: hk.reason,
                              enabled: !hk.enabled,
                              builtIn: hk.builtIn,
                            });
                            await refreshHooksData();
                          }}
                          className={`w-9 h-5 rounded-full transition-colors p-0.5 cursor-pointer ${
                            hk.enabled ? 'bg-[#F5F5F4]' : 'bg-[#353532]'
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded-full transition-transform ${
                              hk.enabled
                                ? 'translate-x-4 bg-[#191918]'
                                : 'translate-x-0 bg-[#A8A29E]'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={(e) => void handleCreateCustomHook(e)}
                  className="rounded-xl bg-[#191918] border border-white/[0.08] p-3 space-y-2"
                >
                  <div className="text-[12px] font-medium text-[#F5F5F4]">
                    Add Custom Hook Rule
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      aria-label="Hook lifecycle event"
                      value={newHookEvent}
                      onChange={(e) => setNewHookEvent(e.target.value as HookLifecycleEvent)}
                      className="h-8 px-2 rounded-lg bg-[#222220] border border-white/[0.09] text-[12px] text-[#F5F5F4] outline-none"
                    >
                      <option value="PreToolUse">PreToolUse</option>
                      <option value="PostToolUse">PostToolUse</option>
                      <option value="OnStop">OnStop</option>
                    </select>
                    <input
                      type="text"
                      value={newHookName}
                      onChange={(e) => setNewHookName(e.target.value)}
                      placeholder="Rule name..."
                      className="h-8 px-2.5 rounded-lg bg-[#222220] border border-white/[0.09] text-[12px] text-[#F5F5F4] outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newHookToolPattern}
                      onChange={(e) => setNewHookToolPattern(e.target.value)}
                      placeholder="Tool pattern (e.g. kima_run_command)"
                      className="h-8 px-2.5 rounded-lg bg-[#222220] border border-white/[0.09] text-[11.5px] font-mono text-[#F5F5F4] outline-none"
                    />
                    <input
                      type="text"
                      value={newHookMatchPattern}
                      onChange={(e) => setNewHookMatchPattern(e.target.value)}
                      placeholder="Args regex (e.g. npm\\s+publish)"
                      className="h-8 px-2.5 rounded-lg bg-[#222220] border border-white/[0.09] text-[11.5px] font-mono text-[#F5F5F4] outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newHookReason}
                      onChange={(e) => setNewHookReason(e.target.value)}
                      placeholder="Block / audit message shown when triggered..."
                      className="flex-1 h-8 px-2.5 rounded-lg bg-[#222220] border border-white/[0.09] text-[12px] text-[#F5F5F4] outline-none"
                    />
                    <button
                      type="submit"
                      className="h-8 px-3 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                </form>

                {hookAuditLogs.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11.5px] font-medium text-[#A8A29E]">
                      Recent Hook Audit Trail
                    </div>
                    <div className="max-h-36 overflow-y-auto space-y-1">
                      {hookAuditLogs.slice(0, 10).map((log) => (
                        <div
                          key={log.id}
                          className="rounded-lg bg-[#191918] border border-white/[0.06] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="truncate text-[#DEDED9]">
                            <strong className="font-mono text-[#F5F5F4] mr-1.5">
                              [{log.event}]
                            </strong>
                            {log.toolName} {log.reason ? `— ${log.reason}` : ''}
                          </span>
                          <span className="font-mono text-[#A8A29E] uppercase shrink-0">
                            {log.decision}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {section === 'mcp' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-[15px] font-semibold">
                      Customizations &amp; MCP Connections
                    </h3>
                    <p className="text-[12px] text-[#9B9B96]">
                      Manage live tool permissions for game engines &amp; connectors
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigatePlugins();
                    }}
                    className="h-8 px-3 rounded-lg bg-[#353532] hover:bg-[#40403C] text-[12px] text-[#F5F5F4] cursor-pointer"
                  >
                    Open Customizations
                  </button>
                </div>

                {/* Highlight Roblox Studio & Unity status cleanly */}
                <div className="grid grid-cols-2 gap-2.5">
                  {[robloxServer, unityServer]
                    .filter((s): s is McpServerState => Boolean(s))
                    .map((engine) => (
                      <div
                        key={engine.id}
                        className="rounded-xl bg-[#191918] border border-white/[0.08] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ConnectorIcon
                            iconId={engine.iconId}
                            alt={engine.name}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium truncate">
                              {engine.name}
                            </div>
                            <div className="text-[11px] text-[#8E8E87]">
                              {engine.status === 'connected'
                                ? `Connected · ${engine.toolsCount} tools`
                                : engine.status === 'action_needed' || engine.status === 'error'
                                  ? 'Action needed'
                                  : 'Not connected'}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            engine.status === 'connected'
                              ? 'bg-[#F5F5F4]'
                              : engine.status === 'action_needed' || engine.status === 'error'
                                ? 'bg-[#A8A29E]'
                                : 'bg-[#5A5A54]'
                          }`}
                        />
                      </div>
                    ))}
                </div>

                <div className="space-y-1.5 pt-1 pb-3">
                  {sortedServers.map((srv) => {
                    const isConnected = srv.status === 'connected';
                    const needsAction =
                      srv.status === 'action_needed' || srv.status === 'error';
                    const permitted = isConnected && settings.toolPermissions[srv.id] !== false;
                    const isBusy = connectingServerId === srv.id;

                    return (
                      <div
                        key={srv.id}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#191918] border border-white/[0.07]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ConnectorIcon
                            iconId={srv.iconId}
                            alt={srv.name}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium truncate">
                              {srv.name}
                            </div>
                            <div
                              className={`text-[11px] truncate ${
                                isConnected
                                  ? 'text-[#F5F5F4]'
                                  : needsAction
                                    ? 'text-[#A8A29E]'
                                    : 'text-[#8E8E87]'
                              }`}
                            >
                              {isConnected
                                ? `Connected · ${srv.toolsCount} tools`
                                : needsAction
                                  ? 'Action needed'
                                  : 'Not connected'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          {!isConnected && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setConnectingServerId(srv.id);
                                void onConnectServer(srv.id).finally(() =>
                                  setConnectingServerId(null)
                                );
                              }}
                              className="h-7 px-2.5 rounded-lg bg-[#32322F] hover:bg-[#3E3E3A] border border-white/[0.10] text-[11.5px] font-medium text-[#F5F5F4] inline-flex items-center gap-1 cursor-pointer"
                            >
                              {isBusy && (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              )}
                              <span>Connect</span>
                            </button>
                          )}

                          <button
                            type="button"
                            role="switch"
                            aria-checked={permitted}
                            disabled={!isConnected}
                            aria-label={`Allow tools from ${srv.name}`}
                            title={
                              isConnected
                                ? `Toggle tools for ${srv.name}`
                                : `Connect ${srv.name} before enabling tools`
                            }
                            onClick={() => {
                              if (!isConnected) return;
                              handleToggleToolPermission(srv.id, !permitted);
                            }}
                            className={`w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 ${
                              !isConnected
                                ? 'bg-[#2C2C2A] opacity-55 cursor-not-allowed'
                                : permitted
                                  ? 'bg-[#F5F5F4] cursor-pointer'
                                  : 'bg-[#353532] cursor-pointer'
                            }`}
                          >
                            <div
                              className={`w-4 h-4 rounded-full transition-transform ${
                                permitted
                                  ? 'translate-x-4 bg-[#191918]'
                                  : 'translate-x-0 bg-[#A8A29E]'
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {section === 'desktop' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-[15px] font-semibold">Desktop App</h3>
                  <p className="text-[12px] text-[#9B9B96]">
                    Configure Windows global Second Brain shortcut and System Tray
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="block text-[13px] text-[#D4D4CE]">
                    Floating Second Brain Shortcut
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={hotkeyDraft}
                      onChange={(e) => setHotkeyDraft(e.target.value)}
                      className="flex-1 h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] font-mono text-[13px] text-[#F5F5F4] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleApplyHotkey()}
                      className="h-9 px-3.5 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12.5px] font-medium cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {HOTKEY_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setHotkeyDraft(preset)}
                        className="px-2 py-1 rounded-md bg-[#191918] border border-white/[0.08] text-[11px] font-mono text-[#B5B5AE] hover:text-white cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  {hotkeyFeedback && (
                    <p className="text-[12px] text-[#A8A29E]">{hotkeyFeedback}</p>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                  <label className="block text-[13px] text-[#D4D4CE]">
                    Global Appshot Capture Shortcut
                  </label>
                  <p className="text-[11.5px] text-[#8E8E87]">
                    Captures active Windows window + UI context and injects directly into KIMA Composer
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label="Global Appshot Shortcut"
                      value={appshotDraft}
                      onChange={(e) => setAppshotDraft(e.target.value)}
                      className="flex-1 h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] font-mono text-[13px] text-[#F5F5F4] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleApplyAppshotHotkey()}
                      className="h-9 px-3.5 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12.5px] font-medium cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {['Ctrl+Shift+Space', 'Alt+Shift+S', 'Ctrl+Alt+S'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAppshotDraft(preset)}
                        className="px-2 py-1 rounded-md bg-[#191918] border border-white/[0.08] text-[11px] font-mono text-[#B5B5AE] hover:text-white cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  {appshotFeedback && (
                    <p className="text-[12px] text-[#A8A29E]">{appshotFeedback}</p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/[0.07]">
                  <div>
                    <div className="text-[13px] text-[#F5F5F4]">
                      Keep running in Windows System Tray
                    </div>
                    <div className="text-[11.5px] text-[#8E8E87]">
                      Closing the window keeps {settings.globalHotkey} Second Brain active in the background
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.keepInTray}
                    aria-label="Keep running in Windows System Tray"
                    onClick={() =>
                      void onUpdateSettings({ keepInTray: !settings.keepInTray })
                    }
                    className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer ${
                      settings.keepInTray ? 'bg-[#F5F5F4]' : 'bg-[#353532]'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full transition-transform ${
                        settings.keepInTray
                          ? 'translate-x-5 bg-[#191918]'
                          : 'translate-x-0 bg-[#A8A29E]'
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
