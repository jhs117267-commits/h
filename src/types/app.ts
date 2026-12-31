export type EffortLevel = 'low' | 'medium' | 'high' | 'extra' | 'max';

export type LensMode = 'developer' | 'knowledge';
export type AutonomyLevel = 'default' | 'request_review' | 'bypass';

export interface ModelOption {
  id: string;
  name: string;
  description: string;
}

export interface EffortOption {
  id: EffortLevel;
  label: string;
  recommended?: boolean;
}

export type WorkspaceMode = 'chat' | 'cowork' | 'code';

export type AttachmentCategory =
  | 'document'
  | 'data'
  | 'presentation'
  | 'code_archive'
  | 'image'
  | 'media';

export interface VideoKeyframe {
  timeLabel: string;
  base64Jpeg: string;
}

export interface VideoChapter {
  timeSec: number;
  timeLabel: string;
  title: string;
}

export interface AttachmentItem {
  id: string;
  name: string;
  size: number;
  type: string;
  category?: AttachmentCategory;
  badgeLabel?: string;
  badgeColor?: string;
  extension?: string;
  dataBase64?: string;
  thumbnailDataUrl?: string;
  keyframes?: VideoKeyframe[];
  chapters?: VideoChapter[];
  sourceType?: 'file' | 'youtube' | 'sketch' | 'screen_recording' | 'audio' | 'capture';
  checked?: boolean;
  semanticLabel?: string;
  textContent?: string;
  extractedSummary?: string;
  durationSec?: number;
  width?: number;
  height?: number;
  magicVerified?: boolean;
  filePath?: string;
  sourceUrl?: string;
}

export type StudioArtifactKind =
  | 'doc'
  | 'slides'
  | 'preview'
  | 'diff'
  | 'browser'
  | 'sheet'
  | 'mindmap'
  | 'flashcards'
  | 'quiz'
  | 'infographic'
  | 'audio_overview'
  | 'video';

export interface SheetTableTab {
  name: string;
  columns: string[];
  rows: string[][];
}

export interface SheetWorkbookData {
  title: string;
  sheets: SheetTableTab[];
  exportFileName?: string;
}

export interface MindMapNode {
  id: string;
  label: string;
  summary?: string;
  children?: MindMapNode[];
}

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  hint?: string;
  mastered?: boolean;
}

export interface QuizQuestionItem {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  hint: string;
  explanation: string;
}

export interface AudioOverviewTurn {
  speaker: 'Host A' | 'Host B';
  text: string;
}

export interface AudioOverviewData {
  title: string;
  subtitle: string;
  turns: AudioOverviewTurn[];
}

export interface InfographicStat {
  label: string;
  value: string;
  detail?: string;
  verified?: boolean;
}

export interface InfographicData {
  title: string;
  subtitle: string;
  stats: InfographicStat[];
  takeaways: string[];
}

export interface SlideCardItem {
  id: string;
  title: string;
  subtitle?: string;
  bullets: string[];
  layout: 'cover' | 'bullets' | 'cards' | 'split';
  theme: 'pine' | 'charcoal' | 'editorial' | 'midnight' | 'slate';
  speakerNotes?: string;
}

export interface CodeDiffPayload {
  filePath: string;
  originalContent: string;
  modifiedContent: string;
  unifiedDiff: string;
  additions: number;
  deletions: number;
  applied?: boolean;
  backupId?: string;
}

export interface ArtifactComment {
  id: string;
  artifactId: string;
  versionNumber: number;
  targetText: string;
  author: 'KIMA' | 'User';
  body: string;
  suggestedReplacement?: string;
  status: 'pending' | 'applied' | 'dismissed';
  createdAt: number;
}

export interface ArtifactVersion {
  id: string;
  artifactId: string;
  versionNumber: number;
  content: string;
  slides?: SlideCardItem[];
  codeDiff?: CodeDiffPayload;
  summary?: string;
  createdAt: number;
}

export interface StudioArtifact {
  id: string;
  title: string;
  kind: StudioArtifactKind;
  tag?: string;
  projectId?: string | null;
  conversationId?: string | null;
  currentVersion: number;
  versions: ArtifactVersion[];
  comments: ArtifactComment[];
  createdAt: number;
  updatedAt: number;
}

export type ScheduleFrequency = 'hourly' | 'daily' | 'weekly' | 'once';

export interface ScheduledTaskItem {
  id: string;
  name: string;
  prompt: string;
  frequency: ScheduleFrequency;
  timeOfDay: string;
  dayOfWeek?: number;
  nextRunAt: number;
  lastRunAt?: number | null;
  enabled: boolean;
  notifyOnComplete: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface TaskRunLog {
  id: string;
  taskId: string;
  status: 'running' | 'success' | 'error';
  summary: string;
  outputPreview: string;
  startedAt: number;
  finishedAt: number;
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

export interface WebSearchResult {
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
}

export type WorkType =
  | 'Software engineer'
  | 'Game developer'
  | 'Designer'
  | 'Other';

export interface UserProfile {
  id: string;
  authMode: 'google' | 'beta';
  name: string;
  callName: string;
  email: string;
  avatarUrl: string;
  workType: WorkType;
  greetByName: boolean;
  createdAt?: number;
  updatedAt?: number;
}

export interface AuthStateSnapshot {
  user: UserProfile | null;
  hasCompletedLaunch: boolean;
  googleConfigured: boolean;
}

export interface GoogleAuthResult {
  ok: boolean;
  user?: UserProfile;
  missingClientId?: boolean;
  cancelled?: boolean;
  message?: string;
}

export interface PlanDefinition {
  id: 'free_beta';
  name: string;
  badge: string;
  monthlyTokenLimit: number | null;
}

export interface UsageSummary {
  plan: PlanDefinition;
  totalRequests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  byModel: Array<{
    modelId: string;
    requests: number;
    totalTokens: number;
  }>;
}

export interface ProjectItem {
  id: string;
  name: string;
  description: string;
  workspaceRoot: string | null;
  instructions: string;
  filesIndexed: number;
  detectedStack: string[];
  createdAt: number;
  updatedAt: number;
}

export type McpTransportKind = 'native' | 'stdio' | 'http' | 'sse';
export type McpCategory =
  | 'google_workspace'
  | 'build_with_google'
  | 'design'
  | 'cloud_dev'
  | 'games'
  | 'connectors'
  | 'custom';
export type McpConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'action_needed'
  | 'error';
export type McpAuthKind = 'google_native' | 'oauth' | 'oauth_or_token' | 'local_bridge';

export interface McpDiscoveredTool {
  name: string;
  callableName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  serverId: string;
  serverName: string;
  requiresApproval?: boolean;
}

export interface McpServerState {
  id: string;
  name: string;
  vendor: string;
  connectorLabel: string;
  description: string;
  category: McpCategory;
  iconId: string;
  authKind: McpAuthKind;
  transport: McpTransportKind;
  command?: string;
  args?: string[];
  url?: string;
  status: McpConnectionStatus;
  error?: string | null;
  connectedAccount?: string | null;
  lastLatencyMs?: number | null;
  toolsCount: number;
  tools: McpDiscoveredTool[];
  disabledTools: string[];
  isCustom: boolean;
  requiresSecret?: boolean;
  supportsOAuth?: boolean;
  secretLabel?: string;
  setupHint?: string;
  setupSteps?: string[];
  localBridgeReady?: boolean;
  hasSavedSecrets?: boolean;
  permissionEnabled: boolean;
}

export interface McpTestResult {
  ok: boolean;
  statusText: string;
  latencyMs: number;
  account?: string | null;
  toolsCount?: number;
}

export interface WriteApprovalRequest {
  approvalId: string;
  requestId: string;
  serverId: string;
  serverName: string;
  toolName: string;
  actionSignature?: string;
  commandPreview?: string;
  targetPath?: string;
  actionTitle: string;
  summary: string;
  details: Array<{ label: string; value: string }>;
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

export interface DevTerminalLogEntry {
  id: string;
  stream: 'stdout' | 'stderr' | 'system';
  text: string;
  ts: number;
}

export interface DevServerInfo {
  id: string;
  command: string;
  cwd: string;
  port: number;
  url: string;
  pid?: number;
  startedAt: number;
}

export interface PinCommentItem {
  id: string;
  artifactId: string;
  elementLabel: string;
  elementSelector: string;
  anchorX: number;
  anchorY: number;
  commentText: string;
  resolved: boolean;
  createdAt: number;
}

export interface McpSkillItem {
  id: string;
  name: string;
  description: string;
  category: 'google' | 'coding' | 'design' | 'games';
  enabled: boolean;
  guidance: string;
}

export interface McpToolInvocationRecord {
  id: string;
  serverId: string;
  serverName: string;
  toolName: string;
  activityLabel: string;
  durationMs: number;
  ok: boolean;
  preview: string;
}

export interface WorkspaceIndexSummary {
  workspaceRoot: string;
  filesIndexed: number;
  detectedStack: string[];
  indexedAt: number;
}

export interface WorkspaceOverview {
  workspaceRoot: string;
  filesIndexed: number;
}

export interface WorkspaceFileEntry {
  id: string;
  workspaceRoot: string;
  relativePath: string;
  extension: string;
  summary: string;
}

export interface GitFileDelta {
  file: string;
  statusCode: string;
  additions: number;
  deletions: number;
}

export interface GitWorkspaceStatus {
  isRepo: boolean;
  folderPath: string;
  folderName: string;
  branch: string;
  totalAdditions: number;
  totalDeletions: number;
  dirtyCount: number;
  files: GitFileDelta[];
}

export interface CoworkScheduleProposal {
  id: string;
  name: string;
  prompt: string;
  frequency: ScheduleFrequency;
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

export interface BrowserPageContext {
  title: string;
  url: string;
  content: string;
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

export interface PulseAlert {
  id: string;
  kind: 'conflict' | 'schedule' | 'urgent';
  title: string;
  detail: string;
  actionLabel: string;
  actionPrompt: string;
  createdAt: number;
}

export interface CodeCheckpointItem {
  id: string;
  label: string;
  folderPath: string;
  filesCount: number;
  createdAt: number;
}

export interface SecurityAuditFinding {
  id: string;
  severity: 'high' | 'medium' | 'low';
  file: string;
  line: number;
  title: string;
  recommendation: string;
}

export interface SecurityAuditReport {
  folderPath: string;
  filesScanned: number;
  findings: SecurityAuditFinding[];
  scannedAt: number;
}

export interface StyleProfiles {
  aboutMe: string;
  brandVoice: string;
  workingPreferences: string;
}

export interface ProjectNoteItem {
  id: string;
  projectId?: string | null;
  conversationId?: string | null;
  title: string;
  content: string;
  createdAt: number;
}

export interface RecordedSkillItem {
  id: string;
  name: string;
  description: string;
  steps: string[];
  createdAt: number;
}

export interface WorkspaceTreeNode {
  name: string;
  relativePath: string;
  isDir: boolean;
  children?: WorkspaceTreeNode[];
}

export interface NotebookSourceBrief {
  title: string;
  summary: string;
  suggestedQuestions: string[];
  labels: Record<string, string>;
}

export interface QueueItem {
  id: string;
  text: string;
  attachments: AttachmentItem[];
  createdAt: number;
}

export interface EngineUsageStats {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  modelId: string;
  thinking?: ThinkingTrace;
  memoryUpdates?: MemoryUpdateNotice[];
  sources?: WebSearchResult[];
  citations?: CitationPill[];
  mcpInvocations?: McpToolInvocationRecord[];
  subAgents?: SubAgentRecord[];
  suggestedConnectIds?: string[];
  studioArtifactId?: string;
  proposedSchedule?: CoworkScheduleProposal;
  codeOperations?: CodeOperationRecord[];
  explorations?: ExplorationGroup;
  workedSteps?: WorkedStepItem[];
  inlineDiffs?: InlineDiffCardData[];
  livePreviews?: LivePreviewCardData[];
  executionTrace?: ExecutionTraceSummary;
  browserActions?: BrowserAgentActionLog[];
  teamMessages?: TeamMemberMessage[];
  goalProgress?: GoalProgressSnapshot;
  hookEvents?: HookEventNotice[];
  checkpointId?: string;
  clarificationCard?: ClarificationCardData;
  checklist?: LiveProgressChecklistItem[];
  skillsAudit?: SkillAuditEntry[];
  compacted?: boolean;
  suggestSaveSkill?: { name: string; description: string; steps: string[] };
  usage?: EngineUsageStats;
  attachments?: AttachmentItem[];
  createdAt: number;
}

export interface Conversation {
  id: string;
  title: string;
  pinned?: boolean;
  archived?: boolean;
  unread?: boolean;
  manualOrder?: number;
  projectId?: string | null;
  workspaceMode?: WorkspaceMode;
  lensPreference?: LensMode;
  folderPath?: string | null;
  gitBranch?: string | null;
  worktreePath?: string | null;
  parentConversationId?: string | null;
  branchedFromTitle?: string | null;
  isSubagent?: boolean;
  messages: ChatMessage[];
  updatedAt: number;
  isTemporary?: boolean;
}

export type ThemeSurface = 'dark' | 'graphite' | 'contrast';
export type FontScale = 'compact' | 'default' | 'comfortable';
export type AppLanguage = 'en' | 'ar';

export interface KimaFeatureFlags {
  maxToolRounds: number;
  commandTimeoutSec: number;
  preventWeakModelFallback: boolean;
  enableAdversarialVerifier: boolean;
  enableParallelTeamMode: boolean;
  enableBrowserAgentTools: boolean;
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

export type HookLifecycleEvent = 'PreToolUse' | 'PostToolUse' | 'OnStop';

export interface HookEventNotice {
  lifecycle: HookLifecycleEvent;
  toolName: string;
  decision: string;
  reason?: string;
}

export interface AgentHookRule {
  id: string;
  event: HookLifecycleEvent;
  name: string;
  toolPattern: string;
  matchPattern: string;
  action: 'block' | 'log' | 'notify';
  reason: string;
  enabled: boolean;
  builtIn?: boolean;
  updatedAt: number;
}

export interface HookAuditEntry {
  id: string;
  conversationId: string | null;
  event: HookLifecycleEvent;
  toolName: string;
  decision: 'allow' | 'block' | 'logged' | 'verified';
  ruleName?: string;
  reason?: string;
  createdAt: number;
}

export interface RewindDiffFileItem {
  relativePath: string;
  action: 'restore' | 'delete_added' | 'unchanged';
  additions: number;
  deletions: number;
  unifiedDiff: string;
}

export interface RewindPreviewPayload {
  checkpointId: string;
  label: string;
  folderPath: string;
  createdAt: number;
  files: RewindDiffFileItem[];
}

export interface WorktreeArenaSession {
  id: string;
  repoRoot: string;
  baseBranch: string;
  laneA: { branch: string; path: string; label: string };
  laneB: { branch: string; path: string; label: string };
  createdAt: number;
}

export interface KimaSettings {
  selectedModelId: string;
  effortLevel: EffortLevel;
  lensPreference: LensMode;
  interfaceLayout: LensMode;
  autonomyLevel: AutonomyLevel;
  strictSourcesOnly: boolean;
  reviewOutlineFirst: boolean;
  themeMode: ThemeSurface;
  fontSize: FontScale;
  language: AppLanguage;
  enableChartsAndDiagrams: boolean;
  enableFileCreation: boolean;
  preferredMicDeviceId: string;
  voicePreference: string;
  muteLiveVoiceSpeech: boolean;
  globalHotkey: string;
  appshotHotkey: string;
  keepInTray: boolean;
  hasCompletedLaunch: boolean;
  toolPermissions: Record<string, boolean>;
  disabledTools: Record<string, string[]>;
}

export interface AppInfo {
  name: string;
  company: string;
  version: string;
  platform: string;
  runtime: string;
  storageEngine: string;
}

export interface ChatEngineResponse {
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
  studioArtifact?: StudioArtifact;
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
        lifecycle: HookLifecycleEvent;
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
  | { type: 'studio_artifact'; artifact: StudioArtifact }
  | { type: 'approval_required'; request: WriteApprovalRequest }
  | { type: 'approval_resolved'; approvalId: string; approved: boolean }
  | { type: 'memory_updated'; updates: MemoryUpdateNotice[] }
  | { type: 'done'; result: ChatEngineResponse }
  | { type: 'error'; message: string };

export interface ControlStatusEvent {
  active: boolean;
  mode: 'idle' | 'guiding' | 'executing' | 'aborted';
  phase?: 'idle' | 'observe' | 'think' | 'act' | 'verify' | 'recover' | 'aborted';
  step?: number;
  maxSteps?: number;
  message: string;
}

export interface ToolActionResult {
  ok: boolean;
  tool: 'research' | 'code' | 'workspace' | 'control';
  message?: string;
  modeHint?: 'research' | 'code' | 'workspace';
  attachment?: AttachmentItem;
  workspaceSummary?: WorkspaceIndexSummary;
  openOverlay?: boolean;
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
    }) => Promise<UserProfile | null>;
    signOut: () => Promise<void>;
  };
  usage: {
    getSummary: () => Promise<UsageSummary | null>;
  };
  engine: {
    startStream: (request: {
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
      browserContext?: BrowserPageContext | null;
      isTemporary?: boolean;
      modeHint?: 'research' | 'code' | 'workspace' | null;
      attachments: AttachmentItem[];
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    }) => Promise<ChatEngineResponse>;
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
    getConversations: (query?: string) => Promise<Conversation[]>;
    saveConversation: (conversation: Conversation) => Promise<void>;
    renameConversation: (id: string, title: string) => Promise<void>;
    togglePinConversation: (id: string, pinned: boolean) => Promise<void>;
    deleteConversation: (id: string) => Promise<void>;
    getMemories: () => Promise<MemoryItem[]>;
    getSettings: () => Promise<KimaSettings>;
    saveSettings: (
      settings: Partial<KimaSettings>
    ) => Promise<{ settings: KimaSettings | null; hotkeyApplied: boolean }>;
  };
  projects: {
    list: () => Promise<ProjectItem[]>;
    pickFolder: () => Promise<string | null>;
    save: (input: {
      id?: string;
      name: string;
      description: string;
      workspaceRoot: string | null;
      instructions: string;
    }) => Promise<ProjectItem>;
    reindex: (projectId: string) => Promise<ProjectItem | null>;
    delete: (projectId: string) => Promise<void>;
  };
  mcp: {
    listServers: () => Promise<McpServerState[]>;
    connect: (req: {
      serverId: string;
      transport?: McpTransportKind;
      command?: string;
      args?: string[];
      url?: string;
      secretValue?: string;
      secretKeyName?: string;
      useOAuth?: boolean;
    }) => Promise<McpServerState | null>;
    disconnect: (serverId: string) => Promise<McpServerState[]>;
    testConnection: (serverId: string) => Promise<McpTestResult>;
    toggleTool: (
      serverId: string,
      toolName: string,
      enabled: boolean
    ) => Promise<McpServerState[]>;
    addCustom: (req: {
      name: string;
      transport: Exclude<McpTransportKind, 'native'>;
      command?: string;
      args?: string[];
      url?: string;
      secretValue?: string;
      secretKind?: 'bearer' | 'env';
      secretKeyName?: string;
    }) => Promise<McpServerState>;
    removeCustom: (serverId: string) => Promise<McpServerState[]>;
    listSkills: () => Promise<McpSkillItem[]>;
    toggleSkill: (skillId: string, enabled: boolean) => Promise<McpSkillItem[]>;
  };
  workspace: {
    getOverview: () => Promise<WorkspaceOverview | null>;
    searchFiles: (query?: string, limit?: number) => Promise<WorkspaceFileEntry[]>;
    listTree: (folderPath: string, depth?: number) => Promise<WorkspaceTreeNode[]>;
    readRules: (folderPath: string) => Promise<string>;
  };
  pulse: {
    getAlerts: () => Promise<PulseAlert[]>;
  };
  notebook: {
    generateBrief: (attachments: AttachmentItem[]) => Promise<NotebookSourceBrief>;
    saveNote: (input: {
      projectId?: string | null;
      conversationId?: string | null;
      title: string;
      content: string;
    }) => Promise<ProjectNoteItem>;
    listNotes: (projectId?: string | null) => Promise<ProjectNoteItem[]>;
  };
  skills: {
    listRecorded: () => Promise<RecordedSkillItem[]>;
    saveRecorded: (input: {
      name: string;
      description: string;
      steps: string[];
    }) => Promise<RecordedSkillItem>;
    saveFromMessage: (req: {
      name?: string;
      userPrompt: string;
      assistantReply: string;
      workedSteps?: WorkedStepItem[];
    }) => Promise<RecordedSkillItem | null>;
    deleteRecorded: (id: string) => Promise<void>;
  };
  styles: {
    getProfiles: () => Promise<StyleProfiles>;
    saveProfiles: (profiles: Partial<StyleProfiles>) => Promise<StyleProfiles>;
  };
  code: {
    getGitStatus: (folderPath: string) => Promise<GitWorkspaceStatus>;
    getGitDiff: (req: {
      folderPath: string;
      targetFile?: string;
    }) => Promise<CodeDiffPayload | null>;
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
    probeUrl: (targetUrl: string) => Promise<{ ok: boolean; status: number }>;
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
    }) => Promise<CodeCheckpointItem>;
    listCheckpoints: (folderPath: string) => Promise<CodeCheckpointItem[]>;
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
    run: (
      tool: 'research' | 'code' | 'workspace' | 'control',
      options?: { directoryPath?: string }
    ) => Promise<ToolActionResult>;
  };
  overlay: {
    toggle: () => void;
    show: () => void;
    hide: () => void;
    setIgnoreMouseEvents: (ignore: boolean, forward?: boolean) => void;
  };
  control: {
    runGoal: (req: {
      goal: string;
      mode: 'guide' | 'execute';
      speakEnabled: boolean;
    }) => Promise<{ reply: string; aborted: boolean }>;
    abort: () => void;
    speak: (text: string) => Promise<void>;
    stopSpeak: () => Promise<void>;
    snapshot: (includeImage?: boolean) => Promise<{
      ok: boolean;
      activeWindow: string;
      windows: string[];
    } | null>;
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
      keyframes?: VideoKeyframe[];
    }) => Promise<AttachmentItem>;
    inspectPath: (req: {
      filePath: string;
      conversationId?: string | null;
      thumbnailDataUrl?: string;
      durationSec?: number;
      width?: number;
      height?: number;
      keyframes?: VideoKeyframe[];
    }) => Promise<AttachmentItem>;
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
    }) => Promise<AttachmentItem>;
    captureAppshot: (req?: { conversationId?: string | null }) => Promise<AttachmentItem>;
    onAppshotCaptured: (callback: (att: AttachmentItem) => void) => () => void;
    inspectYoutube: (req: {
      url: string;
      conversationId?: string | null;
    }) => Promise<AttachmentItem>;
  };
  studio: {
    listArtifacts: (query?: string) => Promise<StudioArtifact[]>;
    getArtifact: (id: string) => Promise<StudioArtifact | null>;
    saveArtifact: (input: {
      id?: string;
      title: string;
      kind: StudioArtifactKind;
      tag?: string;
      projectId?: string | null;
      conversationId?: string | null;
      content: string;
      slides?: SlideCardItem[];
      codeDiff?: CodeDiffPayload;
      summary?: string;
    }) => Promise<StudioArtifact>;
    revertVersion: (
      artifactId: string,
      versionNumber: number
    ) => Promise<StudioArtifact | null>;
    deleteArtifact: (artifactId: string) => Promise<void>;
    addComment: (input: {
      artifactId: string;
      versionNumber: number;
      targetText: string;
      author: 'KIMA' | 'User';
      body: string;
      suggestedReplacement?: string;
    }) => Promise<ArtifactComment>;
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
    }) => Promise<PinCommentItem>;
    listPinComments: (artifactId: string) => Promise<PinCommentItem[]>;
    resolvePinComment: (id: string) => Promise<void>;
    aiTransform: (req: {
      artifactId: string;
      action:
        | 'inline_edit'
        | 'suggest_edits'
        | 'shorter'
        | 'longer'
        | 'simpler'
        | 'deeper'
        | 'polish'
        | 'tone_formal'
        | 'tone_creative'
        | 'tone_concise'
        | 'slide_comment';
      instruction: string;
      selectedText?: string;
      fullContent: string;
      slideIndex?: number;
      slides?: SlideCardItem[];
    }) => Promise<{
      ok: boolean;
      updatedContent?: string;
      updatedSlides?: SlideCardItem[];
      suggestions?: ArtifactComment[];
      error?: string;
    }>;
    applyDiff: (req: {
      filePath: string;
      modifiedContent: string;
      projectId?: string | null;
    }) => Promise<{
      ok: boolean;
      backupId?: string;
      error?: string;
      unifiedDiff?: string;
    }>;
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
      workbook: SheetWorkbookData;
    }) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
    popOutWindow: (artifactId: string) => Promise<boolean>;
    dockBackWindow: (artifactId: string) => Promise<boolean>;
    onDockBack: (callback: (artifactId: string) => void) => () => void;
  };
  scheduler: {
    listTasks: () => Promise<ScheduledTaskItem[]>;
    createTask: (input: {
      name: string;
      prompt: string;
      frequency: ScheduleFrequency;
      timeOfDay: string;
      dayOfWeek?: number;
      notifyOnComplete: boolean;
    }) => Promise<ScheduledTaskItem>;
    toggleTask: (taskId: string, enabled: boolean) => Promise<ScheduledTaskItem | null>;
    deleteTask: (taskId: string) => Promise<void>;
    runNow: (taskId: string) => Promise<TaskRunLog>;
    listRuns: (taskId: string) => Promise<TaskRunLog[]>;
    onTaskCompleted: (
      callback: (evt: { task: ScheduledTaskItem; run: TaskRunLog }) => void
    ) => () => void;
  };
}

declare global {
  interface Window {
    kimaAPI?: KimaDesktopAPI;
  }
}
