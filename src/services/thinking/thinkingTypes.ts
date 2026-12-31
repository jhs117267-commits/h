import type {
  BrowserAgentActionLog,
  ClarificationCardData,
  DevTerminalLogEntry,
  EffortLevel,
  ExecutionTraceSummary,
  ExplorationGroup,
  GoalProgressSnapshot,
  HookLifecycleEvent,
  InlineDiffCardData,
  LivePreviewCardData,
  LiveProgressChecklistItem,
  McpToolInvocationRecord,
  MemoryUpdateNotice,
  SkillAuditEntry,
  SubAgentRecord,
  TeamMemberMessage,
  ThinkingTrace,
  WorkedStepItem,
  WriteApprovalRequest,
} from '../../types/app';

export interface ParsedThoughtParagraph {
  id: string;
  title?: string;
  body: string;
}

export interface LiveThinkingState {
  isStreaming: boolean;
  startedAt: number;
  elapsedMs: number;
  effortLevel: EffortLevel;
  thoughtTitle?: string;
  statusPhase?: string;
  rawThoughts: string;
  streamingText: string;
  memoryUpdates: MemoryUpdateNotice[];
  mcpInvocations: McpToolInvocationRecord[];
  subAgents?: SubAgentRecord[];
  explorations?: ExplorationGroup;
  workedSteps?: WorkedStepItem[];
  inlineDiffs?: InlineDiffCardData[];
  livePreviews?: LivePreviewCardData[];
  executionTrace?: ExecutionTraceSummary;
  browserActions?: BrowserAgentActionLog[];
  teamMessages?: TeamMemberMessage[];
  goalProgress?: GoalProgressSnapshot;
  hookEvents?: Array<{
    lifecycle: HookLifecycleEvent;
    toolName: string;
    decision: string;
    reason?: string;
  }>;
  clarificationCard?: ClarificationCardData;
  checklist?: LiveProgressChecklistItem[];
  skillsAudit?: SkillAuditEntry[];
  planSteps?: Array<{ id: string; title: string; status: 'pending' | 'in_progress' | 'done' }>;
  terminalLogs?: DevTerminalLogEntry[];
  pendingApproval?: WriteApprovalRequest | null;
}

export interface FormattedThinkingView {
  headerLabel: string;
  paragraphs: ParsedThoughtParagraph[];
  trace?: ThinkingTrace;
}
