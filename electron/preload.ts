import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { GoogleAuthResult } from './auth/googleAuth';
import type { UsageSummary } from './billing/usageTracker';
import type {
  SecurityAuditReport,
  WorkspaceTreeNode,
} from './code/checkpointAndAudit';
import type { GitWorkspaceStatus } from './code/workspaceCodeService';
import type { ControlGoalRequest } from './control/agentLoop';
import type { ControlStatusEvent, ScreenSnapshot } from './control/windowsControlService';
import type {
  ApprovalResolutionPayload,
  EngineChatRequest,
  EngineChatResult,
  GoalProgressSnapshot,
  MemoryItem,
  StreamEventPayload,
  WorkedStepItem,
  WorkspaceFileRecord,
} from './engine/types';
import type { RewindPreviewPayload, WorktreeArenaSession } from './services/checkpointService';
import type { AgentHookRule, HookAuditEntry } from './services/hooksEngine';
import type { DevServerInfo } from './code/workspaceCodeService';
import type { NotebookBriefResult } from './files/notebookHelper';
import type { SheetWorkbookInput } from './files/sheetService';
import type {
  McpAddCustomRequest,
  McpConnectRequest,
  McpServerState,
  McpSkillItem,
  McpTestResult,
} from './mcp/mcpTypes';
import type { PulseAlert } from './pulse/kimaPulseService';
import type { KimaFeatureFlags } from './runtime/featureFlags';
import type {
  ScheduleFrequency,
  StoredArtifactComment,
  StoredAttachment,
  StoredCheckpointItem,
  StoredCodeDiffPayload,
  StoredConversation,
  StoredPinComment,
  StoredProject,
  StoredProjectNote,
  StoredRecordedSkill,
  StoredScheduledTask,
  StoredSettings,
  StoredSlideCardItem,
  StoredStudioArtifact,
  StoredStyleProfiles,
  StoredTaskRun,
  StoredUserProfile,
  StudioArtifactKind,
  WorkType,
} from './storage';
import type { StudioTransformRequest, StudioTransformResponse } from './studio/studioTransform';
import type { ToolActionResult, ToolName, ToolRunOptions } from './tools/types';

export interface AppInfo {
  name: string;
  company: string;
  version: string;
  platform: string;
  runtime: string;
  storageEngine: string;
}

export interface WorkspaceOverview {
  workspaceRoot: string;
  filesIndexed: number;
}

export interface AuthStateSnapshot {
  user: StoredUserProfile | null;
  hasCompletedLaunch: boolean;
  googleConfigured: boolean;
}

export interface KimaDesktopAPI {
  windowControls: {
    minimize: () => void;
    toggleMaximize: () => void;
    close: () => void;
    isMaximized: () => Promise<boolean>;
    setAlwaysOnTop: (pinned: boolean) => Promise<boolean>;
    onMaximizedChange: (callback: (maximized: boolean) => void) => () => void;
  };
  app: {
    getInfo: () => Promise<AppInfo>;
    quit: () => void;
    openExternal: (url: string) => Promise<boolean>;
    onExternalRedirect: (callback: (url: string) => void) => () => void;
  };
  auth: {
    getState: () => Promise<AuthStateSnapshot>;
    completeLaunch: () => Promise<void>;
    signInWithGoogle: () => Promise<GoogleAuthResult>;
    updateAccount: (patch: {
      callName?: string;
      greetByName?: boolean;
      workType?: WorkType;
    }) => Promise<StoredUserProfile | null>;
    signOut: () => Promise<void>;
  };
  usage: {
    getSummary: () => Promise<UsageSummary | null>;
  };
  engine: {
    startStream: (request: EngineChatRequest) => Promise<EngineChatResult>;
    cancelStream: (requestId: string) => void;
    steerStream: (requestId: string, instruction: string) => void;
    resolveApproval: (
      approvalId: string,
      payload: boolean | ApprovalResolutionPayload
    ) => Promise<boolean>;
    onStreamEvent: (
      requestId: string,
      callback: (event: StreamEventPayload) => void
    ) => () => void;
    getFeatureFlags: () => Promise<KimaFeatureFlags>;
    saveFeatureFlags: (patch: Partial<KimaFeatureFlags>) => Promise<KimaFeatureFlags>;
  };
  hooks: {
    list: (folderPath?: string | null) => Promise<AgentHookRule[]>;
    save: (rule: Omit<AgentHookRule, 'updatedAt'>) => Promise<AgentHookRule>;
    delete: (id: string) => Promise<void>;
    auditLogs: (limit?: number) => Promise<HookAuditEntry[]>;
  };
  codebase: {
    index: (folderPath: string) => Promise<{ indexedCount: number; folderStructure: string[] }>;
    getMap: (req: { folderPath: string; query?: string }) => Promise<string>;
  };
  goals: {
    list: () => Promise<GoalProgressSnapshot[]>;
    getByConversation: (conversationId: string) => Promise<GoalProgressSnapshot | null>;
  };
  storage: {
    getConversations: (query?: string) => Promise<StoredConversation[]>;
    saveConversation: (conversation: StoredConversation) => Promise<void>;
    renameConversation: (id: string, title: string) => Promise<void>;
    togglePinConversation: (id: string, pinned: boolean) => Promise<void>;
    deleteConversation: (id: string) => Promise<void>;
    getMemories: () => Promise<MemoryItem[]>;
    getSettings: () => Promise<StoredSettings>;
    saveSettings: (
      settings: Partial<StoredSettings>
    ) => Promise<{ settings: StoredSettings | null; hotkeyApplied: boolean }>;
  };
  projects: {
    list: () => Promise<StoredProject[]>;
    pickFolder: () => Promise<string | null>;
    save: (input: {
      id?: string;
      name: string;
      description: string;
      workspaceRoot: string | null;
      instructions: string;
    }) => Promise<StoredProject>;
    reindex: (projectId: string) => Promise<StoredProject | null>;
    delete: (projectId: string) => Promise<void>;
  };
  mcp: {
    listServers: () => Promise<McpServerState[]>;
    connect: (req: McpConnectRequest) => Promise<McpServerState | null>;
    disconnect: (serverId: string) => Promise<McpServerState[]>;
    testConnection: (serverId: string) => Promise<McpTestResult>;
    toggleTool: (
      serverId: string,
      toolName: string,
      enabled: boolean
    ) => Promise<McpServerState[]>;
    addCustom: (req: McpAddCustomRequest) => Promise<McpServerState>;
    removeCustom: (serverId: string) => Promise<McpServerState[]>;
    listSkills: () => Promise<McpSkillItem[]>;
    toggleSkill: (skillId: string, enabled: boolean) => Promise<McpSkillItem[]>;
  };
  workspace: {
    getOverview: () => Promise<WorkspaceOverview | null>;
    searchFiles: (query?: string, limit?: number) => Promise<WorkspaceFileRecord[]>;
    listTree: (folderPath: string, depth?: number) => Promise<WorkspaceTreeNode[]>;
    readRules: (folderPath: string) => Promise<string>;
  };
  pulse: {
    getAlerts: () => Promise<PulseAlert[]>;
  };
  notebook: {
    generateBrief: (attachments: Array<{
      id: string;
      name: string;
      extension?: string;
      category?: string;
      sourceType?: string;
      textContent?: string;
      extractedSummary?: string;
    }>) => Promise<NotebookBriefResult>;
    saveNote: (input: {
      projectId?: string | null;
      conversationId?: string | null;
      title: string;
      content: string;
    }) => Promise<StoredProjectNote>;
    listNotes: (projectId?: string | null) => Promise<StoredProjectNote[]>;
  };
  skills: {
    listRecorded: () => Promise<StoredRecordedSkill[]>;
    saveRecorded: (input: {
      name: string;
      description: string;
      steps: string[];
    }) => Promise<StoredRecordedSkill>;
    saveFromMessage: (req: {
      name?: string;
      userPrompt: string;
      assistantReply: string;
      workedSteps?: WorkedStepItem[];
    }) => Promise<StoredRecordedSkill | null>;
    deleteRecorded: (id: string) => Promise<void>;
  };
  styles: {
    getProfiles: () => Promise<StoredStyleProfiles>;
    saveProfiles: (patch: Partial<StoredStyleProfiles>) => Promise<StoredStyleProfiles>;
  };
  code: {
    getGitStatus: (folderPath: string) => Promise<GitWorkspaceStatus>;
    probe3dPipeline: (folderPath?: string | null) => Promise<{
      blender: { installed: boolean; exePath: string | null; version: string | null; error?: string };
      signals: {
        hasUnity: boolean;
        hasRoblox: boolean;
        hasBlender: boolean;
        blendFiles: string[];
        unityScenes: string[];
        robloxFiles: string[];
      };
    }>;
    renderBlenderScene: (req: {
      blendFilePath: string;
      outputPath: string;
      frame?: number;
    }) => Promise<{ ok: boolean; outputPath: string | null; stdout: string; stderr: string; error?: string }>;
    getGitDiff: (req: {
      folderPath: string;
      targetFile?: string;
    }) => Promise<StoredCodeDiffPayload | null>;
    stageFile: (req: { folderPath: string; filePath: string }) => Promise<{ ok: boolean; output: string }>;
    revertFile: (req: { folderPath: string; filePath: string }) => Promise<{ ok: boolean; output: string }>;
    gitCommit: (req: {
      folderPath: string;
      message: string;
    }) => Promise<{ ok: boolean; output: string }>;
    listWorktrees: (folderPath: string) => Promise<Array<{ path: string; branch: string }>>;
    createWorktree: (req: {
      folderPath: string;
      branchName: string;
    }) => Promise<{ ok: boolean; worktreePath?: string; branch?: string; error?: string }>;
    openInIde: (folderPath: string) => Promise<{ ok: boolean; ide?: string; error?: string }>;
    startDevServer: (req: {
      command: string;
      cwd: string;
    }) => Promise<{ ok: boolean; server?: DevServerInfo; error?: string }>;
    stopDevServer: (serverId: string) => Promise<boolean>;
    listDevServers: () => Promise<DevServerInfo[]>;
    probeUrl: (url: string) => Promise<{ ok: boolean; status: number }>;
    readWorkspaceFile: (req: {
      folderPath: string;
      filePath: string;
    }) => Promise<{ ok: boolean; filePath: string; content: string; extension: string; error?: string }>;
    takeBrowserControl: (active: boolean) => Promise<boolean>;
    resolveToolEnv: () => Promise<{
      nodeDir: string | null;
      npmDir: string | null;
      pnpmDir: string | null;
      gitDir: string | null;
    }>;
    createCheckpoint: (req: {
      folderPath: string;
      label?: string;
    }) => Promise<StoredCheckpointItem>;
    listCheckpoints: (folderPath: string) => Promise<StoredCheckpointItem[]>;
    rewindCheckpoint: (checkpointId: string) => Promise<{ ok: boolean; filesRestored: number; message: string }>;
    previewRewind: (checkpointId: string) => Promise<RewindPreviewPayload | null>;
    applyRewind: (req: { checkpointId: string; removeAddedFiles?: boolean }) => Promise<{
      ok: boolean;
      filesRestored: number;
      filesRemoved: number;
      message: string;
    }>;
    createWorktreeArena: (req: { repoRoot: string; taskSlug?: string }) => Promise<{
      ok: boolean;
      arena?: WorktreeArenaSession;
      error?: string;
    }>;
    mergeArenaWinner: (req: {
      repoRoot: string;
      winnerBranch: string;
      winnerPath: string;
      loserBranch?: string;
      loserPath?: string;
    }) => Promise<{ ok: boolean; output: string }>;
    securityAudit: (folderPath: string) => Promise<SecurityAuditReport>;
    runTerminal: (req: {
      sessionId: string;
      command: string;
      cwd?: string;
    }) => Promise<{ started: boolean; pid?: number; error?: string }>;
    stopTerminal: (sessionId: string) => Promise<boolean>;
    onTerminalData: (
      callback: (evt: { sessionId: string; text: string; stream?: 'stdout' | 'stderr' | 'system' }) => void
    ) => () => void;
    onTerminalExit: (
      callback: (evt: {
        sessionId: string;
        code: number | null;
        durationMs: number;
      }) => void
    ) => () => void;
  };
  tools: {
    run: (tool: ToolName, options?: ToolRunOptions) => Promise<ToolActionResult>;
  };
  overlay: {
    toggle: () => void;
    show: () => void;
    hide: () => void;
    setIgnoreMouseEvents: (ignore: boolean, forward?: boolean) => void;
  };
  control: {
    runGoal: (req: ControlGoalRequest) => Promise<{ reply: string; aborted: boolean }>;
    abort: () => void;
    speak: (text: string) => Promise<void>;
    stopSpeak: () => Promise<void>;
    snapshot: (includeImage?: boolean) => Promise<ScreenSnapshot | null>;
    onStatus: (callback: (status: ControlStatusEvent) => void) => () => void;
  };
  files: {
    getPathForFile: (file: File) => string;
    inspectBuffer: (req: {
      name: string;
      mimeType: string;
      size: number;
      base64Data: string;
      filePath?: string;
      conversationId?: string | null;
      thumbnailDataUrl?: string;
      durationSec?: number;
      width?: number;
      height?: number;
      keyframes?: Array<{ timeLabel: string; base64Jpeg: string }>;
    }) => Promise<StoredAttachment>;
    inspectPath: (req: {
      filePath: string;
      conversationId?: string | null;
      thumbnailDataUrl?: string;
      durationSec?: number;
      width?: number;
      height?: number;
      keyframes?: Array<{ timeLabel: string; base64Jpeg: string }>;
    }) => Promise<StoredAttachment>;
    listCaptureSources: () => Promise<
      Array<{
        id: string;
        name: string;
        kind: 'screen' | 'window';
        thumbnailDataUrl: string;
      }>
    >;
    captureScreen: (req?: {
      sourceId?: string;
      conversationId?: string | null;
    }) => Promise<StoredAttachment>;
    captureAppshot: (req?: { conversationId?: string | null }) => Promise<StoredAttachment>;
    onAppshotCaptured: (callback: (att: StoredAttachment) => void) => () => void;
    inspectYoutube: (req: {
      url: string;
      conversationId?: string | null;
    }) => Promise<StoredAttachment>;
  };
  studio: {
    listArtifacts: (query?: string) => Promise<StoredStudioArtifact[]>;
    getArtifact: (id: string) => Promise<StoredStudioArtifact | null>;
    saveArtifact: (input: {
      id?: string;
      title: string;
      kind: StudioArtifactKind;
      tag?: string;
      projectId?: string | null;
      conversationId?: string | null;
      content: string;
      slides?: StoredSlideCardItem[];
      codeDiff?: StoredCodeDiffPayload;
      summary?: string;
    }) => Promise<StoredStudioArtifact>;
    revertVersion: (
      artifactId: string,
      versionNumber: number
    ) => Promise<StoredStudioArtifact | null>;
    deleteArtifact: (artifactId: string) => Promise<void>;
    addComment: (input: {
      artifactId: string;
      versionNumber: number;
      targetText: string;
      author: 'KIMA' | 'User';
      body: string;
      suggestedReplacement?: string;
    }) => Promise<StoredArtifactComment>;
    updateCommentStatus: (
      commentId: string,
      status: 'pending' | 'applied' | 'dismissed'
    ) => Promise<void>;
    addPinComment: (input: {
      artifactId: string;
      elementLabel: string;
      elementSelector: string;
      anchorX: number;
      anchorY: number;
      commentText: string;
    }) => Promise<StoredPinComment>;
    listPinComments: (artifactId: string) => Promise<StoredPinComment[]>;
    resolvePinComment: (id: string) => Promise<void>;
    aiTransform: (req: StudioTransformRequest) => Promise<StudioTransformResponse>;
    applyDiff: (req: {
      filePath: string;
      modifiedContent: string;
      projectId?: string | null;
    }) => Promise<{ ok: boolean; backupId?: string; error?: string; unifiedDiff?: string }>;
    undoDiff: (req: {
      filePath: string;
      backupId: string;
    }) => Promise<{ ok: boolean; restoredContent?: string; error?: string }>;
    saveHtmlExport: (req: {
      defaultFileName: string;
      content: string;
    }) => Promise<{ ok: boolean; filePath?: string }>;
    exportSheet: (req: {
      folderPath?: string | null;
      workbook: SheetWorkbookInput;
    }) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
    popOutWindow: (artifactId: string) => Promise<boolean>;
    dockBackWindow: (artifactId: string) => Promise<boolean>;
    onDockBack: (callback: (artifactId: string) => void) => () => void;
  };
  scheduler: {
    listTasks: () => Promise<StoredScheduledTask[]>;
    createTask: (input: {
      name: string;
      prompt: string;
      frequency: ScheduleFrequency;
      timeOfDay: string;
      dayOfWeek?: number;
      notifyOnComplete: boolean;
    }) => Promise<StoredScheduledTask>;
    toggleTask: (taskId: string, enabled: boolean) => Promise<StoredScheduledTask | null>;
    deleteTask: (taskId: string) => Promise<void>;
    runNow: (taskId: string) => Promise<StoredTaskRun>;
    listRuns: (taskId: string) => Promise<StoredTaskRun[]>;
    onTaskCompleted: (
      callback: (evt: { task: StoredScheduledTask; run: StoredTaskRun }) => void
    ) => () => void;
  };
}

const api: KimaDesktopAPI = {
  windowControls: {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    setAlwaysOnTop: (pinned) => ipcRenderer.invoke('window:set-always-on-top', pinned),
    onMaximizedChange: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, maximized: boolean) => {
        callback(maximized);
      };
      ipcRenderer.on('window:maximized-changed', listener);
      return () => {
        ipcRenderer.removeListener('window:maximized-changed', listener);
      };
    },
  },
  app: {
    getInfo: () => ipcRenderer.invoke('app:get-info'),
    quit: () => ipcRenderer.send('app:quit'),
    openExternal: (url: string) => ipcRenderer.invoke('app:open-external', url),
    onExternalRedirect: (callback) => {
      const listener = (_e: Electron.IpcRendererEvent, url: string) => callback(url);
      ipcRenderer.on('browser:external-redirected', listener);
      return () => ipcRenderer.removeListener('browser:external-redirected', listener);
    },
  },
  auth: {
    getState: () => ipcRenderer.invoke('auth:get-state'),
    completeLaunch: () => ipcRenderer.invoke('auth:complete-launch'),
    signInWithGoogle: () => ipcRenderer.invoke('auth:google-sign-in'),
    updateAccount: (patch) => ipcRenderer.invoke('auth:update-account', patch),
    signOut: () => ipcRenderer.invoke('auth:sign-out'),
  },
  usage: {
    getSummary: () => ipcRenderer.invoke('usage:get-summary'),
  },
  engine: {
    startStream: (request) => ipcRenderer.invoke('engine:start-stream', request),
    cancelStream: (requestId) => ipcRenderer.send('engine:cancel-stream', requestId),
    steerStream: (requestId, instruction) =>
      ipcRenderer.send('engine:steer-stream', requestId, instruction),
    resolveApproval: (approvalId, payload) =>
      ipcRenderer.invoke('engine:resolve-approval', approvalId, payload),
    onStreamEvent: (requestId, callback) => {
      const channel = `engine:stream-event-${requestId}`;
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: StreamEventPayload
      ) => {
        callback(payload);
      };
      ipcRenderer.on(channel, listener);
      return () => {
        ipcRenderer.removeListener(channel, listener);
      };
    },
    getFeatureFlags: () => ipcRenderer.invoke('engine:get-feature-flags'),
    saveFeatureFlags: (patch) => ipcRenderer.invoke('engine:save-feature-flags', patch),
  },
  storage: {
    getConversations: (query) =>
      ipcRenderer.invoke('storage:get-conversations', query),
    saveConversation: (conversation) =>
      ipcRenderer.invoke('storage:save-conversation', conversation),
    renameConversation: (id, title) =>
      ipcRenderer.invoke('storage:rename-conversation', id, title),
    togglePinConversation: (id, pinned) =>
      ipcRenderer.invoke('storage:toggle-pin-conversation', id, pinned),
    deleteConversation: (id) =>
      ipcRenderer.invoke('storage:delete-conversation', id),
    getMemories: () => ipcRenderer.invoke('storage:get-memories'),
    getSettings: () => ipcRenderer.invoke('storage:get-settings'),
    saveSettings: (settings) =>
      ipcRenderer.invoke('storage:save-settings', settings),
  },
  projects: {
    list: () => ipcRenderer.invoke('projects:list'),
    pickFolder: () => ipcRenderer.invoke('projects:pick-folder'),
    save: (input) => ipcRenderer.invoke('projects:save', input),
    reindex: (projectId) => ipcRenderer.invoke('projects:reindex', projectId),
    delete: (projectId) => ipcRenderer.invoke('projects:delete', projectId),
  },
  mcp: {
    listServers: () => ipcRenderer.invoke('mcp:list-servers'),
    connect: (req) => ipcRenderer.invoke('mcp:connect', req),
    disconnect: (serverId) => ipcRenderer.invoke('mcp:disconnect', serverId),
    testConnection: (serverId) =>
      ipcRenderer.invoke('mcp:test-connection', serverId),
    toggleTool: (serverId, toolName, enabled) =>
      ipcRenderer.invoke('mcp:toggle-tool', serverId, toolName, enabled),
    addCustom: (req) => ipcRenderer.invoke('mcp:add-custom', req),
    removeCustom: (serverId) => ipcRenderer.invoke('mcp:remove-custom', serverId),
    listSkills: () => ipcRenderer.invoke('mcp:list-skills'),
    toggleSkill: (skillId, enabled) =>
      ipcRenderer.invoke('mcp:toggle-skill', skillId, enabled),
  },
  workspace: {
    getOverview: () => ipcRenderer.invoke('workspace:overview'),
    searchFiles: (query?: string, limit = 15) =>
      ipcRenderer.invoke('workspace:search-files', query, limit),
    listTree: (folderPath, depth = 2) =>
      ipcRenderer.invoke('workspace:list-tree', folderPath, depth),
    readRules: (folderPath) => ipcRenderer.invoke('workspace:read-rules', folderPath),
  },
  pulse: {
    getAlerts: () => ipcRenderer.invoke('pulse:get-alerts'),
  },
  notebook: {
    generateBrief: (attachments) => ipcRenderer.invoke('notebook:generate-brief', attachments),
    saveNote: (input) => ipcRenderer.invoke('notebook:save-note', input),
    listNotes: (projectId) => ipcRenderer.invoke('notebook:list-notes', projectId),
  },
  skills: {
    listRecorded: () => ipcRenderer.invoke('skills:list-recorded'),
    saveRecorded: (input) => ipcRenderer.invoke('skills:save-recorded', input),
    saveFromMessage: (req) => ipcRenderer.invoke('skills:save-from-message', req),
    deleteRecorded: (id) => ipcRenderer.invoke('skills:delete-recorded', id),
  },
  hooks: {
    list: (folderPath) => ipcRenderer.invoke('hooks:list', folderPath),
    save: (rule) => ipcRenderer.invoke('hooks:save', rule),
    delete: (id) => ipcRenderer.invoke('hooks:delete', id),
    auditLogs: (limit) => ipcRenderer.invoke('hooks:audit-logs', limit),
  },
  codebase: {
    index: (folderPath) => ipcRenderer.invoke('codebase:index', folderPath),
    getMap: (req) => ipcRenderer.invoke('codebase:get-map', req),
  },
  goals: {
    list: () => ipcRenderer.invoke('goals:list'),
    getByConversation: (conversationId) =>
      ipcRenderer.invoke('goals:get-by-conversation', conversationId),
  },
  styles: {
    getProfiles: () => ipcRenderer.invoke('styles:get-profiles'),
    saveProfiles: (patch) => ipcRenderer.invoke('styles:save-profiles', patch),
  },
  code: {
    getGitStatus: (folderPath) => ipcRenderer.invoke('code:git-status', folderPath),
    probe3dPipeline: (folderPath) => ipcRenderer.invoke('code:probe-3d-pipeline', folderPath),
    renderBlenderScene: (req) => ipcRenderer.invoke('code:render-blender-scene', req),
    getGitDiff: (req) => ipcRenderer.invoke('code:git-diff', req),
    stageFile: (req) => ipcRenderer.invoke('code:stage-file', req),
    revertFile: (req) => ipcRenderer.invoke('code:revert-file', req),
    gitCommit: (req) => ipcRenderer.invoke('code:git-commit', req),
    listWorktrees: (folderPath) => ipcRenderer.invoke('code:list-worktrees', folderPath),
    createWorktree: (req) => ipcRenderer.invoke('code:create-worktree', req),
    openInIde: (folderPath) => ipcRenderer.invoke('code:open-in-ide', folderPath),
    startDevServer: (req) => ipcRenderer.invoke('code:start-dev-server', req),
    stopDevServer: (serverId) => ipcRenderer.invoke('code:stop-dev-server', serverId),
    listDevServers: () => ipcRenderer.invoke('code:list-dev-servers'),
    probeUrl: (targetUrl) => ipcRenderer.invoke('code:probe-url', targetUrl),
    readWorkspaceFile: (req) => ipcRenderer.invoke('code:read-workspace-file', req),
    takeBrowserControl: (active) => ipcRenderer.invoke('code:browser-take-control', active),
    resolveToolEnv: () => ipcRenderer.invoke('code:resolve-tool-env'),
    createCheckpoint: (req) => ipcRenderer.invoke('code:create-checkpoint', req),
    listCheckpoints: (folderPath) => ipcRenderer.invoke('code:list-checkpoints', folderPath),
    rewindCheckpoint: (checkpointId) => ipcRenderer.invoke('code:rewind-checkpoint', checkpointId),
    previewRewind: (checkpointId) => ipcRenderer.invoke('code:preview-rewind', checkpointId),
    applyRewind: (req) => ipcRenderer.invoke('code:apply-rewind', req),
    createWorktreeArena: (req) => ipcRenderer.invoke('code:create-worktree-arena', req),
    mergeArenaWinner: (req) => ipcRenderer.invoke('code:merge-arena-winner', req),
    securityAudit: (folderPath) => ipcRenderer.invoke('code:security-audit', folderPath),
    runTerminal: (req) => ipcRenderer.invoke('code:terminal-run', req),
    stopTerminal: (sessionId) => ipcRenderer.invoke('code:terminal-stop', sessionId),
    onTerminalData: (callback) => {
      const listener = (
        _e: Electron.IpcRendererEvent,
        evt: { sessionId: string; text: string; stream?: 'stdout' | 'stderr' | 'system' }
      ) => callback(evt);
      ipcRenderer.on('code:terminal-data', listener);
      return () => ipcRenderer.removeListener('code:terminal-data', listener);
    },
    onTerminalExit: (callback) => {
      const listener = (
        _e: Electron.IpcRendererEvent,
        evt: { sessionId: string; code: number | null; durationMs: number }
      ) => callback(evt);
      ipcRenderer.on('code:terminal-exit', listener);
      return () => ipcRenderer.removeListener('code:terminal-exit', listener);
    },
  },
  tools: {
    run: (tool, options) => ipcRenderer.invoke('tools:run', tool, options),
  },
  overlay: {
    toggle: () => ipcRenderer.send('overlay:toggle'),
    show: () => ipcRenderer.send('overlay:show'),
    hide: () => ipcRenderer.send('overlay:hide'),
    setIgnoreMouseEvents: (ignore, forward = true) =>
      ipcRenderer.send('overlay:set-ignore-mouse', ignore, forward),
  },
  control: {
    runGoal: (req) => ipcRenderer.invoke('control:run-goal', req),
    abort: () => ipcRenderer.send('control:abort'),
    speak: (text) => ipcRenderer.invoke('control:speak', text),
    stopSpeak: () => ipcRenderer.invoke('control:stop-speak'),
    snapshot: (includeImage = false) =>
      ipcRenderer.invoke('control:snapshot', includeImage),
    onStatus: (callback) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        status: ControlStatusEvent
      ) => {
        callback(status);
      };
      ipcRenderer.on('control:status', listener);
      return () => {
        ipcRenderer.removeListener('control:status', listener);
      };
    },
  },
  files: {
    getPathForFile: (file: File) => {
      try {
        return webUtils.getPathForFile(file) || '';
      } catch {
        return '';
      }
    },
    inspectBuffer: (req) => ipcRenderer.invoke('files:inspect-buffer', req),
    inspectPath: (req) => ipcRenderer.invoke('files:inspect-path', req),
    listCaptureSources: () => ipcRenderer.invoke('files:list-capture-sources'),
    captureScreen: (req) => ipcRenderer.invoke('files:capture-screen', req),
    captureAppshot: (req) => ipcRenderer.invoke('files:capture-appshot', req),
    onAppshotCaptured: (callback) => {
      const listener = (_e: Electron.IpcRendererEvent, att: StoredAttachment) => callback(att);
      ipcRenderer.on('files:appshot-captured', listener);
      return () => ipcRenderer.removeListener('files:appshot-captured', listener);
    },
    inspectYoutube: (req) => ipcRenderer.invoke('files:inspect-youtube', req),
  },
  studio: {
    listArtifacts: (query) => ipcRenderer.invoke('studio:list-artifacts', query),
    getArtifact: (id) => ipcRenderer.invoke('studio:get-artifact', id),
    saveArtifact: (input) => ipcRenderer.invoke('studio:save-artifact', input),
    revertVersion: (artifactId, versionNumber) =>
      ipcRenderer.invoke('studio:revert-version', artifactId, versionNumber),
    deleteArtifact: (artifactId) =>
      ipcRenderer.invoke('studio:delete-artifact', artifactId),
    addComment: (input) => ipcRenderer.invoke('studio:add-comment', input),
    updateCommentStatus: (commentId, status) =>
      ipcRenderer.invoke('studio:update-comment-status', commentId, status),
    addPinComment: (input) => ipcRenderer.invoke('studio:add-pin-comment', input),
    listPinComments: (artifactId) => ipcRenderer.invoke('studio:list-pin-comments', artifactId),
    resolvePinComment: (id) => ipcRenderer.invoke('studio:resolve-pin-comment', id),
    aiTransform: (req) => ipcRenderer.invoke('studio:ai-transform', req),
    applyDiff: (req) => ipcRenderer.invoke('studio:apply-diff', req),
    undoDiff: (req) => ipcRenderer.invoke('studio:undo-diff', req),
    saveHtmlExport: (req) => ipcRenderer.invoke('studio:save-html-export', req),
    exportSheet: (req) => ipcRenderer.invoke('studio:export-sheet', req),
    popOutWindow: (artifactId) => ipcRenderer.invoke('studio:pop-out-window', artifactId),
    dockBackWindow: (artifactId) => ipcRenderer.invoke('studio:dock-back-window', artifactId),
    onDockBack: (callback) => {
      const listener = (_e: Electron.IpcRendererEvent, artifactId: string) =>
        callback(artifactId);
      ipcRenderer.on('studio:dock-back', listener);
      return () => ipcRenderer.removeListener('studio:dock-back', listener);
    },
  },
  scheduler: {
    listTasks: () => ipcRenderer.invoke('scheduler:list-tasks'),
    createTask: (input) => ipcRenderer.invoke('scheduler:create-task', input),
    toggleTask: (taskId, enabled) =>
      ipcRenderer.invoke('scheduler:toggle-task', taskId, enabled),
    deleteTask: (taskId) => ipcRenderer.invoke('scheduler:delete-task', taskId),
    runNow: (taskId) => ipcRenderer.invoke('scheduler:run-now', taskId),
    listRuns: (taskId) => ipcRenderer.invoke('scheduler:list-runs', taskId),
    onTaskCompleted: (callback) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        evt: { task: StoredScheduledTask; run: StoredTaskRun }
      ) => {
        callback(evt);
      };
      ipcRenderer.on('scheduler:task-completed', listener);
      return () => {
        ipcRenderer.removeListener('scheduler:task-completed', listener);
      };
    },
  },
};

contextBridge.exposeInMainWorld('kimaAPI', api);
