import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  session,
  shell,
} from 'electron';
import { GoogleAuthService } from './auth/googleAuth';
import {
  detectGameWorkspaceSignals,
  probeBlenderInstallation,
  renderBlenderSceneHeadless,
} from './services/game3dPipeline';
import { UsageTracker } from './billing/usageTracker';
import {
  createGitCommit,
  createGitWorktree,
  DevServerManager,
  getGitWorkingDiffPayload,
  inspectGitWorkspaceStatus,
  KimaTerminalManager,
  listGitWorktrees,
  openFolderInLocalIde,
  revertGitFile,
  stageGitFile,
} from './code/workspaceCodeService';
import {
  createWorkspaceCheckpoint,
  readKimaRulesFile,
  readWorkspaceTree,
  rewindWorkspaceCheckpoint,
  runCodeSecurityAudit,
} from './code/checkpointAndAudit';
import { ComputerControlAgent, ControlGoalRequest } from './control/agentLoop';
import { WindowsControlService } from './control/windowsControlService';
import { orchestrateChatStream } from './engine/orchestrator';
import type { ApprovalResolutionPayload, EngineChatRequest } from './engine/types';
import {
  inspectAndExtractAttachment,
  inspectFileFromPath,
} from './files/fileInspector';
import { generateNotebookSourceBrief } from './files/notebookHelper';
import { exportSheetWorkbookToOutput, type SheetWorkbookInput } from './files/sheetService';
import { inspectYoutubeUrl } from './files/youtubeInspector';
import { collectKimaPulseAlerts, KimaPulseMonitor } from './pulse/kimaPulseService';
import { McpManager } from './mcp/mcpManager';
import type { McpAddCustomRequest, McpConnectRequest } from './mcp/mcpTypes';
import { OverlayWindowManager } from './overlay/overlayWindow';
import { getFeatureFlags, saveFeatureFlags, type KimaFeatureFlags } from './runtime/featureFlags';
import { sanitizePrivacyOutput } from './runtime/privacySanitizer';
import { discoverWindowsToolPaths } from './runtime/shellEnvResolver';
import {
  applyTimeTravelRewind,
  createWorktreeArena,
  mergeWorktreeArenaWinner,
  previewCheckpointRewindDiff,
} from './services/checkpointService';
import { buildCodebaseMapDigest, indexCodebaseSemantics } from './services/codebaseIndexer';
import { listEffectiveHooks, type AgentHookRule } from './services/hooksEngine';
import { saveWorkflowAsSkill } from './services/skillRecorder';
import { KimaTaskScheduler } from './scheduler/taskScheduler';
import {
  LocalSqliteStorage,
  type ScheduleFrequency,
  type StoredCodeDiffPayload,
  type StoredConversation,
  type StoredProject,
  type StoredSettings,
  type StoredSlideCardItem,
  type StudioArtifactKind,
  type WorkType,
} from './storage';
import {
  applyDiffToFileAtomic,
  undoDiffFromBackup,
} from './studio/codeDiffEngine';
import {
  runStudioAiTransform,
  type StudioTransformRequest,
} from './studio/studioTransform';
import { dispatchSlashTool } from './tools/registry';
import type { ToolName, ToolRunOptions } from './tools/types';
import { TrayManager } from './tray/trayManager';
import { indexWorkspaceDirectory } from './workspace/workspaceIndexer';

let mainWindow: BrowserWindow | null = null;
let storage: LocalSqliteStorage | null = null;
let authService: GoogleAuthService | null = null;
let mcpManager: McpManager | null = null;
let usageTracker: UsageTracker | null = null;
let controlService: WindowsControlService | null = null;
let controlAgent: ComputerControlAgent | null = null;
let overlayManager: OverlayWindowManager | null = null;
let trayManager: TrayManager | null = null;
let taskScheduler: KimaTaskScheduler | null = null;
let terminalManager: KimaTerminalManager | null = null;
let devServerManager: DevServerManager | null = null;
let currentRegisteredHotkey = 'Alt+Space';
let currentRegisteredAppshotHotkey = 'Ctrl+Shift+Space';
let isQuitting = false;
let browserTakeControlActive = false;

const isIsolatedTestMode = Boolean(process.env.KIMA_USER_DATA_DIR?.trim());
if (isIsolatedTestMode) {
  const isolatedRoot = path.resolve(process.env.KIMA_USER_DATA_DIR!.trim());
  fs.mkdirSync(isolatedRoot, { recursive: true });
  app.setPath('userData', isolatedRoot);
  app.setPath('sessionData', path.join(isolatedRoot, 'session'));
}

const activeStreams = new Map<string, AbortController>();
const pendingApprovals = new Map<string, (res: ApprovalResolutionPayload) => void>();
const popoutWindows = new Map<string, BrowserWindow>();
const isDev = process.env.NODE_ENV === 'development';
const DEV_SERVER_ORIGIN =
  process.env.KIMA_DEV_SERVER_URL || ['http', '://127.0.0.1:5173'].join('');

function isLocalDevWebviewUrl(rawUrl: string): boolean {
  if (rawUrl === 'about:blank') return true;
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    );
  } catch {
    return false;
  }
}

function openSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      void shell.openExternal(parsed.toString());
      return true;
    }
  } catch (err) {
    console.debug('[main] malformed external url ignored:', err);
  }
  return false;
}

const ALLOWED_TOOLS = new Set<ToolName>([
  'research',
  'code',
  'workspace',
  'control',
]);

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(__dirname, '../assets/kima-icon.ico'),
    path.join(__dirname, '../assets/kima-icon.png'),
    path.join(__dirname, '../src/assets/kima-mascot.png'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function registerDynamicGlobalHotkey(accelerator: string): boolean {
  const clean = accelerator.trim() || 'Alt+Space';
  if (globalShortcut.isRegistered(currentRegisteredHotkey)) {
    globalShortcut.unregister(currentRegisteredHotkey);
  }

  try {
    const ok = globalShortcut.register(clean, () => {
      overlayManager?.toggle();
    });
    if (ok) {
      currentRegisteredHotkey = clean;
      return true;
    }
  } catch {
    // Fallback below
  }

  // Restore previous working shortcut if new accelerator failed
  try {
    globalShortcut.register(currentRegisteredHotkey, () => {
      overlayManager?.toggle();
    });
  } catch {
    // Ignore if unavailable
  }
  return false;
}

async function captureActiveAppshotAttachment(conversationId: string | null = null) {
  if (!controlService) {
    throw new Error('Windows native control service unavailable.');
  }
  const snap = await controlService.captureAppshot();
  if (!snap.ok || !snap.imageBase64) {
    throw new Error(snap.error || 'Failed capturing active Windows window.');
  }
  const pngBuffer = Buffer.from(snap.imageBase64, 'base64');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(11, 19);
  const safeWin = snap.windowTitle.replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().slice(0, 28) || 'Window';
  const item = await inspectAndExtractAttachment({
    storage,
    name: `Appshot - ${safeWin} ${timestamp}.png`,
    mimeType: 'image/png',
    buffer: pngBuffer,
    width: snap.width,
    height: snap.height,
    conversationId,
  });
  const uiSummary =
    snap.uiTexts.length > 0
      ? `Visible UI Elements (${snap.uiTexts.length}): ${snap.uiTexts.slice(0, 24).join(' | ')}`
      : '';
  return {
    ...item,
    extractedSummary: `[Appshot Window: "${snap.windowTitle}" ${snap.width}x${snap.height}]\n${uiSummary}\n${item.extractedSummary || ''}`.trim(),
  };
}

function registerDynamicAppshotHotkey(accelerator: string): boolean {
  const clean = accelerator.trim() || 'Ctrl+Shift+Space';
  if (globalShortcut.isRegistered(currentRegisteredAppshotHotkey)) {
    globalShortcut.unregister(currentRegisteredAppshotHotkey);
  }
  const triggerCapture = () => {
    void captureActiveAppshotAttachment(null)
      .then((att) => {
        showMainWindow();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('files:appshot-captured', att);
        }
      })
      .catch((err) => {
        console.debug('[Appshot] global shortcut capture failed:', err);
      });
  };
  try {
    const ok = globalShortcut.register(clean, triggerCapture);
    if (ok) {
      currentRegisteredAppshotHotkey = clean;
      return true;
    }
  } catch (err) {
    console.debug('[Appshot] shortcut registration fallback:', err);
  }
  try {
    globalShortcut.register(currentRegisteredAppshotHotkey, triggerCapture);
  } catch (err) {
    console.debug('[Appshot] failed restoring previous appshot shortcut:', err);
  }
  return false;
}

function createMainWindow(): void {
  const iconPath = resolveAppIconPath();
  const appIcon = iconPath ? nativeImage.createFromPath(iconPath) : undefined;

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 700,
    minWidth: 740,
    minHeight: 520,
    title: 'KIMA',
    icon: appIcon && !appIcon.isEmpty() ? appIcon : undefined,
    frame: false,
    backgroundColor: '#191918',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      disableBlinkFeatures: 'Auxclick',
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('maximize', () => {
    if (!mainWindow?.isDestroyed()) {
      mainWindow?.webContents.send('window:maximized-changed', true);
    }
  });

  mainWindow.on('unmaximize', () => {
    if (!mainWindow?.isDestroyed()) {
      mainWindow?.webContents.send('window:maximized-changed', false);
    }
  });

  mainWindow.on('close', (event) => {
    const keepInTray = storage?.getSettings().keepInTray ?? true;
    if (!isQuitting && keepInTray && trayManager) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const allowedDev = isDev && targetUrl.startsWith(DEV_SERVER_ORIGIN);
    const allowedFile = targetUrl.startsWith('file://');
    if (!allowedDev && !allowedFile) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openSafeExternalUrl(url);
    return { action: 'deny' };
  });

  if (isDev) {
    void mainWindow.loadURL(DEV_SERVER_ORIGIN);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    for (const controller of activeStreams.values()) {
      controller.abort();
    }
    activeStreams.clear();
    mainWindow = null;
  });
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
  } else {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
}

function registerIpcHandlers(): void {
  ipcMain.on('window:minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.on('window:toggle-maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
    if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:maximized-changed', mainWindow.isMaximized());
    }
  });

  ipcMain.on('window:close', () => {
    const keepInTray = storage?.getSettings().keepInTray ?? true;
    if (trayManager && keepInTray && !isQuitting) {
      mainWindow?.hide();
    } else {
      isQuitting = true;
      app.quit();
    }
  });

  ipcMain.handle('window:is-maximized', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? mainWindow;
    return win?.isMaximized() ?? false;
  });

  ipcMain.handle('window:set-always-on-top', (event, pinned: boolean) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? mainWindow;
    if (!win || win.isDestroyed()) return false;
    win.setAlwaysOnTop(Boolean(pinned), 'floating');
    return win.isAlwaysOnTop();
  });

  ipcMain.on('app:quit', () => {
    isQuitting = true;
    app.quit();
  });

  ipcMain.handle('app:get-info', () => ({
    name: 'KIMA',
    company: 'KIMA',
    version: app.getVersion(),
    platform: process.platform,
    runtime: 'electron-node',
    storageEngine: 'sqlite',
  }));

  ipcMain.handle('app:open-external', (_event, rawUrl: string) => {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
    return openSafeExternalUrl(rawUrl.trim());
  });

  // --- Google OAuth + Beta Auth ---
  ipcMain.handle('auth:get-state', () => {
    const user = authService?.getActiveUser() ?? null;
    const settings = storage?.getSettings();
    const cfg = authService?.getConfigStatus() ?? { googleConfigured: false };
    return {
      user,
      hasCompletedLaunch: settings?.hasCompletedLaunch ?? false,
      googleConfigured: cfg.googleConfigured,
    };
  });

  ipcMain.handle('auth:complete-launch', () => {
    storage?.saveSettings({ hasCompletedLaunch: true });
  });

  ipcMain.handle('auth:google-sign-in', async () => {
    if (!authService) {
      return { ok: false, message: 'Auth service unavailable.' };
    }
    const res = await authService.signInWithGoogle();
    if (res.ok) {
      storage?.saveSettings({ hasCompletedLaunch: true });
    }
    return res;
  });

  ipcMain.handle(
    'auth:update-account',
    (
      _event,
      patch: { callName?: string; greetByName?: boolean; workType?: WorkType }
    ) => {
      if (!authService || !patch) return null;
      return authService.updateAccountPreferences(patch);
    }
  );

  ipcMain.handle('auth:sign-out', async () => {
    authService?.signOut();
    await mcpManager?.disconnectAllGoogleServices();
  });

  // --- Free Beta Usage Telemetry ---
  ipcMain.handle('usage:get-summary', () => {
    const activeUser = authService?.getActiveUser();
    return usageTracker?.getSummary(activeUser?.id || 'local-beta') ?? null;
  });

  ipcMain.handle('engine:get-feature-flags', () => {
    return getFeatureFlags(storage);
  });

  ipcMain.handle(
    'engine:save-feature-flags',
    (_event, patch: Partial<KimaFeatureFlags>) => {
      return saveFeatureFlags(storage, patch);
    }
  );

  // --- Streaming Reasoning + MCP Engine ---
  ipcMain.handle(
    'engine:start-stream',
    async (event, request: EngineChatRequest) => {
      if (!request || typeof request.requestId !== 'string') {
        throw new Error('Invalid stream request');
      }
      browserTakeControlActive = false;

      const controller = new AbortController();
      activeStreams.set(request.requestId, controller);

      const handleSenderDestroyed = () => {
        controller.abort();
      };
      event.sender.once('destroyed', handleSenderDestroyed);

      const activeUser = authService?.getActiveUser();

      try {
        return await orchestrateChatStream({
          request,
          storage,
          mcpManager,
          devServerManager,
          usageTracker,
          userId: activeUser?.id || 'local-user',
          signal: controller.signal,
          isBrowserControlTakenOver: () => browserTakeControlActive,
          emit: (payload) => {
            if (!event.sender.isDestroyed()) {
              event.sender.send(`engine:stream-event-${request.requestId}`, payload);
            }
          },
          awaitApproval: (approvalReq) =>
            new Promise<ApprovalResolutionPayload>((resolve) => {
              const onAbort = () => {
                if (pendingApprovals.has(approvalReq.approvalId)) {
                  pendingApprovals.delete(approvalReq.approvalId);
                  resolve({ approved: false, choice: 'once' });
                }
              };
              controller.signal.addEventListener('abort', onAbort, { once: true });
              pendingApprovals.set(approvalReq.approvalId, (resolution) => {
                controller.signal.removeEventListener('abort', onAbort);
                pendingApprovals.delete(approvalReq.approvalId);
                resolve(resolution);
              });
            }),
        });
      } finally {
        event.sender.removeListener('destroyed', handleSenderDestroyed);
        activeStreams.delete(request.requestId);
      }
    }
  );

  ipcMain.handle(
    'engine:resolve-approval',
    (
      _event,
      approvalId: string,
      payload: boolean | ApprovalResolutionPayload
    ) => {
      const resolver = pendingApprovals.get(approvalId);
      if (resolver) {
        const normalized: ApprovalResolutionPayload =
          typeof payload === 'boolean'
            ? { approved: payload, choice: 'once' }
            : payload;
        resolver(normalized);
        return true;
      }
      return false;
    }
  );

  ipcMain.on('engine:steer-stream', (_event, requestId: string, instruction: string) => {
    const controller = activeStreams.get(requestId);
    if (controller && instruction) {
      // Aborts current slow stream chunk cleanly; renderer immediately resumes with steerDirective
      controller.abort();
      activeStreams.delete(requestId);
    }
  });

  ipcMain.on('engine:cancel-stream', (_event, requestId: string) => {
    if (typeof requestId !== 'string') return;
    const controller = activeStreams.get(requestId);
    if (controller) {
      controller.abort();
      activeStreams.delete(requestId);
    }
  });

  // --- SQLite Storage & Settings ---
  ipcMain.handle('storage:get-conversations', (_event, query?: string) => {
    return storage?.listConversations(typeof query === 'string' ? query : '') ?? [];
  });

  ipcMain.handle(
    'storage:save-conversation',
    (_event, conversation: StoredConversation) => {
      if (!conversation || typeof conversation.id !== 'string') return;
      storage?.saveConversation(conversation);
    }
  );

  ipcMain.handle(
    'storage:rename-conversation',
    (_event, id: string, title: string) => {
      if (typeof id !== 'string' || typeof title !== 'string') return;
      storage?.renameConversation(id, title);
    }
  );

  ipcMain.handle(
    'storage:toggle-pin-conversation',
    (_event, id: string, pinned: boolean) => {
      if (typeof id !== 'string') return;
      storage?.togglePinConversation(id, Boolean(pinned));
    }
  );

  ipcMain.handle('storage:delete-conversation', (_event, id: string) => {
    if (typeof id !== 'string') return;
    storage?.deleteConversation(id);
  });

  ipcMain.handle('storage:get-memories', () => {
    return storage?.listMemories('active') ?? [];
  });

  ipcMain.handle('storage:get-settings', () => {
    return storage?.getSettings() ?? null;
  });

  ipcMain.handle(
    'storage:save-settings',
    (_event, patch: Partial<StoredSettings>) => {
      if (!storage || !patch) return { settings: null, hotkeyApplied: true };
      const prev = storage.getSettings();
      let hotkeyApplied = true;
      if (
        typeof patch.globalHotkey === 'string' &&
        patch.globalHotkey.trim() &&
        patch.globalHotkey.trim() !== prev.globalHotkey
      ) {
        hotkeyApplied = registerDynamicGlobalHotkey(patch.globalHotkey.trim());
        if (!hotkeyApplied) {
          patch.globalHotkey = prev.globalHotkey;
        }
      }
      if (
        typeof patch.appshotHotkey === 'string' &&
        patch.appshotHotkey.trim() &&
        patch.appshotHotkey.trim() !== prev.appshotHotkey
      ) {
        const appApplied = registerDynamicAppshotHotkey(patch.appshotHotkey.trim());
        if (!appApplied) {
          patch.appshotHotkey = prev.appshotHotkey;
        }
      }
      const next = storage.saveSettings(patch);
      return { settings: next, hotkeyApplied };
    }
  );

  // --- Projects Management ---
  ipcMain.handle('projects:list', () => {
    return storage?.listProjects() ?? [];
  });

  ipcMain.handle('projects:pick-folder', async () => {
    const pickerOpts: Electron.OpenDialogOptions = {
      title: 'Select Project Workspace Folder',
      properties: ['openDirectory'],
    };
    const res = mainWindow
      ? await dialog.showOpenDialog(mainWindow, pickerOpts)
      : await dialog.showOpenDialog(pickerOpts);
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle(
    'projects:save',
    (
      _event,
      input: {
        id?: string;
        name: string;
        description: string;
        workspaceRoot: string | null;
        instructions: string;
      }
    ) => {
      if (!storage || !input?.name?.trim()) {
        throw new Error('Project name is required.');
      }
      const now = Date.now();
      const existing = input.id ? storage.getProjectById(input.id) : null;
      const cleanRoot = input.workspaceRoot?.trim()
        ? path.resolve(input.workspaceRoot.trim())
        : null;

      let filesIndexed = existing?.filesIndexed ?? 0;
      let detectedStack = existing?.detectedStack ?? [];

      if (cleanRoot && fs.existsSync(cleanRoot) && fs.statSync(cleanRoot).isDirectory()) {
        const summary = indexWorkspaceDirectory(storage, cleanRoot);
        indexCodebaseSemantics(storage, cleanRoot);
        filesIndexed = summary.filesIndexed;
        detectedStack = summary.detectedStack;
      }

      const project: StoredProject = {
        id: existing?.id ?? `proj-${crypto.randomUUID().slice(0, 8)}`,
        name: input.name.trim(),
        description: input.description?.trim() || '',
        workspaceRoot: cleanRoot,
        instructions: input.instructions?.trim() || '',
        filesIndexed,
        detectedStack,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      return storage.saveProject(project);
    }
  );

  ipcMain.handle('projects:reindex', (_event, projectId: string) => {
    if (!storage || typeof projectId !== 'string') return null;
    const project = storage.getProjectById(projectId);
    if (!project || !project.workspaceRoot) return project;
    if (!fs.existsSync(project.workspaceRoot)) return project;

    const summary = indexWorkspaceDirectory(storage, project.workspaceRoot);
    return storage.saveProject({
      ...project,
      filesIndexed: summary.filesIndexed,
      detectedStack: summary.detectedStack,
      updatedAt: Date.now(),
    });
  });

  ipcMain.handle('projects:delete', (_event, projectId: string) => {
    if (!storage || typeof projectId !== 'string') return;
    storage.deleteProject(projectId);
  });

  // --- MCP Engine & Plugins ---
  ipcMain.handle('mcp:list-servers', () => {
    return mcpManager?.listServerStates() ?? [];
  });

  ipcMain.handle('mcp:connect', async (_event, req: McpConnectRequest) => {
    if (!mcpManager || !req?.serverId) return null;
    return mcpManager.connectServer(req);
  });

  ipcMain.handle('mcp:disconnect', async (_event, serverId: string) => {
    if (!mcpManager || typeof serverId !== 'string') return [];
    await mcpManager.disconnectServer(serverId, true);
    return mcpManager.listServerStates();
  });

  ipcMain.handle('mcp:add-custom', async (_event, req: McpAddCustomRequest) => {
    if (!mcpManager || !req?.name?.trim()) {
      throw new Error('Custom MCP server name is required.');
    }
    return mcpManager.addCustomServer(req);
  });

  ipcMain.handle('mcp:remove-custom', async (_event, serverId: string) => {
    if (!mcpManager || typeof serverId !== 'string') return [];
    await mcpManager.removeCustomServer(serverId);
    return mcpManager.listServerStates();
  });

  ipcMain.handle('mcp:test-connection', async (_event, serverId: string) => {
    if (!mcpManager || typeof serverId !== 'string') {
      return { ok: false, statusText: 'Unavailable', latencyMs: 0 };
    }
    return mcpManager.testConnection(serverId);
  });

  ipcMain.handle(
    'mcp:toggle-tool',
    (_event, serverId: string, toolName: string, enabled: boolean) => {
      if (!storage || typeof serverId !== 'string' || typeof toolName !== 'string') {
        return mcpManager?.listServerStates() ?? [];
      }
      const cur = storage.getSettings();
      const map = { ...(cur.disabledTools ?? {}) };
      const prevSet = new Set(map[serverId] ?? []);
      if (enabled) prevSet.delete(toolName);
      else prevSet.add(toolName);
      map[serverId] = Array.from(prevSet);
      storage.saveSettings({ disabledTools: map });
      return mcpManager?.listServerStates() ?? [];
    }
  );

  ipcMain.handle('mcp:list-skills', () => {
    return mcpManager?.listSkills() ?? [];
  });

  ipcMain.handle(
    'mcp:toggle-skill',
    (_event, skillId: string, enabled: boolean) => {
      return mcpManager?.toggleSkill(skillId, Boolean(enabled)) ?? [];
    }
  );

  // --- Workspace Overview & Slash Tools ---
  ipcMain.handle('workspace:overview', () => {
    if (!storage) return null;
    const files = storage.searchWorkspaceFiles('', 250);
    if (files.length === 0) return null;
    return {
      workspaceRoot: files[0].workspaceRoot,
      filesIndexed: files.length,
    };
  });

  ipcMain.handle('workspace:search-files', (_event, query?: string, limit = 15) => {
    if (!storage) return [];
    return storage.searchWorkspaceFiles(typeof query === 'string' ? query : '', limit);
  });

  ipcMain.handle(
    'workspace:list-tree',
    (_event, folderPath: string, depth = 2) => {
      if (!folderPath) return [];
      return readWorkspaceTree(folderPath, depth);
    }
  );

  ipcMain.handle('workspace:read-rules', (_event, folderPath: string) => {
    if (!folderPath) return '';
    return readKimaRulesFile(folderPath);
  });

  // --- KIMA Pulse, Notebook & Recorded Skills ---
  ipcMain.handle('pulse:get-alerts', async () => {
    return collectKimaPulseAlerts({ storage, mcpManager, authService });
  });

  ipcMain.handle(
    'notebook:generate-brief',
    async (
      _event,
      attachments: Array<{
        id: string;
        name: string;
        extension?: string;
        category?: string;
        sourceType?: string;
        textContent?: string;
        extractedSummary?: string;
      }>
    ) => {
      return generateNotebookSourceBrief(attachments || []);
    }
  );

  ipcMain.handle(
    'notebook:save-note',
    (
      _event,
      input: {
        projectId?: string | null;
        conversationId?: string | null;
        title: string;
        content: string;
      }
    ) => {
      if (!storage) throw new Error('Storage unavailable');
      return storage.saveProjectNote(input);
    }
  );

  ipcMain.handle('notebook:list-notes', (_event, projectId?: string | null) => {
    return storage?.listProjectNotes(projectId) ?? [];
  });

  ipcMain.handle('skills:list-recorded', () => {
    return storage?.listRecordedSkills() ?? [];
  });

  ipcMain.handle(
    'skills:save-recorded',
    (
      _event,
      input: { name: string; description: string; steps: string[] }
    ) => {
      if (!storage) throw new Error('Storage unavailable');
      return storage.saveRecordedSkill(input);
    }
  );

  ipcMain.handle('skills:delete-recorded', (_event, id: string) => {
    storage?.deleteRecordedSkill(id);
  });

  ipcMain.handle('styles:get-profiles', () => {
    return (
      storage?.getStyleProfiles() ?? {
        aboutMe: '',
        brandVoice: '',
        workingPreferences: '',
      }
    );
  });

  ipcMain.handle(
    'styles:save-profiles',
    (
      _event,
      patch: Partial<{ aboutMe: string; brandVoice: string; workingPreferences: string }>
    ) => {
      if (!storage) {
        return { aboutMe: '', brandVoice: '', workingPreferences: '' };
      }
      return storage.saveStyleProfiles(patch);
    }
  );

  // --- Code Mode Git & Terminal Services ---
  ipcMain.handle('code:probe-3d-pipeline', async (_event, folderPath?: string | null) => {
    const [blender, signals] = await Promise.all([
      probeBlenderInstallation(),
      Promise.resolve(detectGameWorkspaceSignals(folderPath)),
    ]);
    return { blender, signals };
  });

  ipcMain.handle(
    'code:render-blender-scene',
    async (_event, req: { blendFilePath: string; outputPath: string; frame?: number }) => {
      return renderBlenderSceneHeadless(req);
    },
  );

  ipcMain.handle('code:git-status', async (_event, folderPath: string) => {
    return inspectGitWorkspaceStatus(folderPath || process.cwd());
  });

  ipcMain.handle(
    'code:git-diff',
    async (_event, req: { folderPath: string; targetFile?: string }) => {
      return getGitWorkingDiffPayload(req?.folderPath || process.cwd(), req?.targetFile);
    }
  );

  ipcMain.handle(
    'code:git-commit',
    async (_event, req: { folderPath: string; message: string }) => {
      return createGitCommit({
        folderPath: req?.folderPath || process.cwd(),
        message: req?.message || '',
      });
    }
  );

  ipcMain.handle(
    'code:stage-file',
    async (_event, req: { folderPath: string; filePath: string }) => {
      return stageGitFile(req?.folderPath || process.cwd(), req?.filePath || '');
    }
  );

  ipcMain.handle(
    'code:revert-file',
    async (_event, req: { folderPath: string; filePath: string }) => {
      return revertGitFile(req?.folderPath || process.cwd(), req?.filePath || '');
    }
  );

  ipcMain.handle('code:list-worktrees', async (_event, folderPath: string) => {
    return listGitWorktrees(folderPath || process.cwd());
  });

  ipcMain.handle(
    'code:create-worktree',
    async (_event, req: { folderPath: string; branchName: string }) => {
      const root = req?.folderPath || process.cwd();
      const res = await createGitWorktree(root, req?.branchName || '');
      if (res.ok && res.worktreePath && res.branch) {
        storage?.saveWorktreeRecord({
          repoRoot: path.resolve(root),
          branchName: res.branch,
          worktreePath: res.worktreePath,
        });
      }
      return res;
    }
  );

  ipcMain.handle('code:open-in-ide', async (_event, folderPath: string) => {
    return openFolderInLocalIde(folderPath || process.cwd());
  });

  ipcMain.handle(
    'code:start-dev-server',
    async (_event, req: { command: string; cwd: string }) => {
      if (!devServerManager) return { ok: false, error: 'Unavailable' };
      return devServerManager.startServer({
        command: req?.command || 'npm run dev',
        cwd: req?.cwd || process.cwd(),
      });
    }
  );

  ipcMain.handle('code:stop-dev-server', (_event, serverId: string) => {
    return devServerManager?.stopServer(serverId) ?? false;
  });

  ipcMain.handle('code:list-dev-servers', () => {
    return devServerManager?.listServers() ?? [];
  });

  ipcMain.handle('code:probe-url', async (_event, targetUrl: string) => {
    try {
      const parsed = new URL(String(targetUrl || '').trim());
      if (
        parsed.protocol !== 'http:' ||
        (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost')
      ) {
        return { ok: false, status: 0 };
      }
      const res = await fetch(parsed.toString(), {
        method: 'GET',
        signal: AbortSignal.timeout(1500),
      });
      return { ok: res.ok || res.status < 500, status: res.status };
    } catch {
      return { ok: false, status: 0 };
    }
  });

  ipcMain.handle('code:browser-take-control', (_event, active: boolean) => {
    browserTakeControlActive = Boolean(active);
    return browserTakeControlActive;
  });

  ipcMain.handle('code:resolve-tool-env', () => {
    const info = discoverWindowsToolPaths();
    return {
      nodeDir: info.nodeDir,
      npmDir: info.npmDir,
      pnpmDir: info.pnpmDir,
      gitDir: info.gitDir,
    };
  });

  ipcMain.handle(
    'code:read-workspace-file',
    (_event, req: { folderPath: string; filePath: string }) => {
      const root = path.resolve(req?.folderPath || process.cwd());
      const rawTarget = String(req?.filePath || '').trim();
      if (!rawTarget || rawTarget.includes('\0')) {
        return { ok: false, filePath: rawTarget, content: '', extension: '', error: 'Invalid file path' };
      }
      let absTarget = path.isAbsolute(rawTarget)
        ? path.resolve(rawTarget)
        : path.resolve(root, rawTarget);
      if (
        (!fs.existsSync(absTarget) || fs.statSync(absTarget).isDirectory()) &&
        !path.isAbsolute(rawTarget) &&
        !rawTarget.includes('/') &&
        !rawTarget.includes('\\')
      ) {
        for (const sub of ['src', 'src/components', 'src/styles', 'app', 'public']) {
          const cand = path.resolve(root, sub, rawTarget);
          if (fs.existsSync(cand) && !fs.statSync(cand).isDirectory()) {
            absTarget = cand;
            break;
          }
        }
      }
      const rel = path.relative(root, absTarget);
      const base = path.basename(absTarget).toLowerCase();
      if (
        rel.startsWith('..') ||
        path.isAbsolute(rel) ||
        base === '.env' ||
        base.startsWith('.env.') ||
        base === 'kima_local.db'
      ) {
        return { ok: false, filePath: rawTarget, content: '', extension: '', error: 'Access denied' };
      }
      if (!fs.existsSync(absTarget) || fs.statSync(absTarget).isDirectory()) {
        return { ok: false, filePath: rawTarget, content: '', extension: '', error: 'File not found' };
      }
      const content = sanitizePrivacyOutput(fs.readFileSync(absTarget, 'utf-8').slice(0, 180000));
      return {
        ok: true,
        filePath: rel.replace(/\\/g, '/'),
        content,
        extension: path.extname(absTarget).toLowerCase(),
      };
    }
  );

  ipcMain.handle(
    'code:create-checkpoint',
    (_event, req: { folderPath: string; label?: string }) => {
      if (!storage) throw new Error('Storage unavailable');
      return createWorkspaceCheckpoint(
        storage,
        req?.folderPath || process.cwd(),
        req?.label
      );
    }
  );

  ipcMain.handle('code:list-checkpoints', (_event, folderPath: string) => {
    return storage?.listWorkspaceCheckpoints(folderPath || process.cwd()) ?? [];
  });

  ipcMain.handle('code:rewind-checkpoint', (_event, checkpointId: string) => {
    if (!storage) return { ok: false, filesRestored: 0, message: 'Unavailable' };
    return rewindWorkspaceCheckpoint(storage, checkpointId);
  });

  ipcMain.handle('code:preview-rewind', (_event, checkpointId: string) => {
    return previewCheckpointRewindDiff(storage, checkpointId);
  });

  ipcMain.handle(
    'code:apply-rewind',
    (_event, req: { checkpointId: string; removeAddedFiles?: boolean }) => {
      return applyTimeTravelRewind({
        storage,
        checkpointId: req?.checkpointId || '',
        removeAddedFiles: req?.removeAddedFiles ?? true,
      });
    }
  );

  ipcMain.handle(
    'code:create-worktree-arena',
    async (_event, req: { repoRoot: string; taskSlug?: string }) => {
      return createWorktreeArena({
        repoRoot: req?.repoRoot || '',
        taskSlug: req?.taskSlug,
      });
    }
  );

  ipcMain.handle(
    'code:merge-arena-winner',
    async (
      _event,
      req: {
        repoRoot: string;
        winnerBranch: string;
        winnerPath: string;
        loserBranch?: string;
        loserPath?: string;
      }
    ) => {
      return mergeWorktreeArenaWinner(req);
    }
  );

  ipcMain.handle(
    'hooks:list',
    (_event, folderPath?: string | null) => {
      return listEffectiveHooks(storage, folderPath ?? null);
    }
  );

  ipcMain.handle(
    'hooks:save',
    (_event, rule: Omit<AgentHookRule, 'updatedAt'>) => {
      if (!storage) throw new Error('Storage unavailable');
      return storage.saveAgentHook(rule);
    }
  );

  ipcMain.handle('hooks:delete', (_event, id: string) => {
    storage?.deleteAgentHook(id);
  });

  ipcMain.handle('hooks:audit-logs', (_event, limit = 40) => {
    return storage?.listHookAuditLogs(Number(limit) || 40) ?? [];
  });

  ipcMain.handle('codebase:index', (_event, folderPath: string) => {
    if (!storage || !folderPath) return { indexedCount: 0, folderStructure: [] };
    return indexCodebaseSemantics(storage, folderPath);
  });

  ipcMain.handle(
    'codebase:get-map',
    (_event, req: { folderPath: string; query?: string }) => {
      return buildCodebaseMapDigest(storage, req?.folderPath || null, req?.query);
    }
  );

  ipcMain.handle('goals:list', () => {
    return storage?.listGoals(20) ?? [];
  });

  ipcMain.handle('goals:get-by-conversation', (_event, conversationId: string) => {
    return storage?.getGoalByConversation(conversationId) ?? null;
  });

  ipcMain.handle(
    'skills:save-from-message',
    (
      _event,
      req: {
        name?: string;
        userPrompt: string;
        assistantReply: string;
        workedSteps?: import('./engine/types').WorkedStepItem[];
      }
    ) => {
      return saveWorkflowAsSkill({
        storage,
        name: req?.name,
        userPrompt: req?.userPrompt || '',
        assistantReply: req?.assistantReply || '',
        workedSteps: req?.workedSteps,
      });
    }
  );

  ipcMain.handle('code:security-audit', (_event, folderPath: string) => {
    return runCodeSecurityAudit(folderPath || process.cwd());
  });

  ipcMain.handle(
    'code:terminal-run',
    (_event, req: { sessionId: string; command: string; cwd?: string }) => {
      if (!terminalManager) {
        return { started: false, error: 'Terminal service unavailable.' };
      }
      return terminalManager.runCommand({
        sessionId: req?.sessionId || 'default',
        command: req?.command || '',
        cwd: req?.cwd,
      });
    }
  );

  ipcMain.handle('code:terminal-stop', (_event, sessionId: string) => {
    return terminalManager?.stopSession(sessionId || 'default') ?? false;
  });

  ipcMain.handle(
    'tools:run',
    async (_event, tool: ToolName, options?: ToolRunOptions) => {
      if (!ALLOWED_TOOLS.has(tool)) {
        return { ok: false, tool, message: 'Unsupported tool command.' };
      }
      const res = await dispatchSlashTool({
        tool,
        mainWindow,
        storage,
        options,
      });
      if (res.openOverlay) {
        overlayManager?.show();
      }
      return res;
    }
  );

  // --- Floating Overlay & Windows Control ---
  ipcMain.on('overlay:toggle', () => {
    overlayManager?.toggle();
  });

  ipcMain.on('overlay:show', () => {
    overlayManager?.show();
  });

  ipcMain.on('overlay:hide', () => {
    overlayManager?.hide();
  });

  ipcMain.on(
    'overlay:set-ignore-mouse',
    (_event, ignore: boolean, forward = true) => {
      overlayManager?.setIgnoreMouseEvents(Boolean(ignore), Boolean(forward));
    }
  );

  ipcMain.handle('control:run-goal', async (_event, req: ControlGoalRequest) => {
    if (!controlAgent) return { reply: 'Control service unavailable.', aborted: false };
    const settings = storage?.getSettings();
    return controlAgent.runGoal({
      request: req,
      modelId: settings?.selectedModelId ?? 'kima-pro',
    });
  });

  ipcMain.on('control:abort', () => {
    controlAgent?.abort('manual');
  });

  ipcMain.handle('control:speak', async (_event, text: string) => {
    if (typeof text !== 'string') return;
    await controlService?.speak(text);
  });

  ipcMain.handle('control:stop-speak', async () => {
    await controlService?.stopSpeak();
  });

  ipcMain.handle('control:snapshot', async (_event, includeImage = false) => {
    return controlService?.takeSnapshot(Boolean(includeImage)) ?? null;
  });

  // --- Smart File, Video, Screen Capture & Media Inspector ---
  ipcMain.handle(
    'files:inspect-buffer',
    async (
      _event,
      req: {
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
      }
    ) => {
      if (!req?.name || typeof req.base64Data !== 'string') {
        throw new Error('Invalid attachment buffer request');
      }
      const buffer = Buffer.from(req.base64Data, 'base64');
      return inspectAndExtractAttachment({
        storage,
        name: req.name,
        mimeType: req.mimeType || '',
        buffer,
        totalSize: req.size || buffer.length,
        filePath: req.filePath,
        conversationId: req.conversationId ?? null,
        thumbnailDataUrl: req.thumbnailDataUrl,
        durationSec: req.durationSec,
        width: req.width,
        height: req.height,
        keyframes: req.keyframes,
      });
    }
  );

  ipcMain.handle(
    'files:inspect-path',
    async (
      _event,
      req: {
        filePath: string;
        conversationId?: string | null;
        thumbnailDataUrl?: string;
        durationSec?: number;
        width?: number;
        height?: number;
        keyframes?: Array<{ timeLabel: string; base64Jpeg: string }>;
      }
    ) => {
      if (!req?.filePath) throw new Error('File path is required');
      return inspectFileFromPath({
        storage,
        filePath: req.filePath,
        conversationId: req.conversationId ?? null,
        thumbnailDataUrl: req.thumbnailDataUrl,
        durationSec: req.durationSec,
        width: req.width,
        height: req.height,
        keyframes: req.keyframes,
      });
    }
  );

  ipcMain.handle(
    'files:list-capture-sources',
    async () => {
      const sources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 320, height: 180 },
      });
      return sources
        .filter((s) => !s.thumbnail.isEmpty())
        .slice(0, 10)
        .map((s) => ({
          id: s.id,
          name: s.name,
          kind: s.id.startsWith('screen:') ? 'screen' : 'window',
          thumbnailDataUrl: s.thumbnail.toDataURL(),
        }));
    }
  );

  ipcMain.handle(
    'files:capture-screen',
    async (
      _event,
      req?: { sourceId?: string; conversationId?: string | null }
    ) => {
      const sources = await desktopCapturer.getSources({
        types: req?.sourceId ? ['screen', 'window'] : ['screen'],
        thumbnailSize: { width: 1920, height: 1080 },
      });
      const chosen =
        (req?.sourceId
          ? sources.find((s) => s.id === req.sourceId)
          : undefined) ?? sources[0];
      if (!chosen || chosen.thumbnail.isEmpty()) {
        throw new Error('No display source available for screen capture.');
      }
      const pngBuffer = chosen.thumbnail.toPNG();
      const size = chosen.thumbnail.getSize();
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(11, 19);
      return inspectAndExtractAttachment({
        storage,
        name: `Screen Capture ${timestamp}.png`,
        mimeType: 'image/png',
        buffer: pngBuffer,
        width: size.width,
        height: size.height,
        conversationId: req?.conversationId ?? null,
      });
    }
  );

  ipcMain.handle(
    'files:capture-appshot',
    async (_event, req?: { conversationId?: string | null }) => {
      return captureActiveAppshotAttachment(req?.conversationId ?? null);
    }
  );

  ipcMain.handle(
    'files:inspect-youtube',
    async (
      _event,
      req: { url: string; conversationId?: string | null }
    ) => {
      return inspectYoutubeUrl({
        storage,
        url: req?.url || '',
        conversationId: req?.conversationId ?? null,
      });
    }
  );

  // --- KIMA Studio (Artifacts, Versioning, Comments, AI Edits, Diffs) ---
  ipcMain.handle('studio:list-artifacts', (_event, query?: string) => {
    return storage?.listStudioArtifacts(typeof query === 'string' ? query : '') ?? [];
  });

  ipcMain.handle('studio:get-artifact', (_event, id: string) => {
    return storage && typeof id === 'string' ? storage.getStudioArtifact(id) : null;
  });

  ipcMain.handle(
    'studio:save-artifact',
    (
      _event,
      input: {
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
      }
    ) => {
      if (!storage) throw new Error('Storage unavailable');
      return storage.saveStudioArtifactVersion(input);
    }
  );

  ipcMain.handle(
    'studio:revert-version',
    (_event, artifactId: string, versionNumber: number) => {
      if (!storage) return null;
      return storage.revertStudioArtifactVersion(artifactId, Number(versionNumber));
    }
  );

  ipcMain.handle('studio:delete-artifact', (_event, artifactId: string) => {
    if (storage && typeof artifactId === 'string') {
      storage.deleteStudioArtifact(artifactId);
    }
  });

  ipcMain.handle(
    'studio:add-comment',
    (
      _event,
      input: {
        artifactId: string;
        versionNumber: number;
        targetText: string;
        author: 'KIMA' | 'User';
        body: string;
        suggestedReplacement?: string;
      }
    ) => {
      if (!storage) throw new Error('Storage unavailable');
      return storage.addArtifactComment(input);
    }
  );

  ipcMain.handle(
    'studio:update-comment-status',
    (
      _event,
      commentId: string,
      status: 'pending' | 'applied' | 'dismissed'
    ) => {
      storage?.updateArtifactCommentStatus(commentId, status);
    }
  );

  ipcMain.handle(
    'studio:add-pin-comment',
    (
      _event,
      input: {
        artifactId: string;
        elementLabel: string;
        elementSelector: string;
        anchorX: number;
        anchorY: number;
        commentText: string;
      }
    ) => {
      if (!storage) throw new Error('Storage unavailable');
      return storage.addPinComment(input);
    }
  );

  ipcMain.handle('studio:list-pin-comments', (_event, artifactId: string) => {
    return storage?.listPinComments(artifactId) ?? [];
  });

  ipcMain.handle('studio:resolve-pin-comment', (_event, id: string) => {
    storage?.resolvePinComment(id);
  });

  ipcMain.handle(
    'studio:ai-transform',
    async (_event, req: StudioTransformRequest) => {
      const modelId = storage?.getSettings().selectedModelId || 'kima-pro';
      return runStudioAiTransform({ storage, modelId, req });
    }
  );

  ipcMain.handle(
    'studio:apply-diff',
    (
      _event,
      req: { filePath: string; modifiedContent: string; projectId?: string | null }
    ) => {
      const projectRoots =
        req.projectId && storage
          ? [storage.getProjectById(req.projectId)?.workspaceRoot].filter(
              (v): v is string => Boolean(v)
            )
          : [];
      return applyDiffToFileAtomic({
        userDataDir: app.getPath('userData'),
        filePath: req.filePath,
        modifiedContent: req.modifiedContent,
        allowedRoots: projectRoots.length > 0 ? projectRoots : undefined,
      });
    }
  );

  ipcMain.handle(
    'studio:undo-diff',
    (_event, req: { filePath: string; backupId: string }) => {
      return undoDiffFromBackup({
        userDataDir: app.getPath('userData'),
        filePath: req.filePath,
        backupId: req.backupId,
      });
    }
  );

  ipcMain.handle(
    'studio:save-html-export',
    async (_event, req: { defaultFileName: string; content: string }) => {
      const res = await dialog.showSaveDialog(mainWindow ?? undefined!, {
        defaultPath: req.defaultFileName || 'kima-export.html',
        filters: [
          { name: 'HTML Files', extensions: ['html'] },
          { name: 'Markdown Files', extensions: ['md'] },
        ],
      });
      if (res.canceled || !res.filePath) {
        return { ok: false };
      }
      fs.writeFileSync(res.filePath, req.content, 'utf-8');
      return { ok: true, filePath: res.filePath };
    }
  );

  ipcMain.handle(
    'studio:export-sheet',
    async (
      _event,
      req: { folderPath?: string | null; workbook: SheetWorkbookInput }
    ) => {
      return exportSheetWorkbookToOutput({
        folderPath: req?.folderPath,
        workbook: req?.workbook,
      });
    }
  );

  ipcMain.handle('studio:pop-out-window', (_event, artifactId: string) => {
    if (typeof artifactId !== 'string' || !artifactId.trim() || artifactId.length > 120) {
      return false;
    }
    const existing = popoutWindows.get(artifactId);
    if (existing && !existing.isDestroyed()) {
      existing.show();
      existing.focus();
      return true;
    }

    const iconPath = resolveAppIconPath();
    const popWin = new BrowserWindow({
      width: 780,
      height: 620,
      minWidth: 420,
      minHeight: 340,
      title: 'KIMA Studio',
      icon: iconPath,
      frame: false,
      backgroundColor: '#191918',
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: true,
        disableBlinkFeatures: 'Auxclick',
      },
    });
    popoutWindows.set(artifactId, popWin);
    popWin.on('closed', () => {
      popoutWindows.delete(artifactId);
    });
    popWin.webContents.setWindowOpenHandler(({ url }) => {
      openSafeExternalUrl(url);
      return { action: 'deny' };
    });
    popWin.webContents.on('will-navigate', (event, targetUrl) => {
      const allowedDev = isDev && targetUrl.startsWith(DEV_SERVER_ORIGIN);
      const allowedFile = targetUrl.startsWith('file://');
      if (!allowedDev && !allowedFile) {
        event.preventDefault();
      }
    });

    const hash = `#popout=${encodeURIComponent(artifactId)}`;
    if (isDev) {
      void popWin.loadURL(`${DEV_SERVER_ORIGIN}/${hash}`);
    } else {
      void popWin.loadFile(path.join(__dirname, '../dist/index.html'), {
        hash: `popout=${encodeURIComponent(artifactId)}`,
      });
    }
    return true;
  });

  ipcMain.handle('studio:dock-back-window', (_event, artifactId: string) => {
    const win = popoutWindows.get(artifactId);
    if (win && !win.isDestroyed()) {
      win.close();
    }
    popoutWindows.delete(artifactId);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('studio:dock-back', artifactId);
      mainWindow.focus();
    }
    return true;
  });

  // --- Background Task Scheduler (Automations) ---
  ipcMain.handle('scheduler:list-tasks', () => {
    return taskScheduler?.listTasks() ?? [];
  });

  ipcMain.handle(
    'scheduler:create-task',
    (
      _event,
      input: {
        name: string;
        prompt: string;
        frequency: ScheduleFrequency;
        timeOfDay: string;
        dayOfWeek?: number;
        notifyOnComplete: boolean;
      }
    ) => {
      if (!taskScheduler) throw new Error('Scheduler unavailable');
      return taskScheduler.createTask(input);
    }
  );

  ipcMain.handle(
    'scheduler:toggle-task',
    (_event, taskId: string, enabled: boolean) => {
      return taskScheduler?.toggleTask(taskId, Boolean(enabled)) ?? null;
    }
  );

  ipcMain.handle('scheduler:delete-task', (_event, taskId: string) => {
    taskScheduler?.deleteTask(taskId);
  });

  ipcMain.handle('scheduler:run-now', async (_event, taskId: string) => {
    if (!taskScheduler) throw new Error('Scheduler unavailable');
    return taskScheduler.runTaskNow(taskId);
  });

  ipcMain.handle('scheduler:list-runs', (_event, taskId: string) => {
    return taskScheduler?.listRuns(taskId) ?? [];
  });
}

app.setName('KIMA');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.kima.desktop');
}

const gotSingleLock = isIsolatedTestMode ? true : app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  if (!isIsolatedTestMode) {
    app.on('second-instance', () => {
      showMainWindow();
    });
  }
}

app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    openSafeExternalUrl(url);
    return { action: 'deny' };
  });

  contents.on('will-navigate', (event, targetUrl) => {
    if (contents.getType() === 'webview') {
      if (!isLocalDevWebviewUrl(targetUrl)) {
        event.preventDefault();
        if (openSafeExternalUrl(targetUrl)) {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('browser:external-redirected', targetUrl);
          }
        }
      }
      return;
    }
    const allowedDev = isDev && targetUrl.startsWith(DEV_SERVER_ORIGIN);
    const allowedFile = targetUrl.startsWith('file://');
    if (!allowedDev && !allowedFile) {
      event.preventDefault();
    }
  });

  contents.on('will-attach-webview', (event, webPreferences, params) => {
    // Strip Node access and enforce strict localhost-only isolation inside built-in Browser <webview>
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    const src = String(params.src || '');
    if (src && !isLocalDevWebviewUrl(src)) {
      event.preventDefault();
      openSafeExternalUrl(src);
    }
  });
});

void app.whenReady().then(() => {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const isAppOrigin =
      details.url.startsWith('file://') ||
      (isDev && details.url.startsWith(DEV_SERVER_ORIGIN));
    if (!isAppOrigin) {
      callback({ responseHeaders: details.responseHeaders });
      return;
    }
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:* https://generativelanguage.googleapis.com https://api.anthropic.com https://api.openai.com https://openrouter.ai https://www.googleapis.com https://oauth2.googleapis.com; object-src 'none'; base-uri 'self';",
        ],
      },
    });
  });
  session.defaultSession.setPermissionCheckHandler(
    (_webContents, permission) => {
      return permission === 'media';
    }
  );

  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      callback(permission === 'media');
    }
  );

  storage = new LocalSqliteStorage(app.getPath('userData'));
  authService = new GoogleAuthService(storage);
  mcpManager = new McpManager(storage, authService);
  usageTracker = new UsageTracker(storage);
  controlService = new WindowsControlService();
  terminalManager = new KimaTerminalManager(
    (evt) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('code:terminal-data', evt);
      }
    },
    (evt) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('code:terminal-exit', evt);
      }
    }
  );
  devServerManager = new DevServerManager((evt) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('code:terminal-data', {
        sessionId: evt.serverId,
        text: evt.text,
        stream: evt.stream,
      });
    }
  });
  overlayManager = new OverlayWindowManager(
    path.join(__dirname, 'preload.js'),
    isDev
  );

  controlAgent = new ComputerControlAgent(controlService, (status) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('control:status', status);
    }
    overlayManager?.sendToOverlay('control:status', status);
  });

  registerIpcHandlers();
  createMainWindow();
  overlayManager.create();

  let pulseMonitor: KimaPulseMonitor | null = null;
  if (!isIsolatedTestMode) {
    pulseMonitor = new KimaPulseMonitor({
      storage,
      isIsolatedTestMode,
      onAlerts: (alerts) => {
        trayManager?.updatePulseSummary(alerts.length);
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('pulse:alerts', alerts);
        }
      },
    });
    pulseMonitor.start();

    trayManager = new TrayManager(resolveAppIconPath(), {
      onShowMain: () => showMainWindow(),
      onToggleOverlay: () => {
        overlayManager?.toggle();
      },
      onAbortControl: () => {
        controlAgent?.abort('manual');
      },
      onRunPulseCheck: () => {
        void pulseMonitor?.runOnce();
      },
      onQuit: () => {
        isQuitting = true;
        pulseMonitor?.stop();
        app.quit();
      },
    });
    trayManager.init();

    const initialHotkey = storage.getSettings().globalHotkey || 'Alt+Space';
    registerDynamicGlobalHotkey(initialHotkey);
    const initialAppshotHotkey =
      storage.getSettings().appshotHotkey || 'Ctrl+Shift+Space';
    registerDynamicAppshotHotkey(initialAppshotHotkey);
  }

  taskScheduler = new KimaTaskScheduler(
    storage,
    authService,
    mcpManager,
    usageTracker,
    (task, run) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('scheduler:task-completed', { task, run });
      }
    },
    () => {
      showMainWindow();
    }
  );
  taskScheduler.start();

  void mcpManager.initializeSavedServers();

  app.on('activate', () => {
    showMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  taskScheduler?.stop();
  authService?.dispose();
  for (const resolver of pendingApprovals.values()) {
    resolver({ approved: false, choice: 'once' });
  }
  pendingApprovals.clear();
  for (const controller of activeStreams.values()) {
    controller.abort();
  }
  activeStreams.clear();
  mcpManager?.shutdownAllSync();
  devServerManager?.stopAll();
  terminalManager?.disposeAll();
  controlService?.dispose();
  trayManager?.dispose();
  storage?.close();
  storage = null;
});

app.on('window-all-closed', () => {
  if (isQuitting && process.platform !== 'darwin') {
    app.quit();
  }
});
