import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import type { McpCategory } from './mcp/mcpTypes';
import type {
  AutonomyLevel,
  BrowserAgentActionLog,
  CitationPill,
  ClarificationCardData,
  EffortLevel,
  ExecutionTraceSummary,
  ExplorationGroup,
  GoalProgressSnapshot,
  HookEventNotice,
  InlineDiffCardData,
  LensMode,
  LivePreviewCardData,
  LiveProgressChecklistItem,
  MemoryItem,
  MemoryUpdateNotice,
  SkillAuditEntry,
  SubAgentRecord,
  TeamMemberMessage,
  ThinkingTrace,
  WorkedStepItem,
  WorkspaceFileRecord,
} from './engine/types';
import {
  DEFAULT_FEATURE_FLAGS,
  sanitizeFeatureFlags,
  type KimaFeatureFlags,
} from './runtime/featureFlags';
import type { CodebaseSymbolRecord } from './services/codebaseIndexer';
import type { PersistentGoalRecord } from './services/goalEngine';
import type { AgentHookRule, HookAuditEntry, HookLifecycleEvent } from './services/hooksEngine';

interface SqliteStatement {
  run: (...params: Array<string | number | null>) => void;
  get: (...params: Array<string | number | null>) => Record<string, unknown> | undefined;
  all: (...params: Array<string | number | null>) => Array<Record<string, unknown>>;
}

interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
  close: () => void;
}

interface NodeSqliteModule {
  DatabaseSync: new (location: string) => SqliteDatabase;
}

export type AttachmentCategory =
  | 'document'
  | 'data'
  | 'presentation'
  | 'code_archive'
  | 'image'
  | 'media';

export interface StoredAttachment {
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
  keyframes?: Array<{ timeLabel: string; base64Jpeg: string }>;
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

export interface StoredCheckpointItem {
  id: string;
  folderPath: string;
  label: string;
  snapshotJson: string;
  filesCount: number;
  createdAt: number;
}

export interface StoredStyleProfiles {
  aboutMe: string;
  brandVoice: string;
  workingPreferences: string;
}

export interface StoredProjectNote {
  id: string;
  projectId?: string | null;
  conversationId?: string | null;
  title: string;
  content: string;
  createdAt: number;
}

export interface StoredRecordedSkill {
  id: string;
  name: string;
  description: string;
  steps: string[];
  createdAt: number;
}

export interface StoredSlideCardItem {
  id: string;
  title: string;
  subtitle?: string;
  bullets: string[];
  layout: 'cover' | 'bullets' | 'cards' | 'split';
  theme: 'pine' | 'charcoal' | 'editorial' | 'midnight' | 'slate';
  speakerNotes?: string;
}

export interface StoredCodeDiffPayload {
  filePath: string;
  originalContent: string;
  modifiedContent: string;
  unifiedDiff: string;
  additions: number;
  deletions: number;
  applied?: boolean;
  backupId?: string;
}

export interface StoredArtifactComment {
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

export interface StoredArtifactVersion {
  id: string;
  artifactId: string;
  versionNumber: number;
  content: string;
  slides?: StoredSlideCardItem[];
  codeDiff?: StoredCodeDiffPayload;
  summary?: string;
  createdAt: number;
}

export interface StoredStudioArtifact {
  id: string;
  title: string;
  kind: StudioArtifactKind;
  tag?: string;
  projectId?: string | null;
  conversationId?: string | null;
  currentVersion: number;
  versions: StoredArtifactVersion[];
  comments: StoredArtifactComment[];
  createdAt: number;
  updatedAt: number;
}

export type ScheduleFrequency = 'hourly' | 'daily' | 'weekly' | 'once';

export interface StoredScheduledTask {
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

export interface StoredTaskRun {
  id: string;
  taskId: string;
  status: 'running' | 'success' | 'error';
  summary: string;
  outputPreview: string;
  startedAt: number;
  finishedAt: number;
}

export interface StoredAttachmentRecord {
  id: string;
  conversationId: string | null;
  name: string;
  extension: string;
  mimeType: string;
  category: AttachmentCategory;
  badgeLabel: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  durationSec?: number;
  magicVerified: boolean;
  extractedSummary: string;
  createdAt: number;
}

export interface StoredMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  modelId: string;
  thinking?: ThinkingTrace;
  memoryUpdates?: MemoryUpdateNotice[];
  attachments?: StoredAttachment[];
  subAgents?: SubAgentRecord[];
  citations?: CitationPill[];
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
  createdAt: number;
}

export interface StoredConversation {
  id: string;
  title: string;
  pinned?: boolean;
  archived?: boolean;
  unread?: boolean;
  manualOrder?: number;
  projectId?: string | null;
  workspaceMode?: 'chat' | 'cowork' | 'code';
  lensPreference?: LensMode;
  folderPath?: string | null;
  gitBranch?: string | null;
  worktreePath?: string | null;
  parentConversationId?: string | null;
  branchedFromTitle?: string | null;
  isSubagent?: boolean;
  messages: StoredMessage[];
  updatedAt: number;
}

export interface StoredApprovalRule {
  id: string;
  actionSignature: string;
  scope: 'conversation' | 'global';
  conversationId?: string | null;
  createdAt: number;
}

export interface StoredWorktree {
  id: string;
  repoRoot: string;
  branchName: string;
  worktreePath: string;
  createdAt: number;
}

export interface StoredBrowserVerificationRun {
  id: string;
  conversationId?: string | null;
  url: string;
  title: string;
  status: string;
  consoleErrorsCount: number;
  screenshotDataUrl?: string;
  createdAt: number;
}

export interface StoredPinComment {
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

export type WorkType =
  | 'Software engineer'
  | 'Game developer'
  | 'Designer'
  | 'Other';

export interface StoredUserProfile {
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

export interface StoredProject {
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

export interface StoredMcpServer {
  id: string;
  name: string;
  category: McpCategory;
  transport: 'native' | 'stdio' | 'http' | 'sse';
  command?: string;
  args?: string[];
  url?: string;
  encryptedSecretsB64?: string;
  encryptedOAuthB64?: string;
  connectedAccount?: string;
  grantedScopes?: string[];
  enabled: boolean;
  isCustom: boolean;
  lastError?: string | null;
  updatedAt: number;
}

export interface StoredMcpSkill {
  id: string;
  enabled: boolean;
  updatedAt: number;
}

export type ThemeSurface = 'dark' | 'graphite' | 'contrast';
export type FontScale = 'compact' | 'default' | 'comfortable';
export type AppLanguage = 'en' | 'ar';

export interface StoredSettings {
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

const VALID_EFFORTS = new Set<EffortLevel>([
  'low',
  'medium',
  'high',
  'extra',
  'max',
]);

const DEFAULT_SETTINGS: StoredSettings = {
  selectedModelId: 'kima-pro',
  effortLevel: 'medium',
  lensPreference: 'developer',
  interfaceLayout: 'developer',
  autonomyLevel: 'default',
  strictSourcesOnly: false,
  reviewOutlineFirst: false,
  themeMode: 'dark',
  fontSize: 'default',
  language: 'en',
  enableChartsAndDiagrams: true,
  enableFileCreation: true,
  preferredMicDeviceId: 'default',
  voicePreference: 'Zephyr',
  muteLiveVoiceSpeech: false,
  globalHotkey: 'Alt+Space',
  appshotHotkey: 'Ctrl+Shift+Space',
  keepInTray: true,
  hasCompletedLaunch: false,
  toolPermissions: {},
  disabledTools: {},
};

export class LocalSqliteStorage {
  private db: SqliteDatabase;
  private userDataDir: string;

  constructor(userDataDir: string) {
    this.userDataDir = userDataDir;
    fs.mkdirSync(userDataDir, { recursive: true });
    const dbPath = path.join(userDataDir, 'kima_local.db');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sqlite = require('node:sqlite') as NodeSqliteModule;
    this.db = new sqlite.DatabaseSync(dbPath);
    this.initSchema();
  }

  getUserDataDir(): string {
    return this.userDataDir;
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all();
    const exists = cols.some((c) => String(c.name) === column);
    if (!exists) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
    }
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;
      PRAGMA cache_size = -32000;

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        model_id TEXT NOT NULL,
        thinking_json TEXT,
        memory_updates_json TEXT,
        attachments_json TEXT,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        fact_key TEXT NOT NULL,
        fact_value TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        source_conversation_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workspace_files (
        id TEXT PRIMARY KEY,
        workspace_root TEXT NOT NULL,
        relative_path TEXT NOT NULL,
        extension TEXT NOT NULL,
        summary TEXT NOT NULL,
        symbols TEXT NOT NULL,
        content_preview TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_profiles (
        id TEXT PRIMARY KEY,
        auth_mode TEXT NOT NULL,
        name TEXT NOT NULL,
        call_name TEXT NOT NULL,
        email TEXT NOT NULL,
        avatar_url TEXT NOT NULL,
        work_type TEXT NOT NULL DEFAULT 'Software engineer',
        greet_by_name INTEGER NOT NULL DEFAULT 1,
        encrypted_tokens_b64 TEXT,
        is_active INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        workspace_root TEXT,
        instructions TEXT NOT NULL,
        files_indexed INTEGER NOT NULL DEFAULT 0,
        detected_stack_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS mcp_servers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        transport TEXT NOT NULL,
        command TEXT,
        args_json TEXT NOT NULL DEFAULT '[]',
        url TEXT,
        encrypted_secrets_b64 TEXT,
        enabled INTEGER NOT NULL DEFAULT 0,
        is_custom INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS mcp_skills (
        id TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL DEFAULT 1,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS usage_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        model_id TEXT NOT NULL,
        effort_level TEXT NOT NULL,
        tier_id TEXT NOT NULL,
        prompt_tokens INTEGER NOT NULL,
        completion_tokens INTEGER NOT NULL,
        total_tokens INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_usage_logs_user_time
      ON usage_logs(user_id, created_at);

      CREATE TABLE IF NOT EXISTS artifacts (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        kind TEXT NOT NULL,
        tag TEXT,
        project_id TEXT,
        conversation_id TEXT,
        body_preview TEXT NOT NULL DEFAULT '',
        current_version INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS artifact_versions (
        id TEXT PRIMARY KEY,
        artifact_id TEXT NOT NULL,
        version_number INTEGER NOT NULL,
        content TEXT NOT NULL,
        slides_json TEXT,
        code_diff_json TEXT,
        summary TEXT,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (artifact_id) REFERENCES artifacts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS artifact_comments (
        id TEXT PRIMARY KEY,
        artifact_id TEXT NOT NULL,
        version_number INTEGER NOT NULL,
        target_text TEXT NOT NULL,
        author TEXT NOT NULL,
        body TEXT NOT NULL,
        suggested_replacement TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL,
        FOREIGN KEY (artifact_id) REFERENCES artifacts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS attachments (
        id TEXT PRIMARY KEY,
        conversation_id TEXT,
        name TEXT NOT NULL,
        extension TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        category TEXT NOT NULL,
        badge_label TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        width INTEGER,
        height INTEGER,
        duration_sec REAL,
        magic_verified INTEGER NOT NULL DEFAULT 0,
        extracted_summary TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS scheduled_tasks (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        prompt TEXT NOT NULL,
        frequency TEXT NOT NULL,
        time_of_day TEXT NOT NULL,
        day_of_week INTEGER,
        next_run_at INTEGER NOT NULL,
        last_run_at INTEGER,
        enabled INTEGER NOT NULL DEFAULT 1,
        notify_on_complete INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS task_runs (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        status TEXT NOT NULL,
        summary TEXT NOT NULL,
        output_preview TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        finished_at INTEGER NOT NULL,
        FOREIGN KEY (task_id) REFERENCES scheduled_tasks(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS workspace_checkpoints (
        id TEXT PRIMARY KEY,
        folder_path TEXT NOT NULL,
        label TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        files_count INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS style_profiles (
        key TEXT PRIMARY KEY,
        content TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_notes (
        id TEXT PRIMARY KEY,
        project_id TEXT,
        conversation_id TEXT,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS recorded_skills (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        steps_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS automations (
        id TEXT PRIMARY KEY,
        task_id TEXT,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'idle',
        last_summary TEXT,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS clarification_cards (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        answers_json TEXT,
        skipped INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS approval_rules (
        id TEXT PRIMARY KEY,
        action_signature TEXT NOT NULL,
        scope TEXT NOT NULL,
        conversation_id TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS browser_verification_runs (
        id TEXT PRIMARY KEY,
        conversation_id TEXT,
        url TEXT NOT NULL,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        console_errors_count INTEGER NOT NULL DEFAULT 0,
        screenshot_data_url TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS worktrees (
        id TEXT PRIMARY KEY,
        repo_root TEXT NOT NULL,
        branch_name TEXT NOT NULL,
        worktree_path TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pin_comments (
        id TEXT PRIMARY KEY,
        artifact_id TEXT NOT NULL,
        element_label TEXT NOT NULL,
        element_selector TEXT NOT NULL,
        anchor_x REAL NOT NULL DEFAULT 0.5,
        anchor_y REAL NOT NULL DEFAULT 0.5,
        comment_text TEXT NOT NULL,
        resolved INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS codebase_symbols (
        id TEXT PRIMARY KEY,
        workspace_root TEXT NOT NULL,
        relative_path TEXT NOT NULL,
        extension TEXT NOT NULL,
        components_json TEXT NOT NULL DEFAULT '[]',
        functions_json TEXT NOT NULL DEFAULT '[]',
        types_json TEXT NOT NULL DEFAULT '[]',
        routes_json TEXT NOT NULL DEFAULT '[]',
        summary TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_hooks (
        id TEXT PRIMARY KEY,
        event TEXT NOT NULL,
        name TEXT NOT NULL,
        tool_pattern TEXT NOT NULL,
        match_pattern TEXT NOT NULL,
        action TEXT NOT NULL,
        reason TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS hook_audit_logs (
        id TEXT PRIMARY KEY,
        conversation_id TEXT,
        event TEXT NOT NULL,
        tool_name TEXT NOT NULL,
        decision TEXT NOT NULL,
        rule_name TEXT,
        reason TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_goals (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        title TEXT NOT NULL,
        folder_path TEXT,
        status TEXT NOT NULL,
        milestones_json TEXT NOT NULL,
        current_round INTEGER NOT NULL DEFAULT 0,
        max_rounds INTEGER NOT NULL DEFAULT 28,
        max_minutes INTEGER NOT NULL DEFAULT 10,
        resume_hint TEXT,
        started_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);

    this.ensureColumn('conversations', 'pinned', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('conversations', 'project_id', 'TEXT');
    this.ensureColumn('conversations', 'workspace_mode', "TEXT NOT NULL DEFAULT 'chat'");
    this.ensureColumn('conversations', 'lens_preference', "TEXT NOT NULL DEFAULT 'developer'");
    this.ensureColumn('conversations', 'folder_path', 'TEXT');
    this.ensureColumn('conversations', 'git_branch', 'TEXT');
    this.ensureColumn('conversations', 'worktree_path', 'TEXT');
    this.ensureColumn('conversations', 'parent_conversation_id', 'TEXT');
    this.ensureColumn('conversations', 'branched_from_title', 'TEXT');
    this.ensureColumn('conversations', 'is_subagent', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('conversations', 'is_archived', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('conversations', 'is_unread', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('conversations', 'manual_order', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('messages', 'thinking_json', 'TEXT');
    this.ensureColumn('messages', 'memory_updates_json', 'TEXT');
    this.ensureColumn('messages', 'subagents_json', 'TEXT');
    this.ensureColumn('messages', 'citations_json', 'TEXT');
    this.ensureColumn('messages', 'steps_json', 'TEXT');
    this.ensureColumn('messages', 'explorations_json', 'TEXT');
    this.ensureColumn('messages', 'diffs_json', 'TEXT');
    this.ensureColumn('messages', 'live_preview_json', 'TEXT');
    this.ensureColumn('messages', 'execution_trace_json', 'TEXT');
    this.ensureColumn('messages', 'browser_actions_json', 'TEXT');
    this.ensureColumn('messages', 'team_messages_json', 'TEXT');
    this.ensureColumn('messages', 'goal_progress_json', 'TEXT');
    this.ensureColumn('messages', 'hook_events_json', 'TEXT');
    this.ensureColumn('messages', 'checkpoint_id', 'TEXT');
    this.ensureColumn('messages', 'clarification_json', 'TEXT');
    this.ensureColumn('messages', 'skills_audit_json', 'TEXT');
    this.ensureColumn('messages', 'checklist_json', 'TEXT');
    this.ensureColumn('messages', 'compacted', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('mcp_servers', 'encrypted_oauth_b64', 'TEXT');
    this.ensureColumn('mcp_servers', 'connected_account', 'TEXT');
    this.ensureColumn('mcp_servers', 'granted_scopes_json', "TEXT NOT NULL DEFAULT '[]'");

    this.db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS artifacts_fts USING fts5(
        title,
        tag,
        body_preview,
        content='artifacts',
        content_rowid='rowid'
      );

      CREATE TRIGGER IF NOT EXISTS artifacts_fts_ai AFTER INSERT ON artifacts BEGIN
        INSERT INTO artifacts_fts(rowid, title, tag, body_preview)
        VALUES (new.rowid, new.title, COALESCE(new.tag, ''), new.body_preview);
      END;

      CREATE TRIGGER IF NOT EXISTS artifacts_fts_ad AFTER DELETE ON artifacts BEGIN
        INSERT INTO artifacts_fts(artifacts_fts, rowid, title, tag, body_preview)
        VALUES ('delete', old.rowid, old.title, COALESCE(old.tag, ''), old.body_preview);
      END;

      CREATE TRIGGER IF NOT EXISTS artifacts_fts_au AFTER UPDATE ON artifacts BEGIN
        INSERT INTO artifacts_fts(artifacts_fts, rowid, title, tag, body_preview)
        VALUES ('delete', old.rowid, old.title, COALESCE(old.tag, ''), old.body_preview);
        INSERT INTO artifacts_fts(rowid, title, tag, body_preview)
        VALUES (new.rowid, new.title, COALESCE(new.tag, ''), new.body_preview);
      END;
    `);

    this.db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
        fact_key,
        fact_value,
        category,
        content='memories',
        content_rowid='rowid'
      );

      CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
        INSERT INTO memories_fts(rowid, fact_key, fact_value, category)
        VALUES (new.rowid, new.fact_key, new.fact_value, new.category);
      END;

      CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
        INSERT INTO memories_fts(memories_fts, rowid, fact_key, fact_value, category)
        VALUES ('delete', old.rowid, old.fact_key, old.fact_value, old.category);
      END;

      CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
        INSERT INTO memories_fts(memories_fts, rowid, fact_key, fact_value, category)
        VALUES ('delete', old.rowid, old.fact_key, old.fact_value, old.category);
        INSERT INTO memories_fts(rowid, fact_key, fact_value, category)
        VALUES (new.rowid, new.fact_key, new.fact_value, new.category);
      END;

      CREATE VIRTUAL TABLE IF NOT EXISTS workspace_files_fts USING fts5(
        relative_path,
        summary,
        symbols,
        content_preview,
        content='workspace_files',
        content_rowid='rowid'
      );

      CREATE TRIGGER IF NOT EXISTS workspace_files_ai AFTER INSERT ON workspace_files BEGIN
        INSERT INTO workspace_files_fts(rowid, relative_path, summary, symbols, content_preview)
        VALUES (new.rowid, new.relative_path, new.summary, new.symbols, new.content_preview);
      END;

      CREATE TRIGGER IF NOT EXISTS workspace_files_ad AFTER DELETE ON workspace_files BEGIN
        INSERT INTO workspace_files_fts(workspace_files_fts, rowid, relative_path, summary, symbols, content_preview)
        VALUES ('delete', old.rowid, old.relative_path, old.summary, old.symbols, old.content_preview);
      END;

      CREATE VIRTUAL TABLE IF NOT EXISTS codebase_symbols_fts USING fts5(
        relative_path,
        summary,
        components_json,
        functions_json,
        types_json,
        routes_json,
        content='codebase_symbols',
        content_rowid='rowid'
      );

      CREATE TRIGGER IF NOT EXISTS codebase_symbols_ai AFTER INSERT ON codebase_symbols BEGIN
        INSERT INTO codebase_symbols_fts(rowid, relative_path, summary, components_json, functions_json, types_json, routes_json)
        VALUES (new.rowid, new.relative_path, new.summary, new.components_json, new.functions_json, new.types_json, new.routes_json);
      END;

      CREATE TRIGGER IF NOT EXISTS codebase_symbols_ad AFTER DELETE ON codebase_symbols BEGIN
        INSERT INTO codebase_symbols_fts(codebase_symbols_fts, rowid, relative_path, summary, components_json, functions_json, types_json, routes_json)
        VALUES ('delete', old.rowid, old.relative_path, old.summary, old.components_json, old.functions_json, old.types_json, old.routes_json);
      END;
    `);

    this.runStartupMigration();
  }

  private runStartupMigration(): void {
    // Always enforce removal of deprecated legacy chat connector rows
    this.db
      .prepare(
        "DELETE FROM mcp_servers WHERE lower(id) = ('dis' || 'cord') OR lower(name) LIKE ('%dis' || 'cord%')"
      )
      .run();

    const row = this.db
      .prepare('SELECT value_json FROM settings WHERE key = ? LIMIT 1')
      .get('migration_v2_auth_mcp_clean');

    if (row) return;

    // One-time cleanup: clear stale fake/unverified connector states so every service starts "Not connected"
    this.db.exec(`
      UPDATE mcp_servers
      SET enabled = 0,
          last_error = NULL,
          connected_account = NULL,
          granted_scopes_json = '[]';
    `);

    // Reset auto-enabled tool permissions and disabled tools map
    this.db
      .prepare(
        `INSERT INTO settings (key, value_json)
         VALUES ('toolPermissions', '{}')
         ON CONFLICT(key) DO UPDATE SET value_json = '{}'`
      )
      .run();
    this.db
      .prepare(
        `INSERT INTO settings (key, value_json)
         VALUES ('disabledTools', '{}')
         ON CONFLICT(key) DO UPDATE SET value_json = '{}'`
      )
      .run();

    this.db
      .prepare(
        `INSERT INTO settings (key, value_json)
         VALUES ('migration_v2_auth_mcp_clean', 'true')
         ON CONFLICT(key) DO UPDATE SET value_json = 'true'`
      )
      .run();

    const v6Row = this.db
      .prepare('SELECT value_json FROM settings WHERE key = ? LIMIT 1')
      .get('migration_v6_clean_demo_artifacts');
    if (!v6Row) {
      this.db.exec(`
        DELETE FROM artifacts
        WHERE title IN ('The Value of Design', 'Telemetry Widget', 'KIMA Launch Deck', 'config.ts Patch')
           OR body_preview LIKE '%antigravity\\\\brain%'
           OR body_preview LIKE '%antigravity/brain%'
           OR body_preview LIKE '%v5_test_project%';

        DELETE FROM scheduled_tasks
        WHERE name = 'Daily Security & Repo Digest'
           OR prompt LIKE '%verify workspace health%';

        DELETE FROM projects
        WHERE workspace_root LIKE '%antigravity\\\\brain%'
           OR workspace_root LIKE '%antigravity/brain%'
           OR workspace_root LIKE '%v5_test_project%';

        DELETE FROM memories
        WHERE fact_value LIKE '%antigravity\\\\brain%'
           OR fact_value LIKE '%antigravity/brain%'
           OR fact_value LIKE '%v5_test_project%';

        DELETE FROM attachments
        WHERE name IN (
          'design-notes.pdf', 'q4-metrics.csv', 'launch-kit.zip',
          'product-tour.mp4', 'hero-preview.png', 'architecture-brief.pdf',
          'metrics-q4.csv', 'demo-clip.mp4'
        );
      `);
      this.db
        .prepare(
          `INSERT INTO settings (key, value_json)
           VALUES ('migration_v6_clean_demo_artifacts', 'true')
           ON CONFLICT(key) DO UPDATE SET value_json = 'true'`
        )
        .run();
    }
  }

  listConversations(searchQuery = ''): StoredConversation[] {
    const cleanQuery = searchQuery.trim().toLowerCase();
    const convRows = this.db
      .prepare(
        `SELECT id, title, pinned, is_archived, is_unread, manual_order, project_id, workspace_mode, lens_preference, folder_path, git_branch, worktree_path, parent_conversation_id, branched_from_title, is_subagent, updated_at
         FROM conversations
         ORDER BY pinned DESC, updated_at DESC`
      )
      .all();

    const msgStmt = this.db.prepare(
      `SELECT id, role, content, model_id, thinking_json, memory_updates_json, attachments_json, subagents_json, citations_json,
              steps_json, explorations_json, diffs_json, live_preview_json, execution_trace_json, browser_actions_json, team_messages_json, goal_progress_json, hook_events_json, checkpoint_id, clarification_json, skills_audit_json, checklist_json, compacted, created_at
       FROM messages
       WHERE conversation_id = ?
       ORDER BY created_at ASC`
    );

    const safeJson = <T>(raw: unknown): T | undefined => {
      if (!raw) return undefined;
      try {
        return JSON.parse(String(raw)) as T;
      } catch {
        return undefined;
      }
    };

    const results: StoredConversation[] = [];
    for (const row of convRows) {
      const convId = String(row.id);
      const title = String(row.title);
      const msgRows = msgStmt.all(convId);
      const messages: StoredMessage[] = msgRows.map((m) => ({
        id: String(m.id),
        role: m.role === 'user' ? 'user' : 'assistant',
        content: String(m.content),
        modelId: String(m.model_id),
        thinking: safeJson<ThinkingTrace>(m.thinking_json),
        memoryUpdates: safeJson<MemoryUpdateNotice[]>(m.memory_updates_json),
        attachments: safeJson<StoredAttachment[]>(m.attachments_json),
        subAgents: safeJson<SubAgentRecord[]>(m.subagents_json),
        citations: safeJson<CitationPill[]>(m.citations_json),
        explorations: safeJson<ExplorationGroup>(m.explorations_json),
        workedSteps: safeJson<WorkedStepItem[]>(m.steps_json),
        inlineDiffs: safeJson<InlineDiffCardData[]>(m.diffs_json),
        livePreviews: safeJson<LivePreviewCardData[]>(m.live_preview_json),
        executionTrace: safeJson<ExecutionTraceSummary>(m.execution_trace_json),
        browserActions: safeJson<BrowserAgentActionLog[]>(m.browser_actions_json),
        teamMessages: safeJson<TeamMemberMessage[]>(m.team_messages_json),
        goalProgress: safeJson<GoalProgressSnapshot>(m.goal_progress_json),
        hookEvents: safeJson<HookEventNotice[]>(m.hook_events_json),
        checkpointId: m.checkpoint_id ? String(m.checkpoint_id) : undefined,
        clarificationCard: safeJson<ClarificationCardData>(m.clarification_json),
        checklist: safeJson<LiveProgressChecklistItem[]>(m.checklist_json),
        skillsAudit: safeJson<SkillAuditEntry[]>(m.skills_audit_json),
        compacted: Boolean(Number(m.compacted ?? 0)),
        createdAt: Number(m.created_at),
      }));

      if (cleanQuery) {
        const matchesTitle = title.toLowerCase().includes(cleanQuery);
        const matchesMessages = messages.some((m) =>
          m.content.toLowerCase().includes(cleanQuery)
        );
        if (!matchesTitle && !matchesMessages) continue;
      }

      const rawMode = row.workspace_mode ? String(row.workspace_mode) : 'chat';
      const workspaceMode =
        rawMode === 'cowork' || rawMode === 'code' ? rawMode : 'chat';
      const rawLens = row.lens_preference ? String(row.lens_preference) : 'developer';
      const lensPreference: LensMode = rawLens === 'knowledge' ? 'knowledge' : 'developer';

      results.push({
        id: convId,
        title,
        pinned: Boolean(Number(row.pinned)),
        archived: Boolean(Number(row.is_archived ?? 0)),
        unread: Boolean(Number(row.is_unread ?? 0)),
        manualOrder: Number(row.manual_order ?? 0),
        projectId: row.project_id ? String(row.project_id) : null,
        workspaceMode,
        lensPreference,
        folderPath: row.folder_path ? String(row.folder_path) : null,
        gitBranch: row.git_branch ? String(row.git_branch) : null,
        worktreePath: row.worktree_path ? String(row.worktree_path) : null,
        parentConversationId: row.parent_conversation_id
          ? String(row.parent_conversation_id)
          : null,
        branchedFromTitle: row.branched_from_title
          ? String(row.branched_from_title)
          : null,
        isSubagent: Boolean(Number(row.is_subagent)),
        updatedAt: Number(row.updated_at),
        messages,
      });
    }

    return results;
  }

  saveConversation(conversation: StoredConversation): void {
    this.db.exec('BEGIN TRANSACTION;');
    try {
      this.db
        .prepare(
          `INSERT INTO conversations (id, title, pinned, is_archived, is_unread, manual_order, project_id, workspace_mode, lens_preference, folder_path, git_branch, worktree_path, parent_conversation_id, branched_from_title, is_subagent, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             title = excluded.title,
             pinned = excluded.pinned,
             is_archived = excluded.is_archived,
             is_unread = excluded.is_unread,
             manual_order = excluded.manual_order,
             project_id = excluded.project_id,
             workspace_mode = excluded.workspace_mode,
             lens_preference = excluded.lens_preference,
             folder_path = excluded.folder_path,
             git_branch = excluded.git_branch,
             worktree_path = excluded.worktree_path,
             parent_conversation_id = excluded.parent_conversation_id,
             branched_from_title = excluded.branched_from_title,
             is_subagent = excluded.is_subagent,
             updated_at = excluded.updated_at`
        )
        .run(
          conversation.id,
          conversation.title,
          conversation.pinned ? 1 : 0,
          conversation.archived ? 1 : 0,
          conversation.unread ? 1 : 0,
          Number(conversation.manualOrder ?? 0),
          conversation.projectId ?? null,
          conversation.workspaceMode ?? 'chat',
          conversation.lensPreference ?? 'developer',
          conversation.folderPath ?? null,
          conversation.gitBranch ?? null,
          conversation.worktreePath ?? null,
          conversation.parentConversationId ?? null,
          conversation.branchedFromTitle ?? null,
          conversation.isSubagent ? 1 : 0,
          conversation.updatedAt
        );

      this.db
        .prepare('DELETE FROM messages WHERE conversation_id = ?')
        .run(conversation.id);

      const insertMsg = this.db.prepare(
        `INSERT INTO messages (
           id, conversation_id, role, content, model_id,
           thinking_json, memory_updates_json, attachments_json, subagents_json, citations_json,
           steps_json, explorations_json, diffs_json, live_preview_json, execution_trace_json, browser_actions_json, team_messages_json, goal_progress_json, hook_events_json, checkpoint_id, clarification_json, skills_audit_json, checklist_json, compacted, created_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      const usedIds = new Set<string>();
      for (const msg of conversation.messages) {
        const msgId = usedIds.has(msg.id)
          ? `${msg.id}-${crypto.randomUUID().slice(0, 8)}`
          : msg.id;
        usedIds.add(msgId);

        const compactAttachments = msg.attachments?.map((att) => ({
          id: att.id,
          name: att.name,
          size: att.size,
          type: att.type,
          category: att.category,
          badgeLabel: att.badgeLabel,
          badgeColor: att.badgeColor,
          extension: att.extension,
          extractedSummary: att.extractedSummary,
          durationSec: att.durationSec,
          width: att.width,
          height: att.height,
          thumbnailDataUrl: att.thumbnailDataUrl,
          filePath: att.filePath,
          sourceUrl: att.sourceUrl,
        }));

        insertMsg.run(
          msgId,
          conversation.id,
          msg.role,
          msg.content,
          msg.modelId,
          msg.thinking ? JSON.stringify(msg.thinking) : null,
          msg.memoryUpdates ? JSON.stringify(msg.memoryUpdates) : null,
          compactAttachments ? JSON.stringify(compactAttachments) : null,
          msg.subAgents ? JSON.stringify(msg.subAgents) : null,
          msg.citations ? JSON.stringify(msg.citations) : null,
          msg.workedSteps ? JSON.stringify(msg.workedSteps) : null,
          msg.explorations ? JSON.stringify(msg.explorations) : null,
          msg.inlineDiffs ? JSON.stringify(msg.inlineDiffs) : null,
          msg.livePreviews ? JSON.stringify(msg.livePreviews) : null,
          msg.executionTrace ? JSON.stringify(msg.executionTrace) : null,
          msg.browserActions ? JSON.stringify(msg.browserActions) : null,
          msg.teamMessages ? JSON.stringify(msg.teamMessages) : null,
          msg.goalProgress ? JSON.stringify(msg.goalProgress) : null,
          msg.hookEvents ? JSON.stringify(msg.hookEvents) : null,
          msg.checkpointId ?? null,
          msg.clarificationCard ? JSON.stringify(msg.clarificationCard) : null,
          msg.skillsAudit ? JSON.stringify(msg.skillsAudit) : null,
          msg.checklist ? JSON.stringify(msg.checklist) : null,
          msg.compacted ? 1 : 0,
          msg.createdAt
        );
      }

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  renameConversation(id: string, title: string): void {
    this.db
      .prepare('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?')
      .run(title.trim(), Date.now(), id);
  }

  togglePinConversation(id: string, pinned: boolean): void {
    this.db
      .prepare('UPDATE conversations SET pinned = ? WHERE id = ?')
      .run(pinned ? 1 : 0, id);
  }

  deleteConversation(id: string): void {
    this.db.prepare('DELETE FROM conversations WHERE id = ?').run(id);
  }

  listMemories(status: 'active' | 'all' = 'active'): MemoryItem[] {
    const sql =
      status === 'active'
        ? `SELECT id, category, fact_key, fact_value, status, source_conversation_id, created_at, updated_at
           FROM memories WHERE status = 'active' ORDER BY updated_at DESC`
        : `SELECT id, category, fact_key, fact_value, status, source_conversation_id, created_at, updated_at
           FROM memories WHERE status != 'deleted' ORDER BY updated_at DESC`;

    return this.db.prepare(sql).all().map((row) => ({
      id: String(row.id),
      category: String(row.category) as MemoryItem['category'],
      factKey: String(row.fact_key),
      factValue: String(row.fact_value),
      status: String(row.status) as MemoryItem['status'],
      sourceConversationId: row.source_conversation_id
        ? String(row.source_conversation_id)
        : undefined,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    }));
  }

  private sanitizeFtsQuery(
    query: string,
    allowUnderscore = true,
    stopWords?: Set<string>
  ): string | null {
    const ftsOperators = new Set(['AND', 'OR', 'NOT', 'NEAR']);
    const cleaned = allowUnderscore
      ? query.replace(/[^\p{L}\p{N}_\s]/gu, ' ')
      : query.replace(/[^\p{L}\p{N}\s]/gu, ' ');
    const tokens = cleaned
      .trim()
      .split(/\s+/)
      .filter(
        (t) =>
          t.length >= 2 &&
          !ftsOperators.has(t.toUpperCase()) &&
          (!stopWords || !stopWords.has(t.toLowerCase()))
      )
      .slice(0, 6);
    if (tokens.length === 0) return null;
    return tokens.map((t) => `"${t}"*`).join(' OR ');
  }

  searchMemories(query: string, limit = 8): MemoryItem[] {
    const ftsQuery = this.sanitizeFtsQuery(query, false);
    if (!ftsQuery) {
      return this.listMemories('active').slice(0, limit);
    }

    try {
      const rows = this.db
        .prepare(
          `SELECT m.id, m.category, m.fact_key, m.fact_value, m.status, m.source_conversation_id, m.created_at, m.updated_at
           FROM memories_fts f
           JOIN memories m ON m.rowid = f.rowid
           WHERE memories_fts MATCH ? AND m.status = 'active'
           ORDER BY rank, m.updated_at DESC
           LIMIT ?`
        )
        .all(ftsQuery, limit);

      if (rows.length > 0) {
        return rows.map((row) => ({
          id: String(row.id),
          category: String(row.category) as MemoryItem['category'],
          factKey: String(row.fact_key),
          factValue: String(row.fact_value),
          status: String(row.status) as MemoryItem['status'],
          sourceConversationId: row.source_conversation_id
            ? String(row.source_conversation_id)
            : undefined,
          createdAt: Number(row.created_at),
          updatedAt: Number(row.updated_at),
        }));
      }
    } catch {
      // Fallback
    }

    return this.listMemories('active').slice(0, limit);
  }

  upsertMemory(input: {
    category: MemoryItem['category'];
    factKey: string;
    factValue: string;
    sourceConversationId?: string;
  }): { item: MemoryItem; action: 'created' | 'updated' | 'unchanged' } {
    const now = Date.now();
    const existing = this.db
      .prepare(
        `SELECT id, fact_value, created_at FROM memories
         WHERE fact_key = ? AND status = 'active'
         LIMIT 1`
      )
      .get(input.factKey);

    if (existing) {
      if (String(existing.fact_value).trim() === input.factValue.trim()) {
        return {
          action: 'unchanged',
          item: {
            id: String(existing.id),
            category: input.category,
            factKey: input.factKey,
            factValue: String(existing.fact_value),
            status: 'active',
            sourceConversationId: input.sourceConversationId,
            createdAt: Number(existing.created_at),
            updatedAt: now,
          },
        };
      }

      this.db
        .prepare(`UPDATE memories SET status = 'superseded', updated_at = ? WHERE id = ?`)
        .run(now, String(existing.id));
    }

    const id = `mem-${now}-${Math.random().toString(36).slice(2, 7)}`;
    this.db
      .prepare(
        `INSERT INTO memories (id, category, fact_key, fact_value, status, source_conversation_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'active', ?, ?, ?)`
      )
      .run(
        id,
        input.category,
        input.factKey,
        input.factValue.trim(),
        input.sourceConversationId ?? null,
        now,
        now
      );

    return {
      action: existing ? 'updated' : 'created',
      item: {
        id,
        category: input.category,
        factKey: input.factKey,
        factValue: input.factValue.trim(),
        status: 'active',
        sourceConversationId: input.sourceConversationId,
        createdAt: now,
        updatedAt: now,
      },
    };
  }

  replaceWorkspaceFiles(
    workspaceRoot: string,
    files: WorkspaceFileRecord[]
  ): void {
    this.db.exec('BEGIN TRANSACTION;');
    try {
      this.db
        .prepare('DELETE FROM workspace_files WHERE workspace_root = ?')
        .run(workspaceRoot);

      const stmt = this.db.prepare(
        `INSERT INTO workspace_files (
          id, workspace_root, relative_path, extension, summary,
          symbols, content_preview, size_bytes, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          summary = excluded.summary,
          symbols = excluded.symbols,
          content_preview = excluded.content_preview,
          size_bytes = excluded.size_bytes,
          updated_at = excluded.updated_at`
      );

      for (const f of files) {
        stmt.run(
          f.id,
          f.workspaceRoot,
          f.relativePath,
          f.extension,
          f.summary,
          f.symbols,
          f.contentPreview,
          f.sizeBytes,
          f.updatedAt
        );
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  searchWorkspaceFiles(query: string, limit = 5): WorkspaceFileRecord[] {
    const stopWords = new Set([
      'call',
      'your',
      'with',
      'what',
      'does',
      'from',
      'this',
      'that',
      'tool',
      'file',
      'files',
      'code',
      'read',
      'script',
      'mcp',
      'summarize',
      'bullet',
      'points',
      'concise',
      'function',
    ]);
    const ftsQuery = this.sanitizeFtsQuery(query, true, stopWords);
    if (ftsQuery) {
      try {
        const rows = this.db
          .prepare(
            `SELECT w.id, w.workspace_root, w.relative_path, w.extension, w.summary, w.symbols, w.content_preview, w.size_bytes, w.updated_at
             FROM workspace_files_fts f
             JOIN workspace_files w ON w.rowid = f.rowid
             WHERE workspace_files_fts MATCH ?
             ORDER BY rank, w.updated_at DESC
             LIMIT ?`
          )
          .all(ftsQuery, limit);

        if (rows.length > 0) {
          return rows.map((row) => ({
            id: String(row.id),
            workspaceRoot: String(row.workspace_root),
            relativePath: String(row.relative_path),
            extension: String(row.extension),
            summary: String(row.summary),
            symbols: String(row.symbols),
            contentPreview: String(row.content_preview),
            sizeBytes: Number(row.size_bytes),
            updatedAt: Number(row.updated_at),
          }));
        }
      } catch {
        // fallback to latest indexed files
      }
    }

    return this.db
      .prepare(
        `SELECT id, workspace_root, relative_path, extension, summary, symbols, content_preview, size_bytes, updated_at
         FROM workspace_files ORDER BY updated_at DESC LIMIT ?`
      )
      .all(limit)
      .map((row) => ({
        id: String(row.id),
        workspaceRoot: String(row.workspace_root),
        relativePath: String(row.relative_path),
        extension: String(row.extension),
        summary: String(row.summary),
        symbols: String(row.symbols),
        contentPreview: String(row.content_preview),
        sizeBytes: Number(row.size_bytes),
        updatedAt: Number(row.updated_at),
      }));
  }

  getSettings(): StoredSettings {
    const rows = this.db.prepare('SELECT key, value_json FROM settings').all();
    const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      merged[String(row.key)] = JSON.parse(String(row.value_json));
    }
    const effort = merged.effortLevel as EffortLevel;
    return {
      selectedModelId:
        typeof merged.selectedModelId === 'string'
          ? merged.selectedModelId
          : DEFAULT_SETTINGS.selectedModelId,
      effortLevel: VALID_EFFORTS.has(effort)
        ? effort
        : DEFAULT_SETTINGS.effortLevel,
      lensPreference:
        merged.lensPreference === 'knowledge' ? 'knowledge' : 'developer',
      interfaceLayout:
        merged.interfaceLayout === 'knowledge'
          ? 'knowledge'
          : merged.lensPreference === 'knowledge'
            ? 'knowledge'
            : 'developer',
      autonomyLevel:
        merged.autonomyLevel === 'request_review' ||
        merged.autonomyLevel === 'bypass'
          ? merged.autonomyLevel
          : 'default',
      strictSourcesOnly: Boolean(merged.strictSourcesOnly),
      reviewOutlineFirst: Boolean(merged.reviewOutlineFirst),
      themeMode:
        merged.themeMode === 'graphite' || merged.themeMode === 'contrast'
          ? merged.themeMode
          : 'dark',
      fontSize:
        merged.fontSize === 'compact' || merged.fontSize === 'comfortable'
          ? merged.fontSize
          : 'default',
      language: merged.language === 'ar' ? 'ar' : 'en',
      enableChartsAndDiagrams:
        typeof merged.enableChartsAndDiagrams === 'boolean'
          ? merged.enableChartsAndDiagrams
          : true,
      enableFileCreation:
        typeof merged.enableFileCreation === 'boolean'
          ? merged.enableFileCreation
          : true,
      preferredMicDeviceId:
        typeof merged.preferredMicDeviceId === 'string'
          ? merged.preferredMicDeviceId
          : 'default',
      voicePreference:
        typeof merged.voicePreference === 'string' && merged.voicePreference.trim()
          ? merged.voicePreference.trim()
          : 'Zephyr',
      muteLiveVoiceSpeech: Boolean(merged.muteLiveVoiceSpeech),
      globalHotkey:
        typeof merged.globalHotkey === 'string' && merged.globalHotkey.trim()
          ? merged.globalHotkey.trim()
          : 'Alt+Space',
      appshotHotkey:
        typeof merged.appshotHotkey === 'string' && merged.appshotHotkey.trim()
          ? merged.appshotHotkey.trim()
          : 'Ctrl+Shift+Space',
      keepInTray:
        typeof merged.keepInTray === 'boolean' ? merged.keepInTray : true,
      hasCompletedLaunch: Boolean(merged.hasCompletedLaunch),
      toolPermissions:
        merged.toolPermissions && typeof merged.toolPermissions === 'object'
          ? (merged.toolPermissions as Record<string, boolean>)
          : {},
      disabledTools:
        merged.disabledTools && typeof merged.disabledTools === 'object'
          ? (merged.disabledTools as Record<string, string[]>)
          : {},
    };
  }

  saveSettings(settings: Partial<StoredSettings>): StoredSettings {
    const current = this.getSettings();
    const next: StoredSettings = {
      ...current,
      ...settings,
      interfaceLayout:
        settings.interfaceLayout ?? settings.lensPreference ?? current.interfaceLayout,
      lensPreference:
        settings.lensPreference ?? settings.interfaceLayout ?? current.lensPreference,
    };
    const upsert = this.db.prepare(
      `INSERT INTO settings (key, value_json)
       VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`
    );
    upsert.run('selectedModelId', JSON.stringify(next.selectedModelId));
    upsert.run('effortLevel', JSON.stringify(next.effortLevel));
    upsert.run('lensPreference', JSON.stringify(next.lensPreference));
    upsert.run('interfaceLayout', JSON.stringify(next.interfaceLayout));
    upsert.run('autonomyLevel', JSON.stringify(next.autonomyLevel));
    upsert.run('strictSourcesOnly', JSON.stringify(next.strictSourcesOnly));
    upsert.run('reviewOutlineFirst', JSON.stringify(next.reviewOutlineFirst));
    upsert.run('themeMode', JSON.stringify(next.themeMode));
    upsert.run('fontSize', JSON.stringify(next.fontSize));
    upsert.run('language', JSON.stringify(next.language));
    upsert.run('enableChartsAndDiagrams', JSON.stringify(next.enableChartsAndDiagrams));
    upsert.run('enableFileCreation', JSON.stringify(next.enableFileCreation));
    upsert.run('preferredMicDeviceId', JSON.stringify(next.preferredMicDeviceId));
    upsert.run('voicePreference', JSON.stringify(next.voicePreference));
    upsert.run('muteLiveVoiceSpeech', JSON.stringify(next.muteLiveVoiceSpeech));
    upsert.run('globalHotkey', JSON.stringify(next.globalHotkey));
    upsert.run('appshotHotkey', JSON.stringify(next.appshotHotkey));
    upsert.run('keepInTray', JSON.stringify(next.keepInTray));
    upsert.run('hasCompletedLaunch', JSON.stringify(next.hasCompletedLaunch));
    upsert.run('toolPermissions', JSON.stringify(next.toolPermissions));
    upsert.run('disabledTools', JSON.stringify(next.disabledTools));
    return next;
  }

  getFeatureFlags(): KimaFeatureFlags {
    const row = this.db
      .prepare('SELECT value_json FROM settings WHERE key = ?')
      .get('featureFlags');
    if (!row?.value_json) return { ...DEFAULT_FEATURE_FLAGS };
    try {
      return sanitizeFeatureFlags(JSON.parse(String(row.value_json)) as Partial<KimaFeatureFlags>);
    } catch {
      return { ...DEFAULT_FEATURE_FLAGS };
    }
  }

  saveFeatureFlags(patch: Partial<KimaFeatureFlags>): KimaFeatureFlags {
    const next = sanitizeFeatureFlags({ ...this.getFeatureFlags(), ...patch });
    this.db
      .prepare(
        `INSERT INTO settings (key, value_json)
         VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`
      )
      .run('featureFlags', JSON.stringify(next));
    return next;
  }

  // --- User Profiles & Auth Sessions ---
  private mapUserRow(row: Record<string, unknown>): StoredUserProfile {
    const work = String(row.work_type || 'Software engineer') as WorkType;
    return {
      id: String(row.id),
      authMode: row.auth_mode === 'google' ? 'google' : 'beta',
      name: String(row.name),
      callName: String(row.call_name),
      email: String(row.email),
      avatarUrl: String(row.avatar_url || ''),
      workType: work,
      greetByName: Boolean(Number(row.greet_by_name)),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  getUserById(id: string): StoredUserProfile | null {
    const row = this.db
      .prepare('SELECT * FROM user_profiles WHERE id = ? LIMIT 1')
      .get(id);
    return row ? this.mapUserRow(row) : null;
  }

  getActiveUser(): StoredUserProfile | null {
    const row = this.db
      .prepare('SELECT * FROM user_profiles WHERE is_active = 1 LIMIT 1')
      .get();
    return row ? this.mapUserRow(row) : null;
  }

  getActiveUserEncryptedTokens(): string | null {
    const row = this.db
      .prepare(
        'SELECT encrypted_tokens_b64 FROM user_profiles WHERE is_active = 1 LIMIT 1'
      )
      .get();
    return row?.encrypted_tokens_b64 ? String(row.encrypted_tokens_b64) : null;
  }

  updateActiveUserEncryptedTokens(encryptedTokensB64: string): void {
    this.db
      .prepare(
        'UPDATE user_profiles SET encrypted_tokens_b64 = ?, updated_at = ? WHERE is_active = 1'
      )
      .run(encryptedTokensB64, Date.now());
  }

  saveUserProfile(
    profile: Omit<StoredUserProfile, 'createdAt' | 'updatedAt'>,
    encryptedTokensB64?: string
  ): StoredUserProfile {
    const now = Date.now();
    const existing = this.getUserById(profile.id);
    this.db.exec('UPDATE user_profiles SET is_active = 0;');

    this.db
      .prepare(
        `INSERT INTO user_profiles (
          id, auth_mode, name, call_name, email, avatar_url, work_type,
          greet_by_name, encrypted_tokens_b64, is_active, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          auth_mode = excluded.auth_mode,
          name = excluded.name,
          call_name = excluded.call_name,
          email = excluded.email,
          avatar_url = excluded.avatar_url,
          work_type = excluded.work_type,
          greet_by_name = excluded.greet_by_name,
          encrypted_tokens_b64 = COALESCE(excluded.encrypted_tokens_b64, user_profiles.encrypted_tokens_b64),
          is_active = 1,
          updated_at = excluded.updated_at`
      )
      .run(
        profile.id,
        profile.authMode,
        profile.name,
        profile.callName,
        profile.email,
        profile.avatarUrl,
        profile.workType,
        profile.greetByName ? 1 : 0,
        encryptedTokensB64 ?? null,
        existing?.createdAt ?? now,
        now
      );

    return {
      ...profile,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
  }

  updateActiveUserPreferences(patch: {
    callName?: string;
    greetByName?: boolean;
    workType?: WorkType;
  }): StoredUserProfile | null {
    const current = this.getActiveUser();
    if (!current) return null;
    const nextCallName =
      typeof patch.callName === 'string' && patch.callName.trim()
        ? patch.callName.trim()
        : current.callName;
    const nextGreet =
      typeof patch.greetByName === 'boolean'
        ? patch.greetByName
        : current.greetByName;
    const nextWork = patch.workType ?? current.workType;
    const now = Date.now();

    this.db
      .prepare(
        `UPDATE user_profiles
         SET call_name = ?, greet_by_name = ?, work_type = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(nextCallName, nextGreet ? 1 : 0, nextWork, now, current.id);

    return {
      ...current,
      callName: nextCallName,
      greetByName: nextGreet,
      workType: nextWork,
      updatedAt: now,
    };
  }

  clearActiveUser(): void {
    this.db
      .prepare(
        'UPDATE user_profiles SET is_active = 0, encrypted_tokens_b64 = NULL WHERE is_active = 1'
      )
      .run();
    this.clearGoogleServiceConnections();
  }

  clearGoogleServiceConnections(): void {
    this.db
      .prepare(
        `UPDATE mcp_servers
         SET enabled = 0,
             connected_account = NULL,
             granted_scopes_json = '[]',
             encrypted_secrets_b64 = NULL,
             last_error = NULL
         WHERE id IN ('gmail', 'google-calendar', 'google-sheets', 'google-drive')`
      )
      .run();
  }

  // --- Projects Management ---
  private mapProjectRow(row: Record<string, unknown>): StoredProject {
    let stack: string[] = [];
    try {
      stack = JSON.parse(String(row.detected_stack_json || '[]')) as string[];
    } catch {
      stack = [];
    }
    return {
      id: String(row.id),
      name: String(row.name),
      description: String(row.description || ''),
      workspaceRoot: row.workspace_root ? String(row.workspace_root) : null,
      instructions: String(row.instructions || ''),
      filesIndexed: Number(row.files_indexed || 0),
      detectedStack: stack,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  listProjects(): StoredProject[] {
    return this.db
      .prepare('SELECT * FROM projects ORDER BY updated_at DESC')
      .all()
      .map((r) => this.mapProjectRow(r));
  }

  getProjectById(id: string): StoredProject | null {
    const row = this.db
      .prepare('SELECT * FROM projects WHERE id = ? LIMIT 1')
      .get(id);
    return row ? this.mapProjectRow(row) : null;
  }

  saveProject(project: StoredProject): StoredProject {
    this.db
      .prepare(
        `INSERT INTO projects (
          id, name, description, workspace_root, instructions,
          files_indexed, detected_stack_json, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          description = excluded.description,
          workspace_root = excluded.workspace_root,
          instructions = excluded.instructions,
          files_indexed = excluded.files_indexed,
          detected_stack_json = excluded.detected_stack_json,
          updated_at = excluded.updated_at`
      )
      .run(
        project.id,
        project.name,
        project.description,
        project.workspaceRoot,
        project.instructions,
        project.filesIndexed,
        JSON.stringify(project.detectedStack ?? []),
        project.createdAt,
        project.updatedAt
      );
    return project;
  }

  deleteProject(id: string): void {
    this.db
      .prepare('UPDATE conversations SET project_id = NULL WHERE project_id = ?')
      .run(id);
    this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  }

  // --- MCP Servers & Skills ---
  listMcpServers(): StoredMcpServer[] {
    return this.db
      .prepare('SELECT * FROM mcp_servers ORDER BY updated_at DESC')
      .all()
      .map((row) => {
        let args: string[] = [];
        try {
          args = JSON.parse(String(row.args_json || '[]')) as string[];
        } catch {
          args = [];
        }
        let grantedScopes: string[] = [];
        try {
          grantedScopes = JSON.parse(
            String(row.granted_scopes_json || '[]')
          ) as string[];
        } catch {
          grantedScopes = [];
        }
        return {
          id: String(row.id),
          name: String(row.name),
          category: String(row.category) as StoredMcpServer['category'],
          transport: String(row.transport) as StoredMcpServer['transport'],
          command: row.command ? String(row.command) : undefined,
          args,
          url: row.url ? String(row.url) : undefined,
          encryptedSecretsB64: row.encrypted_secrets_b64
            ? String(row.encrypted_secrets_b64)
            : undefined,
          encryptedOAuthB64: row.encrypted_oauth_b64
            ? String(row.encrypted_oauth_b64)
            : undefined,
          connectedAccount: row.connected_account
            ? String(row.connected_account)
            : undefined,
          grantedScopes,
          enabled: Boolean(Number(row.enabled)),
          isCustom: Boolean(Number(row.is_custom)),
          lastError: row.last_error ? String(row.last_error) : null,
          updatedAt: Number(row.updated_at),
        };
      });
  }

  saveMcpServer(server: StoredMcpServer): void {
    this.db
      .prepare(
        `INSERT INTO mcp_servers (
          id, name, category, transport, command, args_json, url,
          encrypted_secrets_b64, encrypted_oauth_b64, connected_account,
          granted_scopes_json, enabled, is_custom, last_error, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          category = excluded.category,
          transport = excluded.transport,
          command = excluded.command,
          args_json = excluded.args_json,
          url = excluded.url,
          encrypted_secrets_b64 = COALESCE(excluded.encrypted_secrets_b64, mcp_servers.encrypted_secrets_b64),
          encrypted_oauth_b64 = COALESCE(excluded.encrypted_oauth_b64, mcp_servers.encrypted_oauth_b64),
          connected_account = excluded.connected_account,
          granted_scopes_json = excluded.granted_scopes_json,
          enabled = excluded.enabled,
          is_custom = excluded.is_custom,
          last_error = excluded.last_error,
          updated_at = excluded.updated_at`
      )
      .run(
        server.id,
        server.name,
        server.category,
        server.transport,
        server.command ?? null,
        JSON.stringify(server.args ?? []),
        server.url ?? null,
        server.encryptedSecretsB64 ?? null,
        server.encryptedOAuthB64 ?? null,
        server.connectedAccount ?? null,
        JSON.stringify(server.grantedScopes ?? []),
        server.enabled ? 1 : 0,
        server.isCustom ? 1 : 0,
        server.lastError ?? null,
        server.updatedAt
      );
  }

  getMcpOAuthStateB64(serverId: string): string | null {
    const row = this.db
      .prepare(
        'SELECT encrypted_oauth_b64 FROM mcp_servers WHERE id = ? LIMIT 1'
      )
      .get(serverId);
    return row?.encrypted_oauth_b64 ? String(row.encrypted_oauth_b64) : null;
  }

  saveMcpOAuthStateB64(serverId: string, encryptedOAuthB64: string | null): void {
    this.db
      .prepare(
        'UPDATE mcp_servers SET encrypted_oauth_b64 = ?, updated_at = ? WHERE id = ?'
      )
      .run(encryptedOAuthB64, Date.now(), serverId);
  }

  deleteMcpServer(id: string): void {
    this.db.prepare('DELETE FROM mcp_servers WHERE id = ?').run(id);
  }

  listMcpSkills(): StoredMcpSkill[] {
    return this.db
      .prepare('SELECT id, enabled, updated_at FROM mcp_skills')
      .all()
      .map((r) => ({
        id: String(r.id),
        enabled: Boolean(Number(r.enabled)),
        updatedAt: Number(r.updated_at),
      }));
  }

  setMcpSkillEnabled(id: string, enabled: boolean): void {
    this.db
      .prepare(
        `INSERT INTO mcp_skills (id, enabled, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at`
      )
      .run(id, enabled ? 1 : 0, Date.now());
  }

  // --- Usage Tracking ---
  insertUsageLog(entry: {
    id: string;
    userId: string;
    modelId: string;
    effortLevel: string;
    tierId: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    createdAt: number;
  }): void {
    this.db
      .prepare(
        `INSERT INTO usage_logs (
          id, user_id, model_id, effort_level, tier_id,
          prompt_tokens, completion_tokens, total_tokens, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.id,
        entry.userId,
        entry.modelId,
        entry.effortLevel,
        entry.tierId,
        entry.promptTokens,
        entry.completionTokens,
        entry.totalTokens,
        entry.createdAt
      );
  }

  getUsageStats(userId: string): {
    totalRequests: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    byModel: Array<{ modelId: string; requests: number; totalTokens: number }>;
  } {
    const totals = this.db
      .prepare(
        `SELECT
           COUNT(*) AS req_count,
           COALESCE(SUM(prompt_tokens), 0) AS p_tok,
           COALESCE(SUM(completion_tokens), 0) AS c_tok,
           COALESCE(SUM(total_tokens), 0) AS t_tok
         FROM usage_logs
         WHERE user_id = ?`
      )
      .get(userId);

    const modelRows = this.db
      .prepare(
        `SELECT
           model_id,
           COUNT(*) AS req_count,
           COALESCE(SUM(total_tokens), 0) AS t_tok
         FROM usage_logs
         WHERE user_id = ?
         GROUP BY model_id
         ORDER BY t_tok DESC`
      )
      .all(userId);

    return {
      totalRequests: Number(totals?.req_count || 0),
      promptTokens: Number(totals?.p_tok || 0),
      completionTokens: Number(totals?.c_tok || 0),
      totalTokens: Number(totals?.t_tok || 0),
      byModel: modelRows.map((r) => ({
        modelId: String(r.model_id),
        requests: Number(r.req_count || 0),
        totalTokens: Number(r.t_tok || 0),
      })),
    };
  }

  close(): void {
    this.db.close();
  }

  // --- Studio Artifacts, Versions & Comments ---
  private buildArtifactObject(row: Record<string, unknown>): StoredStudioArtifact {
    const id = String(row.id);
    const versionRows = this.db
      .prepare(
        `SELECT * FROM artifact_versions WHERE artifact_id = ? ORDER BY version_number ASC`
      )
      .all(id);
    const commentRows = this.db
      .prepare(
        `SELECT * FROM artifact_comments WHERE artifact_id = ? ORDER BY created_at DESC`
      )
      .all(id);

    const versions: StoredArtifactVersion[] = versionRows.map((vr) => {
      let slides: StoredSlideCardItem[] | undefined;
      let codeDiff: StoredCodeDiffPayload | undefined;
      try {
        if (vr.slides_json) slides = JSON.parse(String(vr.slides_json)) as StoredSlideCardItem[];
      } catch {
        slides = undefined;
      }
      try {
        if (vr.code_diff_json) {
          codeDiff = JSON.parse(String(vr.code_diff_json)) as StoredCodeDiffPayload;
        }
      } catch {
        codeDiff = undefined;
      }
      return {
        id: String(vr.id),
        artifactId: id,
        versionNumber: Number(vr.version_number),
        content: String(vr.content),
        slides,
        codeDiff,
        summary: vr.summary ? String(vr.summary) : undefined,
        createdAt: Number(vr.created_at),
      };
    });

    const comments: StoredArtifactComment[] = commentRows.map((cr) => ({
      id: String(cr.id),
      artifactId: id,
      versionNumber: Number(cr.version_number),
      targetText: String(cr.target_text),
      author: cr.author === 'User' ? 'User' : 'KIMA',
      body: String(cr.body),
      suggestedReplacement: cr.suggested_replacement
        ? String(cr.suggested_replacement)
        : undefined,
      status: String(cr.status) as StoredArtifactComment['status'],
      createdAt: Number(cr.created_at),
    }));

    return {
      id,
      title: String(row.title),
      kind: String(row.kind) as StudioArtifactKind,
      tag: row.tag ? String(row.tag) : undefined,
      projectId: row.project_id ? String(row.project_id) : null,
      conversationId: row.conversation_id ? String(row.conversation_id) : null,
      currentVersion: Number(row.current_version || 1),
      versions,
      comments,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  listStudioArtifacts(query = '', limit = 40): StoredStudioArtifact[] {
    const clean = query.trim();
    if (clean) {
      const fts = this.sanitizeFtsQuery(clean, true);
      if (fts) {
        try {
          const rows = this.db
            .prepare(
              `SELECT a.* FROM artifacts_fts f
               JOIN artifacts a ON a.rowid = f.rowid
               WHERE artifacts_fts MATCH ?
               ORDER BY rank, a.updated_at DESC
               LIMIT ?`
            )
            .all(fts, limit);
          if (rows.length > 0) {
            return rows.map((r) => this.buildArtifactObject(r));
          }
        } catch {
          // fallback to LIKE query
        }
      }
      const rows = this.db
        .prepare(
          `SELECT * FROM artifacts WHERE lower(title) LIKE ? OR lower(body_preview) LIKE ? ORDER BY updated_at DESC LIMIT ?`
        )
        .all(`%${clean.toLowerCase()}%`, `%${clean.toLowerCase()}%`, limit);
      return rows.map((r) => this.buildArtifactObject(r));
    }

    return this.db
      .prepare('SELECT * FROM artifacts ORDER BY updated_at DESC LIMIT ?')
      .all(limit)
      .map((r) => this.buildArtifactObject(r));
  }

  getStudioArtifact(id: string): StoredStudioArtifact | null {
    const row = this.db
      .prepare('SELECT * FROM artifacts WHERE id = ? LIMIT 1')
      .get(id);
    return row ? this.buildArtifactObject(row) : null;
  }

  saveStudioArtifactVersion(input: {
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
  }): StoredStudioArtifact {
    const now = Date.now();
    const id = input.id?.trim() || `art-${now}-${Math.random().toString(36).slice(2, 6)}`;
    const existing = this.getStudioArtifact(id);
    const nextVersion = existing ? existing.currentVersion + 1 : 1;
    const preview = (
      input.content ||
      input.slides?.map((s) => `${s.title} ${s.bullets.join(' ')}`).join(' ') ||
      input.codeDiff?.filePath ||
      ''
    ).slice(0, 2000);

    if (!existing) {
      this.db
        .prepare(
          `INSERT INTO artifacts (
            id, title, kind, tag, project_id, conversation_id,
            body_preview, current_version, created_at, updated_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
        )
        .run(
          id,
          input.title,
          input.kind,
          input.tag ?? null,
          input.projectId ?? null,
          input.conversationId ?? null,
          preview,
          now,
          now
        );
    } else {
      this.db
        .prepare(
          `UPDATE artifacts
           SET title = ?, kind = ?, tag = COALESCE(?, tag),
               body_preview = ?, current_version = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          input.title,
          input.kind,
          input.tag ?? null,
          preview,
          nextVersion,
          now,
          id
        );
    }

    const versionId = `ver-${now}-${Math.random().toString(36).slice(2, 6)}`;
    this.db
      .prepare(
        `INSERT INTO artifact_versions (
          id, artifact_id, version_number, content, slides_json, code_diff_json, summary, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        versionId,
        id,
        nextVersion,
        input.content,
        input.slides ? JSON.stringify(input.slides) : null,
        input.codeDiff ? JSON.stringify(input.codeDiff) : null,
        input.summary ?? null,
        now
      );

    return this.getStudioArtifact(id)!;
  }

  revertStudioArtifactVersion(
    artifactId: string,
    versionNumber: number
  ): StoredStudioArtifact | null {
    const existing = this.getStudioArtifact(artifactId);
    if (!existing) return null;
    const found = existing.versions.find(
      (v) => v.versionNumber === versionNumber
    );
    if (!found) return existing;

    this.db
      .prepare('UPDATE artifacts SET current_version = ?, updated_at = ? WHERE id = ?')
      .run(versionNumber, Date.now(), artifactId);
    return this.getStudioArtifact(artifactId);
  }

  deleteStudioArtifact(id: string): void {
    this.db.prepare('DELETE FROM artifacts WHERE id = ?').run(id);
  }

  addArtifactComment(input: {
    artifactId: string;
    versionNumber: number;
    targetText: string;
    author: 'KIMA' | 'User';
    body: string;
    suggestedReplacement?: string;
  }): StoredArtifactComment {
    const now = Date.now();
    const id = `cmt-${now}-${Math.random().toString(36).slice(2, 6)}`;
    this.db
      .prepare(
        `INSERT INTO artifact_comments (
          id, artifact_id, version_number, target_text, author, body,
          suggested_replacement, status, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
      )
      .run(
        id,
        input.artifactId,
        input.versionNumber,
        input.targetText,
        input.author,
        input.body,
        input.suggestedReplacement ?? null,
        now
      );

    return {
      id,
      artifactId: input.artifactId,
      versionNumber: input.versionNumber,
      targetText: input.targetText,
      author: input.author,
      body: input.body,
      suggestedReplacement: input.suggestedReplacement,
      status: 'pending',
      createdAt: now,
    };
  }

  updateArtifactCommentStatus(
    commentId: string,
    status: 'pending' | 'applied' | 'dismissed'
  ): void {
    this.db
      .prepare('UPDATE artifact_comments SET status = ? WHERE id = ?')
      .run(status, commentId);
  }

  // --- Attachments ---
  saveAttachmentRecord(att: StoredAttachmentRecord): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO attachments (
          id, conversation_id, name, extension, mime_type, category,
          badge_label, size_bytes, width, height, duration_sec,
          magic_verified, extracted_summary, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        att.id,
        att.conversationId ?? null,
        att.name,
        att.extension,
        att.mimeType,
        att.category,
        att.badgeLabel,
        att.sizeBytes,
        att.width ?? null,
        att.height ?? null,
        att.durationSec ?? null,
        att.magicVerified ? 1 : 0,
        att.extractedSummary,
        att.createdAt
      );
  }

  // --- Scheduled Tasks & Runs ---
  private mapScheduledTaskRow(row: Record<string, unknown>): StoredScheduledTask {
    return {
      id: String(row.id),
      name: String(row.name),
      prompt: String(row.prompt),
      frequency: String(row.frequency) as ScheduleFrequency,
      timeOfDay: String(row.time_of_day),
      dayOfWeek: row.day_of_week !== null && row.day_of_week !== undefined
        ? Number(row.day_of_week)
        : undefined,
      nextRunAt: Number(row.next_run_at),
      lastRunAt: row.last_run_at ? Number(row.last_run_at) : null,
      enabled: Boolean(Number(row.enabled)),
      notifyOnComplete: Boolean(Number(row.notify_on_complete)),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  listScheduledTasks(): StoredScheduledTask[] {
    return this.db
      .prepare('SELECT * FROM scheduled_tasks ORDER BY created_at DESC')
      .all()
      .map((r) => this.mapScheduledTaskRow(r));
  }

  getScheduledTask(id: string): StoredScheduledTask | null {
    const row = this.db
      .prepare('SELECT * FROM scheduled_tasks WHERE id = ? LIMIT 1')
      .get(id);
    return row ? this.mapScheduledTaskRow(row) : null;
  }

  saveScheduledTask(task: StoredScheduledTask): StoredScheduledTask {
    this.db
      .prepare(
        `INSERT INTO scheduled_tasks (
          id, name, prompt, frequency, time_of_day, day_of_week,
          next_run_at, last_run_at, enabled, notify_on_complete,
          created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          prompt = excluded.prompt,
          frequency = excluded.frequency,
          time_of_day = excluded.time_of_day,
          day_of_week = excluded.day_of_week,
          next_run_at = excluded.next_run_at,
          last_run_at = excluded.last_run_at,
          enabled = excluded.enabled,
          notify_on_complete = excluded.notify_on_complete,
          updated_at = excluded.updated_at`
      )
      .run(
        task.id,
        task.name,
        task.prompt,
        task.frequency,
        task.timeOfDay,
        task.dayOfWeek ?? null,
        task.nextRunAt,
        task.lastRunAt ?? null,
        task.enabled ? 1 : 0,
        task.notifyOnComplete ? 1 : 0,
        task.createdAt,
        task.updatedAt
      );
    return task;
  }

  deleteScheduledTask(id: string): void {
    this.db.prepare('DELETE FROM scheduled_tasks WHERE id = ?').run(id);
  }

  insertTaskRun(run: StoredTaskRun): StoredTaskRun {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO task_runs (
          id, task_id, status, summary, output_preview, started_at, finished_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        run.id,
        run.taskId,
        run.status,
        run.summary,
        run.outputPreview,
        run.startedAt,
        run.finishedAt
      );
    return run;
  }

  listTaskRuns(taskId: string, limit = 20): StoredTaskRun[] {
    return this.db
      .prepare(
        `SELECT * FROM task_runs WHERE task_id = ? ORDER BY finished_at DESC LIMIT ?`
      )
      .all(taskId, limit)
      .map((r) => ({
        id: String(r.id),
        taskId: String(r.task_id),
        status: String(r.status) as StoredTaskRun['status'],
        summary: String(r.summary),
        outputPreview: String(r.output_preview),
        startedAt: Number(r.started_at),
        finishedAt: Number(r.finished_at),
      }));
  }

  // --- Workspace Checkpoints & Rewind ---
  saveWorkspaceCheckpoint(input: {
    folderPath: string;
    label: string;
    snapshotJson: string;
    filesCount: number;
  }): StoredCheckpointItem {
    const now = Date.now();
    const id = `cp-${now}-${Math.random().toString(36).slice(2, 6)}`;
    this.db
      .prepare(
        `INSERT INTO workspace_checkpoints (id, folder_path, label, snapshot_json, files_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, input.folderPath, input.label, input.snapshotJson, input.filesCount, now);
    return {
      id,
      folderPath: input.folderPath,
      label: input.label,
      snapshotJson: input.snapshotJson,
      filesCount: input.filesCount,
      createdAt: now,
    };
  }

  listWorkspaceCheckpoints(folderPath: string): StoredCheckpointItem[] {
    const clean = folderPath.trim();
    return this.db
      .prepare(
        `SELECT id, folder_path, label, snapshot_json, files_count, created_at
         FROM workspace_checkpoints WHERE folder_path = ?
         ORDER BY created_at DESC LIMIT 20`
      )
      .all(clean)
      .map((r) => ({
        id: String(r.id),
        folderPath: String(r.folder_path),
        label: String(r.label),
        snapshotJson: String(r.snapshot_json),
        filesCount: Number(r.files_count),
        createdAt: Number(r.created_at),
      }));
  }

  getWorkspaceCheckpoint(id: string): StoredCheckpointItem | null {
    const r = this.db
      .prepare(`SELECT * FROM workspace_checkpoints WHERE id = ? LIMIT 1`)
      .get(id);
    if (!r) return null;
    return {
      id: String(r.id),
      folderPath: String(r.folder_path),
      label: String(r.label),
      snapshotJson: String(r.snapshot_json),
      filesCount: Number(r.files_count),
      createdAt: Number(r.created_at),
    };
  }

  // --- Identity & Style Profiles ---
  getStyleProfiles(): StoredStyleProfiles {
    const rows = this.db.prepare('SELECT key, content FROM style_profiles').all();
    const map = new Map<string, string>();
    for (const r of rows) {
      map.set(String(r.key), String(r.content || ''));
    }
    return {
      aboutMe: map.get('about_me') ?? '',
      brandVoice: map.get('brand_voice') ?? '',
      workingPreferences: map.get('working_preferences') ?? '',
    };
  }

  saveStyleProfiles(patch: Partial<StoredStyleProfiles>): StoredStyleProfiles {
    const current = this.getStyleProfiles();
    const next: StoredStyleProfiles = { ...current, ...patch };
    const now = Date.now();
    const upsert = this.db.prepare(
      `INSERT INTO style_profiles (key, content, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`
    );
    upsert.run('about_me', next.aboutMe, now);
    upsert.run('brand_voice', next.brandVoice, now);
    upsert.run('working_preferences', next.workingPreferences, now);
    return next;
  }

  // --- Project Notes ---
  saveProjectNote(input: {
    projectId?: string | null;
    conversationId?: string | null;
    title: string;
    content: string;
  }): StoredProjectNote {
    const now = Date.now();
    const id = `note-${now}-${Math.random().toString(36).slice(2, 6)}`;
    this.db
      .prepare(
        `INSERT INTO project_notes (id, project_id, conversation_id, title, content, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.projectId ?? null,
        input.conversationId ?? null,
        input.title,
        input.content,
        now
      );
    return {
      id,
      projectId: input.projectId ?? null,
      conversationId: input.conversationId ?? null,
      title: input.title,
      content: input.content,
      createdAt: now,
    };
  }

  listProjectNotes(projectId?: string | null): StoredProjectNote[] {
    const rows = projectId
      ? this.db
          .prepare(
            `SELECT * FROM project_notes WHERE project_id = ? ORDER BY created_at DESC LIMIT 50`
          )
          .all(projectId)
      : this.db
          .prepare(`SELECT * FROM project_notes ORDER BY created_at DESC LIMIT 50`)
          .all();
    return rows.map((r) => ({
      id: String(r.id),
      projectId: r.project_id ? String(r.project_id) : null,
      conversationId: r.conversation_id ? String(r.conversation_id) : null,
      title: String(r.title),
      content: String(r.content),
      createdAt: Number(r.created_at),
    }));
  }

  // --- Recorded & Self-Learning Skills ---
  saveRecordedSkill(input: {
    name: string;
    description: string;
    steps: string[];
  }): StoredRecordedSkill {
    const now = Date.now();
    const id = `rskill-${now}-${Math.random().toString(36).slice(2, 6)}`;
    this.db
      .prepare(
        `INSERT INTO recorded_skills (id, name, description, steps_json, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(id, input.name, input.description, JSON.stringify(input.steps), now);
    return {
      id,
      name: input.name,
      description: input.description,
      steps: input.steps,
      createdAt: now,
    };
  }

  listRecordedSkills(): StoredRecordedSkill[] {
    return this.db
      .prepare(`SELECT * FROM recorded_skills ORDER BY created_at DESC LIMIT 40`)
      .all()
      .map((r) => ({
        id: String(r.id),
        name: String(r.name),
        description: String(r.description),
        steps: JSON.parse(String(r.steps_json || '[]')) as string[],
        createdAt: Number(r.created_at),
      }));
  }

  deleteRecordedSkill(id: string): void {
    this.db.prepare('DELETE FROM recorded_skills WHERE id = ?').run(id);
  }

  // --- Approval Rules, Clarifications, Browser Runs, Worktrees, Pin Comments, Automations ---
  addApprovalRule(input: {
    actionSignature: string;
    scope: 'conversation' | 'global';
    conversationId?: string | null;
  }): StoredApprovalRule {
    const now = Date.now();
    const id = `apr-rule-${crypto.randomUUID().slice(0, 8)}`;
    this.db
      .prepare(
        `INSERT INTO approval_rules (id, action_signature, scope, conversation_id, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.actionSignature,
        input.scope,
        input.scope === 'conversation' ? (input.conversationId ?? null) : null,
        now
      );
    return {
      id,
      actionSignature: input.actionSignature,
      scope: input.scope,
      conversationId: input.conversationId ?? null,
      createdAt: now,
    };
  }

  hasApprovalRule(
    actionSignature: string,
    conversationId?: string | null
  ): boolean {
    const globalRow = this.db
      .prepare(
        `SELECT id FROM approval_rules WHERE action_signature = ? AND scope = 'global' LIMIT 1`
      )
      .get(actionSignature);
    if (globalRow) return true;
    if (conversationId) {
      const convRow = this.db
        .prepare(
          `SELECT id FROM approval_rules WHERE action_signature = ? AND scope = 'conversation' AND conversation_id = ? LIMIT 1`
        )
        .get(actionSignature, conversationId);
      if (convRow) return true;
    }
    return false;
  }

  saveClarificationCard(input: {
    id: string;
    conversationId: string;
    payloadJson: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO clarification_cards (id, conversation_id, payload_json, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json`
      )
      .run(input.id, input.conversationId, input.payloadJson, Date.now());
  }

  saveBrowserVerificationRun(input: {
    conversationId?: string | null;
    url: string;
    title: string;
    status: string;
    consoleErrorsCount: number;
    screenshotDataUrl?: string;
  }): StoredBrowserVerificationRun {
    const now = Date.now();
    const id = `bver-${crypto.randomUUID().slice(0, 8)}`;
    this.db
      .prepare(
        `INSERT INTO browser_verification_runs (
          id, conversation_id, url, title, status, console_errors_count, screenshot_data_url, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.conversationId ?? null,
        input.url,
        input.title,
        input.status,
        input.consoleErrorsCount,
        input.screenshotDataUrl ?? null,
        now
      );
    return {
      id,
      conversationId: input.conversationId ?? null,
      url: input.url,
      title: input.title,
      status: input.status,
      consoleErrorsCount: input.consoleErrorsCount,
      screenshotDataUrl: input.screenshotDataUrl,
      createdAt: now,
    };
  }

  saveWorktreeRecord(input: {
    repoRoot: string;
    branchName: string;
    worktreePath: string;
  }): StoredWorktree {
    const now = Date.now();
    const id = `wt-${crypto.randomUUID().slice(0, 8)}`;
    this.db
      .prepare(
        `INSERT INTO worktrees (id, repo_root, branch_name, worktree_path, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(id, input.repoRoot, input.branchName, input.worktreePath, now);
    return { id, ...input, createdAt: now };
  }

  listWorktrees(repoRoot: string): StoredWorktree[] {
    return this.db
      .prepare(
        `SELECT * FROM worktrees WHERE repo_root = ? ORDER BY created_at DESC LIMIT 20`
      )
      .all(repoRoot)
      .map((r) => ({
        id: String(r.id),
        repoRoot: String(r.repo_root),
        branchName: String(r.branch_name),
        worktreePath: String(r.worktree_path),
        createdAt: Number(r.created_at),
      }));
  }

  addPinComment(input: {
    artifactId: string;
    elementLabel: string;
    elementSelector: string;
    anchorX: number;
    anchorY: number;
    commentText: string;
  }): StoredPinComment {
    const now = Date.now();
    const id = `pin-${crypto.randomUUID().slice(0, 8)}`;
    this.db
      .prepare(
        `INSERT INTO pin_comments (
          id, artifact_id, element_label, element_selector, anchor_x, anchor_y, comment_text, resolved, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        id,
        input.artifactId,
        input.elementLabel,
        input.elementSelector,
        input.anchorX,
        input.anchorY,
        input.commentText,
        now
      );
    return { id, ...input, resolved: false, createdAt: now };
  }

  listPinComments(artifactId: string): StoredPinComment[] {
    return this.db
      .prepare(
        `SELECT * FROM pin_comments WHERE artifact_id = ? ORDER BY created_at DESC LIMIT 50`
      )
      .all(artifactId)
      .map((r) => ({
        id: String(r.id),
        artifactId: String(r.artifact_id),
        elementLabel: String(r.element_label),
        elementSelector: String(r.element_selector),
        anchorX: Number(r.anchor_x),
        anchorY: Number(r.anchor_y),
        commentText: String(r.comment_text),
        resolved: Boolean(Number(r.resolved)),
        createdAt: Number(r.created_at),
      }));
  }

  resolvePinComment(id: string): void {
    this.db.prepare('UPDATE pin_comments SET resolved = 1 WHERE id = ?').run(id);
  }

  syncAutomationRecord(input: {
    taskId: string;
    name: string;
    status: string;
    lastSummary?: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO automations (id, task_id, name, status, last_summary, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           status = excluded.status,
           last_summary = excluded.last_summary,
           updated_at = excluded.updated_at`
      )
      .run(
        input.taskId,
        input.taskId,
        input.name,
        input.status,
        input.lastSummary ?? null,
        Date.now()
      );
  }

  // --- Semantic Codebase Indexer (FTS5) ---
  replaceCodebaseSymbols(workspaceRoot: string, records: CodebaseSymbolRecord[]): void {
    this.db.exec('BEGIN TRANSACTION;');
    try {
      this.db
        .prepare('DELETE FROM codebase_symbols WHERE workspace_root = ?')
        .run(workspaceRoot);
      const stmt = this.db.prepare(
        `INSERT INTO codebase_symbols (
          id, workspace_root, relative_path, extension, components_json, functions_json, types_json, routes_json, summary, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const r of records) {
        stmt.run(
          r.id,
          r.workspaceRoot,
          r.relativePath,
          r.extension,
          JSON.stringify(r.components),
          JSON.stringify(r.functions),
          JSON.stringify(r.typesAndInterfaces),
          JSON.stringify(r.routesOrHandlers),
          r.summary,
          r.updatedAt
        );
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  upsertCodebaseSymbol(r: CodebaseSymbolRecord): void {
    this.db
      .prepare('DELETE FROM codebase_symbols WHERE id = ?')
      .run(r.id);
    this.db
      .prepare(
        `INSERT INTO codebase_symbols (
          id, workspace_root, relative_path, extension, components_json, functions_json, types_json, routes_json, summary, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        r.id,
        r.workspaceRoot,
        r.relativePath,
        r.extension,
        JSON.stringify(r.components),
        JSON.stringify(r.functions),
        JSON.stringify(r.typesAndInterfaces),
        JSON.stringify(r.routesOrHandlers),
        r.summary,
        r.updatedAt
      );
  }

  queryCodebaseSymbols(
    workspaceRoot: string,
    query?: string,
    limit = 28
  ): CodebaseSymbolRecord[] {
    const parseRows = (rows: Array<Record<string, unknown>>): CodebaseSymbolRecord[] =>
      rows.map((r) => ({
        id: String(r.id),
        workspaceRoot: String(r.workspace_root),
        relativePath: String(r.relative_path),
        extension: String(r.extension),
        components: JSON.parse(String(r.components_json || '[]')) as string[],
        functions: JSON.parse(String(r.functions_json || '[]')) as string[],
        typesAndInterfaces: JSON.parse(String(r.types_json || '[]')) as string[],
        routesOrHandlers: JSON.parse(String(r.routes_json || '[]')) as string[],
        summary: String(r.summary),
        updatedAt: Number(r.updated_at),
      }));

    const fts = query ? this.sanitizeFtsQuery(query, true) : null;
    if (fts) {
      try {
        const matched = this.db
          .prepare(
            `SELECT c.* FROM codebase_symbols_fts f
             JOIN codebase_symbols c ON c.rowid = f.rowid
             WHERE codebase_symbols_fts MATCH ? AND c.workspace_root = ?
             ORDER BY rank, c.updated_at DESC
             LIMIT ?`
          )
          .all(fts, workspaceRoot, limit);
        if (matched.length > 0) {
          return parseRows(matched);
        }
      } catch (err) {
        console.debug('[storage] codebase_symbols_fts fallback:', err);
      }
    }

    const all = this.db
      .prepare(
        `SELECT * FROM codebase_symbols WHERE workspace_root = ? ORDER BY updated_at DESC LIMIT ?`
      )
      .all(workspaceRoot, limit);
    return parseRows(all);
  }

  // --- Agent Hooks & Audit Trail ---
  listAgentHooks(): AgentHookRule[] {
    return this.db
      .prepare('SELECT * FROM agent_hooks ORDER BY updated_at DESC')
      .all()
      .map((r) => {
        const ev = String(r.event);
        const event: HookLifecycleEvent =
          ev === 'PostToolUse' || ev === 'OnStop' ? ev : 'PreToolUse';
        const act = String(r.action);
        return {
          id: String(r.id),
          event,
          name: String(r.name),
          toolPattern: String(r.tool_pattern),
          matchPattern: String(r.match_pattern),
          action: act === 'log' ? 'log' : act === 'notify' ? 'notify' : 'block',
          reason: String(r.reason),
          enabled: Boolean(Number(r.enabled)),
          updatedAt: Number(r.updated_at),
        };
      });
  }

  saveAgentHook(rule: Omit<AgentHookRule, 'updatedAt'>): AgentHookRule {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO agent_hooks (
          id, event, name, tool_pattern, match_pattern, action, reason, enabled, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          event = excluded.event,
          name = excluded.name,
          tool_pattern = excluded.tool_pattern,
          match_pattern = excluded.match_pattern,
          action = excluded.action,
          reason = excluded.reason,
          enabled = excluded.enabled,
          updated_at = excluded.updated_at`
      )
      .run(
        rule.id,
        rule.event,
        rule.name,
        rule.toolPattern,
        rule.matchPattern,
        rule.action,
        rule.reason,
        rule.enabled ? 1 : 0,
        now
      );
    return { ...rule, updatedAt: now };
  }

  deleteAgentHook(id: string): void {
    this.db.prepare('DELETE FROM agent_hooks WHERE id = ?').run(id);
  }

  appendHookAuditLog(entry: HookAuditEntry): void {
    this.db
      .prepare(
        `INSERT INTO hook_audit_logs (
          id, conversation_id, event, tool_name, decision, rule_name, reason, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.id,
        entry.conversationId ?? null,
        entry.event,
        entry.toolName,
        entry.decision,
        entry.ruleName ?? null,
        entry.reason ?? null,
        entry.createdAt
      );
  }

  listHookAuditLogs(limit = 50): HookAuditEntry[] {
    return this.db
      .prepare('SELECT * FROM hook_audit_logs ORDER BY created_at DESC LIMIT ?')
      .all(limit)
      .map((r) => {
        const ev = String(r.event);
        const event: HookLifecycleEvent =
          ev === 'PostToolUse' || ev === 'OnStop' ? ev : 'PreToolUse';
        const dec = String(r.decision);
        const decision: HookAuditEntry['decision'] =
          dec === 'block' || dec === 'logged' || dec === 'verified' ? dec : 'allow';
        return {
          id: String(r.id),
          conversationId: r.conversation_id ? String(r.conversation_id) : null,
          event,
          toolName: String(r.tool_name),
          decision,
          ruleName: r.rule_name ? String(r.rule_name) : undefined,
          reason: r.reason ? String(r.reason) : undefined,
          createdAt: Number(r.created_at),
        };
      });
  }

  // --- Persistent Goal Engine ---
  saveGoal(goal: PersistentGoalRecord): void {
    this.db
      .prepare(
        `INSERT INTO agent_goals (
          id, conversation_id, title, folder_path, status, milestones_json, current_round, max_rounds, max_minutes, resume_hint, started_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          folder_path = excluded.folder_path,
          status = excluded.status,
          milestones_json = excluded.milestones_json,
          current_round = excluded.current_round,
          max_rounds = excluded.max_rounds,
          max_minutes = excluded.max_minutes,
          resume_hint = excluded.resume_hint,
          updated_at = excluded.updated_at`
      )
      .run(
        goal.id,
        goal.conversationId,
        goal.title,
        goal.folderPath ?? null,
        goal.status,
        JSON.stringify(goal.milestones),
        goal.currentRound,
        goal.maxRounds,
        goal.maxMinutes,
        goal.resumeHint ?? null,
        goal.startedAt,
        goal.updatedAt
      );
  }

  getGoalByConversation(conversationId: string): PersistentGoalRecord | null {
    const r = this.db
      .prepare(
        'SELECT * FROM agent_goals WHERE conversation_id = ? ORDER BY updated_at DESC LIMIT 1'
      )
      .get(conversationId);
    if (!r) return null;
    const st = String(r.status);
    const status: PersistentGoalRecord['status'] =
      st === 'paused' || st === 'waiting_decision' || st === 'completed' || st === 'failed'
        ? st
        : 'active';
    return {
      id: String(r.id),
      conversationId: String(r.conversation_id),
      title: String(r.title),
      folderPath: r.folder_path ? String(r.folder_path) : null,
      status,
      milestones: JSON.parse(String(r.milestones_json || '[]')) as PersistentGoalRecord['milestones'],
      currentRound: Number(r.current_round),
      maxRounds: Number(r.max_rounds),
      maxMinutes: Number(r.max_minutes),
      resumeHint: r.resume_hint ? String(r.resume_hint) : undefined,
      startedAt: Number(r.started_at),
      updatedAt: Number(r.updated_at),
    };
  }

  listGoals(limit = 20): PersistentGoalRecord[] {
    return this.db
      .prepare('SELECT * FROM agent_goals ORDER BY updated_at DESC LIMIT ?')
      .all(limit)
      .map((r) => {
        const st = String(r.status);
        const status: PersistentGoalRecord['status'] =
          st === 'paused' || st === 'waiting_decision' || st === 'completed' || st === 'failed'
            ? st
            : 'active';
        return {
          id: String(r.id),
          conversationId: String(r.conversation_id),
          title: String(r.title),
          folderPath: r.folder_path ? String(r.folder_path) : null,
          status,
          milestones: JSON.parse(String(r.milestones_json || '[]')) as PersistentGoalRecord['milestones'],
          currentRound: Number(r.current_round),
          maxRounds: Number(r.max_rounds),
          maxMinutes: Number(r.max_minutes),
          resumeHint: r.resume_hint ? String(r.resume_hint) : undefined,
          startedAt: Number(r.started_at),
          updatedAt: Number(r.updated_at),
        };
      });
  }
}
