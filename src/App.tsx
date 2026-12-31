import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, FolderKanban, HelpCircle, Upload, X } from 'lucide-react';
import { ArtifactsView } from './components/ArtifactsView';
import { AutomationsView } from './components/AutomationsView';
import { ChatView } from './components/ChatView';
import {
  CodeWorkspacePane,
  type CodePanelKind,
  type CodePlanStep,
  type CodeTaskEntry,
} from './components/code/CodeWorkspacePane';
import {
  CoworkRightPane,
  type CoworkProgressStep,
} from './components/cowork/CoworkRightPane';
import { PluginsView } from './components/PluginsView';
import { ProjectsView } from './components/ProjectsView';
import {
  type ComposerModeHint,
  PromptComposer,
} from './components/PromptComposer';
import { FilePreviewModal } from './components/FilePreviewModal';
import { QuickSearchModal } from './components/QuickSearchModal';
import { RecordSkillModal } from './components/RecordSkillModal';
import { RewindDiffModal } from './components/RewindDiffModal';
import { type SettingsSectionId, SettingsModal } from './components/SettingsModal';
import { SideQuestionDrawer } from './components/SideQuestionDrawer';
import { type MainWorkspaceView, Sidebar } from './components/Sidebar';
import { SignInScreen } from './components/SignInScreen';
import { SketchModal } from './components/SketchModal';
import { KimaStudioPane } from './components/studio/KimaStudioPane';
import { TeamMonitorDrawer } from './components/TeamMonitorDrawer';
import { TitleBar } from './components/TitleBar';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { WelcomeLaunch } from './components/WelcomeLaunch';
import { WelcomeScreen } from './components/WelcomeScreen';
import { DEFAULT_EFFORT_LEVEL, DEFAULT_MODEL_ID } from './config/models';
import {
  DEFAULT_KIMA_SETTINGS,
  deleteConversation,
  loadConversations,
  loadSettings,
  renameConversation,
  saveConversation,
  saveSettings,
  togglePinConversation,
} from './services/storageService';
import { executeStreamingChat } from './services/thinking/streamClient';
import type { LiveThinkingState } from './services/thinking/thinkingTypes';
import { inspectAttachedFileSmart } from './services/videoFrameExtractor';
import type {
  AppLanguage,
  ApprovalResolutionPayload,
  AttachmentItem,
  AutonomyLevel,
  BrowserPageContext,
  ChatMessage,
  CitationPill,
  ClarificationCardData,
  CodeDiffPayload,
  Conversation,
  CoworkScheduleProposal,
  DevTerminalLogEntry,
  EffortLevel,
  GitWorkspaceStatus,
  KimaSettings,
  LensMode,
  McpServerState,
  McpSkillItem,
  McpToolInvocationRecord,
  MemoryUpdateNotice,
  NotebookSourceBrief,
  ProjectItem,
  PulseAlert,
  QueueItem,
  RewindPreviewPayload,
  ScheduledTaskItem,
  SlideCardItem,
  StudioArtifact,
  StudioArtifactKind,
  SubAgentRecord,
  UserProfile,
  WorkType,
} from './types/app';

export const App: React.FC = () => {
  const [authReady, setAuthReady] = useState(false);
  const [hasCompletedLaunch, setHasCompletedLaunch] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [lensMode, setLensMode] = useState<LensMode>('developer');
  const [activeView, setActiveView] = useState<MainWorkspaceView>('chat');

  // Parallel Split View + Drag-to-Split state
  const [isSplitViewOpen, setIsSplitViewOpen] = useState(false);
  const [splitConversationId, setSplitConversationId] = useState<string | null>(null);
  const [draggingConvId, setDraggingConvId] = useState<string | null>(null);
  const [devLogs, setDevLogs] = useState<DevTerminalLogEntry[]>([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] =
    useState<SettingsSectionId>('account');
  const [isQuickSearchOpen, setIsQuickSearchOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isDragOverWindow, setIsDragOverWindow] = useState(false);

  // Studio split-pane (strictly closed by default until opened in active chat/action!)
  const [artifacts, setArtifacts] = useState<StudioArtifact[]>([]);
  const [transientBrowserTabs, setTransientBrowserTabs] = useState<StudioArtifact[]>([]);
  const [studioTabIds, setStudioTabIds] = useState<string[]>([]);
  const [activeStudioTabId, setActiveStudioTabId] = useState<string | null>(null);
  const [isStudioExpanded, setIsStudioExpanded] = useState(false);
  const [chatSplitPct, setChatSplitPct] = useState(46);
  const [isResizingSplit, setIsResizingSplit] = useState(false);

  // Browser context + Video modal state
  const [browserContext, setBrowserContext] = useState<BrowserPageContext | null>(null);
  const [videoModal, setVideoModal] = useState<{
    attachment: AttachmentItem;
    startSec: number;
  } | null>(null);
  const [sketchOpen, setSketchOpen] = useState(false);
  const [recordSkillOpen, setRecordSkillOpen] = useState(false);

  // Autonomous Modes, Queue & Steer, Pulse, Notebook Brief, Live Voice Orb, Drawers
  const [teamMode, setTeamMode] = useState(false);
  const [sideQuestionOpen, setSideQuestionOpen] = useState(false);
  const [teamMonitorOpen, setTeamMonitorOpen] = useState(false);
  const [filePreviewTarget, setFilePreviewTarget] = useState<{
    filePath: string;
    content: string;
    extension: string;
  } | null>(null);
  const [rewindModalState, setRewindModalState] = useState<{
    messageId: string;
    preview: RewindPreviewPayload;
  } | null>(null);
  const [isApplyingRewind, setIsApplyingRewind] = useState(false);
  const [goalMode, setGoalMode] = useState(false);
  const [interviewFirst, setInterviewFirst] = useState(false);
  const [deepResearch, setDeepResearch] = useState(false);
  const [strictSourcesOnly, setStrictSourcesOnly] = useState(false);
  const [reviewOutlineFirst, setReviewOutlineFirst] = useState(false);
  const [autonomyLevel, setAutonomyLevel] = useState<AutonomyLevel>('default');
  const [queuedItems, setQueuedItems] = useState<QueueItem[]>([]);
  const [pulseAlerts, setPulseAlerts] = useState<PulseAlert[]>([]);
  const [sourceBrief, setSourceBrief] = useState<NotebookSourceBrief | null>(null);
  const [liveVoiceActive, setLiveVoiceActive] = useState(false);
  const [liveVoiceShareScreen, setLiveVoiceShareScreen] = useState(false);
  const [popoutTargetId] = useState<string | null>(() => {
    const h = window.location.hash || '';
    if (h.startsWith('#popout=')) {
      return decodeURIComponent(h.slice('#popout='.length));
    }
    return null;
  });

  // Cowork state
  const [coworkPermission, setCoworkPermission] = useState<'ask' | 'auto'>('ask');
  const [coworkOverviewOpen, setCoworkOverviewOpen] = useState(false);

  // Code workspace state (Real Git + Terminal + Stackable 5 Panels)
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [gitStatus, setGitStatus] = useState<GitWorkspaceStatus | null>(null);
  const [autoAcceptEdits, setAutoAcceptEdits] = useState(false);
  const [codePaneOpen, setCodePaneOpen] = useState(false);
  const [codePanels, setCodePanels] = useState<CodePanelKind[]>([
    'diff',
    'terminal',
  ]);
  const [codePreviewHtml, setCodePreviewHtml] = useState('');
  const [codePreviewUrl, setCodePreviewUrl] = useState('');
  const [codeTasks, setCodeTasks] = useState<CodeTaskEntry[]>([]);
  const [codePlanSteps, setCodePlanSteps] = useState<CodePlanStep[]>([]);

  const [scheduledTasks, setScheduledTasks] = useState<ScheduledTaskItem[]>([]);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  const [settings, setSettings] = useState<KimaSettings>(DEFAULT_KIMA_SETTINGS);
  const [selectedModelId, setSelectedModelId] = useState(DEFAULT_MODEL_ID);
  const [effortLevel, setEffortLevel] = useState<EffortLevel>(
    DEFAULT_EFFORT_LEVEL
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [tempConversation, setTempConversation] = useState<Conversation | null>(
    null
  );
  const [isTemporaryChat, setIsTemporaryChat] = useState(false);

  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [mcpServers, setMcpServers] = useState<McpServerState[]>([]);
  const [mcpSkills, setMcpSkills] = useState<McpSkillItem[]>([]);

  const [navHistory, setNavHistory] = useState<Array<string | null>>([null]);
  const [navIndex, setNavIndex] = useState(0);
  const navHistoryRef = useRef(navHistory);
  const navIndexRef = useRef(navIndex);
  navHistoryRef.current = navHistory;
  navIndexRef.current = navIndex;

  const [isComposerFocused, setIsComposerFocused] = useState(false);
  const [attentionSignal, setAttentionSignal] = useState(0);
  const [focusComposerSignal, setFocusComposerSignal] = useState(0);

  const [activeModeHint, setActiveModeHint] = useState<ComposerModeHint>(null);
  const [composerStatusNotice, setComposerStatusNotice] = useState<string | null>(
    null
  );
  const [pendingAttachments, setPendingAttachments] = useState<
    AttachmentItem[]
  >([]);
  const [liveThinking, setLiveThinking] = useState<LiveThinkingState | null>(
    null
  );

  const streamAbortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const activeConversationId = navHistory[navIndex] ?? null;

  useEffect(() => {
    if (!isResizingSplit) return;
    const onMove = (e: MouseEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const sidebarWidth = isSidebarOpen ? 260 : 0;
      const available = rect.width - sidebarWidth;
      if (available <= 0) return;
      const relX = e.clientX - (rect.left + sidebarWidth);
      const pct = Math.round((relX / available) * 100);
      setChatSplitPct(Math.max(30, Math.min(64, pct)));
    };
    const onUp = () => setIsResizingSplit(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isResizingSplit, isSidebarOpen]);

  const refreshProjects = useCallback(async () => {
    if (!window.kimaAPI?.projects) return;
    const list = await window.kimaAPI.projects.list();
    setProjects(list);
  }, []);

  const refreshMcp = useCallback(async () => {
    if (!window.kimaAPI?.mcp) return;
    const [servers, skills] = await Promise.all([
      window.kimaAPI.mcp.listServers(),
      window.kimaAPI.mcp.listSkills(),
    ]);
    setMcpServers(servers);
    setMcpSkills(skills);
  }, []);

  const refreshArtifacts = useCallback(async () => {
    if (!window.kimaAPI?.studio) return;
    const list = await window.kimaAPI.studio.listArtifacts('');
    setArtifacts(list);
  }, []);

  const refreshScheduledTasks = useCallback(async () => {
    if (!window.kimaAPI?.scheduler) return;
    const list = await window.kimaAPI.scheduler.listTasks();
    setScheduledTasks(list);
  }, []);

  const refreshPulse = useCallback(async () => {
    if (!window.kimaAPI?.pulse) return;
    const alerts = await window.kimaAPI.pulse.getAlerts();
    setPulseAlerts(alerts || []);
  }, []);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        if (window.kimaAPI?.auth) {
          const authState = await window.kimaAPI.auth.getState();
          if (mounted) {
            setUser(authState.user);
            setHasCompletedLaunch(authState.hasCompletedLaunch);
            setGoogleConfigured(authState.googleConfigured);
          }
        } else if (mounted) {
          setHasCompletedLaunch(false);
          setUser(null);
        }

        const [loadedConvs, loadedSettings] = await Promise.all([
          loadConversations(),
          loadSettings(),
        ]);

        if (mounted) {
          setConversations(loadedConvs);
          setSettings(loadedSettings);
          setSelectedModelId(loadedSettings.selectedModelId || DEFAULT_MODEL_ID);
          setEffortLevel(loadedSettings.effortLevel || DEFAULT_EFFORT_LEVEL);
          setLensMode(
            loadedSettings.interfaceLayout ||
              loadedSettings.lensPreference ||
              'developer'
          );
          setAutonomyLevel(loadedSettings.autonomyLevel || 'default');
          setStrictSourcesOnly(Boolean(loadedSettings.strictSourcesOnly));
          setReviewOutlineFirst(Boolean(loadedSettings.reviewOutlineFirst));
        }

        await Promise.all([
          refreshProjects(),
          refreshMcp(),
          refreshArtifacts(),
          refreshScheduledTasks(),
          refreshPulse(),
        ]);
      } finally {
        if (mounted) setAuthReady(true);
      }
    };
    void init();
    return () => {
      mounted = false;
    };
  }, [refreshProjects, refreshMcp, refreshArtifacts, refreshScheduledTasks]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void loadConversations(searchQuery).then(setConversations);
    }, 100);
    return () => window.clearTimeout(handle);
  }, [searchQuery]);

  useEffect(() => {
    if (activeFolder || projects[0]?.workspaceRoot) {
      const target = activeFolder || projects[0]?.workspaceRoot || null;
      if (target && !activeFolder) setActiveFolder(target);
      if (target) {
        void window.kimaAPI?.code
          .getGitStatus(target)
          .then(setGitStatus)
          .catch(() => setGitStatus(null));
      }
    }
  }, [activeFolder, projects]);

  const refreshGitStatus = useCallback(async () => {
    if (!activeFolder) return;
    const status = await window.kimaAPI?.code.getGitStatus(activeFolder);
    if (status) setGitStatus(status);
  }, [activeFolder]);

  useEffect(() => {
    const api = window.kimaAPI?.code;
    if (!api) return;
    return api.onTerminalData((evt) => {
      setDevLogs((prev) => [
        ...prev.slice(-150),
        {
          id: `tlog-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          stream: evt.stream || 'stdout',
          text: evt.text,
          ts: Date.now(),
        },
      ]);
    });
  }, []);

  useEffect(() => {
    const anyRightPaneOpen =
      studioTabIds.length > 0 ||
      (lensMode === 'developer' && codePaneOpen) ||
      (lensMode === 'knowledge' && coworkOverviewOpen);
    if (anyRightPaneOpen && isSidebarOpen && window.innerWidth < 1440) {
      setIsSidebarOpen(false);
    }
  }, [studioTabIds.length, lensMode, codePaneOpen, coworkOverviewOpen, isSidebarOpen]);

  useEffect(() => {
    void refreshArtifacts();
    if (lensMode === 'developer') {
      void refreshProjects();
      if (activeFolder) void refreshGitStatus();
    }
  }, [lensMode, refreshArtifacts, refreshProjects, activeFolder, refreshGitStatus]);

  useEffect(() => {
    if (isQuickSearchOpen) {
      void refreshArtifacts();
      void refreshProjects();
    }
  }, [isQuickSearchOpen, refreshArtifacts, refreshProjects]);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const showNotice = useCallback((msg: string) => {
    setComposerStatusNotice(msg);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setComposerStatusNotice(null);
    }, 3600);
  }, []);

  const pushNavTarget = useCallback((targetId: string | null) => {
    const sliced = navHistoryRef.current.slice(0, navIndexRef.current + 1);
    if (sliced[sliced.length - 1] === targetId) return;
    const next = [...sliced, targetId];
    navHistoryRef.current = next;
    navIndexRef.current = next.length - 1;
    setNavHistory(next);
    setNavIndex(next.length - 1);
  }, []);

  const activeConversation = isTemporaryChat
    ? tempConversation
    : conversations.find((c) => c.id === activeConversationId) ?? null;

  const resolvedProjectId =
    activeConversation?.projectId !== undefined
      ? activeConversation.projectId
      : activeProjectId;
  const activeProject =
    projects.find((p) => p.id === resolvedProjectId) ?? null;

  const studioOpenTabs = useMemo(() => {
    const merged = [...artifacts, ...transientBrowserTabs];
    return studioTabIds
      .map((id) => merged.find((a) => a.id === id))
      .filter((a): a is StudioArtifact => Boolean(a));
  }, [studioTabIds, artifacts, transientBrowserTabs]);
  const isStudioOpen = studioOpenTabs.length > 0;
  const effectiveFolder =
    activeConversation?.folderPath ??
    activeFolder ??
    activeProject?.workspaceRoot ??
    null;

  const canGoBack =
    activeView === 'chat' && !isTemporaryChat && navIndex > 0;
  const canGoForward =
    activeView === 'chat' &&
    !isTemporaryChat &&
    navIndex < navHistory.length - 1;

  const handleGoBack = () => {
    if (canGoBack) setNavIndex((i) => i - 1);
  };

  const handleGoForward = () => {
    if (canGoForward) setNavIndex((i) => i + 1);
  };

  const handleCancelStream = useCallback(() => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setLiveThinking(null);
  }, []);

  const handleNewChat = useCallback((overrideProjectId?: string | null) => {
    handleCancelStream();
    setActiveView('chat');
    if (overrideProjectId !== undefined) {
      setActiveProjectId(overrideProjectId);
    }
    setIsTemporaryChat(false);
    setTempConversation(null);
    setActiveModeHint(null);
    setStudioTabIds([]);
    setActiveStudioTabId(null);
    setIsStudioExpanded(false);
    setCoworkOverviewOpen(false);
    setCodePaneOpen(false);
    pushNavTarget(null);
    setFocusComposerSignal((n) => n + 1);
  }, [handleCancelStream, pushNavTarget]);

  // Global keyboard shortcuts: Ctrl+N (New), Ctrl+K (Quick Search), Ctrl+, (Settings), Escape (Stop)
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const isMod = e.ctrlKey || e.metaKey;
      if (isMod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewChat();
        return;
      }
      if (isMod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsQuickSearchOpen((prev) => !prev);
        return;
      }
      if (isMod && e.key === ',') {
        e.preventDefault();
        setSettingsSection('account');
        setIsSettingsOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape' && streamAbortRef.current) {
        e.preventDefault();
        handleCancelStream();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, handleNewChat, handleCancelStream]);

  const handleSelectConversation = (id: string) => {
    handleCancelStream();
    setActiveView('chat');
    setIsTemporaryChat(false);
    setTempConversation(null);
    const chosen = conversations.find((c) => c.id === id);
    if (chosen?.projectId) {
      setActiveProjectId(chosen.projectId);
    }
    if (chosen?.folderPath) {
      setActiveFolder(chosen.folderPath);
    }
    const hasDevArtifacts = chosen?.messages?.some((m) =>
      Boolean(m.executionTrace || m.livePreviews?.length || m.inlineDiffs?.length)
    );
    if (
      hasDevArtifacts ||
      chosen?.lensPreference === 'developer' ||
      chosen?.workspaceMode === 'code' ||
      chosen?.gitBranch
    ) {
      setLensMode('developer');
    } else if (chosen?.lensPreference === 'knowledge' || chosen?.workspaceMode === 'cowork') {
      setLensMode('knowledge');
    }
    pushNavTarget(id);
  };

  const handleToggleTemporaryChat = () => {
    handleCancelStream();
    setActiveView('chat');
    setIsTemporaryChat((prev) => {
      const next = !prev;
      setTempConversation(null);
      if (!next) pushNavTarget(null);
      return next;
    });
  };

  const handleRenameConversation = (id: string, title: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title } : c))
    );
    void renameConversation(id, title);
  };

  const handleTogglePinConversation = (id: string, pinned: boolean) => {
    setConversations((prev) => {
      const updated = prev.map((c) => (c.id === id ? { ...c, pinned } : c));
      return [...updated].sort((a, b) => {
        const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
        return pinDiff !== 0 ? pinDiff : b.updatedAt - a.updatedAt;
      });
    });
    void togglePinConversation(id, pinned);
  };

  const handleToggleArchiveConversation = (id: string, archived: boolean) => {
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, archived };
        void saveConversation(next);
        return next;
      })
    );
  };

  const handleMarkAllRead = () => {
    setConversations((prev) =>
      prev.map((c) => {
        if (!c.unread) return c;
        const next = { ...c, unread: false };
        void saveConversation(next);
        return next;
      })
    );
  };

  const handleReorderConversation = (id: string, direction: 'up' | 'down') => {
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === id);
      if (idx < 0) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy.map((c, orderIdx) => {
        const next = { ...c, manualOrder: orderIdx };
        void saveConversation(next);
        return next;
      });
    });
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    setNavHistory((prev) => {
      const filtered = prev.map((item) => (item === id ? null : item));
      return filtered.length > 0 ? filtered : [null];
    });
    void deleteConversation(id);
  };

  const handleUpdateSettings = async (patch: Partial<KimaSettings>) => {
    const res = await saveSettings(patch);
    if (res.settings) {
      setSettings(res.settings);
      setSelectedModelId(res.settings.selectedModelId || DEFAULT_MODEL_ID);
      setEffortLevel(res.settings.effortLevel || DEFAULT_EFFORT_LEVEL);
      if (res.settings.autonomyLevel) {
        setAutonomyLevel(res.settings.autonomyLevel);
      }
      if (patch.interfaceLayout || patch.lensPreference) {
        setLensMode(
          res.settings.interfaceLayout ||
            res.settings.lensPreference ||
            'developer'
        );
      }
    } else {
      setSettings((prev) => ({ ...prev, ...patch }));
    }
    return { hotkeyApplied: res.hotkeyApplied };
  };

  const handleSelectModel = (modelId: string) => {
    setSelectedModelId(modelId);
    void handleUpdateSettings({ selectedModelId: modelId });
  };

  const handleSelectEffort = (effort: EffortLevel) => {
    setEffortLevel(effort);
    void handleUpdateSettings({ effortLevel: effort });
  };

  const handleUpdateAccount = async (patch: {
    callName?: string;
    greetByName?: boolean;
    workType?: WorkType;
  }) => {
    const updated = await window.kimaAPI?.auth.updateAccount(patch);
    if (updated) {
      setUser(updated);
    } else {
      setUser((prev) => (prev ? { ...prev, ...patch } : prev));
    }
  };

  const handleLogout = async () => {
    handleCancelStream();
    await window.kimaAPI?.auth.signOut();
    setUser(null);
    setHasCompletedLaunch(true);
    setIsSidebarOpen(false);
    setIsSettingsOpen(false);
    setActiveView('chat');
    await refreshMcp();
  };

  const handleConnectIntegrationFromUi = useCallback(
    async (serverId: string) => {
      const res = await window.kimaAPI?.mcp.connect({
        serverId,
        useOAuth: true,
      });
      await refreshMcp();
      if (res && res.status !== 'connected') {
        setIsSettingsOpen(false);
        setActiveView('plugins');
      }
    },
    [refreshMcp]
  );

  const handleResolveApproval = useCallback(
    (approvalId: string, payload: boolean | ApprovalResolutionPayload) => {
      void window.kimaAPI?.engine.resolveApproval(approvalId, payload);
    },
    []
  );

  const openArtifactInStudio = useCallback((artifact: StudioArtifact) => {
    if (artifact.kind === 'diff' || artifact.kind === 'preview' || artifact.kind === 'browser') {
      setLensMode('developer');
    } else if (
      artifact.kind === 'doc' ||
      artifact.kind === 'sheet' ||
      artifact.kind === 'slides' ||
      artifact.kind === 'mindmap' ||
      artifact.kind === 'flashcards' ||
      artifact.kind === 'quiz' ||
      artifact.kind === 'infographic' ||
      artifact.kind === 'audio_overview'
    ) {
      setLensMode('knowledge');
    }
    setArtifacts((prev) => {
      const idx = prev.findIndex((a) => a.id === artifact.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = artifact;
        return next;
      }
      return [artifact, ...prev];
    });
    setStudioTabIds((prev) =>
      prev.includes(artifact.id) ? prev : [...prev, artifact.id]
    );
    setActiveStudioTabId(artifact.id);
  }, []);

  useEffect(() => {
    if (!window.kimaAPI?.studio?.onDockBack) return;
    return window.kimaAPI.studio.onDockBack((artifactId) => {
      const found = artifacts.find((a) => a.id === artifactId);
      if (found) openArtifactInStudio(found);
    });
  }, [artifacts, openArtifactInStudio]);

  const openBuiltInBrowserTab = useCallback(
    (initialUrl = 'http://127.0.0.1:5173') => {
      try {
        const parsed = new URL(initialUrl);
        const isLoopback =
          parsed.protocol === 'http:' &&
          (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
        if (!isLoopback) {
          void window.kimaAPI?.app.openExternal(parsed.toString());
          showNotice('External links open in your default Windows browser.');
          return;
        }
      } catch {
        // non-URL strings default cleanly to local preview
        initialUrl = 'http://127.0.0.1:5173';
      }

      const existing = transientBrowserTabs[0];
      if (existing) {
        setStudioTabIds((prev) =>
          prev.includes(existing.id) ? prev : [...prev, existing.id]
        );
        setActiveStudioTabId(existing.id);
        return;
      }
      const now = Date.now();
      const browserTab: StudioArtifact = {
        id: `browser-${now}`,
        title: 'Local Preview',
        kind: 'browser',
        tag: 'Local',
        currentVersion: 1,
        versions: [
          {
            id: `bver-${now}`,
            artifactId: `browser-${now}`,
            versionNumber: 1,
            content: initialUrl,
            createdAt: now,
          },
        ],
        comments: [],
        createdAt: now,
        updatedAt: now,
      };
      setTransientBrowserTabs([browserTab]);
      setStudioTabIds((prev) => [...prev, browserTab.id]);
      setActiveStudioTabId(browserTab.id);
    },
    [transientBrowserTabs, showNotice]
  );

  const handleToggleStudioArtifact = useCallback(
    (artifactId: string) => {
      if (studioTabIds.includes(artifactId) && activeStudioTabId === artifactId) {
        setStudioTabIds((prev) => prev.filter((id) => id !== artifactId));
        setActiveStudioTabId(null);
        return;
      }
      const found = [...artifacts, ...transientBrowserTabs].find(
        (a) => a.id === artifactId
      );
      if (found) {
        openArtifactInStudio(found);
      }
    },
    [artifacts, transientBrowserTabs, studioTabIds, activeStudioTabId, openArtifactInStudio]
  );

  const handleCreateStudioTab = useCallback(
    async (kind: StudioArtifactKind) => {
      if (kind === 'browser') {
        openBuiltInBrowserTab();
        return;
      }
      if (!window.kimaAPI?.studio) return;
      const defaultTitle =
        kind === 'slides'
          ? 'Untitled Presentation'
          : kind === 'sheet'
            ? 'Project Data Sheet'
            : kind === 'mindmap'
              ? 'Concept Mind Map'
              : kind === 'flashcards'
                ? 'Study Flashcards'
                : kind === 'quiz'
                  ? 'Knowledge Quiz'
                  : kind === 'infographic'
                    ? 'Verified Infographic'
                    : kind === 'audio_overview'
                      ? 'Audio Overview'
                      : kind === 'preview'
                        ? 'Interactive Canvas'
                        : kind === 'diff'
                          ? 'Code Diff Review'
                          : 'Untitled KIMA Doc';
      const defaultContentByKind = () => {
        if (kind === 'sheet') {
          return JSON.stringify({
            title: 'Project Data Tracker',
            sheets: [
              {
                name: 'Tasks',
                columns: ['Deliverable', 'Priority', 'Status', 'Owner'],
                rows: [
                  ['Core Workspace Architecture', 'High', 'Done', 'KIMA'],
                  ['Grounded Source Verification', 'Medium', 'In Progress', 'KIMA'],
                ],
              },
            ],
          });
        }
        if (kind === 'mindmap') {
          return JSON.stringify({
            id: 'root',
            label: activeProject?.name || 'KIMA Workspace',
            children: [
              {
                id: 'mm-1',
                label: 'Research Sources',
                children: [{ id: 'mm-1a', label: 'Verified Facts' }],
              },
              {
                id: 'mm-2',
                label: 'Engineering',
                children: [{ id: 'mm-2a', label: 'Checkpoints & Audit' }],
              },
            ],
          });
        }
        if (kind === 'flashcards') {
          return JSON.stringify([
            {
              id: 'fc-1',
              front: 'What powers KIMA Studio Sheet export?',
              back: 'Pure JavaScript OOXML (.xlsx) serialization into Output/ with zero Python.',
              hint: 'Check Sheet Studio',
            },
          ]);
        }
        if (kind === 'quiz') {
          return JSON.stringify([
            {
              id: 'q-1',
              question: 'How does KIMA verify code changes before committing?',
              options: [
                '1-Click Shadow Checkpoints & Security Audit',
                'Skipping diff review',
              ],
              correctIndex: 0,
              hint: 'Check Code Developer Workspace',
              explanation: 'Shadow checkpoints + Audit inspect files locally before changes.',
            },
          ]);
        }
        if (kind === 'infographic') {
          return JSON.stringify({
            title: defaultTitle,
            subtitle: 'Verified Studio Summary',
            stats: [
              { label: 'Workspace Modes', value: '3', detail: 'Chat · Cowork · Code' },
              { label: 'Python Files', value: '0', detail: 'Pure TS / Node / Electron' },
            ],
            takeaways: ['Every metric traces cleanly back to workspace evidence.'],
          });
        }
        if (kind === 'audio_overview') {
          return JSON.stringify({
            title: defaultTitle,
            subtitle: 'Two-host interactive briefing',
            turns: [
              { speaker: 'Host A', text: 'Let us walk through the active notes and key architecture decisions.' },
              { speaker: 'Host B', text: 'Click Interrupt & Ask anytime to explore a specific section deeper.' },
            ],
          });
        }
        if (kind === 'preview') {
          return '<!doctype html><html><body style="font-family:system-ui;background:#191918;color:#f5f5f4;padding:32px"><h2>KIMA Interactive Canvas</h2><p>Ready for Sites, Comics, HTML, or UI prototyping.</p></body></html>';
        }
        if (kind === 'doc') {
          return `# ${defaultTitle}\n\nStart writing or highlight any paragraph to ask KIMA to refine it.`;
        }
        if (kind === 'diff') {
          return '// Select or ask KIMA to propose changes to a project file.';
        }
        return '';
      };

      const created = await window.kimaAPI.studio.saveArtifact({
        title: defaultTitle,
        kind,
        tag:
          kind === 'slides'
            ? 'Deck'
            : kind === 'sheet'
              ? 'Excel'
              : kind === 'mindmap'
                ? 'Mind Map'
                : kind === 'flashcards'
                  ? 'Cards'
                  : kind === 'quiz'
                    ? 'Quiz'
                    : kind === 'infographic'
                      ? 'Stats'
                      : kind === 'audio_overview'
                        ? 'Audio'
                        : kind === 'preview'
                          ? 'HTML'
                          : kind === 'diff'
                            ? 'Patch'
                            : 'Notes',
        projectId: activeProjectId,
        conversationId: activeConversationId,
        content: defaultContentByKind(),
        slides:
          kind === 'slides'
            ? [
                {
                  id: `sl-${Date.now()}`,
                  title: defaultTitle,
                  subtitle: 'Created in KIMA Studio',
                  bullets: ['Add key takeaways', 'Pin @KIMA comments on any slide'],
                  layout: 'cover',
                  theme: 'pine',
                },
              ]
            : undefined,
      });
      openArtifactInStudio(created);
    },
    [activeProjectId, activeConversationId, openArtifactInStudio]
  );

  const handleSaveArtifactVersion = useCallback(
    async (input: {
      id: string;
      title: string;
      kind: StudioArtifactKind;
      content: string;
      slides?: SlideCardItem[];
      codeDiff?: CodeDiffPayload;
      summary?: string;
    }) => {
      if (!window.kimaAPI?.studio) return;
      const updated = await window.kimaAPI.studio.saveArtifact(input);
      openArtifactInStudio(updated);
    },
    [openArtifactInStudio]
  );

  const handleRevertArtifactVersion = useCallback(
    async (artifactId: string, versionNumber: number) => {
      if (!window.kimaAPI?.studio) return;
      const updated = await window.kimaAPI.studio.revertVersion(
        artifactId,
        versionNumber
      );
      if (updated) openArtifactInStudio(updated);
    },
    [openArtifactInStudio]
  );

  const handleRefreshSingleArtifact = useCallback(
    async (artifactId: string) => {
      if (!window.kimaAPI?.studio) return;
      const updated = await window.kimaAPI.studio.getArtifact(artifactId);
      if (updated) openArtifactInStudio(updated);
    },
    [openArtifactInStudio]
  );

  const handleDropFiles = useCallback(async (files: FileList | null) => {
    setIsDragOverWindow(false);
    if (!files || files.length === 0) return;
    const inspectedList: AttachmentItem[] = [];
    for (const file of Array.from(files)) {
      const item = await inspectAttachedFileSmart(file, null);
      inspectedList.push(item);
    }
    if (inspectedList.length > 0) {
      setActiveView('chat');
      setPendingAttachments((prev) => [...prev, ...inspectedList]);
      setFocusComposerSignal((n) => n + 1);
    }
  }, []);

  const handlePickFolder = useCallback(async () => {
    const picked = await window.kimaAPI?.projects.pickFolder();
    if (picked) {
      setActiveFolder(picked);
      const status = await window.kimaAPI?.code.getGitStatus(picked);
      if (status) setGitStatus(status);
    }
  }, []);

  const handleToggleCodePanel = useCallback((panel: CodePanelKind) => {
    setCodePanels((prev) =>
      prev.includes(panel) ? prev.filter((p) => p !== panel) : [...prev, panel]
    );
  }, []);

  const openSideQuestionExclusive = useCallback(() => {
    setFilePreviewTarget(null);
    setTeamMonitorOpen(false);
    setRewindModalState(null);
    setSideQuestionOpen(true);
  }, []);

  const openTeamMonitorExclusive = useCallback(() => {
    setFilePreviewTarget(null);
    setSideQuestionOpen(false);
    setRewindModalState(null);
    setTeamMonitorOpen(true);
  }, []);

  const handleOpenWorkspaceFile = useCallback(
    async (rawPath: string) => {
      if (!window.kimaAPI?.code?.readWorkspaceFile) return;
      const res = await window.kimaAPI.code.readWorkspaceFile({
        folderPath: effectiveFolder || '',
        filePath: rawPath,
      });
      if (res?.ok && typeof res.content === 'string') {
        setSideQuestionOpen(false);
        setTeamMonitorOpen(false);
        setRewindModalState(null);
        setFilePreviewTarget({
          filePath: res.filePath || rawPath,
          content: res.content,
          extension: res.extension || '',
        });
      } else {
        showNotice(res?.error || `Could not open ${rawPath}`);
      }
    },
    [effectiveFolder, showNotice]
  );

  useEffect(() => {
    const unsub = window.kimaAPI?.files?.onAppshotCaptured?.((att) => {
      setActiveView('chat');
      setPendingAttachments((prev) => [...prev, att]);
      showNotice(`Captured window: ${att.name}`);
      setFocusComposerSignal((n) => n + 1);
    });
    return () => unsub?.();
  }, [showNotice]);

  const handleRewindToMessage = useCallback(
    async (msg: ChatMessage) => {
      if (!msg.checkpointId || !window.kimaAPI?.code?.previewRewind) return;
      const preview = await window.kimaAPI.code.previewRewind(msg.checkpointId);
      if (preview) {
        setFilePreviewTarget(null);
        setSideQuestionOpen(false);
        setTeamMonitorOpen(false);
        setRewindModalState({ messageId: msg.id, preview });
      } else {
        showNotice('Checkpoint snapshot is no longer available.');
      }
    },
    [showNotice]
  );

  const handleConfirmRewind = useCallback(async () => {
    if (!rewindModalState || !window.kimaAPI?.code?.applyRewind) return;
    setIsApplyingRewind(true);
    try {
      const res = await window.kimaAPI.code.applyRewind({
        checkpointId: rewindModalState.preview.checkpointId,
        removeAddedFiles: true,
      });
      if (res.ok && activeConversation) {
        const msgIdx = activeConversation.messages.findIndex(
          (m) => m.id === rewindModalState.messageId
        );
        if (msgIdx >= 0) {
          // Keep turns strictly prior to the user turn associated with this assistant message
          const cutIdx =
            msgIdx > 0 && activeConversation.messages[msgIdx - 1]?.role === 'user'
              ? msgIdx - 1
              : msgIdx;
          const nextMsgs = activeConversation.messages.slice(0, cutIdx);
          const nextConv: Conversation = {
            ...activeConversation,
            messages: nextMsgs,
            updatedAt: Date.now(),
          };
          if (isTemporaryChat) {
            setTempConversation(nextConv);
          } else {
            setConversations((prev) =>
              prev.map((c) => (c.id === nextConv.id ? nextConv : c))
            );
            void saveConversation(nextConv);
          }
        }
      }
      setRewindModalState(null);
      await refreshGitStatus();
      showNotice(res.message);
    } finally {
      setIsApplyingRewind(false);
    }
  }, [rewindModalState, activeConversation, isTemporaryChat, refreshGitStatus, showNotice]);

  const handleSaveAsSkill = useCallback(
    async (msg: ChatMessage) => {
      if (!window.kimaAPI?.skills?.saveFromMessage || !activeConversation) return;
      const idx = activeConversation.messages.findIndex((m) => m.id === msg.id);
      const userPrompt =
        idx > 0 && activeConversation.messages[idx - 1]?.role === 'user'
          ? activeConversation.messages[idx - 1].content
          : activeConversation.title;
      const saved = await window.kimaAPI.skills.saveFromMessage({
        userPrompt,
        assistantReply: msg.content,
        workedSteps: msg.workedSteps,
      });
      if (saved) {
        showNotice(`Saved Skill: ${saved.name}`);
      }
    },
    [activeConversation, showNotice]
  );

  const handleSaveVoiceTranscript = useCallback(
    async (transcript: string, voice: string, durationSec: number) => {
      const clean = transcript.trim();
      if (!clean) return;
      if (window.kimaAPI?.notebook?.saveNote) {
        await window.kimaAPI.notebook.saveNote({
          projectId: resolvedProjectId ?? null,
          conversationId: activeConversationId,
          title: `Live Voice (${voice}, ${durationSec}s)`,
          content: clean,
        });
        showNotice('Voice transcript saved to Notes');
      }
    },
    [resolvedProjectId, activeConversationId, showNotice]
  );

  const handleApproveScheduleProposal = useCallback(
    async (msgId: string, proposal: CoworkScheduleProposal) => {
      const created = await window.kimaAPI?.scheduler.createTask({
        name: proposal.name,
        prompt: proposal.prompt,
        frequency: proposal.frequency,
        timeOfDay: proposal.timeOfDay,
        dayOfWeek: proposal.dayOfWeek,
        notifyOnComplete: true,
      });
      if (!created) return;
      await refreshScheduledTasks();
      setConversations((prev) =>
        prev.map((c) => {
          const updatedMsgs = c.messages.map((m) =>
            m.id === msgId && m.proposedSchedule
              ? {
                  ...m,
                  proposedSchedule: {
                    ...m.proposedSchedule,
                    createdTaskId: created.id,
                  },
                }
              : m
          );
          if (updatedMsgs.some((m, i) => m !== c.messages[i])) {
            const nextConv = { ...c, messages: updatedMsgs };
            void saveConversation(nextConv);
            return nextConv;
          }
          return c;
        })
      );
    },
    [refreshScheduledTasks]
  );

  const handleCancelScheduleProposal = useCallback((msgId: string) => {
    setConversations((prev) =>
      prev.map((c) => {
        const updatedMsgs = c.messages.map((m) =>
          m.id === msgId && m.proposedSchedule
            ? {
                ...m,
                proposedSchedule: { ...m.proposedSchedule, cancelled: true },
              }
            : m
        );
        if (updatedMsgs.some((m, i) => m !== c.messages[i])) {
          const nextConv = { ...c, messages: updatedMsgs };
          void saveConversation(nextConv);
          return nextConv;
        }
        return c;
      })
    );
  }, []);

  const streamConversationTurn = async (params: {
    convId: string;
    projectId: string | null;
    prompt: string;
    attachments: AttachmentItem[];
    modeHint?: ComposerModeHint;
    steerDirective?: string;
    clarificationAnswers?: Record<string, string>;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
  }) => {
    const controller = new AbortController();
    streamAbortRef.current = controller;
    const streamStartedAt = Date.now();
    const activeAttachments = params.attachments.filter((a) => a.checked !== false);
    const knowledgeSignal =
      /\b(?:doc|slides|deck|sheet|excel|csv|brief|summary|email|calendar|meeting|research|report)\b/i.test(
        params.prompt
      ) && !/\b(?:code|bug|diff|git|refactor|typescript|tsx?|build|test|repo)\b/i.test(params.prompt);
    const derivedLens: LensMode =
      params.modeHint === 'code' || params.modeHint === 'workspace' || gitStatus?.isRepo
        ? knowledgeSignal && !gitStatus?.dirtyCount
          ? 'knowledge'
          : 'developer'
        : knowledgeSignal || (!effectiveFolder && activeAttachments.some((a) => a.category === 'document' || a.category === 'data' || a.category === 'presentation'))
          ? 'knowledge'
          : effectiveFolder
            ? 'developer'
            : 'knowledge';
    if (derivedLens !== lensMode) {
      setLensMode(derivedLens);
    }

    if (activeAttachments.length >= 1 && window.kimaAPI?.notebook) {
      void window.kimaAPI.notebook
        .generateBrief(activeAttachments)
        .then((brief) => brief && setSourceBrief(brief))
        .catch(() => {});
    }

    setLiveThinking({
      isStreaming: true,
      startedAt: streamStartedAt,
      elapsedMs: 100,
      effortLevel,
      rawThoughts: '',
      streamingText: '',
      memoryUpdates: [],
      mcpInvocations: [],
      subAgents: [],
    });

    timerRef.current = window.setInterval(() => {
      setLiveThinking((prev) =>
        prev ? { ...prev, elapsedMs: Date.now() - streamStartedAt } : null
      );
    }, 100);

    const taskId = `task-${streamStartedAt}`;
    if (lensMode === 'developer') {
      setCodeTasks((prev) => [
        {
          id: taskId,
          label: params.prompt.slice(0, 56) || 'Engineering session turn',
          status: 'running',
          startedAt: streamStartedAt,
        },
        ...prev.slice(0, 10),
      ]);
      setCodePlanSteps([
        { id: 'st-1', title: 'Inspect repository context & symbols', status: 'done' },
        { id: 'st-2', title: 'Draft changes & verify contracts', status: 'in_progress' },
        { id: 'st-3', title: 'Summarize diff and verification', status: 'pending' },
      ]);
    }

    try {
      const result = await executeStreamingChat({
        prompt: params.prompt,
        modelId: selectedModelId,
        effortLevel,
        conversationId: params.convId,
        projectId: params.projectId,
        workspaceMode: lensMode === 'developer' ? 'code' : 'cowork',
        lensMode,
        autonomyLevel,
        folderPath: effectiveFolder,
        coworkPermission,
        autoAcceptEdits: autoAcceptEdits || autonomyLevel === 'bypass',
        teamMode,
        goalMode,
        interviewFirst,
        deepResearch,
        strictSourcesOnly,
        reviewOutlineFirst,
        clarificationAnswers: params.clarificationAnswers,
        steerDirective: params.steerDirective,
        browserContext,
        isTemporary: isTemporaryChat,
        modeHint: params.modeHint,
        attachments: activeAttachments,
        history: params.history,
        signal: controller.signal,
        handlers: {
          onThoughtDelta: (delta: string) => {
            setLiveThinking((prev) =>
              prev ? { ...prev, rawThoughts: prev.rawThoughts + delta } : null
            );
          },
          onThoughtTitle: (thoughtTitle: string) => {
            setLiveThinking((prev) =>
              prev ? { ...prev, thoughtTitle } : null
            );
          },
          onStatusPhase: (phase: string) => {
            setLiveThinking((prev) =>
              prev ? { ...prev, statusPhase: phase } : null
            );
          },
          onTextDelta: (delta: string) => {
            setLiveThinking((prev) =>
              prev ? { ...prev, streamingText: prev.streamingText + delta } : null
            );
          },
          onExplorationUpdate: (explorations) => {
            setLiveThinking((prev) =>
              prev ? { ...prev, explorations } : null
            );
          },
          onWorkedStep: (step) => {
            setLiveThinking((prev) =>
              prev
                ? { ...prev, workedSteps: [...(prev.workedSteps || []), step] }
                : null
            );
          },
          onInlineDiff: (diff) => {
            setLiveThinking((prev) =>
              prev
                ? { ...prev, inlineDiffs: [...(prev.inlineDiffs || []), diff] }
                : null
            );
          },
          onLivePreview: (preview) => {
            setLiveThinking((prev) =>
              prev
                ? { ...prev, livePreviews: [...(prev.livePreviews || []), preview] }
                : null
            );
            if (preview?.url) {
              setCodePreviewUrl(preview.url);
              setCodePaneOpen(true);
              setCodePanels((prev) =>
                prev.includes('preview') ? prev : ['preview', ...prev]
              );
            }
          },
          onExecutionTrace: (executionTrace) => {
            setLiveThinking((prev) =>
              prev ? { ...prev, executionTrace } : null
            );
          },
          onBrowserAction: (action) => {
            setLiveThinking((prev) =>
              prev
                ? {
                    ...prev,
                    browserActions: [...(prev.browserActions || []), action],
                  }
                : null
            );
          },
          onTeamMessage: (teamMsg) => {
            setLiveThinking((prev) =>
              prev
                ? {
                    ...prev,
                    teamMessages: [...(prev.teamMessages || []), teamMsg],
                  }
                : null
            );
          },
          onGoalProgress: (goalProgress) => {
            setLiveThinking((prev) =>
              prev ? { ...prev, goalProgress } : null
            );
          },
          onHookEvent: (hkEvt) => {
            setLiveThinking((prev) =>
              prev
                ? {
                    ...prev,
                    hookEvents: [...(prev.hookEvents || []), hkEvt],
                  }
                : null
            );
          },
          onCompactedNotice: (summary) => {
            showNotice(summary);
          },
          onClarificationRequired: (clarificationCard) => {
            setLiveThinking((prev) =>
              prev ? { ...prev, clarificationCard } : null
            );
          },
          onChecklistUpdate: (checklist) => {
            setLiveThinking((prev) =>
              prev ? { ...prev, checklist } : null
            );
          },
          onPlanUpdate: (steps) => {
            setCodePlanSteps(steps);
            setLiveThinking((prev) =>
              prev ? { ...prev, planSteps: steps } : null
            );
          },
          onSkillsAudit: (skillsAudit) => {
            setLiveThinking((prev) =>
              prev ? { ...prev, skillsAudit } : null
            );
          },
          onTerminalLog: (entry) => {
            setDevLogs((prev) => [...prev.slice(-150), entry]);
          },
          onToolCall: (record: McpToolInvocationRecord) => {
            setLiveThinking((prev) =>
              prev
                ? {
                    ...prev,
                    mcpInvocations: [...prev.mcpInvocations, record],
                  }
                : null
            );
          },
          onSubAgentUpdate: (subAgent: SubAgentRecord) => {
            setLiveThinking((prev) => {
              if (!prev) return null;
              const list = [...(prev.subAgents || [])];
              const idx = list.findIndex((a) => a.id === subAgent.id);
              if (idx >= 0) list[idx] = subAgent;
              else list.push(subAgent);
              return { ...prev, subAgents: list };
            });
          },
          onStudioArtifact: (artifact: StudioArtifact) => {
            if (artifact.kind === 'preview' && artifact.versions.length > 0) {
              setCodePreviewHtml(
                artifact.versions[artifact.versions.length - 1]?.content || ''
              );
            }
            openArtifactInStudio(artifact);
          },
          onApprovalRequired: (request) => {
            setLiveThinking((prev) =>
              prev ? { ...prev, pendingApproval: request } : null
            );
          },
          onApprovalResolved: () => {
            setLiveThinking((prev) =>
              prev ? { ...prev, pendingApproval: null } : null
            );
          },
          onMemoryUpdated: (updates: MemoryUpdateNotice[]) => {
            setLiveThinking((prev) =>
              prev ? { ...prev, memoryUpdates: updates } : null
            );
          },
        },
      });

      if (controller.signal.aborted || result.aborted) {
        return;
      }

      if (lensMode === 'developer') {
        setCodeTasks((prev) =>
          prev.map((t) =>
            t.id === taskId ? { ...t, status: 'completed', finishedAt: Date.now() } : t
          )
        );
        setCodePlanSteps((prev) =>
          result.checklist && result.checklist.length > 0
            ? result.checklist.map((c) => ({
                id: c.id,
                title: c.title,
                status:
                  c.status === 'done'
                    ? 'done'
                    : c.status === 'in_progress'
                      ? 'in_progress'
                      : 'pending',
              }))
            : prev.map((s) => ({
                ...s,
                status: s.status === 'done' ? 'done' : 'pending',
              }))
        );
        if (result.livePreviews && result.livePreviews.length > 0) {
          const latestPreview = result.livePreviews[result.livePreviews.length - 1];
          if (latestPreview?.url) {
            setCodePreviewUrl(latestPreview.url);
            setCodePaneOpen(true);
          }
        }
        void refreshGitStatus();
      }

      const assistantMessage: ChatMessage = {
        id: `assistant-${crypto.randomUUID()}`,
        role: 'assistant',
        content: result.reply,
        modelId: result.modelId,
        thinking: result.thinking,
        memoryUpdates:
          result.memoryUpdates.length > 0 ? result.memoryUpdates : undefined,
        sources:
          result.sources && result.sources.length > 0
            ? result.sources
            : undefined,
        citations:
          result.citations && result.citations.length > 0
            ? result.citations
            : undefined,
        mcpInvocations:
          result.mcpInvocations && result.mcpInvocations.length > 0
            ? result.mcpInvocations
            : undefined,
        subAgents:
          result.subAgents && result.subAgents.length > 0
            ? result.subAgents
            : undefined,
        suggestedConnectIds:
          result.suggestedConnectIds && result.suggestedConnectIds.length > 0
            ? result.suggestedConnectIds
            : undefined,
        studioArtifactId: result.studioArtifact?.id,
        proposedSchedule: result.proposedSchedule,
        codeOperations: result.codeOperations,
        explorations: result.explorations,
        workedSteps:
          result.workedSteps && result.workedSteps.length > 0
            ? result.workedSteps
            : undefined,
        inlineDiffs:
          result.inlineDiffs && result.inlineDiffs.length > 0
            ? result.inlineDiffs
            : undefined,
        livePreviews:
          result.livePreviews && result.livePreviews.length > 0
            ? result.livePreviews
            : undefined,
        executionTrace: result.executionTrace,
        browserActions:
          result.browserActions && result.browserActions.length > 0
            ? result.browserActions
            : undefined,
        teamMessages:
          result.teamMessages && result.teamMessages.length > 0
            ? result.teamMessages
            : undefined,
        goalProgress: result.goalProgress,
        hookEvents:
          result.hookEvents && result.hookEvents.length > 0
            ? result.hookEvents
            : undefined,
        checkpointId: result.checkpointId,
        clarificationCard: result.clarificationCard,
        checklist:
          result.checklist && result.checklist.length > 0
            ? result.checklist
            : undefined,
        skillsAudit:
          result.skillsAudit && result.skillsAudit.length > 0
            ? result.skillsAudit
            : undefined,
        compacted: result.compacted,
        suggestSaveSkill: result.suggestSaveSkill,
        usage: result.usage,
        createdAt: result.createdAt,
      };

      if (isTemporaryChat) {
        setTempConversation((prev) =>
          prev
            ? {
                ...prev,
                messages: [...prev.messages, assistantMessage],
                updatedAt: result.createdAt,
              }
            : null
        );
      } else {
        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== params.convId) return conv;
            const completed: Conversation = {
              ...conv,
              messages: [...conv.messages, assistantMessage],
              updatedAt: result.createdAt,
            };
            void saveConversation(completed);
            return completed;
          })
        );
      }
    } finally {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setLiveThinking(null);
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
      }
    }
  };

  const handleSubmit = async (
    text: string,
    attachments: AttachmentItem[],
    submittedMode?: ComposerModeHint
  ): Promise<void> => {
    handleCancelStream();
    setAttentionSignal((n) => n + 1);
    const now = Date.now();
    const resolvedMode = submittedMode ?? activeModeHint;

    const userMessage: ChatMessage = {
      id: `user-${crypto.randomUUID()}`,
      role: 'user',
      content: text || `[Attached ${attachments.length} item(s)]`,
      modelId: selectedModelId,
      attachments: attachments.length > 0 ? attachments : undefined,
      createdAt: now,
    };

    const existingMessages = activeConversation?.messages ?? [];
    const priorHistory = existingMessages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const convId = isTemporaryChat
      ? tempConversation?.id ?? `temp-${now}`
      : activeConversationId ?? `conv-${now}`;

    const projectForTurn =
      activeConversation?.projectId !== undefined
        ? activeConversation.projectId
        : activeProjectId;

    const titleSource = text || attachments[0]?.name || 'New Chat';
    const title =
      titleSource.length > 36 ? `${titleSource.slice(0, 36)}...` : titleSource;

    if (isTemporaryChat) {
      const updatedTemp: Conversation = tempConversation
        ? {
            ...tempConversation,
            messages: [...tempConversation.messages, userMessage],
            updatedAt: now,
          }
        : {
            id: convId,
            title: 'Temporary Chat',
            projectId: projectForTurn,
            workspaceMode: lensMode === 'developer' ? 'code' : 'cowork',
            lensPreference: lensMode,
            folderPath: effectiveFolder,
            messages: [userMessage],
            updatedAt: now,
            isTemporary: true,
          };
      setTempConversation(updatedTemp);
    } else {
      const existingConv = conversations.find((c) => c.id === convId);
      const updatedConv: Conversation = existingConv
        ? {
            ...existingConv,
            workspaceMode: existingConv.workspaceMode || (lensMode === 'developer' ? 'code' : 'cowork'),
            lensPreference: existingConv.lensPreference || lensMode,
            folderPath: existingConv.folderPath ?? effectiveFolder,
            messages: [...existingConv.messages, userMessage],
            updatedAt: now,
          }
        : {
            id: convId,
            title,
            pinned: false,
            projectId: projectForTurn,
            workspaceMode: lensMode === 'developer' ? 'code' : 'cowork',
            lensPreference: lensMode,
            folderPath: effectiveFolder,
            messages: [userMessage],
            updatedAt: now,
          };

      setConversations((prev) => {
        const merged = [updatedConv, ...prev.filter((c) => c.id !== convId)];
        return merged.sort((a, b) => {
          const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
          return pinDiff !== 0 ? pinDiff : b.updatedAt - a.updatedAt;
        });
      });

      if (activeConversationId !== convId) {
        pushNavTarget(convId);
      }
      void saveConversation(updatedConv);
    }

    await streamConversationTurn({
      convId,
      projectId: projectForTurn ?? null,
      prompt: text,
      attachments,
      modeHint: resolvedMode,
      history: priorHistory,
    });
  };

  const handleRegenerateMessage = async (assistantMessageId: string) => {
    if (!activeConversation || liveThinking?.isStreaming) return;
    const msgs = activeConversation.messages;
    const assistantIdx = msgs.findIndex((m) => m.id === assistantMessageId);
    if (assistantIdx <= 0) return;

    const userMsg = [...msgs.slice(0, assistantIdx)]
      .reverse()
      .find((m) => m.role === 'user');
    if (!userMsg) return;

    const truncated = msgs.slice(0, assistantIdx);
    const convId = activeConversation.id;
    const priorHistory = truncated
      .slice(0, truncated.length - 1)
      .map((m) => ({ role: m.role, content: m.content }));

    if (isTemporaryChat) {
      setTempConversation({
        ...activeConversation,
        messages: truncated,
        updatedAt: Date.now(),
      });
    } else {
      const updated: Conversation = {
        ...activeConversation,
        messages: truncated,
        updatedAt: Date.now(),
      };
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? updated : c))
      );
      void saveConversation(updated);
    }

    await streamConversationTurn({
      convId,
      projectId: activeConversation.projectId ?? activeProjectId ?? null,
      prompt: userMsg.content,
      attachments: userMsg.attachments ?? [],
      modeHint: activeModeHint,
      history: priorHistory,
    });
  };

  const handleEditUserMessage = async (
    userMessageId: string,
    updatedText: string
  ) => {
    if (!activeConversation || liveThinking?.isStreaming) return;
    const msgs = activeConversation.messages;
    const userIdx = msgs.findIndex((m) => m.id === userMessageId);
    if (userIdx < 0) return;

    const originalMsg = msgs[userIdx];
    const editedUserMsg: ChatMessage = {
      ...originalMsg,
      content: updatedText,
      createdAt: Date.now(),
    };
    const truncated = [...msgs.slice(0, userIdx), editedUserMsg];
    const convId = activeConversation.id;
    const priorHistory = msgs
      .slice(0, userIdx)
      .map((m) => ({ role: m.role, content: m.content }));

    if (isTemporaryChat) {
      setTempConversation({
        ...activeConversation,
        messages: truncated,
        updatedAt: Date.now(),
      });
    } else {
      const updated: Conversation = {
        ...activeConversation,
        messages: truncated,
        updatedAt: Date.now(),
      };
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? updated : c))
      );
      void saveConversation(updated);
    }

    await streamConversationTurn({
      convId,
      projectId: activeConversation.projectId ?? activeProjectId ?? null,
      prompt: updatedText,
      attachments: editedUserMsg.attachments ?? [],
      modeHint: activeModeHint,
      history: priorHistory,
    });
  };

  const handleSubmitClarification = useCallback(
    async (
      msgId: string,
      card: ClarificationCardData,
      answers: Record<string, string>,
      skipped = false
    ) => {
      if (!activeConversation) return;
      const updatedCard: ClarificationCardData = {
        ...card,
        submittedAnswers: answers,
        skipped,
      };
      const updatedMsgs = activeConversation.messages.map((m) =>
        m.id === msgId ? { ...m, clarificationCard: updatedCard } : m
      );
      const nextConv: Conversation = {
        ...activeConversation,
        messages: updatedMsgs,
        updatedAt: Date.now(),
      };
      if (isTemporaryChat) {
        setTempConversation(nextConv);
      } else {
        setConversations((prev) =>
          prev.map((c) => (c.id === nextConv.id ? nextConv : c))
        );
        void saveConversation(nextConv);
      }
      if (skipped) return;
      const answerLines = card.questions
        .map((q) => {
          const val = answers[q.id];
          return val ? `- ${q.prompt}: ${val}` : null;
        })
        .filter(Boolean)
        .join('\n');
      const followPrompt = answerLines
        ? `Clarification answers:\n${answerLines}\nPlease proceed with full execution now.`
        : 'Proceed with your recommended defaults.';
      await streamConversationTurn({
        convId: nextConv.id,
        projectId: nextConv.projectId ?? activeProjectId ?? null,
        prompt: followPrompt,
        attachments: [],
        clarificationAnswers: answers,
        history: updatedMsgs.map((m) => ({ role: m.role, content: m.content })),
      });
    },
    [activeConversation, isTemporaryChat, activeProjectId]
  );

  const handleBranchFromMessage = useCallback(
    (messageId: string) => {
      if (!activeConversation) return;
      const idx = activeConversation.messages.findIndex((m) => m.id === messageId);
      if (idx < 0) return;
      const now = Date.now();
      const branched: Conversation = {
        id: `conv-branch-${crypto.randomUUID()}`,
        title: `Branch: ${activeConversation.title.slice(0, 26)}`,
        pinned: false,
        projectId: activeConversation.projectId,
        workspaceMode: activeConversation.workspaceMode || (lensMode === 'developer' ? 'code' : 'cowork'),
        lensPreference: activeConversation.lensPreference || lensMode,
        folderPath: activeConversation.folderPath ?? effectiveFolder,
        parentConversationId: activeConversation.id,
        branchedFromTitle: activeConversation.title,
        messages: activeConversation.messages
          .slice(0, idx + 1)
          .map((m) => ({ ...m, id: crypto.randomUUID() })),
        updatedAt: now,
      };
      setConversations((prev) => [branched, ...prev]);
      void saveConversation(branched);
      pushNavTarget(branched.id);
    },
    [activeConversation, lensMode, effectiveFolder]
  );

  const handleSaveToNote = useCallback(
    async (msg: ChatMessage) => {
      if (!window.kimaAPI?.notebook) return;
      const firstLine =
        msg.content.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '') ||
        'KIMA Note';
      await window.kimaAPI.notebook.saveNote({
        projectId: activeProjectId,
        conversationId: activeConversationId,
        title: firstLine.slice(0, 48),
        content: msg.content,
      });
      showNotice('Saved response to Project Notes');
    },
    [activeProjectId, activeConversationId, showNotice]
  );

  const handleCompactAndSummarize = useCallback(() => {
    if (!activeConversation || activeConversation.messages.length < 4) {
      showNotice('Conversation is already compact.');
      return;
    }
    const msgs = activeConversation.messages;
    const older = msgs.slice(0, msgs.length - 2);
    const summaryText = `Compacted ${older.length} earlier turn(s):\n${older
      .map((m) => `- ${m.role === 'user' ? 'User' : 'KIMA'}: ${m.content.slice(0, 90)}`)
      .join('\n')}`;
    const summaryMsg: ChatMessage = {
      id: `compact-${Date.now()}`,
      role: 'assistant',
      content: summaryText,
      modelId: selectedModelId,
      createdAt: Date.now(),
    };
    const nextConv: Conversation = {
      ...activeConversation,
      messages: [summaryMsg, ...msgs.slice(-2)],
      updatedAt: Date.now(),
    };
    setConversations((prev) =>
      prev.map((c) => (c.id === nextConv.id ? nextConv : c))
    );
    void saveConversation(nextConv);
    showNotice('Compacted conversation context');
  }, [activeConversation, selectedModelId, showNotice]);

  const splitConversation = useMemo(
    () =>
      splitConversationId
        ? conversations.find((c) => c.id === splitConversationId) ?? null
        : null,
    [splitConversationId, conversations]
  );

  const activeContextStats = useMemo(() => {
    const chars = (activeConversation?.messages || []).reduce(
      (acc, m) => acc + m.content.length,
      0
    );
    const approxTokens = Math.round(chars / 4);
    const pct = Math.min(100, Math.max(1, Math.round((approxTokens / 128000) * 100)));
    return { approxTokens, pct };
  }, [activeConversation]);

  if (!authReady) {
    return <div className="h-screen w-screen bg-[#191918]" />;
  }

  if (!hasCompletedLaunch && !user) {
    return (
      <WelcomeLaunch
        onGetStarted={() => {
          setHasCompletedLaunch(true);
          void window.kimaAPI?.auth.completeLaunch();
        }}
      />
    );
  }

  if (!user) {
    return (
      <SignInScreen
        googleConfigured={googleConfigured}
        onSignedIn={(signedInUser) => {
          setUser(signedInUser);
          setHasCompletedLaunch(true);
          void refreshProjects();
          void refreshMcp();
        }}
        onBackToLaunch={() => setHasCompletedLaunch(false)}
      />
    );
  }

  if (popoutTargetId) {
    const popArt = artifacts.find((a) => a.id === popoutTargetId) ?? artifacts[0];
    return (
      <div className="h-screen w-screen flex flex-col bg-[#191918] text-[#ecece9] overflow-hidden">
        {popArt ? (
          <KimaStudioPane
            openTabs={[popArt]}
            activeTabId={popArt.id}
            isExpanded
            isPopout
            folderPath={effectiveFolder}
            devLogs={devLogs}
            onAttachCapture={async () => {
              const shot = await window.kimaAPI?.files.captureScreen({
                conversationId: activeConversationId,
              });
              if (shot) {
                setPendingAttachments((prev) => [...prev, shot]);
              }
            }}
            onSelectTab={() => {}}
            onCloseTab={() => window.close()}
            onCloseStudio={() => window.close()}
            onToggleExpand={() => {}}
            onCreateNewTab={handleCreateStudioTab}
            onSaveArtifactVersion={handleSaveArtifactVersion}
            onRevertVersion={handleRevertArtifactVersion}
            onRefreshArtifact={handleRefreshSingleArtifact}
            onAskKimaInChat={() => {}}
            onDockBack={(id) => void window.kimaAPI?.studio.dockBackWindow(id)}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center text-[13px] text-[#9B9B96]">
            Loading studio artifact...
          </div>
        )}
      </div>
    );
  }

  const hasActiveMessages = Boolean(
    (activeConversation && activeConversation.messages.length > 0) ||
      liveThinking?.isStreaming
  );

  const themeClass =
    settings.themeMode === 'graphite'
      ? 'kima-theme-graphite'
      : settings.themeMode === 'contrast'
        ? 'kima-theme-contrast'
        : 'kima-theme-dark';
  const fontClass =
    settings.fontSize === 'compact'
      ? 'kima-font-compact'
      : settings.fontSize === 'comfortable'
        ? 'kima-font-comfortable'
        : '';

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setIsDragOverWindow(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragOverWindow(false);
      }}
      onDrop={(e) => {
        if (e.dataTransfer?.files?.length) {
          e.preventDefault();
          void handleDropFiles(e.dataTransfer.files);
        }
      }}
      className={`h-screen w-screen flex flex-col ${themeClass} ${fontClass} text-[#ecece9] overflow-hidden relative`}
    >
      {isDragOverWindow && (
        <div className="fixed inset-0 z-80 bg-black/70 backdrop-blur-xs border-2 border-dashed border-white/[0.30] flex flex-col items-center justify-center gap-3 pointer-events-none">
          <div className="w-14 h-14 rounded-2xl bg-[#222220] border border-white/[0.15] flex items-center justify-center">
            <Upload className="w-6 h-6 text-[#F5F5F4]" />
          </div>
          <div className="text-[16px] font-medium text-[#F5F5F4]">
            Drop files or videos into KIMA
          </div>
          <div className="text-[12.5px] text-[#9B9B96]">
            Supports PDF, DOCX, XLSX, PPTX, ZIP, Code, Images &amp; MP4/WEBM Video
          </div>
        </div>
      )}

      <TitleBar
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
        lensMode={lensMode}
        projectBreadcrumb={activeProject?.name ?? null}
        conversationBreadcrumb={
          activeConversation && activeConversation.messages.length > 0
            ? activeConversation.title
            : null
        }
        hasActiveFolder={
          Boolean(activeConversation && activeConversation.messages.length > 0) &&
          Boolean(effectiveFolder)
        }
        onOpenInIde={() => {
          if (!effectiveFolder) return;
          void window.kimaAPI?.code.openInIde(effectiveFolder).then((res) => {
            if (res && !res.ok && res.error) showNotice(res.error);
          });
        }}
        isSplitViewOpen={isSplitViewOpen}
        onToggleSplitView={() => {
          setIsSplitViewOpen((prev) => {
            const next = !prev;
            if (next && !splitConversationId) {
              const alt = conversations.find(
                (c) => !c.isSubagent && c.id !== activeConversationId
              );
              if (alt) setSplitConversationId(alt.id);
            }
            return next;
          });
        }}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onGoBack={handleGoBack}
        onGoForward={handleGoForward}
        rightPaneToggleAvailable={activeView === 'chat'}
        isRightPaneOpen={
          !isStudioOpen &&
          (lensMode === 'developer' ? codePaneOpen : coworkOverviewOpen)
        }
        rightPaneLabel={
          lensMode === 'developer'
            ? 'Toggle Developer panels'
            : 'Toggle Knowledge overview'
        }
        onToggleRightPane={() => {
          const hadStudio = studioTabIds.length > 0;
          setStudioTabIds([]);
          if (lensMode === 'developer') {
            setCoworkOverviewOpen(false);
            setCodePaneOpen((p) => (hadStudio ? true : !p));
          } else {
            setCodePaneOpen(false);
            setCoworkOverviewOpen((p) => (hadStudio ? true : !p));
          }
        }}
      />

      <div
        ref={splitContainerRef}
        className={`flex-1 flex min-h-0 ${isResizingSplit ? 'select-none' : ''}`}
      >
        <Sidebar
          isOpen={isSidebarOpen}
          activeView={activeView}
          conversations={conversations.filter((c) => !c.isSubagent)}
          projects={projects}
          activeConversationId={isTemporaryChat ? null : activeConversationId}
          searchQuery={searchQuery}
          user={user}
          language={settings.language}
          runningConversationId={
            liveThinking?.isStreaming ? activeConversationId : null
          }
          waitingForInputConversationId={
            liveThinking?.pendingApproval || liveThinking?.clarificationCard
              ? activeConversationId
              : null
          }
          servers={mcpServers}
          pulseAlerts={pulseAlerts}
          onRefreshPulse={() => void refreshPulse()}
          onPulseAction={(alert) => {
            setActiveView('chat');
            handleNewChat();
            void handleSubmit(alert.actionPrompt, []);
          }}
          onSearchChange={setSearchQuery}
          onNewChat={(pid) => handleNewChat(pid)}
          onOpenQuickSearch={() => setIsQuickSearchOpen(true)}
          onNavigateView={(v) => setActiveView(v)}
          onSelectConversation={handleSelectConversation}
          onConversationDragStart={(convId) => setDraggingConvId(convId)}
          onConversationDragEnd={() => setDraggingConvId(null)}
          onRenameConversation={handleRenameConversation}
          onTogglePinConversation={handleTogglePinConversation}
          onToggleArchiveConversation={handleToggleArchiveConversation}
          onMarkAllRead={handleMarkAllRead}
          onReorderConversation={handleReorderConversation}
          onDeleteConversation={handleDeleteConversation}
          onOpenSettings={() => {
            setSettingsSection('account');
            setIsSettingsOpen(true);
          }}
          onChangeLanguage={(lang: AppLanguage) =>
            void handleUpdateSettings({ language: lang })
          }
          onOpenHelp={() => setIsHelpOpen(true)}
          onLogout={() => void handleLogout()}
        />

        <main
          style={
            isStudioOpen && !isStudioExpanded
              ? { width: `${chatSplitPct}%` }
              : undefined
          }
          onDragOver={(e) => {
            if (
              draggingConvId ||
              e.dataTransfer?.types?.includes('application/x-kima-conv')
            ) {
              e.preventDefault();
            }
          }}
          onDrop={(e) => {
            const draggedId =
              draggingConvId ||
              e.dataTransfer?.getData('application/x-kima-conv');
            if (draggedId) {
              e.preventDefault();
              setSplitConversationId(draggedId);
              setIsSplitViewOpen(true);
              setDraggingConvId(null);
            }
          }}
          className={`${
            isStudioOpen && isStudioExpanded
              ? 'hidden'
              : isStudioOpen
                ? 'min-w-[340px] shrink-0'
                : 'flex-1 min-w-0'
          } flex flex-col overflow-hidden relative`}
        >
          {draggingConvId && (
            <div className="absolute inset-4 z-40 rounded-2xl border-2 border-dashed border-white/[0.30] bg-[#191918]/85 backdrop-blur-xs flex flex-col items-center justify-center gap-2 pointer-events-none">
              <Columns2 className="w-7 h-7 text-[#F5F5F4]" />
              <span className="text-[14px] font-medium text-[#F5F5F4]">
                Open split
              </span>
              <span className="text-[12px] text-[#A8A29E]">
                Drop to view this conversation side by side
              </span>
            </div>
          )}

          {activeView === 'plugins' ? (
            <PluginsView
              servers={mcpServers}
              skills={mcpSkills}
              onRefresh={refreshMcp}
            />
          ) : activeView === 'artifacts' ? (
            <ArtifactsView
              artifacts={artifacts}
              onOpenArtifact={(art) => {
                setActiveView('chat');
                openArtifactInStudio(art);
              }}
              onCreateArtifact={handleCreateStudioTab}
              onDeleteArtifact={async (artId) => {
                await window.kimaAPI?.studio.deleteArtifact(artId);
                setStudioTabIds((prev) => prev.filter((id) => id !== artId));
                if (activeStudioTabId === artId) setActiveStudioTabId(null);
                await refreshArtifacts();
              }}
            />
          ) : activeView === 'projects' ? (
            <ProjectsView
              projects={projects}
              activeProjectId={activeProjectId}
              onRefresh={refreshProjects}
              onOpenProjectChat={(projectId) => {
                setActiveProjectId(projectId);
                handleNewChat(projectId);
              }}
            />
          ) : activeView === 'automations' ? (
            <AutomationsView
              tasks={scheduledTasks}
              onRefresh={refreshScheduledTasks}
            />
          ) : hasActiveMessages ? (
            <div className="flex-1 flex min-h-0 overflow-hidden">
              <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                {/* Smart Context & Compact Bar — appears quietly only when context usage >= 75% */}
                {activeContextStats.pct >= 75 && (
                  <div
                    data-testid="smart-context-meter"
                    className="px-4 py-1 border-b border-white/[0.06] flex items-center justify-end gap-3 text-[11px] text-[#A8A29E] shrink-0"
                  >
                    <span className="font-mono">
                      Context: {activeContextStats.approxTokens.toLocaleString()} tok ({activeContextStats.pct}%)
                    </span>
                    <button
                      type="button"
                      onClick={handleCompactAndSummarize}
                      className="px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[#F5F5F4] cursor-pointer"
                    >
                      Compact &amp; Summarize
                    </button>
                  </div>
                )}
                <ChatView
                  messages={activeConversation?.messages ?? []}
                  workspaceMode={lensMode === 'developer' ? 'code' : 'cowork'}
                  lensMode={lensMode}
                  servers={mcpServers}
                  artifacts={artifacts}
                  activeStudioTabId={activeStudioTabId}
                  isStudioOpen={isStudioOpen}
                  isTemporaryChat={isTemporaryChat}
                  liveThinking={liveThinking}
                  parentConversationId={activeConversation?.parentConversationId}
                  branchedFromTitle={activeConversation?.branchedFromTitle}
                  sourceBrief={sourceBrief}
                  liveVoiceActive={liveVoiceActive}
                  liveVoiceShareScreen={liveVoiceShareScreen}
                  voicePreference={settings.voicePreference}
                  muteLiveVoiceSpeech={settings.muteLiveVoiceSpeech}
                  onChangeVoicePreference={(voice) =>
                    void handleUpdateSettings({ voicePreference: voice })
                  }
                  onToggleMuteLiveVoiceSpeech={() =>
                    void handleUpdateSettings({
                      muteLiveVoiceSpeech: !settings.muteLiveVoiceSpeech,
                    })
                  }
                  onSaveVoiceTranscript={(txt, voice, sec) =>
                    void handleSaveVoiceTranscript(txt, voice, sec)
                  }
                  onOpenSideQuestion={openSideQuestionExclusive}
                  onOpenTeamMonitor={openTeamMonitorExclusive}
                  onOpenFilePath={(fp) => void handleOpenWorkspaceFile(fp)}
                  onRewindToMessage={(m) => void handleRewindToMessage(m)}
                  onSaveAsSkill={(m) => void handleSaveAsSkill(m)}
                  onToggleLiveVoiceShareScreen={() =>
                    setLiveVoiceShareScreen((s) => !s)
                  }
                  onCloseLiveVoice={() => setLiveVoiceActive(false)}
                  onInterruptLiveVoice={() => {
                    window.speechSynthesis?.cancel();
                    setFocusComposerSignal((n) => n + 1);
                  }}
                  onOpenParentConversation={(pid) => handleSelectConversation(pid)}
                  onOpenSubAgentChat={async (subId) => {
                    await loadConversations(searchQuery).then(setConversations);
                    handleSelectConversation(subId);
                  }}
                  onBranchFromMessage={handleBranchFromMessage}
                  onSaveToNote={(m) => void handleSaveToNote(m)}
                  onOpenCitation={(cit: CitationPill) => {
                    if (cit.urlOrArtifactId?.startsWith('http')) {
                      openBuiltInBrowserTab(cit.urlOrArtifactId);
                    } else {
                      const art = artifacts.find(
                        (a) => a.id === cit.urlOrArtifactId || a.title === cit.label
                      );
                      if (art) openArtifactInStudio(art);
                    }
                  }}
                  onOpenBrowserUrl={(url) => openBuiltInBrowserTab(url)}
                  onSubmitClarification={(msgId, card, answers, skipped) => {
                    void handleSubmitClarification(msgId, card, answers, skipped);
                  }}
                  onAskSuggestedQuestion={(q) => void handleSubmit(q, [])}
                  onAutoLabelSources={() => {
                    showNotice('Auto-labeled active sources');
                  }}
                  onRegenerateMessage={(id) => void handleRegenerateMessage(id)}
                  onEditUserMessage={(id, nextText) =>
                    void handleEditUserMessage(id, nextText)
                  }
                  onResolveApproval={handleResolveApproval}
                  onConnectIntegration={handleConnectIntegrationFromUi}
                  onToggleStudioArtifact={handleToggleStudioArtifact}
                  onPreviewMedia={(att, startSec = 0) =>
                    setVideoModal({ attachment: att, startSec })
                  }
                  onApproveScheduleProposal={handleApproveScheduleProposal}
                  onCancelScheduleProposal={handleCancelScheduleProposal}
                />
                <div className="w-full max-w-[720px] mx-auto relative z-10 bg-inherit pt-1">
                  <PromptComposer
                    hasMessages={Boolean(
                      activeConversation && activeConversation.messages.length > 0
                    )}
                    workspaceMode={lensMode === 'developer' ? 'code' : 'cowork'}
                    lensMode={lensMode}
                    autonomyLevel={autonomyLevel}
                    onChangeAutonomyLevel={(lvl) => {
                      setAutonomyLevel(lvl);
                      setAutoAcceptEdits(lvl === 'bypass');
                      void saveSettings({ autonomyLevel: lvl });
                    }}
                    selectedModelId={selectedModelId}
                    effortLevel={effortLevel}
                    isStreaming={Boolean(liveThinking?.isStreaming)}
                    activeModeHint={activeModeHint}
                    statusNotice={composerStatusNotice}
                    focusComposerSignal={focusComposerSignal}
                    externalAttachments={pendingAttachments}
                    servers={mcpServers}
                    activeFolder={effectiveFolder}
                    gitStatus={gitStatus}
                    coworkPermission={coworkPermission}
                    autoAcceptEdits={autoAcceptEdits}
                    browserContext={browserContext}
                    goalMode={goalMode}
                    interviewFirst={interviewFirst}
                    deepResearch={deepResearch}
                    strictSourcesOnly={strictSourcesOnly}
                    reviewOutlineFirst={reviewOutlineFirst}
                    contextPct={activeContextStats.pct}
                    isTemporaryChat={isTemporaryChat}
                    onToggleTemporaryChat={handleToggleTemporaryChat}
                    onCreateWorktree={async (branchName) => {
                      if (!effectiveFolder || !window.kimaAPI?.code?.createWorktree) return;
                      const res = await window.kimaAPI.code.createWorktree({
                        folderPath: effectiveFolder,
                        branchName,
                      });
                      if (res.ok && res.worktreePath) {
                        setActiveFolder(res.worktreePath);
                        showNotice(`Worktree ready: ${res.branch || branchName}`);
                        void refreshGitStatus();
                      } else if (res.error) {
                        showNotice(res.error);
                      }
                    }}
                    onCreateStudioArtifact={(kind) => {
                      void handleCreateStudioTab(kind);
                    }}
                    queuedItems={queuedItems}
                    liveVoiceActive={liveVoiceActive}
                    teamMode={teamMode}
                    onToggleTeamMode={() => setTeamMode((p) => !p)}
                    onToggleGoalMode={() => setGoalMode((p) => !p)}
                    onToggleInterviewFirst={() => setInterviewFirst((p) => !p)}
                    onToggleDeepResearch={() => setDeepResearch((p) => !p)}
                    onToggleStrictSourcesOnly={() => {
                      setStrictSourcesOnly((p) => {
                        const next = !p;
                        void saveSettings({ strictSourcesOnly: next });
                        return next;
                      });
                    }}
                    onToggleReviewOutlineFirst={() => {
                      setReviewOutlineFirst((p) => {
                        const next = !p;
                        void saveSettings({ reviewOutlineFirst: next });
                        return next;
                      });
                    }}
                    onQueueMessage={(txt, atts) =>
                      setQueuedItems((prev) => [
                        ...prev,
                        {
                          id: `q-${Date.now()}`,
                          text: txt,
                          attachments: atts,
                          createdAt: Date.now(),
                        },
                      ])
                    }
                    onSteerQueuedItem={(qItem) => {
                      setQueuedItems((prev) => prev.filter((i) => i.id !== qItem.id));
                      handleCancelStream();
                      if (activeConversationId) {
                        void streamConversationTurn({
                          convId: activeConversationId,
                          projectId: activeProjectId,
                          prompt: qItem.text,
                          attachments: qItem.attachments,
                          steerDirective: qItem.text,
                          history: (activeConversation?.messages || []).map((m) => ({
                            role: m.role,
                            content: m.content,
                          })),
                        });
                      }
                    }}
                    onRemoveQueuedItem={(qid) =>
                      setQueuedItems((prev) => prev.filter((i) => i.id !== qid))
                    }
                    onOpenSketch={() => setSketchOpen(true)}
                    onOpenRecordSkill={() => setRecordSkillOpen(true)}
                    onToggleLiveVoice={() => setLiveVoiceActive((v) => !v)}
                    onChangeFolder={handlePickFolder}
                    onChangeCoworkPermission={setCoworkPermission}
                    onToggleAutoAcceptEdits={() => {
                      setAutoAcceptEdits((p) => {
                        const next = !p;
                        setAutonomyLevel(next ? 'bypass' : 'default');
                        void saveSettings({ autonomyLevel: next ? 'bypass' : 'default' });
                        return next;
                      });
                    }}
                    onOpenGitDiffPanel={() => {
                      setStudioTabIds([]);
                      setCodePaneOpen(true);
                      if (!codePanels.includes('diff')) {
                        setCodePanels((p) => [...p, 'diff']);
                      }
                    }}
                    onCommitGit={async (msg) => {
                      if (!effectiveFolder || !window.kimaAPI?.code) {
                        return { ok: false, output: 'Select a Git folder first.' };
                      }
                      const r = await window.kimaAPI.code.gitCommit({
                        folderPath: effectiveFolder,
                        message: msg,
                      });
                      await refreshGitStatus();
                      return r;
                    }}
                    onOpenBrowserTab={() => {
                      setCodePaneOpen(false);
                      setCoworkOverviewOpen(false);
                      openBuiltInBrowserTab();
                    }}
                    onPreviewMedia={(att, startSec = 0) =>
                      setVideoModal({ attachment: att, startSec })
                    }
                    onConsumeExternalAttachment={(id) =>
                      setPendingAttachments((prev) =>
                        prev.filter((a) => a.id !== id)
                      )
                    }
                    onSelectModel={handleSelectModel}
                    onSelectEffort={handleSelectEffort}
                    onModeHintChange={setActiveModeHint}
                    onSubmit={(text, attachments, modeHint) => {
                      void handleSubmit(text, attachments, modeHint);
                    }}
                    onCancelStream={handleCancelStream}
                    onFocusChange={setIsComposerFocused}
                    onTypingSignal={() => setAttentionSignal((n) => n + 1)}
                  />
                </div>
              </div>

              {/* Parallel Side-by-Side Split Conversation Pane */}
              {isSplitViewOpen && (
                <div
                  data-testid="split-view-pane"
                  className="w-[44%] min-w-[300px] border-l border-white/[0.08] bg-[#161615] flex flex-col min-h-0"
                >
                  <div className="h-9 px-3 border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <Columns2 className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                      <select
                        aria-label="Split conversation selector"
                        value={splitConversation?.id || ''}
                        onChange={(e) => setSplitConversationId(e.target.value || null)}
                        className="bg-[#1D1D1B] border border-white/[0.08] rounded-lg px-2 py-0.5 text-[11.5px] text-[#F5F5F4] outline-none truncate max-w-[200px] cursor-pointer"
                      >
                        <option value="">Select session...</option>
                        {conversations
                          .filter((c) => !c.isSubagent && c.id !== activeConversationId)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-1">
                      {splitConversation && (
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectConversation(splitConversation.id);
                            setIsSplitViewOpen(false);
                          }}
                          className="h-6 px-2 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-[#D4D4CE] cursor-pointer"
                        >
                          Focus
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsSplitViewOpen(false)}
                        aria-label="Close split view"
                        className="w-6 h-6 rounded flex items-center justify-center text-[#8E8E87] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    {splitConversation ? (
                      <ChatView
                        messages={splitConversation.messages}
                        workspaceMode={lensMode === 'developer' ? 'code' : 'cowork'}
                        lensMode={lensMode}
                        servers={mcpServers}
                        artifacts={artifacts}
                        onOpenBrowserUrl={(url) => openBuiltInBrowserTab(url)}
                      />
                    ) : (
                      <div className="flex-1 flex items-center justify-center px-4 text-center text-[12.5px] text-[#8E8E87]">
                        Drag any conversation from the sidebar or pick one above to compare side by side.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center px-6 pb-10">
              <div className="w-full max-w-[700px] flex flex-col items-center gap-[26px]">
                {activeProject && (
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.09] text-[12px] text-[#F5F5F4]">
                    <FolderKanban className="w-3.5 h-3.5 text-[#A8A29E]" />
                    <span>Project: {activeProject.name}</span>
                    <button
                      type="button"
                      onClick={() => setActiveProjectId(null)}
                      aria-label="Detach active project"
                      className="text-[#8E8E87] hover:text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

                <WelcomeScreen
                  isComposerFocused={isComposerFocused}
                  attentionSignal={attentionSignal}
                  isTemporaryChat={isTemporaryChat}
                  displayName={user.callName || user.name}
                  greetByName={user.greetByName}
                />

                <PromptComposer
                  isCenteredMode
                  hasMessages={false}
                  workspaceMode={lensMode === 'developer' ? 'code' : 'cowork'}
                  lensMode={lensMode}
                  autonomyLevel={autonomyLevel}
                  onChangeAutonomyLevel={(lvl) => {
                    setAutonomyLevel(lvl);
                    setAutoAcceptEdits(lvl === 'bypass');
                    void saveSettings({ autonomyLevel: lvl });
                  }}
                  selectedModelId={selectedModelId}
                  effortLevel={effortLevel}
                  isStreaming={Boolean(liveThinking?.isStreaming)}
                  activeModeHint={activeModeHint}
                  statusNotice={composerStatusNotice}
                  focusComposerSignal={focusComposerSignal}
                  externalAttachments={pendingAttachments}
                  servers={mcpServers}
                  activeFolder={effectiveFolder}
                  gitStatus={gitStatus}
                  coworkPermission={coworkPermission}
                  autoAcceptEdits={autoAcceptEdits}
                  browserContext={browserContext}
                  goalMode={goalMode}
                  interviewFirst={interviewFirst}
                  deepResearch={deepResearch}
                  strictSourcesOnly={strictSourcesOnly}
                  reviewOutlineFirst={reviewOutlineFirst}
                  contextPct={activeContextStats.pct}
                  isTemporaryChat={isTemporaryChat}
                  onToggleTemporaryChat={handleToggleTemporaryChat}
                  onCreateWorktree={async (branchName) => {
                    if (!effectiveFolder || !window.kimaAPI?.code?.createWorktree) return;
                    const res = await window.kimaAPI.code.createWorktree({
                      folderPath: effectiveFolder,
                      branchName,
                    });
                    if (res.ok && res.worktreePath) {
                      setActiveFolder(res.worktreePath);
                      showNotice(`Worktree ready: ${res.branch || branchName}`);
                      void refreshGitStatus();
                    } else if (res.error) {
                      showNotice(res.error);
                    }
                  }}
                  onCreateStudioArtifact={(kind) => {
                    void handleCreateStudioTab(kind);
                  }}
                  queuedItems={queuedItems}
                  liveVoiceActive={liveVoiceActive}
                  teamMode={teamMode}
                  onToggleTeamMode={() => setTeamMode((p) => !p)}
                  onToggleGoalMode={() => setGoalMode((p) => !p)}
                  onToggleInterviewFirst={() => setInterviewFirst((p) => !p)}
                  onToggleDeepResearch={() => setDeepResearch((p) => !p)}
                  onToggleStrictSourcesOnly={() => {
                    setStrictSourcesOnly((p) => {
                      const next = !p;
                      void saveSettings({ strictSourcesOnly: next });
                      return next;
                    });
                  }}
                  onToggleReviewOutlineFirst={() => {
                    setReviewOutlineFirst((p) => {
                      const next = !p;
                      void saveSettings({ reviewOutlineFirst: next });
                      return next;
                    });
                  }}
                  onOpenSketch={() => setSketchOpen(true)}
                  onOpenRecordSkill={() => setRecordSkillOpen(true)}
                  onToggleLiveVoice={() => setLiveVoiceActive((v) => !v)}
                  onChangeFolder={handlePickFolder}
                  onChangeCoworkPermission={setCoworkPermission}
                  onToggleAutoAcceptEdits={() => {
                    setAutoAcceptEdits((p) => {
                      const next = !p;
                      setAutonomyLevel(next ? 'bypass' : 'default');
                      void saveSettings({ autonomyLevel: next ? 'bypass' : 'default' });
                      return next;
                    });
                  }}
                  onOpenGitDiffPanel={() => {
                    setStudioTabIds([]);
                    setCodePaneOpen(true);
                    if (!codePanels.includes('diff')) {
                      setCodePanels((p) => [...p, 'diff']);
                    }
                  }}
                  onCommitGit={async (msg) => {
                    if (!effectiveFolder || !window.kimaAPI?.code) {
                      return { ok: false, output: 'Select a Git folder first.' };
                    }
                    const r = await window.kimaAPI.code.gitCommit({
                      folderPath: effectiveFolder,
                      message: msg,
                    });
                    await refreshGitStatus();
                    return r;
                  }}
                  onOpenBrowserTab={() => {
                    setCodePaneOpen(false);
                    setCoworkOverviewOpen(false);
                    openBuiltInBrowserTab();
                  }}
                  onPreviewMedia={(att, startSec = 0) =>
                    setVideoModal({ attachment: att, startSec })
                  }
                  onConsumeExternalAttachment={(id) =>
                    setPendingAttachments((prev) =>
                      prev.filter((a) => a.id !== id)
                    )
                  }
                  onSelectModel={handleSelectModel}
                  onSelectEffort={handleSelectEffort}
                  onModeHintChange={setActiveModeHint}
                  onSubmit={(text, attachments, modeHint) => {
                    void handleSubmit(text, attachments, modeHint);
                  }}
                  onCancelStream={handleCancelStream}
                  onFocusChange={setIsComposerFocused}
                  onTypingSignal={() => setAttentionSignal((n) => n + 1)}
                />
              </div>
            </div>
          )}
        </main>

        {/* Collapsible Knowledge Work Right Pane */}
        {!isStudioOpen &&
          activeView === 'chat' &&
          lensMode === 'knowledge' &&
          coworkOverviewOpen && (() => {
            const coworkSteps: CoworkProgressStep[] = [];
            const msgs = activeConversation?.messages || [];
            msgs.forEach((m, idx) => {
              if (m.role === 'assistant') {
                const rawFirst =
                  m.content
                    .split('\n')
                    .find((line) => line.trim())
                    ?.replace(/^#+\s*/, '')
                    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
                    .replace(/[*_`~]/g, '')
                    .trim() || 'Completed workflow step';
                const cleanTitle =
                  rawFirst.length > 52
                    ? `${rawFirst.slice(0, 50).replace(/\s+\S*$/, '')}…`
                    : rawFirst;
                coworkSteps.push({
                  id: `cw-${idx}`,
                  label: m.proposedSchedule
                    ? `Schedule task · ${m.proposedSchedule.name}`
                    : m.studioArtifactId
                      ? 'Prepared output document'
                      : cleanTitle,
                  done: true,
                });
              }
            });
            if (liveThinking?.isStreaming) {
              coworkSteps.push({
                id: 'cw-live',
                label: liveThinking.statusPhase || 'Working through steps...',
                done: false,
              });
            }
            return (
              <CoworkRightPane
                steps={coworkSteps}
                outputs={artifacts}
                servers={mcpServers}
                activeFolder={effectiveFolder}
                gitStatus={gitStatus}
                contextPct={activeContextStats.pct}
                onCompactContext={handleCompactAndSummarize}
                onOpenArtifact={(artId) => {
                  const found = artifacts.find((a) => a.id === artId);
                  if (found) {
                    setCoworkOverviewOpen(false);
                    openArtifactInStudio(found);
                  }
                }}
                onOpenCustomizations={() => setActiveView('plugins')}
                onClose={() => setCoworkOverviewOpen(false)}
              />
            );
          })()}

        {/* Stackable Developer Workspace Right Pane */}
        {!isStudioOpen &&
          activeView === 'chat' &&
          lensMode === 'developer' &&
          codePaneOpen && (
            <div className="w-[46%] min-w-[360px] max-w-[58%] h-full shrink-0 flex flex-col">
              <CodeWorkspacePane
                folderPath={effectiveFolder}
                gitStatus={gitStatus}
                openPanels={codePanels}
                previewHtml={codePreviewHtml}
                previewUrl={codePreviewUrl}
                sessionDiffs={[
                  ...(activeConversation?.messages.flatMap((m) => m.inlineDiffs || []) || []),
                  ...(liveThinking?.inlineDiffs || []),
                ]}
                devLogs={devLogs}
                artifacts={artifacts}
                browserActions={[
                  ...(activeConversation?.messages.flatMap((m) => m.browserActions || []) || []),
                  ...(liveThinking?.browserActions || []),
                ]}
                tasks={codeTasks}
                planSteps={codePlanSteps}
                onTogglePanel={handleToggleCodePanel}
                onChangePreviewUrl={setCodePreviewUrl}
                onClosePane={() => setCodePaneOpen(false)}
                onRefreshGit={refreshGitStatus}
                onFixSecurityFinding={(fixPrompt) => {
                  void handleSubmit(fixPrompt, []);
                }}
                onAttachFileRef={(relPath) => {
                  showNotice(`File path copied: @${relPath}`);
                  setFocusComposerSignal((n) => n + 1);
                }}
                onOpenFile={(relPath) => void handleOpenWorkspaceFile(relPath)}
                onOpenArtifact={(artId) => {
                  const found = artifacts.find((a) => a.id === artId);
                  if (found) openArtifactInStudio(found);
                }}
                onOpenSideQuestion={openSideQuestionExclusive}
                onOpenTeamMonitor={openTeamMonitorExclusive}
                onPlanStepComment={(stepTitle, comment) => {
                  void handleSubmit(`About plan step "${stepTitle}": ${comment}`, []);
                }}
                onAskAboutBrowserPage={(ctx) => {
                  setBrowserContext(ctx);
                  showNotice(`Attached @Browser context: ${ctx.title.slice(0, 32)}`);
                  setFocusComposerSignal((n) => n + 1);
                }}
                onAttachCapture={async () => {
                  const shot = await window.kimaAPI?.files.captureScreen({
                    conversationId: activeConversationId,
                  });
                  if (shot) {
                    setPendingAttachments((prev) => [...prev, shot]);
                    setFocusComposerSignal((n) => n + 1);
                  }
                }}
              />
            </div>
          )}

        {/* Resizable Drag Divider + Split-Screen KIMA Studio Pane */}
        {isStudioOpen && !isStudioExpanded && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Studio pane"
            onMouseDown={() => setIsResizingSplit(true)}
            className={`w-1.5 shrink-0 cursor-col-resize flex items-center justify-center group transition-colors ${
              isResizingSplit ? 'bg-white/25' : 'hover:bg-white/[0.08]'
            }`}
          >
            <div className="w-[1px] h-10 rounded-full bg-white/[0.10] group-hover:bg-white/30" />
          </div>
        )}

        {isStudioOpen && (
          <div
            className={`${
              isStudioExpanded ? 'flex-1 min-w-0' : 'flex-1 min-w-[380px]'
            } h-full min-h-0 flex flex-col`}
          >
            <KimaStudioPane
              openTabs={studioOpenTabs}
              activeTabId={activeStudioTabId}
              isExpanded={isStudioExpanded}
              folderPath={effectiveFolder}
              devLogs={devLogs}
              onAttachCapture={async () => {
                const shot = await window.kimaAPI?.files.captureScreen({
                  conversationId: activeConversationId,
                });
                if (shot) {
                  setPendingAttachments((prev) => [...prev, shot]);
                  setFocusComposerSignal((n) => n + 1);
                }
              }}
              onSelectTab={(id) => setActiveStudioTabId(id)}
              onCloseTab={(id) => {
                setStudioTabIds((prev) => {
                  const next = prev.filter((t) => t !== id);
                  if (activeStudioTabId === id) {
                    setActiveStudioTabId(next[next.length - 1] ?? null);
                  }
                  return next;
                });
                setTransientBrowserTabs((prev) => prev.filter((b) => b.id !== id));
                if (id.startsWith('browser-')) {
                  setBrowserContext(null);
                }
              }}
              onCloseStudio={() => {
                setStudioTabIds([]);
                setActiveStudioTabId(null);
                setIsStudioExpanded(false);
                setTransientBrowserTabs([]);
                setBrowserContext(null);
              }}
              onToggleExpand={() => setIsStudioExpanded((p) => !p)}
              onCreateNewTab={handleCreateStudioTab}
              onSaveArtifactVersion={handleSaveArtifactVersion}
              onRevertVersion={handleRevertArtifactVersion}
              onRefreshArtifact={handleRefreshSingleArtifact}
              onAskKimaInChat={(prefill) => {
                setActiveModeHint('code');
                showNotice(prefill);
                setFocusComposerSignal((n) => n + 1);
              }}
              onAskAboutFrame={({ prompt, frameAttachment }) => {
                if (frameAttachment) {
                  setPendingAttachments((prev) => [...prev, frameAttachment]);
                }
                void handleSubmit(prompt, frameAttachment ? [frameAttachment] : []);
              }}
              onAskAboutBrowserPage={(ctx) => {
                setBrowserContext(ctx);
                showNotice(`Attached @Browser context: ${ctx.title.slice(0, 32)}`);
                setFocusComposerSignal((n) => n + 1);
              }}
              onBrowserContextChange={setBrowserContext}
              onPopOut={(id) => void window.kimaAPI?.studio.popOutWindow(id)}
            />
          </div>
        )}

        <SideQuestionDrawer
          isOpen={sideQuestionOpen}
          modelId={selectedModelId}
          effortLevel={effortLevel}
          lensMode={lensMode}
          folderPath={effectiveFolder}
          projectId={resolvedProjectId ?? null}
          onClose={() => setSideQuestionOpen(false)}
        />

        <TeamMonitorDrawer
          isOpen={teamMonitorOpen}
          subAgents={[
            ...(activeConversation?.messages.flatMap((m) => m.subAgents || []) || []),
            ...(liveThinking?.subAgents || []),
          ]}
          teamMessages={[
            ...(activeConversation?.messages.flatMap((m) => m.teamMessages || []) || []),
            ...(liveThinking?.teamMessages || []),
          ]}
          onOpenSubAgentChat={async (subId) => {
            setTeamMonitorOpen(false);
            await loadConversations(searchQuery).then(setConversations);
            handleSelectConversation(subId);
          }}
          onClose={() => setTeamMonitorOpen(false)}
        />
      </div>

      <QuickSearchModal
        isOpen={isQuickSearchOpen}
        conversations={conversations}
        artifacts={artifacts}
        onClose={() => setIsQuickSearchOpen(false)}
        onSelectConversation={handleSelectConversation}
        onOpenArtifact={(artId) => {
          const found = artifacts.find((a) => a.id === artId);
          if (found) {
            setActiveView('chat');
            openArtifactInStudio(found);
          }
        }}
        onAttachWorkspaceFile={async (wf) => {
          setActiveView('chat');
          const abs = `${wf.workspaceRoot.replace(/[/\\]+$/, '')}\\${wf.relativePath.replace(/\//g, '\\')}`;
          const inspected = await window.kimaAPI?.files.inspectPath({ filePath: abs });
          if (inspected) {
            setPendingAttachments((prev) => [...prev, inspected]);
          }
          setFocusComposerSignal((n) => n + 1);
        }}
      />

      <VideoPlayerModal
        attachment={videoModal?.attachment ?? null}
        startSec={videoModal?.startSec ?? 0}
        onClose={() => setVideoModal(null)}
        onAskAboutFrame={({ prompt, frameAttachment }) => {
          if (frameAttachment) {
            setPendingAttachments((prev) => [...prev, frameAttachment]);
          }
          void handleSubmit(prompt, frameAttachment ? [frameAttachment] : []);
        }}
      />

      <SketchModal
        isOpen={sketchOpen}
        onClose={() => setSketchOpen(false)}
        onAttachSketch={(att) =>
          setPendingAttachments((prev) => [...prev, att])
        }
      />

      <RecordSkillModal
        isOpen={recordSkillOpen}
        onClose={() => setRecordSkillOpen(false)}
        onSavedSkill={() => showNotice('Saved workflow as reusable Skill')}
        onSendSkillToChat={(promptText) => void handleSubmit(promptText, [])}
        onScheduleSkill={async (sk) => {
          await window.kimaAPI?.scheduler.createTask({
            name: sk.name,
            prompt: sk.steps.join('\n'),
            frequency: 'daily',
            timeOfDay: '09:00',
            notifyOnComplete: true,
          });
          await refreshScheduledTasks();
          showNotice(`Scheduled "${sk.name}"`);
        }}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        initialSection={settingsSection}
        user={user}
        settings={settings}
        servers={mcpServers}
        onClose={() => setIsSettingsOpen(false)}
        onUpdateAccount={handleUpdateAccount}
        onUpdateSettings={handleUpdateSettings}
        onConnectServer={handleConnectIntegrationFromUi}
        onNavigatePlugins={() => setActiveView('plugins')}
        onLogout={() => void handleLogout()}
      />

      <FilePreviewModal
        isOpen={Boolean(filePreviewTarget)}
        filePath={filePreviewTarget?.filePath || ''}
        content={filePreviewTarget?.content || ''}
        extension={filePreviewTarget?.extension || ''}
        onClose={() => setFilePreviewTarget(null)}
      />

      <RewindDiffModal
        preview={rewindModalState?.preview ?? null}
        isApplying={isApplyingRewind}
        onConfirm={() => void handleConfirmRewind()}
        onClose={() => setRewindModalState(null)}
      />

      {isHelpOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-[460px] max-w-full rounded-2xl bg-[#222220] border border-white/[0.10] shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-5 text-[#E6E6E1] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[#A8A29E]" />
                <h2 className="text-[15px] font-semibold text-[#F5F5F4]">
                  KIMA Desktop Quick Guide
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsHelpOpen(false)}
                aria-label="Close help"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-[12.5px] space-y-2 text-[#B5B5AE] leading-relaxed">
              <p>
                <strong className="text-[#F5F5F4]">Shortcuts:</strong>{' '}
                <code className="font-mono text-[#E6E6E1]">Ctrl+N</code> New chat ·{' '}
                <code className="font-mono text-[#E6E6E1]">Ctrl+K</code> Search chats ·{' '}
                <code className="font-mono text-[#E6E6E1]">Ctrl+,</code> Settings ·{' '}
                <code className="font-mono text-[#E6E6E1]">{settings.globalHotkey}</code> Second Brain Overlay
              </p>
              <p>
                <strong className="text-[#F5F5F4]">Autonomous Tools &amp; @ Mentions:</strong>{' '}
                Ask naturally for web research, codebase edits, spreadsheet creation, or desktop actions — KIMA routes tools automatically. Use{' '}
                <code className="font-mono text-[#E6E6E1]">@</code> to reference open pages, connectors, or project files.
              </p>
              <p>
                <strong className="text-[#F5F5F4]">Customizations &amp; Games:</strong> Open{' '}
                <em>Customizations → 3D &amp; Games</em> to connect Roblox Studio (enable Studio MCP Server under Assistant) or Unity MCP.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
