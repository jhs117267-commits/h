import type {
  McpToolInvocationRecord,
  WriteApprovalRequest,
} from '../mcp/mcpTypes';
import type { StoredStudioArtifact } from '../storage';

export type EffortLevel = 'low' | 'medium' | 'high' | 'extra' | 'max';

export type LensMode = 'developer' | 'knowledge';
export type AutonomyLevel = 'default' | 'request_review' | 'bypass';
export type WorkspaceMode = 'chat' | 'cowork' | 'code';

export type ProviderKind =
  | 'gemini'
  | 'anthropic'
  | 'openai'
  | 'openrouter'
  | 'ollama';

export interface ProviderConfig {
  provider: ProviderKind;
  apiKey: string;
  baseUrl?: string;
  model?: string;
}

export interface ThinkingTrace {
  durationMs: number;
  effortLevel: EffortLevel;
  rawThoughts: string;
}

export type MemoryCategory =
  | 'preference'
  | 'project'
  | 'identity'
  | 'workflow'
  | 'bugfix'
  | 'context';

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  factKey: string;
  factValue: string;
  status: 'active' | 'superseded' | 'deleted';
  sourceConversationId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MemoryUpdateNotice {
  id: string;
  factKey: string;
  factValue: string;
  category: MemoryCategory;
  action: 'created' | 'updated';
}

export interface WorkspaceFileRecord {
  id: string;
  workspaceRoot: string;
  relativePath: string;
  extension: string;
  summary: string;
  symbols: string;
  contentPreview: string;
  sizeBytes: number;
  updatedAt: number;
}

export interface WorkspaceIndexSummary {
  workspaceRoot: string;
  filesIndexed: number;
  detectedStack: string[];
  indexedAt: number;
}

export interface WebSearchResult {
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
}

export interface EffortProfile {
  level: EffortLevel;
  label: string;
  geminiThinkingLevel: 'minimal' | 'low' | 'medium' | 'high';
  includeThoughts: boolean;
  temperature: number;
  maxOutputTokens: number;
  enableMemoryRecall: boolean;
  enableWorkspaceRecall: boolean;
  enableAutoResearch: boolean;
  enableSelfCritique: boolean;
}

export type IntentKind =
  | 'research'
  | 'code'
  | 'workspace'
  | 'automation'
  | 'debugging'
  | 'architecture'
  | 'question'
  | 'general';

export interface IntentAnalysis {
  kind: IntentKind;
  language: 'ar' | 'en' | 'mixed';
  complexity: 1 | 2 | 3 | 4 | 5;
  keywords: string[];
  requiresCode: boolean;
  requiresResearch: boolean;
  requiresWorkspace: boolean;
  requiresControl: boolean;
}

export interface SubTask {
  id: string;
  title: string;
  objective: string;
}

export interface TaskDecomposition {
  isMultiStep: boolean;
  subTasks: SubTask[];
}

export interface ExecutionPlan {
  strategySummary: string;
  systemPrompt: string;
}

export interface EdgeCaseReport {
  risks: string[];
  constraints: string[];
}

export interface ToolDirective {
  name: 'research' | 'code' | 'workspace' | 'control';
  detail: string;
}

export interface ToolExecutionSummary {
  directives: ToolDirective[];
  contextNotes: string[];
  webResults: WebSearchResult[];
  workspaceMatches: WorkspaceFileRecord[];
}

export interface ChatEngineAttachment {
  id: string;
  name: string;
  size: number;
  type: string;
  category?: string;
  extractedSummary?: string;
  durationSec?: number;
  width?: number;
  height?: number;
  dataBase64?: string;
  thumbnailDataUrl?: string;
  keyframes?: Array<{ timeLabel: string; base64Jpeg: string }>;
  filePath?: string;
  textContent?: string;
}

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface CoworkScheduleProposal {
  id: string;
  name: string;
  prompt: string;
  frequency: 'hourly' | 'daily' | 'weekly' | 'once';
  timeOfDay: string;
  dayOfWeek?: number;
  createdTaskId?: string;
  cancelled?: boolean;
}

export interface CodeOperationRecord {
  id: string;
  kind: 'write' | 'edit' | 'todos' | 'command';
  label: string;
  detail?: string;
  deltaLines?: number;
}

export interface SubAgentRecord {
  id: string;
  role: string;
  title: string;
  status: 'running' | 'completed' | 'failed';
  conversationId: string;
  summary?: string;
}

export interface CitationPill {
  id: string;
  label: string;
  domainOrFile: string;
  excerpt: string;
  urlOrArtifactId?: string;
}

export interface ExplorationItem {
  id: string;
  kind: 'file' | 'folder' | 'search';
  label: string;
  detail?: string;
}

export interface ExplorationGroup {
  filesCount: number;
  foldersCount: number;
  searchesCount: number;
  items: ExplorationItem[];
}

export interface WorkedStepItem {
  id: string;
  kind:
    | 'command'
    | 'read'
    | 'created'
    | 'edited'
    | 'subagent'
    | 'check'
    | 'browser'
    | 'checkpoint';
  label: string;
  command?: string;
  filePath?: string;
  additions?: number;
  deletions?: number;
  status?: 'running' | 'passed' | 'failed';
  durationMs?: number;
  subagentRole?: string;
  thumbnailDataUrl?: string;
}

export interface InlineDiffLine {
  kind: 'add' | 'del' | 'ctx';
  oldNum?: number;
  newNum?: number;
  text: string;
}

export interface InlineDiffHunk {
  header: string;
  oldStart: number;
  newStart: number;
  lines: InlineDiffLine[];
}

export interface InlineDiffCardData {
  id: string;
  filePath: string;
  additions: number;
  deletions: number;
  hunks: InlineDiffHunk[];
  unifiedDiff: string;
}

export interface LivePreviewCardData {
  id: string;
  url: string;
  title: string;
  screenshotDataUrl?: string;
  status: 'running' | 'verified' | 'error';
  logsCount?: number;
}

export interface ClarificationOption {
  id: string;
  label: string;
  description?: string;
  recommended?: boolean;
}

export interface ClarificationQuestion {
  id: string;
  prompt: string;
  options: ClarificationOption[];
  multiSelect?: boolean;
}

export interface ClarificationCardData {
  cardId: string;
  title: string;
  questions: ClarificationQuestion[];
  submittedAnswers?: Record<string, string>;
  skipped?: boolean;
}

export interface LiveProgressChecklistItem {
  id: string;
  title: string;
  status: 'pending' | 'in_progress' | 'done' | 'failed';
  elapsedMs?: number;
  activeTool?: string;
}

export interface SkillAuditEntry {
  name: string;
  kind: 'skill' | 'mcp' | 'builtin' | 'direct';
  whereUsed: string;
  whatDid: string;
  used: boolean;
}

export type ApprovalDecisionChoice =
  | 'once'
  | 'conversation'
  | 'always'
  | 'deny_redirect';

export interface ApprovalResolutionPayload {
  approved: boolean;
  choice: ApprovalDecisionChoice;
  redirectInstruction?: string;
}

export interface DevTerminalLogEntry {
  id: string;
  stream: 'stdout' | 'stderr' | 'system';
  text: string;
  ts: number;
}

export interface ExecutionTraceStep {
  id: string;
  stage: 'configs' | 'imports' | 'build' | 'live_preview';
  label: string;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  detail?: string;
}

export interface ExecutionTraceSummary {
  passed: boolean;
  totalDurationMs: number;
  verdict: string;
  steps: ExecutionTraceStep[];
}

export interface BrowserAgentActionLog {
  id: string;
  action: string;
  target?: string;
  durationMs: number;
  ok: boolean;
  detail?: string;
}

export interface TeamMemberMessage {
  id: string;
  from: string;
  to: string;
  summary: string;
  filesOwned?: string[];
  ts: number;
}

export interface EngineChatRequest {
  requestId: string;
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
  browserContext?: { title: string; url: string; content: string } | null;
  isTemporary?: boolean;
  modeHint?: 'research' | 'code' | 'workspace' | null;
  attachments: ChatEngineAttachment[];
  history?: ChatHistoryTurn[];
}

export interface EngineUsageStats {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface GoalMilestoneItem {
  id: string;
  title: string;
  status: 'pending' | 'in_progress' | 'done' | 'failed';
  note?: string;
}

export interface GoalProgressSnapshot {
  id: string;
  conversationId: string;
  title: string;
  status: 'active' | 'paused' | 'waiting_decision' | 'completed' | 'failed';
  milestones: GoalMilestoneItem[];
  currentRound: number;
  maxRounds: number;
  resumeHint?: string;
}

export interface HookEventNotice {
  lifecycle: 'PreToolUse' | 'PostToolUse' | 'OnStop';
  toolName: string;
  decision: string;
  reason?: string;
}

export interface EngineChatResult {
  reply: string;
  modelId: string;
  effortLevel: EffortLevel;
  thinking: ThinkingTrace;
  memoryUpdates: MemoryUpdateNotice[];
  sources?: WebSearchResult[];
  citations?: CitationPill[];
  mcpInvocations?: McpToolInvocationRecord[];
  subAgents?: SubAgentRecord[];
  teamMessages?: TeamMemberMessage[];
  suggestedConnectIds?: string[];
  studioArtifact?: StoredStudioArtifact;
  proposedSchedule?: CoworkScheduleProposal;
  codeOperations?: CodeOperationRecord[];
  explorations?: ExplorationGroup;
  workedSteps?: WorkedStepItem[];
  inlineDiffs?: InlineDiffCardData[];
  livePreviews?: LivePreviewCardData[];
  executionTrace?: ExecutionTraceSummary;
  browserActions?: BrowserAgentActionLog[];
  goalProgress?: GoalProgressSnapshot;
  hookEvents?: HookEventNotice[];
  checkpointId?: string;
  clarificationCard?: ClarificationCardData;
  checklist?: LiveProgressChecklistItem[];
  skillsAudit?: SkillAuditEntry[];
  compacted?: boolean;
  suggestSaveSkill?: { name: string; description: string; steps: string[] };
  usage?: EngineUsageStats;
  createdAt: number;
  aborted?: boolean;
}

export type StreamEventPayload =
  | { type: 'thought_delta'; delta: string }
  | { type: 'thought_title'; title: string }
  | { type: 'status_phase'; phase: string }
  | { type: 'text_delta'; delta: string }
  | { type: 'exploration_update'; explorations: ExplorationGroup }
  | { type: 'worked_step'; step: WorkedStepItem }
  | { type: 'inline_diff'; diff: InlineDiffCardData }
  | { type: 'live_preview'; preview: LivePreviewCardData }
  | { type: 'execution_trace'; trace: ExecutionTraceSummary }
  | { type: 'browser_action'; action: BrowserAgentActionLog }
  | { type: 'team_message'; message: TeamMemberMessage }
  | { type: 'goal_progress'; goal: GoalProgressSnapshot }
  | {
      type: 'hook_event';
      event: {
        lifecycle: 'PreToolUse' | 'PostToolUse' | 'OnStop';
        toolName: string;
        decision: string;
        reason?: string;
      };
    }
  | { type: 'clarification_required'; card: ClarificationCardData }
  | { type: 'checklist_update'; items: LiveProgressChecklistItem[] }
  | {
      type: 'plan_update';
      steps: Array<{
        id: string;
        title: string;
        status: 'pending' | 'in_progress' | 'done';
      }>;
    }
  | { type: 'skills_audit'; entries: SkillAuditEntry[] }
  | { type: 'terminal_log'; entry: DevTerminalLogEntry }
  | { type: 'compacted_notice'; summary: string }
  | { type: 'tool_call'; record: McpToolInvocationRecord }
  | { type: 'subagent_update'; subAgent: SubAgentRecord }
  | { type: 'studio_artifact'; artifact: StoredStudioArtifact }
  | { type: 'approval_required'; request: WriteApprovalRequest }
  | { type: 'approval_resolved'; approvalId: string; approved: boolean }
  | { type: 'memory_updated'; updates: MemoryUpdateNotice[] }
  | { type: 'done'; result: EngineChatResult }
  | { type: 'error'; message: string };
