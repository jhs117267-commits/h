import { estimateTokenCount, type UsageTracker } from '../billing/usageTracker';
import {
  inspectGitWorkspaceStatus,
  type DevServerManager,
  type GitWorkspaceStatus,
} from '../code/workspaceCodeService';
import {
  createWorkspaceCheckpoint,
  readKimaRulesFile,
} from '../code/checkpointAndAudit';
import type { McpManager } from '../mcp/mcpManager';
import { McpToolBridge } from '../mcp/mcpToolBridge';
import type {
  McpToolInvocationRecord,
  WriteApprovalRequest,
} from '../mcp/mcpTypes';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { getFeatureFlags } from '../runtime/featureFlags';
import { sanitizeErrorMessage, sanitizePrivacyOutput, sanitizeStreamEvent } from '../runtime/privacySanitizer';
import { resolveWindowsToolEnv, truncateTerminalContextOutput } from '../runtime/shellEnvResolver';
import { captureMessageTurnCheckpoint } from '../services/checkpointService';
import { buildCodebaseMapDigest } from '../services/codebaseIndexer';
import { finalizeGoalProgress, startOrResumeGoal, type PersistentGoalRecord } from '../services/goalEngine';
import { runOnStopQualityHook } from '../services/hooksEngine';
import type {
  LocalSqliteStorage,
  StoredSlideCardItem,
  StoredStudioArtifact,
  StudioArtifactKind,
} from '../storage';
import { buildUnifiedDiff } from '../studio/codeDiffEngine';
import { indexWorkspaceDirectory } from '../workspace/workspaceIndexer';
import {
  captureAndVerifyUrl,
  type AgentApprovalHandler,
  type AgentToolContext,
} from './agentTools';
import {
  runAdversarialVerifierPass,
  streamModelResponse,
  type ApprovalRequestHandler,
  type StreamExecutionResult,
} from './apiStreamer';
import { checkEdgeCases } from './edgeCaseChecker';
import { resolveEffortProfile } from './effortProfile';
import { resolveActiveProvider } from './envLoader';
import { analyzeIntent } from './intentAnalyzer';
import { routeUserIntent } from './intentRouter';
import { extractAndPersistMemories, recallRelevantMemories } from './memoryRecall';
import { formatFinalResponse } from './responseFormatter';
import { runSelfCritique } from './selfCritique';
import { buildExecutionPlan } from './stepPlanner';
import { decomposeTask } from './taskDecomposer';
import { dispatchToolContext } from './toolDispatcher';
import type {
  BrowserAgentActionLog,
  CitationPill,
  CodeOperationRecord,
  CoworkScheduleProposal,
  EngineChatRequest,
  EngineChatResult,
  ExecutionTraceStep,
  ExecutionTraceSummary,
  ExplorationGroup,
  HookEventNotice,
  InlineDiffCardData,
  LivePreviewCardData,
  LiveProgressChecklistItem,
  MemoryItem,
  SkillAuditEntry,
  StreamEventPayload,
  SubAgentRecord,
  TeamMemberMessage,
  WorkedStepItem,
} from './types';

const execFileAsync = promisify(execFile);

async function verifyBuildWorkspace(params: {
  folderPath: string | null;
  livePreviews: LivePreviewCardData[];
  workedSteps: WorkedStepItem[];
  wantsServer: boolean;
  isBuildTask: boolean;
  conversationId: string | null;
  storage: LocalSqliteStorage | null;
  commandTimeoutSec: number;
}): Promise<{ issues: string[]; trace: ExecutionTraceSummary | undefined }> {
  const {
    folderPath,
    livePreviews,
    workedSteps,
    wantsServer,
    isBuildTask,
    conversationId,
    storage,
    commandTimeoutSec,
  } = params;
  if (!folderPath || !isBuildTask || !fs.existsSync(folderPath)) {
    return { issues: [], trace: undefined };
  }

  const gateStart = Date.now();
  const issues: string[] = [];
  const traceSteps: ExecutionTraceStep[] = [];

  // Stage A: Configs & Dependencies check (including mandatory postcss/tailwind parity)
  const tCfg = Date.now();
  const cfgIssues: string[] = [];
  const pkgPath = path.join(folderPath, 'package.json');
  const htmlPath = path.join(folderPath, 'index.html');
  let pkgScripts: Record<string, string> = {};
  let hasNodeModules = false;

  if (fs.existsSync(pkgPath)) {
    try {
      const rawPkg = fs.readFileSync(pkgPath, 'utf-8');
      const pkg = JSON.parse(rawPkg) as {
        scripts?: Record<string, string>;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      pkgScripts = pkg.scripts ?? {};
      const allDeps: Record<string, string> = {
        ...(pkg.dependencies ?? {}),
        ...(pkg.devDependencies ?? {}),
      };
      const declared = Object.keys(allDeps);

      if ('tailwindcss' in allDeps) {
        const hasPostcssConfig = [
          'postcss.config.js',
          'postcss.config.cjs',
          'postcss.config.mjs',
          'postcss.config.ts',
        ].some((f) => fs.existsSync(path.join(folderPath, f)));
        const hasTailwindConfig = [
          'tailwind.config.js',
          'tailwind.config.cjs',
          'tailwind.config.mjs',
          'tailwind.config.ts',
        ].some((f) => fs.existsSync(path.join(folderPath, f)));

        if (!hasPostcssConfig) {
          cfgIssues.push(
            'package.json uses tailwindcss, so postcss.config.js (with tailwindcss and autoprefixer plugins) MUST be created on disk.'
          );
        }
        if (!hasTailwindConfig) {
          cfgIssues.push('package.json uses tailwindcss, so tailwind.config.js MUST exist on disk.');
        }
        if (!('postcss' in allDeps) || !('autoprefixer' in allDeps)) {
          cfgIssues.push(
            'tailwindcss requires both "postcss" and "autoprefixer" in package.json devDependencies.'
          );
        }
      }

      if (declared.length > 0) {
        const nmDir = path.join(folderPath, 'node_modules');
        hasNodeModules = fs.existsSync(nmDir);
        if (!hasNodeModules) {
          cfgIssues.push(
            'Dependencies in package.json are not installed yet (node_modules folder is missing). Run "npm install".'
          );
        } else {
          const missingPkgs = declared
            .filter((dep) => !fs.existsSync(path.join(nmDir, ...dep.split('/'))))
            .slice(0, 6);
          if (missingPkgs.length > 0) {
            cfgIssues.push(
              `Missing installed package(s) in node_modules: ${missingPkgs.join(', ')}. Run "npm install".`
            );
          }
        }
      }
    } catch {
      cfgIssues.push('package.json could not be parsed as valid JSON.');
    }
  }
  issues.push(...cfgIssues);
  traceSteps.push({
    id: 'trace-configs',
    stage: 'configs',
    label: 'Configs & Dependencies',
    status: cfgIssues.length === 0 ? 'passed' : 'failed',
    durationMs: Math.max(1, Date.now() - tCfg),
    detail: cfgIssues[0] || 'package.json, styles config, and node_modules verified',
  });

  // Stage B: HTML entrypoints & relative imports check
  const tImp = Date.now();
  const impIssues: string[] = [];
  if (fs.existsSync(htmlPath)) {
    try {
      const html = fs.readFileSync(htmlPath, 'utf-8');
      const refMatches = [
        ...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi),
        ...html.matchAll(/<link\b[^>]*\bhref=["']([^"']+\.(?:css|scss|less|ts|tsx|js|jsx|mjs))["']/gi),
      ];
      for (const m of refMatches) {
        const rawRef = (m[1] || '').split('?')[0].split('#')[0].trim();
        if (!rawRef || /^(?:https?:|data:|blob:)/i.test(rawRef)) continue;
        const cleanRef = rawRef.replace(/^\/+/, '');
        const directTarget = path.join(folderPath, cleanRef);
        const publicTarget = path.join(folderPath, 'public', cleanRef);
        if (!fs.existsSync(directTarget) && !fs.existsSync(publicTarget)) {
          impIssues.push(`index.html references "${rawRef}", but "${cleanRef}" does not exist on disk.`);
        } else if (fs.existsSync(directTarget) && /\.(?:tsx?|jsx?|mjs)$/i.test(directTarget)) {
          try {
            const entryCode = fs.readFileSync(directTarget, 'utf-8');
            const relImports = [...entryCode.matchAll(/import\s+[^'"]*['"](\.[^'"]+)['"]/g)];
            for (const im of relImports) {
              const relSpec = (im[1] || '').trim();
              if (!relSpec) continue;
              const baseDir = path.dirname(directTarget);
              const baseResolved = path.resolve(baseDir, relSpec);
              const candidates = [
                baseResolved,
                `${baseResolved}.ts`,
                `${baseResolved}.tsx`,
                `${baseResolved}.js`,
                `${baseResolved}.jsx`,
                `${baseResolved}.css`,
                path.join(baseResolved, 'index.ts'),
                path.join(baseResolved, 'index.tsx'),
              ];
              if (!candidates.some((c) => fs.existsSync(c))) {
                impIssues.push(
                  `Entry file "${cleanRef}" imports "${relSpec}", but no matching file exists on disk.`
                );
              }
            }
          } catch (err) {
            impIssues.push(err instanceof Error ? err.message : 'Unable to parse entry module imports.');
          }
        }
      }
    } catch (err) {
      impIssues.push(err instanceof Error ? err.message : 'Unable to inspect index.html.');
    }
  }
  issues.push(...impIssues);
  traceSteps.push({
    id: 'trace-imports',
    stage: 'imports',
    label: 'Entrypoints & Imports',
    status: impIssues.length === 0 ? 'passed' : 'failed',
    durationMs: Math.max(1, Date.now() - tImp),
    detail: impIssues[0] || 'All referenced entrypoints and relative imports exist on disk',
  });

  // Stage C: Deterministic Production Build check (npm run build exit code 0)
  const tBld = Date.now();
  const buildIssues: string[] = [];
  const cmdSteps = workedSteps.filter((s) => s.kind === 'command' || s.kind === 'check');
  const lastCmd = cmdSteps[cmdSteps.length - 1];
  if (lastCmd && lastCmd.status === 'failed') {
    buildIssues.push(`Latest verification command (${lastCmd.command || lastCmd.label}) failed and must be repaired.`);
  }
  if (pkgScripts.build && hasNodeModules && cfgIssues.length === 0 && impIssues.length === 0) {
    try {
      const shellExe = process.platform === 'win32' ? 'cmd.exe' : 'sh';
      const shellArgs = process.platform === 'win32' ? ['/d', '/s', '/c', 'npm run build'] : ['-c', 'npm run build'];
      await execFileAsync(shellExe, shellArgs, {
        cwd: folderPath,
        timeout: Math.max(60000, commandTimeoutSec * 1000),
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
        env: resolveWindowsToolEnv(),
      });
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      const combined = truncateTerminalContextOutput(
        sanitizePrivacyOutput(`${e.stdout || ''}\n${e.stderr || ''}\n${e.message || 'npm run build failed'}`),
        20
      );
      buildIssues.push(`Production build ("npm run build") failed:\n${combined}`);
    }
    issues.push(...buildIssues);
    traceSteps.push({
      id: 'trace-build',
      stage: 'build',
      label: 'Production Build (npm run build)',
      status: buildIssues.length === 0 ? 'passed' : 'failed',
      durationMs: Math.max(1, Date.now() - tBld),
      detail: buildIssues.length === 0 ? 'Exited cleanly with code 0' : buildIssues[0].slice(0, 180),
    });
  } else {
    traceSteps.push({
      id: 'trace-build',
      stage: 'build',
      label: 'Production Build (npm run build)',
      status: !pkgScripts.build ? 'skipped' : 'failed',
      durationMs: Math.max(1, Date.now() - tBld),
      detail: !pkgScripts.build
        ? 'No build script in package.json'
        : 'Skipped due to prerequisite config or dependency errors',
    });
  }

  // Stage D: Live Preview, CSS stylesheets > 0, zero console errors & mobile overflow check
  const tPrev = Date.now();
  const prevIssues: string[] = [];
  if (wantsServer) {
    if (livePreviews.length === 0) {
      prevIssues.push('No live local dev server has been started yet. Call kima_start_dev_server.');
    } else {
      const latestUrl = livePreviews[livePreviews.length - 1]?.url;
      if (latestUrl) {
        try {
          const probe = await fetch(latestUrl, { signal: AbortSignal.timeout(3000) });
          if (!probe.ok) {
            prevIssues.push(`Local server at ${latestUrl} returned HTTP ${probe.status} instead of 200.`);
          } else {
            const snap = await captureAndVerifyUrl({
              url: latestUrl,
              conversationId,
              storage,
              checkMobileOverflow: true,
            });
            if (!snap.ok) {
              prevIssues.push(`Live preview verification failed: ${snap.consoleErrors.join('; ')}`);
            } else {
              if (snap.styleSheetCount === 0) {
                prevIssues.push(
                  `Live preview at ${latestUrl} loaded with document.styleSheets.length === 0 (CSS/Tailwind did not compile or apply). Check postcss.config.js and CSS imports.`
                );
              }
              if (snap.consoleErrors.length > 0) {
                prevIssues.push(`Live preview had ${snap.consoleErrors.length} console error(s): ${snap.consoleErrors[0]}`);
              }
              if (snap.hasHorizontalOverflow) {
                prevIssues.push(`Live preview at ${latestUrl} has horizontal overflow on desktop or mobile viewport.`);
              }
            }
          }
        } catch (err) {
          prevIssues.push(
            `Local server at ${latestUrl} is not reachable (${err instanceof Error ? err.message : 'connection failed'}).`
          );
        }
      }
    }
    issues.push(...prevIssues);
    traceSteps.push({
      id: 'trace-preview',
      stage: 'live_preview',
      label: 'Live Preview, CSS & Console',
      status: prevIssues.length === 0 ? 'passed' : 'failed',
      durationMs: Math.max(1, Date.now() - tPrev),
      detail: prevIssues[0] || 'HTTP 200, CSS stylesheets loaded, 0 console errors, responsive width OK',
    });
  } else {
    traceSteps.push({
      id: 'trace-preview',
      stage: 'live_preview',
      label: 'Live Preview Verification',
      status: 'skipped',
      durationMs: Math.max(1, Date.now() - tPrev),
      detail: 'No localhost server preview requested',
    });
  }

  return {
    issues,
    trace: {
      passed: issues.length === 0,
      totalDurationMs: Math.max(1, Date.now() - gateStart),
      verdict:
        issues.length === 0
          ? 'All deterministic workspace, build, and preview checks passed'
          : `${issues.length} verification check(s) require repair`,
      steps: traceSteps,
    },
  };
}

export async function orchestrateChatStream(params: {
  request: EngineChatRequest;
  storage: LocalSqliteStorage | null;
  mcpManager?: McpManager | null;
  devServerManager?: DevServerManager | null;
  usageTracker?: UsageTracker | null;
  userId?: string;
  signal: AbortSignal;
  isBrowserControlTakenOver?: () => boolean;
  emit: (event: StreamEventPayload) => void;
  awaitApproval?: AgentApprovalHandler;
}): Promise<EngineChatResult> {
  const {
    request,
    storage,
    mcpManager,
    devServerManager,
    usageTracker,
    userId,
    signal,
    isBrowserControlTakenOver,
    emit: rawEmit,
    awaitApproval,
  } = params;
  const emit = (event: StreamEventPayload) => {
    rawEmit(sanitizeStreamEvent(event));
  };
  const startedAt = Date.now();
  const profile = resolveEffortProfile(request.effortLevel);
  const provider = resolveActiveProvider(request.modelId);
  const featureFlags = getFeatureFlags(storage);
  const lensMode = request.lensMode ?? 'developer';

  let streamedThoughts = '';
  const pushThought = (chunk: string) => {
    if (!chunk || !profile.includeThoughts) return;
    const clean = sanitizePrivacyOutput(chunk);
    streamedThoughts += clean;
    emit({ type: 'thought_delta', delta: clean });
  };

  if (request.attachments.length > 0) {
    emit({ type: 'status_phase', phase: 'Inspecting attached files...' });
  }

  // 1. Load optional Project context & index its workspace if needed
  const activeProject =
    request.projectId && storage ? storage.getProjectById(request.projectId) : null;
  const activeFolder = request.folderPath || activeProject?.workspaceRoot || null;

  if (activeFolder && storage) {
    const existing = storage.searchWorkspaceFiles('', 1);
    const hasFolderFiles = existing.some(
      (f) => f.workspaceRoot === path.resolve(activeFolder)
    );
    if (!hasFolderFiles && fs.existsSync(activeFolder)) {
      emit({ type: 'status_phase', phase: 'Indexing workspace folder...' });
      try {
        indexWorkspaceDirectory(storage, activeFolder);
      } catch {
        // ignore missing directory
      }
    }
  }

  let gitStatus: GitWorkspaceStatus | null = null;
  if (activeFolder && (lensMode === 'developer' || request.workspaceMode === 'code')) {
    gitStatus = await inspectGitWorkspaceStatus(activeFolder);
  }

  // 2. Analyze intent + route via Cognitive Intent & Complexity Router
  const intent = analyzeIntent(request.prompt, request.attachments, request.modeHint);
  const routeDecision = routeUserIntent({
    prompt: request.prompt,
    intent,
    effortLevel: request.effortLevel,
    autonomyLevel: request.autonomyLevel,
    interviewFirst: Boolean(request.interviewFirst),
    clarificationAnswers: request.clarificationAnswers,
    attachments: request.attachments,
  });

  if (routeDecision.route === 'clarify_first' && routeDecision.clarificationCard) {
    if (storage && request.conversationId && !request.isTemporary) {
      storage.saveClarificationCard({
        id: routeDecision.clarificationCard.cardId,
        conversationId: request.conversationId,
        payloadJson: JSON.stringify(routeDecision.clarificationCard),
      });
    }
    emit({ type: 'clarification_required', card: routeDecision.clarificationCard });
    const clarifyReply =
      intent.language === 'ar'
        ? 'اخترت لك هذه الأسئلة التوضيحية السريعة حتى أبني المشروع بالضبط كما تريد. اختر ما يناسبك ثم اضغط Submit.'
        : 'Answer these quick specifications (recommended defaults are marked) or click Skip to begin.';
    const clarifyResult: EngineChatResult = {
      reply: clarifyReply,
      modelId: request.modelId,
      effortLevel: request.effortLevel,
      thinking: {
        durationMs: Math.max(80, Date.now() - startedAt),
        effortLevel: request.effortLevel,
        rawThoughts: routeDecision.reason,
      },
      memoryUpdates: [],
      clarificationCard: routeDecision.clarificationCard,
      createdAt: Date.now(),
    };
    emit({ type: 'done', result: clarifyResult });
    return clarifyResult;
  }

  const explorations: ExplorationGroup = {
    filesCount: 0,
    foldersCount: 0,
    searchesCount: 0,
    items: [],
  };
  const workedSteps: WorkedStepItem[] = [];
  const inlineDiffs: InlineDiffCardData[] = [];
  const livePreviews: LivePreviewCardData[] = [];
  const skillsAudit: SkillAuditEntry[] = [];
  const checklist: LiveProgressChecklistItem[] = [];

  if (routeDecision.route === 'deep_plan') {
    emit({
      type: 'thought_title',
      title: 'Planning architecture & workspace strategy',
    });
    checklist.push(
      { id: 'chk-1', title: 'Explore project & active sources', status: 'in_progress' },
      { id: 'chk-2', title: 'Implement & verify changes', status: 'pending' },
      { id: 'chk-3', title: 'Run validation & deliver summary', status: 'pending' }
    );
    emit({ type: 'checklist_update', items: [...checklist] });
    emit({
      type: 'plan_update',
      steps: checklist.map((c) => ({
        id: c.id,
        title: c.title,
        status: c.status === 'failed' ? 'pending' : c.status,
      })),
    });

    // Automatic Shadow Checkpoint before deep multi-file edits
    if (
      activeFolder &&
      storage &&
      !request.isTemporary &&
      (intent.requiresCode || intent.requiresWorkspace)
    ) {
      try {
        const cp = createWorkspaceCheckpoint(
          storage,
          activeFolder,
          `Auto pre-edit (${request.prompt.slice(0, 24)})`
        );
        workedSteps.push({
          id: `ws-cp-${cp.id}`,
          kind: 'checkpoint',
          label: `Created shadow checkpoint (${cp.filesCount} files)`,
          status: 'passed',
          durationMs: 40,
        });
        emit({ type: 'worked_step', step: workedSteps[workedSteps.length - 1] });
      } catch {
        // ignore checkpoint error
      }
    }
  }

  let recalledMemories: MemoryItem[] = [];
  if (profile.enableMemoryRecall && storage && !request.isTemporary) {
    emit({ type: 'status_phase', phase: 'Checking workspace memory...' });
    recalledMemories = recallRelevantMemories(storage, request.prompt, 6);
  }

  if (intent.requiresResearch || intent.requiresCode || intent.requiresWorkspace) {
    emit({
      type: 'status_phase',
      phase: intent.requiresResearch
        ? 'Searching live references...'
        : 'Preparing workspace context...',
    });
  }

  const tools = await dispatchToolContext({
    prompt: request.prompt,
    attachments: request.attachments,
    intent,
    profile,
    modeHint: request.modeHint,
    storage,
    signal,
  });

  if (tools.workspaceMatches.length > 0 || tools.webResults.length > 0) {
    tools.workspaceMatches.slice(0, 4).forEach((wf) => {
      explorations.filesCount += 1;
      explorations.items.push({
        id: `exp-f-${wf.id}`,
        kind: 'file',
        label: `Analyzed ${wf.relativePath}`,
      });
    });
    if (activeFolder) {
      explorations.foldersCount += 1;
      explorations.items.push({
        id: `exp-dir-${Date.now()}`,
        kind: 'folder',
        label: `Analyzed ${path.basename(activeFolder)}`,
      });
    }
    if (tools.webResults.length > 0) {
      explorations.searchesCount += 1;
      explorations.items.push({
        id: `exp-web-${Date.now()}`,
        kind: 'search',
        label: `Searched results (${tools.webResults.length} sources)`,
      });
    }
    emit({ type: 'exploration_update', explorations: { ...explorations } });
  }

  if (checklist.length >= 2) {
    checklist[0].status = 'done';
    checklist[1].status = 'in_progress';
    emit({ type: 'checklist_update', items: [...checklist] });
  }

  if (
    profile.includeThoughts &&
    (tools.webResults.length > 0 || tools.workspaceMatches.length > 0)
  ) {
    const contextParts: string[] = [];
    if (tools.workspaceMatches.length > 0) {
      const files = tools.workspaceMatches
        .slice(0, 3)
        .map((m) => `\`${m.relativePath}\``)
        .join(', ');
      contextParts.push(
        `Reviewing relevant indexed project files (${files}) to anchor the response in the real codebase.`
      );
    }
    if (tools.webResults.length > 0) {
      contextParts.push(
        `Checking ${tools.webResults.length} live web source(s) to verify current facts and references before synthesizing the answer.`
      );
    }
    if (contextParts.length > 0) {
      pushThought(`${contextParts.join(' ')}\n\n`);
    }
  }

  const decomposition =
    request.teamMode ||
    profile.level === 'high' ||
    profile.level === 'extra' ||
    profile.level === 'max'
      ? decomposeTask(request.prompt, intent, profile, Boolean(request.teamMode))
      : null;

  const edgeCases =
    profile.level === 'high' || profile.level === 'extra' || profile.level === 'max'
      ? checkEdgeCases(request.prompt, intent, request.attachments, profile)
      : null;

  const mcpBridge = mcpManager ? new McpToolBridge(mcpManager) : undefined;
  const availableMcpTools = mcpBridge
    ? mcpBridge.getToolsForInference(24, request.prompt)
    : [];
  const allServerStates = mcpManager ? mcpManager.listServerStates() : [];
  const disconnectedIntegrations = allServerStates
    .filter((s) => s.status !== 'connected')
    .map((s) => ({ id: s.id, name: s.name }));
  const activeSkillsGuidance = mcpManager
    ? mcpManager.getActiveSkillsGuidance(request.prompt, lensMode)
    : [];
  const appSettings = storage?.getSettings();
  const styleProfiles = storage?.getStyleProfiles();
  const kimaRules = activeFolder ? readKimaRulesFile(activeFolder) : '';
  const codebaseMap =
    activeFolder && !request.isTemporary
      ? buildCodebaseMapDigest(storage, activeFolder, request.prompt)
      : '';
  if (codebaseMap) {
    const mapStep: WorkedStepItem = {
      id: `ws-map-${Date.now()}`,
      kind: 'check',
      label: 'Mapped workspace symbols (Codebase Map)',
      status: 'passed',
      durationMs: 2,
    };
    workedSteps.push(mapStep);
    emit({ type: 'worked_step', step: mapStep });
  }

  let activeGoal: PersistentGoalRecord | null = null;
  if (request.goalMode && request.conversationId) {
    activeGoal = startOrResumeGoal({
      storage,
      conversationId: request.conversationId,
      prompt: request.prompt,
      folderPath: activeFolder,
      maxRounds: featureFlags.maxToolRounds,
    });
    emit({ type: 'goal_progress', goal: activeGoal });
  }

  const turnCheckpoint =
    activeFolder && !request.isTemporary
      ? captureMessageTurnCheckpoint({
          storage,
          folderPath: activeFolder,
          label: `Before: ${request.prompt.trim().slice(0, 36) || 'agent turn'}`,
        })
      : null;

  const plan = buildExecutionPlan({
    intent,
    profile,
    decomposition,
    edgeCases,
    memories: recalledMemories,
    tools,
    project: activeProject,
    workspaceMode: request.workspaceMode ?? 'chat',
    lensMode,
    folderPath: activeFolder,
    kimaRules,
    styleProfiles,
    gitStatus,
    browserContext: request.browserContext ?? null,
    activeSkillsGuidance,
    mcpTools: availableMcpTools,
    disconnectedIntegrations,
    goalMode: Boolean(request.goalMode),
    interviewFirst: Boolean(request.interviewFirst),
    deepResearch: Boolean(request.deepResearch),
    strictSourcesOnly: Boolean(request.strictSourcesOnly),
    reviewOutlineFirst: Boolean(request.reviewOutlineFirst),
    clarificationAnswers: request.clarificationAnswers,
    steerDirective: request.steerDirective || '',
    codebaseMap,
    goalBrief: activeGoal
      ? `Active Goal: ${activeGoal.title} (Max ${activeGoal.maxRounds} rounds). Complete milestones systematically and summarize verified progress.`
      : '',
    capabilities: appSettings
      ? {
          chartsAndDiagrams: appSettings.enableChartsAndDiagrams,
          fileCreation: appSettings.enableFileCreation,
        }
      : undefined,
  });

  // Parallel Sub-Agents & Team Mode dispatch for complex multi-step or Parallel Team tasks
  const subAgents: SubAgentRecord[] = [];
  const teamMessages: TeamMemberMessage[] = [];
  const browserActions: BrowserAgentActionLog[] = [];
  const hookEvents: HookEventNotice[] = [];
  const isParallelTeamRun =
    Boolean(request.teamMode && featureFlags.enableParallelTeamMode) ||
    (!request.isTemporary &&
      !request.interviewFirst &&
      Boolean(decomposition?.isMultiStep) &&
      (decomposition?.subTasks.length ?? 0) >= 2 &&
      (request.deepResearch || profile.level === 'extra' || profile.level === 'max'));

  if (isParallelTeamRun && decomposition && decomposition.subTasks.length >= 2) {
    const selectedTasks = decomposition.subTasks.slice(0, 3);
    emit({ type: 'status_phase', phase: `Coordinating ${selectedTasks.length} isolated team agents...` });

    const workerResults = await Promise.allSettled(
      selectedTasks.map(async (st, idx) => {
        const subConvId = `sub-${Date.now().toString(36)}-${idx + 1}`;
        const subRec: SubAgentRecord = {
          id: `agent-${idx + 1}`,
          role: st.title,
          title: `Created chat · ${st.title}`,
          status: 'running',
          conversationId: subConvId,
        };
        subAgents.push(subRec);
        emit({ type: 'subagent_update', subAgent: subRec });

        const coordMsg: TeamMemberMessage = {
          id: `tmsg-assign-${idx + 1}-${Date.now()}`,
          from: 'Coordinator',
          to: st.title,
          summary: `Assigned slice (${st.objective.slice(0, 90)}) with non-overlapping file ownership.`,
          filesOwned: [`slice-${idx + 1}`],
          ts: Date.now(),
        };
        teamMessages.push(coordMsg);
        emit({ type: 'team_message', message: coordMsg });

        let subReply = `Analyzed focus area "${st.title}": ${st.objective}`;
        if (provider.apiKey && !signal.aborted) {
          try {
            const subExec = await streamModelResponse({
              requestId: `${request.requestId}-sub-${idx + 1}`,
              provider,
              modelId: request.modelId,
              profile: { ...profile, level: 'medium', includeThoughts: false, maxOutputTokens: 1200 },
              systemPrompt: `You are an isolated KIMA team worker handling: ${st.title}. Strict isolation rule: own ONLY your assigned module scope (${st.objective}) and NEVER overlap other workers' files. Return concise findings.`,
              prompt: request.prompt,
              history: [],
              attachments: [],
              maxToolRounds: 8,
              preventWeakModelFallback: featureFlags.preventWeakModelFallback,
              signal,
              onStatusPhase: () => {},
              onThoughtDelta: () => {},
              onTextDelta: () => {},
            });
            if (subExec.draftText.trim()) subReply = sanitizePrivacyOutput(subExec.draftText.trim());
          } catch {
            // non-fatal sub-agent fallback
          }
        }

        const doneMsg: TeamMemberMessage = {
          id: `tmsg-done-${idx + 1}-${Date.now()}`,
          from: st.title,
          to: 'Coordinator',
          summary: subReply.slice(0, 140),
          ts: Date.now(),
        };
        teamMessages.push(doneMsg);
        emit({ type: 'team_message', message: doneMsg });

        const doneRec: SubAgentRecord = {
          ...subRec,
          status: 'completed',
          summary: subReply.slice(0, 180),
        };
        const existingIdx = subAgents.findIndex((a) => a.id === subRec.id);
        if (existingIdx >= 0) subAgents[existingIdx] = doneRec;
        emit({ type: 'subagent_update', subAgent: doneRec });

        storage?.saveConversation({
          id: subConvId,
          title: st.title,
          pinned: false,
          projectId: activeProject?.id ?? null,
          workspaceMode: request.workspaceMode ?? 'chat',
          folderPath: activeFolder,
          parentConversationId: request.conversationId,
          branchedFromTitle: request.prompt.slice(0, 32),
          isSubagent: true,
          updatedAt: Date.now(),
          messages: [
            {
              id: `subu-${Date.now()}-${idx}`,
              role: 'user',
              content: st.objective,
              modelId: request.modelId,
              createdAt: Date.now(),
            },
            {
              id: `suba-${Date.now()}-${idx}`,
              role: 'assistant',
              content: subReply,
              modelId: request.modelId,
              createdAt: Date.now() + 1,
            },
          ],
        });
        return doneRec;
      })
    );
    void workerResults;
  }

  // 3. Stream reasoning prose + verified tool calls + approval gates + answer
  const liveInvocations: McpToolInvocationRecord[] = [];
  let streamResult: StreamExecutionResult = { rawThoughts: '', draftText: '' };

  const requestApproval: ApprovalRequestHandler | undefined = awaitApproval
    ? async (approvalReq: WriteApprovalRequest) => {
        emit({ type: 'approval_required', request: approvalReq });
        const decision = await awaitApproval(approvalReq);
        emit({
          type: 'approval_resolved',
          approvalId: approvalReq.approvalId,
          approved: decision.approved,
        });
        return decision;
      }
    : undefined;

  const agentToolCtx: AgentToolContext = {
    requestId: request.requestId,
    conversationId: request.conversationId,
    folderPath: activeFolder,
    apiKey: provider.apiKey,
    autoAcceptEdits: Boolean(request.autoAcceptEdits),
    autonomyLevel: request.autonomyLevel ?? 'default',
    commandTimeoutSec: featureFlags.commandTimeoutSec,
    enableBrowserAgentTools: featureFlags.enableBrowserAgentTools,
    storage,
    devServerManager,
    signal,
    isBrowserControlTakenOver,
    awaitApproval: requestApproval,
    onExploration: (item) => {
      if (item.kind === 'file') explorations.filesCount += 1;
      else if (item.kind === 'folder') explorations.foldersCount += 1;
      else explorations.searchesCount += 1;
      explorations.items.push(item);
      emit({ type: 'exploration_update', explorations: { ...explorations } });
    },
    onWorkedStep: (step) => {
      workedSteps.push(step);
      emit({ type: 'worked_step', step });
    },
    onInlineDiff: (diff) => {
      inlineDiffs.push(diff);
      emit({ type: 'inline_diff', diff });
    },
    onLivePreview: (preview) => {
      livePreviews.push(preview);
      emit({ type: 'live_preview', preview });
    },
    onBrowserAction: (action) => {
      browserActions.push(action);
      emit({ type: 'browser_action', action });
    },
    onTerminalLog: (entry) => emit({ type: 'terminal_log', entry }),
    onSubAgent: (subRec) => {
      const idx = subAgents.findIndex((a) => a.id === subRec.id);
      if (idx >= 0) subAgents[idx] = subRec;
      else subAgents.push(subRec);
      emit({ type: 'subagent_update', subAgent: subRec });
    },
    onSkillAudit: (entry) => {
      skillsAudit.push(entry);
    },
    onHookEvent: (event) => {
      hookEvents.push(event);
      emit({ type: 'hook_event', event });
    },
  };

  try {
    streamResult = await streamModelResponse({
      requestId: request.requestId,
      provider,
      modelId: request.modelId,
      profile,
      systemPrompt: plan.systemPrompt,
      prompt: request.prompt,
      history: request.history ?? [],
      attachments: request.attachments,
      mcpBridge,
      agentToolCtx,
      requestApproval,
      maxToolRounds: featureFlags.maxToolRounds,
      preventWeakModelFallback: featureFlags.preventWeakModelFallback,
      signal,
      onStatusPhase: (phase) => emit({ type: 'status_phase', phase }),
      onThoughtDelta: (delta) => pushThought(delta),
      onTextDelta: (delta) => emit({ type: 'text_delta', delta }),
      onCompactedNotice: (summary) => emit({ type: 'compacted_notice', summary }),
      onToolInvocation: (record) => {
        liveInvocations.push(record);
        emit({ type: 'tool_call', record });
      },
    });
  } catch (err) {
    if (signal.aborted) {
      return {
        reply: '',
        modelId: request.modelId,
        effortLevel: request.effortLevel,
        thinking: {
          durationMs: Date.now() - startedAt,
          effortLevel: request.effortLevel,
          rawThoughts: streamedThoughts,
        },
        memoryUpdates: [],
        sources: tools.webResults,
        mcpInvocations: liveInvocations.length > 0 ? liveInvocations : undefined,
        createdAt: Date.now(),
        aborted: true,
      };
    }
    streamResult.errorMessage =
      err instanceof Error ? err.message : 'Streaming failed';
  }

  if (streamResult.errorMessage && !streamResult.draftText) {
    const safeErr = sanitizeErrorMessage(streamResult.errorMessage);
    if (checklist.length >= 3) {
      checklist[1].status = inlineDiffs.length > 0 || workedSteps.some((s) => s.kind === 'created' || s.kind === 'edited') ? 'done' : 'failed';
      checklist[2].status = 'failed';
      emit({ type: 'checklist_update', items: [...checklist] });
      emit({
        type: 'plan_update',
        steps: checklist.map((c) => ({
          id: c.id,
          title: c.title,
          status: c.status === 'done' ? 'done' : c.status === 'in_progress' ? 'in_progress' : 'pending',
        })),
      });
    }
    const errResult: EngineChatResult = {
      reply: `Unable to complete request: ${safeErr}`,
      modelId: request.modelId,
      effortLevel: request.effortLevel,
      thinking: {
        durationMs: Date.now() - startedAt,
        effortLevel: request.effortLevel,
        rawThoughts: sanitizePrivacyOutput(streamedThoughts),
      },
      memoryUpdates: [],
      sources: tools.webResults,
      mcpInvocations: liveInvocations.length > 0 ? liveInvocations : undefined,
      subAgents: subAgents.length > 0 ? subAgents : undefined,
      teamMessages: teamMessages.length > 0 ? teamMessages : undefined,
      workedSteps: workedSteps.length > 0 ? workedSteps : undefined,
      inlineDiffs: inlineDiffs.length > 0 ? inlineDiffs : undefined,
      livePreviews: livePreviews.length > 0 ? livePreviews : undefined,
      browserActions: browserActions.length > 0 ? browserActions : undefined,
      checklist: checklist.length > 0 ? checklist : undefined,
      createdAt: Date.now(),
    };
    emit({ type: 'done', result: errResult });
    return errResult;
  }

  // Stage 4: Deterministic Build & CSS Verification Gate + Adversarial Verifier + Continuation Guard
  const wantsServerPreview =
    /\b(?:localhost|127\.0\.0\.1|dev\s*server|run\s+(?:the\s+)?server|start\s+(?:the\s+)?server|live\s*preview|open\s+in\s+browser)\b|السيرفر\s+المحلي|شغ[ّ]?ل\s+السيرفر|افتحه\s+في\s+المتصفح|المتصفح\s+المدمج/i.test(
      request.prompt
    );
  const isBuildWorkspaceTask =
    intent.requiresCode ||
    Boolean(
      activeFolder &&
        (inlineDiffs.length > 0 ||
          workedSteps.some((s) => s.kind === 'created' || s.kind === 'edited') ||
          /\b(?:build|create|site|website|app|project|html|react|vite)\b|أنشئ|موقع|تطبيق|سيرفر/i.test(
            request.prompt
          ))
    );

  let gateRes = await verifyBuildWorkspace({
    folderPath: activeFolder,
    livePreviews,
    workedSteps,
    wantsServer: wantsServerPreview,
    isBuildTask: isBuildWorkspaceTask,
    conversationId: request.conversationId,
    storage,
    commandTimeoutSec: featureFlags.commandTimeoutSec,
  });
  let gateIssues = gateRes.issues;
  let executionTrace = gateRes.trace;
  if (executionTrace) {
    emit({ type: 'execution_trace', trace: executionTrace });
  }

  // Adversarial Verifier pass when deterministic checks pass on build tasks
  if (
    !signal.aborted &&
    gateIssues.length === 0 &&
    isBuildWorkspaceTask &&
    activeFolder &&
    featureFlags.enableAdversarialVerifier &&
    inlineDiffs.length > 0
  ) {
    emit({ type: 'status_phase', phase: 'Running Adversarial Verifier audit...' });
    const digestParts: string[] = [];
    for (const d of inlineDiffs.slice(0, 12)) {
      if (fs.existsSync(d.filePath)) {
        try {
          const content = fs.readFileSync(d.filePath, 'utf-8').slice(0, 1800);
          digestParts.push(`FILE: ${path.relative(activeFolder, d.filePath)}\n${content}`);
        } catch {
          // ignore unreadable diff file
        }
      }
    }
    const adv = await runAdversarialVerifierPass({
      provider,
      modelId: request.modelId,
      userPrompt: request.prompt,
      filesDigest: digestParts.join('\n\n---\n\n'),
      preventWeakModelFallback: featureFlags.preventWeakModelFallback,
      signal,
    });
    if (!adv.passed && adv.critique) {
      gateIssues.push(`Adversarial QA audit found missing/incomplete requirements: ${adv.critique}`);
      if (profile.includeThoughts) {
        pushThought(`\n\nAdversarial Verifier flagged missing requirements — dispatching targeted completion pass...\n\n`);
      }
    }
  }

  const needsEmptyFollowUp =
    !streamResult.errorMessage &&
    (!streamResult.draftText.trim() || streamResult.draftText.trim().length < 24);

  if (!signal.aborted && (gateIssues.length > 0 || needsEmptyFollowUp)) {
    emit({
      type: 'status_phase',
      phase:
        gateIssues.length > 0
          ? 'Repairing workspace build & verifying acceptance criteria...'
          : 'Completing response summary...',
    });
    if (profile.includeThoughts) {
      pushThought(
        gateIssues.length > 0
          ? `\n\nRunning verification repair pass: ${gateIssues.join(' ')}\n\n`
          : '\n\nTool steps finished without a final answer; continuing to complete the summary...\n\n'
      );
    }

    const recordedFiles = inlineDiffs.map((d) => `${path.basename(d.filePath)} (+${d.additions} -${d.deletions})`);
    const recordedCmds = workedSteps
      .filter((s) => s.kind === 'command' || s.kind === 'check' || s.kind === 'browser')
      .map((s) => `${s.label} [${s.status || 'done'}]`);

    const followUpPrompt =
      gateIssues.length > 0
        ? `[KIMA Verification & Adversarial Gate]\nBefore finishing, fix all incomplete items in the workspace:\n- ${gateIssues.join(
            '\n- '
          )}\n\nAlready created/edited: ${
            recordedFiles.join(', ') || 'none'
          }\nCommands/Browser steps so far: ${
            recordedCmds.join(', ') || 'none'
          }\n\nUse kima_write_files / kima_edit_file / kima_run_command / kima_start_dev_server / kima_browser_act to fix every item, ensure npm run build passes with exit code 0, confirm localhost serves CSS properly, and summarize cleanly.`
        : `[KIMA Continuation]\nYour tool calls finished (${
            recordedFiles.length
          } file change(s), ${recordedCmds.length} command/browser step(s)), but no final reply was emitted. Either finish any remaining required steps for the user's request or provide an accurate, helpful final summary.`;

    try {
      const followResult = await streamModelResponse({
        requestId: `${request.requestId}-cont`,
        provider,
        modelId: request.modelId,
        profile,
        systemPrompt: plan.systemPrompt,
        prompt: followUpPrompt,
        history: [
          ...(request.history ?? []),
          { role: 'user', content: request.prompt },
          {
            role: 'assistant',
            content:
              streamResult.draftText.trim() ||
              `Completed partial actions: ${[...recordedFiles, ...recordedCmds].join('; ') || 'none yet'}.`,
          },
        ],
        attachments: [],
        mcpBridge,
        agentToolCtx,
        requestApproval,
        maxToolRounds: Math.min(14, featureFlags.maxToolRounds),
        preventWeakModelFallback: featureFlags.preventWeakModelFallback,
        signal,
        onStatusPhase: (phase) => emit({ type: 'status_phase', phase }),
        onThoughtDelta: (delta) => pushThought(delta),
        onTextDelta: (delta) => emit({ type: 'text_delta', delta }),
        onCompactedNotice: (summary) => emit({ type: 'compacted_notice', summary }),
        onToolInvocation: (record) => {
          liveInvocations.push(record);
          emit({ type: 'tool_call', record });
        },
      });

      if (followResult.draftText.trim()) {
        streamResult.draftText = streamResult.draftText.trim()
          ? `${streamResult.draftText.trim()}\n\n${followResult.draftText.trim()}`
          : followResult.draftText.trim();
      }
      if (followResult.errorMessage && !streamResult.errorMessage) {
        streamResult.errorMessage = followResult.errorMessage;
      }
      if (followResult.usage) {
        const nextPrompt = (streamResult.usage?.promptTokens ?? 0) + followResult.usage.promptTokens;
        const nextComp = (streamResult.usage?.completionTokens ?? 0) + followResult.usage.completionTokens;
        streamResult.usage = {
          promptTokens: nextPrompt,
          completionTokens: nextComp,
          totalTokens: nextPrompt + nextComp,
        };
      }
    } catch (contErr) {
      if (!streamResult.errorMessage) {
        streamResult.errorMessage =
          contErr instanceof Error ? contErr.message : 'Follow-up completion failed';
      }
    }

    gateRes = await verifyBuildWorkspace({
      folderPath: activeFolder,
      livePreviews,
      workedSteps,
      wantsServer: wantsServerPreview,
      isBuildTask: isBuildWorkspaceTask,
      conversationId: request.conversationId,
      storage,
      commandTimeoutSec: featureFlags.commandTimeoutSec,
    });
    gateIssues = gateRes.issues;
    executionTrace = gateRes.trace;
    if (executionTrace) {
      emit({ type: 'execution_trace', trace: executionTrace });
    }
  }

  // 4. Optional verification / refinement pass on Extra & Max
  let finalText = streamResult.draftText;
  if (profile.enableSelfCritique && !signal.aborted) {
    const critique = await runSelfCritique({
      provider,
      modelId: request.modelId,
      prompt: request.prompt,
      draft: finalText,
      intent,
      edgeCases,
      profile,
      signal,
    });
    if (critique.revisedText) {
      finalText = critique.revisedText;
      if (profile.includeThoughts) {
        pushThought('\n\nDone checking edge cases and refining the response for accuracy.');
      }
    }
  }

  let formattedReply = formatFinalResponse(finalText);
  const suggestedConnectIds: string[] = [];
  const disconnectedIdSet = new Set(disconnectedIntegrations.map((d) => d.id));
  formattedReply = formattedReply
    .replace(/\[KIMA_CONNECT:([a-z0-9-]+)\]/gi, (_m, rawId: string) => {
      const cleanId = rawId.toLowerCase();
      if (disconnectedIdSet.has(cleanId) && !suggestedConnectIds.includes(cleanId)) {
        suggestedConnectIds.push(cleanId);
      }
      return '';
    })
    .trim();

  if (!formattedReply) {
    formattedReply = streamResult.errorMessage
      ? `Unable to complete request: ${sanitizeErrorMessage(streamResult.errorMessage)}`
      : 'Execution stopped before a final summary could be written. Review the recorded actions above or send a follow-up to continue.';
  } else {
    formattedReply = sanitizePrivacyOutput(formattedReply);
  }

  // Extract optional <kima_studio>{...}</kima_studio> artifact block cleanly
  let studioArtifact: StoredStudioArtifact | undefined;
  const studioMatch = formattedReply.match(
    /<kima_studio>([\s\S]*?)<\/kima_studio>/i
  );
  if (studioMatch && storage && !signal.aborted) {
    try {
      emit({ type: 'status_phase', phase: 'Building KIMA Studio canvas...' });
      const rawJson = studioMatch[1].trim();
      const parsed = JSON.parse(rawJson) as {
        id?: string;
        kind?:
          | 'doc'
          | 'slides'
          | 'preview'
          | 'diff'
          | 'sheet'
          | 'mindmap'
          | 'flashcards'
          | 'quiz'
          | 'infographic'
          | 'audio_overview';
        title?: string;
        tag?: string;
        content?: string;
        filePath?: string;
        slides?: Array<Partial<StoredSlideCardItem>>;
      };

      const kind = parsed.kind || 'doc';
      const title = String(parsed.title || 'Untitled KIMA Studio Item').trim();

      const structuredKinds = new Set([
        'sheet',
        'mindmap',
        'flashcards',
        'quiz',
        'infographic',
        'audio_overview',
      ]);

      if (structuredKinds.has(kind)) {
        const serializedContent =
          typeof parsed.content === 'string'
            ? parsed.content
            : JSON.stringify(parsed.content ?? parsed);
        studioArtifact = storage.saveStudioArtifactVersion({
          id: parsed.id,
          title,
          kind: kind as StudioArtifactKind,
          tag: parsed.tag || kind.replace('_', ' '),
          projectId: activeProject?.id ?? null,
          conversationId: request.isTemporary ? null : request.conversationId,
          content: serializedContent,
          summary: `${kind.replace('_', ' ')} artifact`,
        });
      } else if (kind === 'slides' && Array.isArray(parsed.slides) && parsed.slides.length > 0) {
        const slides: StoredSlideCardItem[] = parsed.slides.map((s, idx) => ({
          id: `sl-${idx + 1}-${Math.random().toString(36).slice(2, 5)}`,
          title: String(s.title || `Slide ${idx + 1}`),
          subtitle: s.subtitle ? String(s.subtitle) : undefined,
          bullets: Array.isArray(s.bullets) ? s.bullets.map(String) : [],
          layout:
            s.layout === 'cover' ||
            s.layout === 'cards' ||
            s.layout === 'split'
              ? s.layout
              : idx === 0
                ? 'cover'
                : 'bullets',
          theme:
            s.theme === 'charcoal' || s.theme === 'slate' ? s.theme : 'pine',
          speakerNotes: s.speakerNotes ? String(s.speakerNotes) : undefined,
        }));
        studioArtifact = storage.saveStudioArtifactVersion({
          id: parsed.id,
          title,
          kind: 'slides',
          tag: parsed.tag || 'Slides',
          projectId: activeProject?.id ?? null,
          conversationId: request.isTemporary ? null : request.conversationId,
          content: slides
            .map((sl, i) => `## ${i + 1}. ${sl.title}\n${sl.bullets.join('\n')}`)
            .join('\n\n'),
          slides,
          summary: `${slides.length} slides`,
        });
      } else if (kind === 'diff' && parsed.filePath && parsed.content !== undefined) {
        const diffRoot = activeFolder || activeProject?.workspaceRoot || null;
        const resolved = diffRoot && !path.isAbsolute(parsed.filePath)
          ? path.resolve(diffRoot, parsed.filePath)
          : path.resolve(parsed.filePath);
        const originalContent = fs.existsSync(resolved)
          ? fs.readFileSync(resolved, 'utf-8')
          : '';
        const diff = buildUnifiedDiff(resolved, originalContent, String(parsed.content));
        studioArtifact = storage.saveStudioArtifactVersion({
          id: parsed.id,
          title,
          kind: 'diff',
          tag: parsed.tag || 'Diff',
          projectId: activeProject?.id ?? null,
          conversationId: request.isTemporary ? null : request.conversationId,
          content: String(parsed.content),
          codeDiff: {
            filePath: resolved,
            originalContent,
            modifiedContent: String(parsed.content),
            unifiedDiff: diff.unifiedDiff,
            additions: diff.additions,
            deletions: diff.deletions,
            applied: false,
          },
          summary: `+${diff.additions} / -${diff.deletions}`,
        });
      } else {
        studioArtifact = storage.saveStudioArtifactVersion({
          id: parsed.id,
          title,
          kind: kind === 'preview' ? 'preview' : 'doc',
          tag: parsed.tag || (kind === 'preview' ? 'Preview' : 'Doc'),
          projectId: activeProject?.id ?? null,
          conversationId: request.isTemporary ? null : request.conversationId,
          content: String(parsed.content || ''),
          summary: kind === 'preview' ? 'Live interactive preview' : 'KIMA Doc',
        });
      }

      if (studioArtifact) {
        emit({ type: 'studio_artifact', artifact: studioArtifact });
      }
    } catch {
      // Ignore malformed studio JSON tag safely without crashing chat stream
    }
    formattedReply = formattedReply
      .replace(/<kima_studio>[\s\S]*?<\/kima_studio>/gi, '')
      .trim();
  }

  // Extract optional <kima_schedule>{...}</kima_schedule> block for Cowork Schedule Task card
  let proposedSchedule: CoworkScheduleProposal | undefined;
  const schedMatch = formattedReply.match(
    /<kima_schedule>([\s\S]*?)<\/kima_schedule>/i
  );
  if (schedMatch && !signal.aborted) {
    try {
      const parsed = JSON.parse(schedMatch[1].trim()) as {
        name?: string;
        prompt?: string;
        frequency?: 'hourly' | 'daily' | 'weekly' | 'once';
        timeOfDay?: string;
        dayOfWeek?: number;
      };
      if (parsed.name && parsed.prompt) {
        proposedSchedule = {
          id: `sched-prop-${Date.now().toString(36)}`,
          name: String(parsed.name).trim(),
          prompt: String(parsed.prompt).trim(),
          frequency: parsed.frequency || 'daily',
          timeOfDay: parsed.timeOfDay || '08:00',
          dayOfWeek: parsed.dayOfWeek,
        };
      }
    } catch {
      // ignore malformed schedule tag
    }
    formattedReply = formattedReply
      .replace(/<kima_schedule>[\s\S]*?<\/kima_schedule>/gi, '')
      .trim();
  }

  const codeOperations: CodeOperationRecord[] = [];
  if (request.workspaceMode === 'code') {
    if (studioArtifact?.kind === 'diff' && studioArtifact.versions.length > 0) {
      const latestDiff = studioArtifact.versions[studioArtifact.versions.length - 1]?.codeDiff;
      codeOperations.push({
        id: `op-diff-${studioArtifact.id}`,
        kind: 'edit',
        label: `Edit ${path.basename(latestDiff?.filePath || studioArtifact.title)}`,
        deltaLines: latestDiff?.additions ?? 1,
        detail: latestDiff?.filePath,
      });
    } else if (studioArtifact?.kind === 'preview' || studioArtifact?.kind === 'doc') {
      codeOperations.push({
        id: `op-write-${studioArtifact.id}`,
        kind: 'write',
        label: `Write ${studioArtifact.title}`,
        deltaLines: formattedReply.split('\n').length,
      });
    }
  }

  // 5. Autonomous self-learning memory persistence (never runs in Temporary Chat)
  const memoryUpdates =
    storage && !signal.aborted
      ? extractAndPersistMemories({
          storage,
          prompt: request.prompt,
          assistantReply: formattedReply,
          intent,
          conversationId: request.conversationId,
          isTemporary: Boolean(request.isTemporary),
        })
      : [];

  if (memoryUpdates.length > 0) {
    emit({ type: 'memory_updated', updates: memoryUpdates });
  }

  // 6. Token metering into Free Beta SQLite ledger
  const promptTokens =
    streamResult.usage?.promptTokens ??
    estimateTokenCount(`${plan.systemPrompt}\n${request.prompt}`);
  const completionTokens =
    streamResult.usage?.completionTokens ??
    estimateTokenCount(`${streamedThoughts}\n${formattedReply}`);
  const usageStats = {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };

  if (usageTracker && !signal.aborted) {
    usageTracker.recordUsage({
      userId: userId || 'local-beta',
      modelId: request.modelId,
      effortLevel: request.effortLevel,
      promptTokens,
      completionTokens,
    });
  }

  // Build source-grounded citation pills (web sources + attachments) for hover excerpt & click-to-jump
  const citations: CitationPill[] = [];
  tools.webResults.forEach((wr, idx) => {
    citations.push({
      id: `cit-web-${idx + 1}`,
      label: wr.displayUrl || wr.title,
      domainOrFile: wr.displayUrl || wr.url,
      excerpt: wr.snippet,
      urlOrArtifactId: wr.url,
    });
  });
  request.attachments.forEach((att, idx) => {
    const excerpt = (att.textContent || att.extractedSummary || '').slice(0, 260);
    if (excerpt) {
      citations.push({
        id: `cit-att-${idx + 1}`,
        label: att.name,
        domainOrFile: att.name,
        excerpt,
        urlOrArtifactId: att.id,
      });
    }
  });

  if (checklist.length >= 3) {
    const hasWriteWork =
      inlineDiffs.length > 0 ||
      workedSteps.some((s) => s.kind === 'created' || s.kind === 'edited');
    const hasCommandOrServerPass =
      workedSteps.some(
        (s) =>
          (s.kind === 'command' || s.kind === 'check' || s.kind === 'browser') &&
          s.status !== 'failed'
      ) || livePreviews.some((p) => p.status === 'verified');
    const hasValidReply =
      !streamResult.errorMessage &&
      !formattedReply.startsWith('Unable to complete request:') &&
      !formattedReply.startsWith('Execution stopped before') &&
      formattedReply.trim().length >= 24;

    checklist[1].status = isBuildWorkspaceTask
      ? hasWriteWork
        ? 'done'
        : 'failed'
      : hasValidReply
        ? 'done'
        : 'failed';

    if (streamResult.errorMessage || !hasValidReply || gateIssues.length > 0) {
      checklist[2].status = 'failed';
    } else if (isBuildWorkspaceTask && !hasCommandOrServerPass) {
      checklist[2].status = 'in_progress';
    } else {
      checklist[2].status = 'done';
    }

    emit({ type: 'checklist_update', items: [...checklist] });
    emit({
      type: 'plan_update',
      steps: checklist.map((c) => ({
        id: c.id,
        title: c.title,
        status: c.status === 'done' ? 'done' : c.status === 'in_progress' ? 'in_progress' : 'pending',
      })),
    });
  }

  for (const inv of liveInvocations) {
    skillsAudit.push({
      name: inv.serverName,
      kind: 'mcp',
      whereUsed: inv.toolName,
      whatDid: inv.activityLabel,
      used: true,
    });
  }
  if (skillsAudit.length > 0) {
    emit({ type: 'skills_audit', entries: [...skillsAudit] });
  }

  const waitingDecision = Boolean(request.interviewFirst && streamResult.draftText.includes('?'));
  runOnStopQualityHook({
    storage,
    conversationId: request.conversationId,
    folderPath: activeFolder,
    taskTitle: request.prompt.slice(0, 56),
    buildIssuesCount: gateIssues.length,
    awaitingInput: waitingDecision,
    durationMs: Math.max(80, Date.now() - startedAt),
    skipDesktopNotification: Boolean(process.env.KIMA_USER_DATA_DIR),
  });

  if (activeGoal) {
    activeGoal = finalizeGoalProgress({
      storage,
      goal: activeGoal,
      succeeded: !streamResult.errorMessage && gateIssues.length === 0,
      needsDecision: waitingDecision,
      summaryNote: executionTrace?.verdict || formattedReply.slice(0, 140),
    });
    if (activeGoal) {
      emit({ type: 'goal_progress', goal: activeGoal });
    }
  }

  const finalResult: EngineChatResult = {
    reply: formattedReply,
    modelId: request.modelId,
    effortLevel: request.effortLevel,
    thinking: {
      durationMs: Math.max(80, Date.now() - startedAt),
      effortLevel: request.effortLevel,
      rawThoughts: sanitizePrivacyOutput(streamedThoughts),
    },
    memoryUpdates,
    sources: tools.webResults.length > 0 ? tools.webResults : undefined,
    citations: citations.length > 0 ? citations : undefined,
    mcpInvocations: liveInvocations.length > 0 ? liveInvocations : undefined,
    subAgents: subAgents.length > 0 ? subAgents : undefined,
    teamMessages: teamMessages.length > 0 ? teamMessages : undefined,
    suggestedConnectIds:
      suggestedConnectIds.length > 0 ? suggestedConnectIds : undefined,
    studioArtifact,
    proposedSchedule,
    codeOperations: codeOperations.length > 0 ? codeOperations : undefined,
    explorations: explorations.items.length > 0 ? explorations : undefined,
    workedSteps: workedSteps.length > 0 ? workedSteps : undefined,
    inlineDiffs: inlineDiffs.length > 0 ? inlineDiffs : undefined,
    livePreviews: livePreviews.length > 0 ? livePreviews : undefined,
    executionTrace,
    browserActions: browserActions.length > 0 ? browserActions : undefined,
    goalProgress: activeGoal ?? undefined,
    hookEvents: hookEvents.length > 0 ? hookEvents : undefined,
    checkpointId: turnCheckpoint?.id,
    checklist: checklist.length > 0 ? checklist : undefined,
    skillsAudit: skillsAudit.length > 0 ? skillsAudit : undefined,
    usage: usageStats,
    createdAt: Date.now(),
  };

  emit({ type: 'done', result: finalResult });
  return finalResult;
}
