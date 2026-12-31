import { COMPANY_NAME, KIMA_MODELS } from '../../config/models';
import type {
  AttachmentItem,
  AutonomyLevel,
  BrowserAgentActionLog,
  BrowserPageContext,
  ChatEngineResponse,
  ClarificationCardData,
  DevTerminalLogEntry,
  EffortLevel,
  ExecutionTraceSummary,
  ExplorationGroup,
  GoalProgressSnapshot,
  HookLifecycleEvent,
  InlineDiffCardData,
  LensMode,
  LivePreviewCardData,
  LiveProgressChecklistItem,
  McpToolInvocationRecord,
  MemoryUpdateNotice,
  SkillAuditEntry,
  StudioArtifact,
  SubAgentRecord,
  TeamMemberMessage,
  WorkedStepItem,
  WorkspaceMode,
  WriteApprovalRequest,
} from '../../types/app';

export interface StreamHandlers {
  onThoughtDelta?: (delta: string) => void;
  onThoughtTitle?: (title: string) => void;
  onStatusPhase?: (phase: string) => void;
  onTextDelta?: (delta: string) => void;
  onExplorationUpdate?: (explorations: ExplorationGroup) => void;
  onWorkedStep?: (step: WorkedStepItem) => void;
  onInlineDiff?: (diff: InlineDiffCardData) => void;
  onLivePreview?: (preview: LivePreviewCardData) => void;
  onExecutionTrace?: (trace: ExecutionTraceSummary) => void;
  onBrowserAction?: (action: BrowserAgentActionLog) => void;
  onTeamMessage?: (message: TeamMemberMessage) => void;
  onGoalProgress?: (goal: GoalProgressSnapshot) => void;
  onHookEvent?: (event: {
    lifecycle: HookLifecycleEvent;
    toolName: string;
    decision: string;
    reason?: string;
  }) => void;
  onCompactedNotice?: (summary: string) => void;
  onClarificationRequired?: (card: ClarificationCardData) => void;
  onChecklistUpdate?: (items: LiveProgressChecklistItem[]) => void;
  onPlanUpdate?: (
    steps: Array<{ id: string; title: string; status: 'pending' | 'in_progress' | 'done' }>
  ) => void;
  onSkillsAudit?: (entries: SkillAuditEntry[]) => void;
  onTerminalLog?: (entry: DevTerminalLogEntry) => void;
  onToolCall?: (record: McpToolInvocationRecord) => void;
  onSubAgentUpdate?: (subAgent: SubAgentRecord) => void;
  onStudioArtifact?: (artifact: StudioArtifact) => void;
  onApprovalRequired?: (request: WriteApprovalRequest) => void;
  onApprovalResolved?: (approvalId: string) => void;
  onMemoryUpdated?: (updates: MemoryUpdateNotice[]) => void;
}

export async function executeStreamingChat(params: {
  prompt: string;
  modelId: string;
  effortLevel: EffortLevel;
  conversationId: string | null;
  projectId?: string | null;
  workspaceMode?: WorkspaceMode;
  lensMode?: LensMode;
  autonomyLevel?: AutonomyLevel;
  folderPath?: string | null;
  worktreeBranch?: string | null;
  coworkPermission?: 'ask' | 'auto';
  autoAcceptEdits?: boolean;
  teamMode?: boolean;
  goalMode?: boolean;
  interviewFirst?: boolean;
  deepResearch?: boolean;
  strictSourcesOnly?: boolean;
  reviewOutlineFirst?: boolean;
  clarificationAnswers?: Record<string, string>;
  steerDirective?: string;
  browserContext?: BrowserPageContext | null;
  isTemporary: boolean;
  modeHint?: 'research' | 'code' | 'workspace' | null;
  attachments: AttachmentItem[];
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  signal: AbortSignal;
  handlers: StreamHandlers;
}): Promise<ChatEngineResponse> {
  const { handlers, signal, ...requestPayload } = params;

  if (!window.kimaAPI?.engine?.startStream) {
    const modelName =
      KIMA_MODELS.find((m) => m.id === params.modelId)?.name ?? COMPANY_NAME;
    return {
      reply: `${modelName} preview ready for "${params.prompt.trim()}".`,
      modelId: params.modelId,
      effortLevel: params.effortLevel,
      thinking: {
        durationMs: 320,
        effortLevel: params.effortLevel,
        rawThoughts: '',
      },
      memoryUpdates: [],
      createdAt: Date.now(),
    };
  }

  const requestId = crypto.randomUUID();
  let thoughtBuffer = '';
  let textBuffer = '';
  let rafId = 0;

  const flushBuffers = () => {
    rafId = 0;
    if (signal.aborted) return;
    if (thoughtBuffer) {
      handlers.onThoughtDelta?.(thoughtBuffer);
      thoughtBuffer = '';
    }
    if (textBuffer) {
      handlers.onTextDelta?.(textBuffer);
      textBuffer = '';
    }
  };

  const scheduleFlush = () => {
    if (!rafId) {
      rafId = window.requestAnimationFrame(flushBuffers);
    }
  };

  const unsubscribe = window.kimaAPI.engine.onStreamEvent(requestId, (evt) => {
    if (signal.aborted) return;
    if (evt.type === 'thought_delta') {
      thoughtBuffer += evt.delta;
      scheduleFlush();
    } else if (evt.type === 'thought_title') {
      handlers.onThoughtTitle?.(evt.title);
    } else if (evt.type === 'status_phase') {
      handlers.onStatusPhase?.(evt.phase);
    } else if (evt.type === 'text_delta') {
      textBuffer += evt.delta;
      scheduleFlush();
    } else if (evt.type === 'exploration_update') {
      handlers.onExplorationUpdate?.(evt.explorations);
    } else if (evt.type === 'worked_step') {
      handlers.onWorkedStep?.(evt.step);
    } else if (evt.type === 'inline_diff') {
      handlers.onInlineDiff?.(evt.diff);
    } else if (evt.type === 'live_preview') {
      handlers.onLivePreview?.(evt.preview);
    } else if (evt.type === 'execution_trace') {
      handlers.onExecutionTrace?.(evt.trace);
    } else if (evt.type === 'browser_action') {
      handlers.onBrowserAction?.(evt.action);
    } else if (evt.type === 'team_message') {
      handlers.onTeamMessage?.(evt.message);
    } else if (evt.type === 'goal_progress') {
      handlers.onGoalProgress?.(evt.goal);
    } else if (evt.type === 'hook_event') {
      handlers.onHookEvent?.(evt.event);
    } else if (evt.type === 'compacted_notice') {
      handlers.onCompactedNotice?.(evt.summary);
    } else if (evt.type === 'clarification_required') {
      handlers.onClarificationRequired?.(evt.card);
    } else if (evt.type === 'checklist_update') {
      handlers.onChecklistUpdate?.(evt.items);
    } else if (evt.type === 'plan_update') {
      handlers.onPlanUpdate?.(evt.steps);
    } else if (evt.type === 'skills_audit') {
      handlers.onSkillsAudit?.(evt.entries);
    } else if (evt.type === 'terminal_log') {
      handlers.onTerminalLog?.(evt.entry);
    } else if (evt.type === 'tool_call') {
      handlers.onToolCall?.(evt.record);
    } else if (evt.type === 'subagent_update') {
      handlers.onSubAgentUpdate?.(evt.subAgent);
    } else if (evt.type === 'studio_artifact') {
      handlers.onStudioArtifact?.(evt.artifact);
    } else if (evt.type === 'approval_required') {
      handlers.onApprovalRequired?.(evt.request);
    } else if (evt.type === 'approval_resolved') {
      handlers.onApprovalResolved?.(evt.approvalId);
    } else if (evt.type === 'memory_updated') {
      handlers.onMemoryUpdated?.(evt.updates);
    }
  });

  const handleAbort = () => {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    window.kimaAPI?.engine.cancelStream(requestId);
    unsubscribe();
  };

  signal.addEventListener('abort', handleAbort, { once: true });

  try {
    const result = await window.kimaAPI.engine.startStream({
      requestId,
      ...requestPayload,
    });
    if (!signal.aborted) {
      flushBuffers();
    }
    return result;
  } finally {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    signal.removeEventListener('abort', handleAbort);
    unsubscribe();
  }
}
