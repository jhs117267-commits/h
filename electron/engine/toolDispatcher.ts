import fs from 'node:fs';
import path from 'node:path';
import type { LocalSqliteStorage } from '../storage';
import { performLiveWebSearch } from '../tools/webSearch';
import {
  indexWorkspaceDirectory,
  queryWorkspaceContext,
} from '../workspace/workspaceIndexer';
import type {
  ChatEngineAttachment,
  EffortProfile,
  IntentAnalysis,
  ToolDirective,
  ToolExecutionSummary,
  WebSearchResult,
  WorkspaceFileRecord,
} from './types';

function buildSearchQuery(prompt: string): string {
  return prompt.trim().slice(0, 220);
}

export async function dispatchToolContext(params: {
  prompt: string;
  attachments: ChatEngineAttachment[];
  intent: IntentAnalysis;
  profile: EffortProfile;
  modeHint?: 'research' | 'code' | 'workspace' | null;
  storage: LocalSqliteStorage | null;
  signal: AbortSignal;
}): Promise<ToolExecutionSummary> {
  const { prompt, attachments, intent, profile, modeHint, storage, signal } =
    params;

  const directives: ToolDirective[] = [];
  const contextNotes: string[] = [];
  let webResults: WebSearchResult[] = [];
  let workspaceMatches: WorkspaceFileRecord[] = [];

  for (const att of attachments) {
    if (
      att.category === 'media' ||
      att.type.startsWith('video/') ||
      att.type.startsWith('audio/')
    ) {
      const hasVisualFrames = Boolean(att.keyframes && att.keyframes.length > 0);
      contextNotes.push(
        `Attached multimodal media "${att.name}" (${att.type}, ${
          att.durationSec ? `${att.durationSec}s` : `${Math.round(att.size / 1024)} KB`
        }${att.width && att.height ? `, ${att.width}x${att.height}` : ''}). ${
          hasVisualFrames
            ? 'Keyframes with timestamps are attached.'
            : ''
        } Describe scenes, on-screen UI/text, audio cues, and key moments chronologically using explicit MM:SS timestamps (for example 00:05, 00:18).`
      );
    } else if (att.dataBase64 && att.type.startsWith('image/')) {
      contextNotes.push(
        `Attached image "${att.name}"${
          att.width && att.height ? ` (${att.width}x${att.height})` : ''
        }.`
      );
    } else if (att.textContent) {
      directives.push({
        name: 'code',
        detail: `Extracted "${att.name}" (${att.extractedSummary || `${att.size} bytes`})`,
      });
      contextNotes.push(
        `Attached file "${att.name}" (${att.extractedSummary || att.type}):\n\`\`\`\n${att.textContent.slice(
          0,
          16000
        )}\n\`\`\``
      );
    } else {
      contextNotes.push(
        `Attachment: ${att.name} (${att.extractedSummary || `${att.size} bytes`})`
      );
    }
  }

  const cleanQuery = buildSearchQuery(prompt);

  const isPersonalIntegrationRequest =
    /\b(?:my\s+(?:gmail|inbox|email|emails|calendar|schedule|drive|sheets|notion|slack|github|roblox|unity)|unread\s+emails?)\b|إيميلاتي|بريدي|رسائلي|جدولي|ملفاتي/i.test(
      prompt
    );

  const explicitWebSearchRequest =
    /\b(?:search\s+(?:the\s+)?(?:web|internet|online)|look\s+up\s+online|web\s+search|google\s+for|latest\s+news|current\s+price)\b|ابحث\s+(?:في|على|عن)\s+(?:الإنترنت|الانترنت|الويب|جوجل|أونلاين)|بحث\s+ويب|معلومة\s+حية/i.test(
      prompt
    );

  const isLocalSoftwareBuildTask =
    intent.requiresCode ||
    /\b(?:localhost|127\.0\.0\.1|vite|react|tailwind|html|css|svg|npm|dev\s*server|package\.json|refactor|debug|unit\s*test|build\s+(?:a|an|the)\s+(?:site|website|app|page|component)|create\s+(?:a|an|the)\s+(?:site|website|app|project))\b|أنشئ\s+موقع|صمم\s+موقع|ابني\s+(?:موقع|تطبيق)|مجلد\s+العمل|السيرفر\s+المحلي|المتصفح\s+المدمج/i.test(
      prompt
    );

  // Live web research only runs for explicit research requests, never polluting local code/website builds
  const shouldSearchWeb =
    Boolean(cleanQuery) &&
    (modeHint === 'research' ||
      (!isPersonalIntegrationRequest &&
        (!isLocalSoftwareBuildTask || explicitWebSearchRequest) &&
        ((intent.requiresResearch && profile.level !== 'low') ||
          (profile.enableAutoResearch &&
            intent.complexity >= 2 &&
            !intent.requiresControl))));

  if (shouldSearchWeb && !signal.aborted) {
    webResults = await performLiveWebSearch(cleanQuery, 5, signal);
    if (webResults.length > 0) {
      directives.push({
        name: 'research',
        detail: `Found ${webResults.length} live web source(s)`,
      });
    }
  }

  // Workspace code/file indexing retrieval (skip when explicitly calling an external MCP tool cleanly without repo scope)
  const isExplicitMcpOnlyPrompt =
    /\b(?:mcp\s+tool|read_luau_script|get_studio_explorer)\b/i.test(prompt) &&
    modeHint !== 'workspace';

  const shouldQueryWorkspace =
    Boolean(storage) &&
    profile.enableWorkspaceRecall &&
    !isExplicitMcpOnlyPrompt &&
    (modeHint === 'workspace' ||
      modeHint === 'code' ||
      intent.requiresWorkspace ||
      intent.requiresCode);

  if (shouldQueryWorkspace && storage && !signal.aborted) {
    // Auto-index referenced local folder path when not yet indexed
    const existingFiles = storage.searchWorkspaceFiles('', 1);
    if (existingFiles.length === 0) {
      const pathMatch = prompt.match(/([A-Za-z]:\\[^\s"'<>|]{2,120})/);
      const candidateDir = pathMatch?.[1]
        ?.replace(/[.,;:!?)\]]+$/, '')
        .trim();
      if (candidateDir && fs.existsSync(candidateDir)) {
        try {
          const resolvedDir = path.resolve(candidateDir);
          if (fs.statSync(resolvedDir).isDirectory()) {
            indexWorkspaceDirectory(storage, resolvedDir);
          }
        } catch {
          // ignore invalid or inaccessible path
        }
      }
    }

    workspaceMatches = queryWorkspaceContext(storage, cleanQuery, 5);
    if (workspaceMatches.length > 0) {
      directives.push({
        name: 'workspace',
        detail: `Matched ${workspaceMatches.length} indexed project file(s)`,
      });
    }
  }

  if (intent.requiresControl) {
    directives.push({
      name: 'control',
      detail: 'Windows desktop automation available via Alt+Space',
    });
  }

  return {
    directives,
    contextNotes,
    webResults,
    workspaceMatches,
  };
}
