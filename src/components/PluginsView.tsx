import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  McpServerState,
  McpSkillItem,
  McpTestResult,
  RecordedSkillItem,
} from '../types/app';
import { ConnectorIcon } from './ConnectorIcon';

interface PluginsViewProps {
  servers: McpServerState[];
  skills: McpSkillItem[];
  onRefresh: () => Promise<void>;
}

type MarketplaceTab = 'marketplace' | 'installed';
type CustomMode = 'cloud' | 'local';

function resolveSkillIconId(sk: McpSkillItem): string {
  if (sk.id === 'android-cli') return 'android';
  if (sk.id === 'unity-perf') return 'unity';
  return sk.id;
}

export const PluginsView: React.FC<PluginsViewProps> = ({
  servers,
  skills,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<MarketplaceTab>('marketplace');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Configure / Details modal state
  const [configServerId, setConfigServerId] = useState<string | null>(null);
  const [secretInput, setSecretInput] = useState('');
  const [urlOverride, setUrlOverride] = useState('');
  const [cmdOverride, setCmdOverride] = useState('');
  const [argsOverride, setArgsOverride] = useState('');
  const [testResult, setTestResult] = useState<McpTestResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);

  // Local Bridge Guided Setup Modal
  const [bridgeGuideId, setBridgeGuideId] = useState<string | null>(null);

  // Add Custom MCP modal (Clean human terms only)
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customMode, setCustomMode] = useState<CustomMode>('local');
  const [customCommand, setCustomCommand] = useState('npx.cmd');
  const [customArgs, setCustomArgs] = useState('');
  const [customUrl, setCustomUrl] = useState('https://');
  const [customSecret, setCustomSecret] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [recordedSkills, setRecordedSkills] = useState<RecordedSkillItem[]>([]);

  useEffect(() => {
    void window.kimaAPI?.skills
      ?.listRecorded?.()
      .then((list) => setRecordedSkills(list || []))
      .catch(() => setRecordedSkills([]));
  }, [servers, skills]);

  const q = search.trim().toLowerCase();

  const configServer = useMemo(
    () => servers.find((s) => s.id === configServerId) ?? null,
    [servers, configServerId]
  );

  const bridgeGuideServer = useMemo(
    () => servers.find((s) => s.id === bridgeGuideId) ?? null,
    [servers, bridgeGuideId]
  );

  const matchSearch = (name: string, desc: string) =>
    !q || name.toLowerCase().includes(q) || desc.toLowerCase().includes(q);

  const googleWorkspaceServers = useMemo(
    () =>
      servers.filter(
        (s) => s.category === 'google_workspace' && matchSearch(s.name, s.description)
      ),
    [servers, q]
  );

  const buildWithGoogleServers = useMemo(
    () =>
      servers.filter(
        (s) => s.category === 'build_with_google' && matchSearch(s.name, s.description)
      ),
    [servers, q]
  );

  const designServers = useMemo(
    () =>
      servers.filter(
        (s) => s.category === 'design' && matchSearch(s.name, s.description)
      ),
    [servers, q]
  );

  const cloudDevAnd3dServers = useMemo(
    () =>
      servers.filter(
        (s) =>
          (s.category === 'cloud_dev' || s.category === 'games') &&
          matchSearch(s.name, s.description)
      ),
    [servers, q]
  );

  const customServers = useMemo(
    () =>
      servers.filter(
        (s) => (s.isCustom || s.category === 'custom') && matchSearch(s.name, s.description)
      ),
    [servers, q]
  );

  const filteredSkills = useMemo(
    () => skills.filter((sk) => matchSearch(sk.name, sk.description)),
    [skills, q]
  );

  const installedServers = useMemo(
    () =>
      servers.filter(
        (s) => s.status === 'connected' && matchSearch(s.name, s.description)
      ),
    [servers, q]
  );

  const installedSkills = useMemo(
    () =>
      skills.filter((sk) => sk.enabled && matchSearch(sk.name, sk.description)),
    [skills, q]
  );

  const featuredDocsServer =
    servers.find((s) => s.id === 'google-docs') ?? servers[0] ?? null;

  const openConfigureDialog = (server: McpServerState) => {
    setConfigServerId(server.id);
    setSecretInput('');
    setUrlOverride(server.url || '');
    setCmdOverride(server.command || '');
    setArgsOverride((server.args || []).join(' '));
    setTestResult(null);
  };

  const handleQuickAction = async (server: McpServerState) => {
    if (busyId) return;

    if (server.status === 'connected') {
      setBusyId(server.id);
      try {
        await window.kimaAPI?.mcp.disconnect(server.id);
        await onRefresh();
      } finally {
        setBusyId(null);
      }
      return;
    }

    if (server.authKind === 'local_bridge' && !server.isCustom) {
      setBusyId(server.id);
      try {
        const res = await window.kimaAPI?.mcp.connect({ serverId: server.id });
        await onRefresh();
        if (res && res.status !== 'connected') {
          setBridgeGuideId(server.id);
        }
      } finally {
        setBusyId(null);
      }
      return;
    }

    if (server.authKind === 'google_native') {
      setBusyId(server.id);
      try {
        const res = await window.kimaAPI?.mcp.connect({
          serverId: server.id,
          useOAuth: true,
        });
        await onRefresh();
        if (res && res.status !== 'connected') {
          openConfigureDialog(res);
        }
      } finally {
        setBusyId(null);
      }
      return;
    }

    openConfigureDialog(server);
  };

  const handleToggleSkill = async (skillId: string, enabled: boolean) => {
    if (busyId) return;
    setBusyId(skillId);
    try {
      await window.kimaAPI?.mcp.toggleSkill(skillId, enabled);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleRetryBridge = async () => {
    if (!bridgeGuideServer || busyId) return;
    setBusyId(bridgeGuideServer.id);
    try {
      const res = await window.kimaAPI?.mcp.connect({
        serverId: bridgeGuideServer.id,
      });
      await onRefresh();
      if (res?.status === 'connected') {
        setBridgeGuideId(null);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitConnect = async (
    e: React.FormEvent,
    forceOAuth = false
  ) => {
    e.preventDefault();
    if (!configServer) return;
    const targetId = configServer.id;
    const parsedArgs = argsOverride
      .split(/\s+/)
      .map((a) => a.trim())
      .filter(Boolean);

    setBusyId(targetId);
    setTestResult(null);
    try {
      const res = await window.kimaAPI?.mcp.connect({
        serverId: targetId,
        transport: configServer.transport,
        command: configServer.transport === 'stdio' ? cmdOverride.trim() : undefined,
        args: configServer.transport === 'stdio' ? parsedArgs : undefined,
        url:
          configServer.transport === 'http' || configServer.transport === 'sse'
            ? urlOverride.trim()
            : undefined,
        secretValue: forceOAuth ? undefined : secretInput.trim() || undefined,
        useOAuth: forceOAuth || !secretInput.trim(),
      });
      await onRefresh();
      if (res?.status === 'connected') {
        setSecretInput('');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleTestConnection = async () => {
    if (!configServer || isTesting) return;
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await window.kimaAPI?.mcp.testConnection(configServer.id);
      if (res) setTestResult(res);
      await onRefresh();
    } finally {
      setIsTesting(false);
    }
  };

  const handleToggleTool = async (
    serverId: string,
    toolName: string,
    enabled: boolean
  ) => {
    await window.kimaAPI?.mcp.toggleTool(serverId, toolName, enabled);
    await onRefresh();
  };

  const handleAddCustomMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) {
      setCustomError('Display name is required.');
      return;
    }
    setCustomError(null);
    setBusyId('custom-adding');
    try {
      const parsedArgs = customArgs
        .split(/\s+/)
        .map((a) => a.trim())
        .filter(Boolean);

      const res = await window.kimaAPI?.mcp.addCustom({
        name: customName.trim(),
        transport: customMode === 'local' ? 'stdio' : 'http',
        command: customMode === 'local' ? customCommand.trim() : undefined,
        args: customMode === 'local' ? parsedArgs : undefined,
        url: customMode === 'cloud' ? customUrl.trim() : undefined,
        secretValue: customSecret.trim() || undefined,
      });
      await onRefresh();
      if (res && res.status !== 'connected' && res.error) {
        setCustomError(res.error);
        return;
      }
      setShowCustomModal(false);
      setCustomName('');
      setCustomArgs('');
      setCustomUrl('https://');
      setCustomSecret('');
    } catch (err) {
      setCustomError(
        err instanceof Error ? err.message : 'Could not connect custom server.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveCustom = async (serverId: string) => {
    await window.kimaAPI?.mcp.removeCustom(serverId);
    await onRefresh();
  };

  const renderServerCard = (server: McpServerState) => {
    const isBusy = busyId === server.id;
    const isConnected = server.status === 'connected';
    const needsAction = server.status === 'action_needed' || server.status === 'error';

    return (
      <div
        key={server.id}
        data-testid={`customization-card-${server.id}`}
        className="rounded-xl hover:bg-white/[0.04] px-3 py-2.5 transition-colors flex items-center justify-between gap-3"
      >
        <div
          onClick={() => openConfigureDialog(server)}
          className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
        >
          <ConnectorIcon iconId={server.iconId} alt={server.name} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="text-[13.5px] font-medium text-[#F5F5F4] truncate leading-tight">
                {server.name}
              </h3>
              {isConnected && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-white/[0.08] text-[#F5F5F4] text-[10px] font-medium">
                  <Check className="w-2.5 h-2.5" />
                  Connected · {server.toolsCount}
                </span>
              )}
              {needsAction && (
                <span className="inline-flex items-center gap-1 text-[10.5px] text-[#A8A29E]">
                  <AlertCircle className="w-3 h-3" />
                  Setup needed
                </span>
              )}
            </div>
            <p className="text-[12px] text-[#A8A29E] leading-snug line-clamp-1 mt-0.5">
              {server.description}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {server.isCustom && (
            <button
              type="button"
              onClick={() => void handleRemoveCustom(server.id)}
              aria-label={`Remove ${server.name}`}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#A8A29E] hover:text-[#F5F5F4] hover:bg-white/[0.06] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleQuickAction(server)}
            aria-label={isConnected ? `Disconnect ${server.name}` : `Add ${server.name}`}
            title={isConnected ? 'Disconnect' : 'Add & Connect'}
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isConnected
                ? 'bg-white/[0.12] text-[#F5F5F4] hover:bg-white/[0.18]'
                : 'bg-white/[0.06] hover:bg-[#F5F5F4] text-[#F5F5F4] hover:text-[#191918]'
            }`}
          >
            {isBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : isConnected ? (
              <Check className="w-3.5 h-3.5 stroke-[2.2]" />
            ) : (
              <Plus className="w-4 h-4 stroke-[2.2]" />
            )}
          </button>
        </div>
      </div>
    );
  };

  const renderSkillCard = (skill: McpSkillItem, iconId: string) => {
    const isBusy = busyId === skill.id;
    return (
      <div
        key={skill.id}
        data-testid={`customization-skill-${skill.id}`}
        className="rounded-xl hover:bg-white/[0.04] px-3 py-2.5 transition-colors flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <ConnectorIcon iconId={iconId} alt={skill.name} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="text-[13.5px] font-medium text-[#F5F5F4] truncate leading-tight">
                {skill.name}
              </h3>
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-white/[0.07] border border-white/[0.08] text-[#A8A29E] text-[10px] font-medium">
                Skill
              </span>
            </div>
            <p className="text-[12px] text-[#A8A29E] leading-snug line-clamp-1 mt-0.5">
              {skill.description}
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={skill.enabled}
          disabled={isBusy}
          onClick={() => void handleToggleSkill(skill.id, !skill.enabled)}
          aria-label={skill.enabled ? `Disable ${skill.name}` : `Enable ${skill.name}`}
          className={`relative inline-flex items-center w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
            skill.enabled ? 'bg-[#F5F5F4]' : 'bg-[#353532]'
          }`}
        >
          <span
            className={`block w-4 h-4 rounded-full transition-transform ${
              skill.enabled ? 'translate-x-4 bg-[#191918]' : 'translate-x-0 bg-[#A8A29E]'
            }`}
          />
        </button>
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 pt-4 pb-12">
      <div className="max-w-[920px] mx-auto space-y-6">
        {/* Top Customizations Header + Marketplace / Installed Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h1 className="font-kima-serif text-[26px] text-[#F5F5F4] tracking-[-0.015em]">
            Customizations
          </h1>

          <div
            role="tablist"
            aria-label="Customizations view"
            className="inline-flex items-center p-0.5 rounded-xl bg-[#141413] border border-white/[0.08] self-start sm:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'marketplace'}
              onClick={() => setActiveTab('marketplace')}
              className={`h-8 px-3.5 rounded-[9px] text-[12.5px] font-medium transition-colors cursor-pointer ${
                activeTab === 'marketplace'
                  ? 'bg-[#2A2A27] text-[#F5F5F4]'
                  : 'text-[#8E8E87] hover:text-[#DEDED9]'
              }`}
            >
              Marketplace
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'installed'}
              onClick={() => setActiveTab('installed')}
              className={`h-8 px-3.5 rounded-[9px] text-[12.5px] font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'installed'
                  ? 'bg-[#2A2A27] text-[#F5F5F4]'
                  : 'text-[#8E8E87] hover:text-[#DEDED9]'
              }`}
            >
              <span>Installed</span>
              <span className="text-[11px] font-mono px-1.5 py-0.2 rounded bg-white/[0.08]">
                {installedServers.length + installedSkills.length}
              </span>
            </button>
          </div>
        </div>

        {/* Instant Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-[#8E8E87] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customizations..."
            aria-label="Search customizations"
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#222220] border border-white/[0.09] focus:border-white/[0.22] text-[13.5px] text-[#F5F5F4] placeholder:text-[#787872] outline-none transition-colors"
          />
        </div>

        {activeTab === 'marketplace' ? (
          <>
            {/* Featured Hero Banner */}
            {!q && featuredDocsServer && (
              <section
                data-testid="customizations-featured-banner"
                className="rounded-2xl bg-[#222220] border border-white/[0.08] p-5 flex flex-col sm:flex-row items-center justify-between gap-6"
              >
                <div className="flex items-center gap-2.5 shrink-0">
                  <ConnectorIcon iconId="google-docs" alt="Google Docs" size="lg" />
                  <ConnectorIcon iconId="google-sheets" alt="Google Sheets" size="lg" />
                  <ConnectorIcon iconId="google-slides" alt="Google Slides" size="lg" />
                  <ConnectorIcon iconId="google-drive" alt="Google Drive" size="lg" />
                </div>

                <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
                  <div className="text-[11px] uppercase tracking-[0.08em] text-[#A8A29E] font-medium">
                    Featured
                  </div>
                  <h2 className="text-[20px] font-semibold text-[#F5F5F4] leading-tight">
                    {featuredDocsServer.name}
                  </h2>
                  <p className="text-[13px] text-[#A8A29E]">
                    {featuredDocsServer.description} Powered natively with your Google Workspace connection.
                  </p>
                  <div className="flex items-center justify-center sm:justify-start gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyId === featuredDocsServer.id}
                      onClick={() => void handleQuickAction(featuredDocsServer)}
                      className="h-8 px-4 rounded-xl bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {featuredDocsServer.status === 'connected' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#191918]" />
                          <span>Connected</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openConfigureDialog(featuredDocsServer)}
                      className="h-8 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[#F5F5F4] text-[12.5px] font-medium cursor-pointer"
                    >
                      Details
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* 1. Google Workspace */}
            {googleWorkspaceServers.length > 0 && (
              <section className="space-y-3 pt-4 border-t border-white/[0.08]">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#F5F5F4]">
                    Google Workspace
                  </h2>
                  <p className="text-[12px] text-[#A8A29E]">
                    Connect KIMA directly to Docs, Sheets, Slides, Drive, Calendar, and Gmail.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
                  {googleWorkspaceServers.map(renderServerCard)}
                </div>
              </section>
            )}

            {/* 2. Build with Google (MCP Bridges) */}
            {buildWithGoogleServers.length > 0 && (
              <section className="space-y-3 pt-5 border-t border-white/[0.08]">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#F5F5F4]">
                    Build with Google
                  </h2>
                  <p className="text-[12px] text-[#A8A29E]">
                    Connect real Google developer bridges including Chrome DevTools and Firebase.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
                  {buildWithGoogleServers.map(renderServerCard)}
                </div>
              </section>
            )}

            {/* 3. Design & Collaboration */}
            {designServers.length > 0 && (
              <section className="space-y-3 pt-5 border-t border-white/[0.08]">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#F5F5F4]">
                    Design &amp; Collaboration
                  </h2>
                  <p className="text-[12px] text-[#A8A29E]">
                    Design systems, documentation, issue tracking, and team collaboration tools.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
                  {designServers.map(renderServerCard)}
                </div>
              </section>
            )}

            {/* 4. Cloud, Dev & 3D Tools */}
            {cloudDevAnd3dServers.length > 0 && (
              <section className="space-y-3 pt-5 border-t border-white/[0.08]">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#F5F5F4]">
                    Cloud, Dev &amp; 3D Tools
                  </h2>
                  <p className="text-[12px] text-[#A8A29E]">
                    Repositories, databases, deployments, observability, browser automation, and 3D game studios.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
                  {cloudDevAnd3dServers.map(renderServerCard)}
                </div>
              </section>
            )}

            {/* 5. Local & Custom MCP + Workspace Skills */}
            <section className="space-y-3 pt-5 border-t border-white/[0.08]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#F5F5F4]">
                    Local &amp; Custom Integrations
                  </h2>
                  <p className="text-[12px] text-[#A8A29E]">
                    Connect local process bridges or cloud servers securely via encrypted storage.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCustomError(null);
                    setShowCustomModal(true);
                  }}
                  className="h-8 px-3.5 rounded-xl bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.2]" />
                  <span>Add Custom MCP</span>
                </button>
              </div>

              {customServers.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
                  {customServers.map(renderServerCard)}
                </div>
              )}
            </section>

            {/* 6. Built-in Agent Skills (Direct Toggle, No Server Setup) */}
            {filteredSkills.length > 0 && (
              <section
                data-testid="customizations-skills-section"
                className="space-y-3 pt-5 border-t border-white/[0.08]"
              >
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#F5F5F4]">
                    Built-in Skills ({filteredSkills.length})
                  </h2>
                  <p className="text-[12px] text-[#A8A29E]">
                    Instant local agent capabilities enabled directly without an external MCP server.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
                  {filteredSkills.map((sk) =>
                    renderSkillCard(sk, resolveSkillIconId(sk))
                  )}
                </div>
              </section>
            )}

            {/* 7. Saved Workflow Skills (Created via Save as Skill or Record a Skill) */}
            {recordedSkills.length > 0 && (
              <section
                data-testid="customizations-saved-skills-section"
                className="space-y-3 pt-5 border-t border-white/[0.08]"
              >
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#F5F5F4]">
                    Saved Workflow Skills ({recordedSkills.length})
                  </h2>
                  <p className="text-[12px] text-[#A8A29E]">
                    Reusable multi-step skills saved from successful sessions.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {recordedSkills
                    .filter((rs) => matchSearch(rs.name, rs.description))
                    .map((rs) => (
                      <div
                        key={rs.id}
                        className="rounded-xl bg-[#222220] border border-white/[0.08] p-3 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[13px] font-medium text-[#F5F5F4]">
                            <Sparkles className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                            <span className="truncate">{rs.name}</span>
                          </div>
                          <p className="text-[11.5px] text-[#8E8E87] mt-0.5 line-clamp-2">
                            {rs.description}
                          </p>
                          <div className="text-[10.5px] font-mono text-[#787872] mt-1">
                            {rs.steps.length} step(s)
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await window.kimaAPI?.skills?.deleteRecorded?.(rs.id);
                            setRecordedSkills((prev) => prev.filter((x) => x.id !== rs.id));
                          }}
                          aria-label={`Delete ${rs.name}`}
                          className="p-1 text-[#8E8E87] hover:text-white cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                </div>
              </section>
            )}
          </>
        ) : (
          /* Installed Tab */
          <div className="space-y-5">
            {installedServers.length === 0 && installedSkills.length === 0 ? (
              <div className="rounded-2xl bg-[#222220] border border-white/[0.08] p-8 text-center space-y-2">
                <Plug className="w-6 h-6 text-[#8E8E87] mx-auto" />
                <div className="text-[14px] font-medium text-[#F5F5F4]">
                  No customizations installed yet
                </div>
                <p className="text-[12px] text-[#9B9B96]">
                  Switch to Marketplace to connect Google Workspace, GitHub, Figma, Vercel, or custom MCP tools.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('marketplace')}
                  className="h-8 px-4 rounded-xl bg-[#F5F5F4] text-[#191918] text-[12.5px] font-medium cursor-pointer"
                >
                  Browse Marketplace
                </button>
              </div>
            ) : (
              <>
                {installedServers.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="text-[13px] uppercase tracking-[0.06em] text-[#A8A29E] font-medium">
                      Connected Apps &amp; Bridges ({installedServers.length})
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
                      {installedServers.map(renderServerCard)}
                    </div>
                  </section>
                )}
                {installedSkills.length > 0 && (
                  <section className="space-y-3 pt-4 border-t border-white/[0.08]">
                    <h2 className="text-[13px] uppercase tracking-[0.06em] text-[#A8A29E] font-medium">
                      Active Toolkits &amp; Skills ({installedSkills.length})
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
                      {installedSkills.map((sk) =>
                        renderSkillCard(sk, resolveSkillIconId(sk))
                      )}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Configure / Details Modal */}
      {configServer && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSubmitConnect(e)}
            className="w-[540px] max-w-full max-h-[85vh] rounded-2xl bg-[#222220] border border-white/[0.10] shadow-[0_24px_60px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <ConnectorIcon
                  iconId={configServer.iconId}
                  alt={configServer.name}
                  size="sm"
                />
                <div className="min-w-0">
                  <h2 className="text-[15px] font-semibold text-[#F5F5F4] truncate">
                    {configServer.name}
                  </h2>
                  <p className="text-[11.5px] text-[#9B9B96] truncate">
                    {configServer.connectedAccount
                      ? `Signed in as ${configServer.connectedAccount}`
                      : configServer.connectorLabel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfigServerId(null)}
                aria-label="Close configure modal"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {configServer.setupHint && (
                <div className="rounded-xl bg-[#191918] border border-white/[0.07] px-3.5 py-2.5 text-[12px] text-[#C8C8C2]">
                  {configServer.setupHint}
                </div>
              )}

              {configServer.error && (
                <div className="rounded-xl bg-[#191918] border border-white/[0.12] px-3.5 py-2.5 text-[12px] text-[#E7E5E4] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#A8A29E]" />
                  <span>{configServer.error}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#191918] border border-white/[0.07] px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-[12px]">
                  {testResult?.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-[#F5F5F4] shrink-0" />
                  ) : (
                    <Activity className="w-4 h-4 text-[#A8A29E] shrink-0" />
                  )}
                  <span className="text-[#D4D4CE]">
                    {testResult
                      ? `${testResult.statusText}${
                          testResult.latencyMs > 0 ? ` (${testResult.latencyMs}ms)` : ''
                        }`
                      : configServer.status === 'connected'
                        ? `Ready · ${configServer.toolsCount} tool(s)`
                        : 'Not connected'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isTesting}
                  onClick={() => void handleTestConnection()}
                  className="h-7 px-3 rounded-lg bg-[#32322F] hover:bg-[#3F3F3B] text-[12px] text-[#F5F5F4] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {isTesting && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>Test Connection</span>
                </button>
              </div>

              {configServer.transport === 'stdio' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12px] text-[#C8C8C2] mb-1">
                      Command
                    </label>
                    <input
                      type="text"
                      value={cmdOverride}
                      onChange={(e) => setCmdOverride(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] font-mono text-[#F5F5F4] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-[#C8C8C2] mb-1">
                      Arguments
                    </label>
                    <input
                      type="text"
                      value={argsOverride}
                      onChange={(e) => setArgsOverride(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] font-mono text-[#F5F5F4] outline-none"
                    />
                  </div>
                </div>
              )}

              {configServer.authKind !== 'google_native' &&
                configServer.authKind !== 'local_bridge' && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[12px] text-[#C8C8C2] mb-1">
                        Endpoint Address
                      </label>
                      <input
                        type="url"
                        value={urlOverride}
                        onChange={(e) => setUrlOverride(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] font-mono text-[#F5F5F4] outline-none"
                      />
                    </div>

                    {configServer.requiresSecret && (
                      <div>
                        <label className="block text-[12px] text-[#C8C8C2] mb-1">
                          {configServer.secretLabel || 'Personal Access Token'}
                        </label>
                        <input
                          type="password"
                          value={secretInput}
                          onChange={(e) => setSecretInput(e.target.value)}
                          placeholder={
                            configServer.hasSavedSecrets
                              ? 'Encrypted locally — enter new token to update'
                              : 'Optional token if browser login is unavailable'
                          }
                          className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] text-[#F5F5F4] placeholder:text-[#787872] outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}

              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-medium text-[#E6E6E1]">
                    Discovered Tools ({configServer.tools.length})
                  </span>
                </div>

                {configServer.status !== 'connected' ? (
                  <div className="rounded-xl bg-[#191918] border border-white/[0.07] px-3.5 py-3 text-[12px] text-[#8E8E87]">
                    Not connected — connect this integration first to discover live tools.
                  </div>
                ) : configServer.tools.length === 0 ? (
                  <div className="rounded-xl bg-[#191918] border border-white/[0.07] px-3.5 py-3 text-[12px] text-[#8E8E87]">
                    Connected, no tools reported.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {configServer.tools.map((tool) => {
                      const enabled = !configServer.disabledTools.includes(tool.name);
                      return (
                        <div
                          key={tool.name}
                          className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#191918] border border-white/[0.07]"
                        >
                          <div className="min-w-0">
                            <span className="text-[12.5px] font-mono text-[#F5F5F4] truncate block">
                              {tool.name}
                            </span>
                            <p className="text-[11px] text-[#8E8E87] line-clamp-1">
                              {tool.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            onClick={() =>
                              void handleToggleTool(configServer.id, tool.name, !enabled)
                            }
                            className={`w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                              enabled ? 'bg-[#F5F5F4]' : 'bg-[#353532]'
                            }`}
                          >
                            <div
                              className={`w-4 h-4 rounded-full transition-transform ${
                                enabled ? 'translate-x-4 bg-[#191918]' : 'translate-x-0 bg-[#A8A29E]'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-white/[0.07] flex items-center justify-between gap-2 shrink-0 bg-[#1D1D1B]">
              <div>
                {configServer.status === 'connected' && (
                  <button
                    type="button"
                    onClick={() =>
                      void window.kimaAPI?.mcp.disconnect(configServer.id).then(onRefresh)
                    }
                    className="h-9 px-3 rounded-lg text-[12.5px] text-[#f87171] hover:bg-white/[0.06] cursor-pointer"
                  >
                    Disconnect
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfigServerId(null)}
                  className="h-9 px-3.5 rounded-lg text-[13px] text-[#9B9B96] hover:text-white cursor-pointer"
                >
                  Close
                </button>
                {configServer.supportsOAuth &&
                  configServer.authKind === 'oauth_or_token' && (
                    <button
                      type="button"
                      disabled={busyId === configServer.id}
                      onClick={(e) => void handleSubmitConnect(e, true)}
                      className="h-9 px-3.5 rounded-lg bg-[#32322F] hover:bg-[#3D3D39] text-[#F5F5F4] text-[12.5px] font-medium cursor-pointer"
                    >
                      Sign in with Browser
                    </button>
                  )}
                <button
                  type="submit"
                  disabled={busyId === configServer.id}
                  className="h-9 px-4 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[13px] font-medium cursor-pointer inline-flex items-center gap-1.5"
                >
                  {busyId === configServer.id && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>
                    {configServer.status === 'connected' ? 'Reconnect' : 'Connect'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Guided Local Bridge Setup Modal */}
      {bridgeGuideServer && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-[460px] max-w-full rounded-2xl bg-[#222220] border border-white/[0.10] shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <ConnectorIcon
                  iconId={bridgeGuideServer.iconId}
                  alt={bridgeGuideServer.name}
                  size="sm"
                />
                <div>
                  <h2 className="text-[15px] font-semibold text-[#F5F5F4]">
                    Start {bridgeGuideServer.name} Bridge
                  </h2>
                  <p className="text-[11.5px] text-[#9B9B96]">
                    {bridgeGuideServer.connectorLabel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBridgeGuideId(null)}
                aria-label="Close bridge guide"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#191918] border border-white/[0.12] p-3 text-[12px] text-[#E7E5E4]">
              {bridgeGuideServer.error || bridgeGuideServer.setupHint}
            </div>

            {bridgeGuideServer.setupSteps && (
              <ol className="space-y-2 text-[12.5px] text-[#D4D4CE] pl-1">
                {bridgeGuideServer.setupSteps.map((step, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-white/[0.08] text-[#F5F5F4] text-[11px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span className="leading-snug">{step}</span>
                  </li>
                ))}
              </ol>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  const s = bridgeGuideServer;
                  setBridgeGuideId(null);
                  openConfigureDialog(s);
                }}
                className="text-[12px] text-[#9B9B96] hover:text-white cursor-pointer"
              >
                Advanced Settings
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBridgeGuideId(null)}
                  className="h-9 px-3.5 rounded-lg text-[13px] text-[#9B9B96] hover:text-white cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={busyId === bridgeGuideServer.id}
                  onClick={() => void handleRetryBridge()}
                  className="h-9 px-4 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[13px] font-medium cursor-pointer inline-flex items-center gap-1.5"
                >
                  {busyId === bridgeGuideServer.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Retry Connection</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Custom Connector Modal (Cloud Server vs Local Tool — Zero transport jargon) */}
      {showCustomModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleAddCustomMcp(e)}
            className="w-[460px] max-w-full rounded-2xl bg-[#222220] border border-white/[0.10] shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Plug className="w-4 h-4 text-[#F5F5F4]" />
                <h2 className="text-[15px] font-semibold text-[#F5F5F4]">
                  Add Custom Integration
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                aria-label="Close Add Custom Integration"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] text-[#C8C8C2] mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g., Godot Bridge or Team Connector"
                className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] text-[#F5F5F4] outline-none"
              />
            </div>

            <div>
              <label className="block text-[12px] text-[#C8C8C2] mb-1">
                Integration Type
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#191918] border border-white/[0.08]">
                {(
                  [
                    ['local', 'Local Tool'],
                    ['cloud', 'Cloud Server'],
                  ] as Array<[CustomMode, string]>
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCustomMode(m)}
                    className={`h-7 rounded-lg text-[12px] font-medium cursor-pointer transition-colors ${
                      customMode === m
                        ? 'bg-[#353532] text-[#F5F5F4]'
                        : 'text-[#9B9B96] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {customMode === 'local' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-[12px] text-[#C8C8C2] mb-1">
                    Executable Command
                  </label>
                  <input
                    type="text"
                    value={customCommand}
                    onChange={(e) => setCustomCommand(e.target.value)}
                    placeholder="npx.cmd or node"
                    className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] font-mono text-[#F5F5F4] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[12px] text-[#C8C8C2] mb-1">
                    Arguments
                  </label>
                  <input
                    type="text"
                    value={customArgs}
                    onChange={(e) => setCustomArgs(e.target.value)}
                    placeholder="-y my-mcp-package"
                    className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] font-mono text-[#F5F5F4] outline-none"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-[12px] text-[#C8C8C2] mb-1">
                    Server Address
                  </label>
                  <input
                    type="url"
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="https://connector.example.com/mcp"
                    className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] font-mono text-[#F5F5F4] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[12px] text-[#C8C8C2] mb-1">
                    Access Token (encrypted locally via DPAPI)
                  </label>
                  <input
                    type="password"
                    value={customSecret}
                    onChange={(e) => setCustomSecret(e.target.value)}
                    placeholder="Optional bearer token"
                    className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] text-[#F5F5F4] outline-none"
                  />
                </div>
              </div>
            )}

            {customError && (
              <div className="rounded-xl bg-[#191918] border border-white/[0.14] px-3 py-2 text-[12px] text-[#F5F5F4]">
                {customError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                className="h-9 px-3.5 rounded-lg text-[13px] text-[#9B9B96] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === 'custom-adding'}
                className="h-9 px-4 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[13px] font-medium cursor-pointer"
              >
                {busyId === 'custom-adding' ? 'Connecting...' : 'Add & Connect'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
