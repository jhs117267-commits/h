import crypto from 'node:crypto';
import {
  deleteGeminiUploadedFile,
  uploadMediaToGeminiFileApi,
} from '../files/videoAnalyzer';
import type { McpToolBridge } from '../mcp/mcpToolBridge';
import type {
  McpToolInvocationRecord,
  WriteApprovalRequest,
} from '../mcp/mcpTypes';
import {
  getLocalAgentGeminiDeclarations,
  invokeLocalAgentTool,
  LOCAL_TOOL_NAMES,
  type AgentToolContext,
} from './agentTools';
import {
  sanitizeErrorMessage,
  sanitizePrivacyOutput,
} from '../runtime/privacySanitizer';
import {
  runPostToolUseHooks,
  runPreToolUseHooks,
} from './toolHooks';
import type {
  ApprovalResolutionPayload,
  ChatEngineAttachment,
  ChatHistoryTurn,
  EffortProfile,
  EngineUsageStats,
  ProviderConfig,
} from './types';

export type ApprovalRequestHandler = (
  req: WriteApprovalRequest
) => Promise<ApprovalResolutionPayload>;

const GEMINI_MODEL_MAP: Record<string, string> = {
  'kima-apex': 'gemini-3-flash-preview',
  'kima-pro': 'gemini-3-flash-preview',
  'kima-core': 'gemini-3-flash-preview',
  'kima-fast': 'gemini-3.5-flash-lite',
  'kima-apex-1.0': 'gemini-3-flash-preview',
  'kima-pro-1.5': 'gemini-3-flash-preview',
  'kima-core-1.5': 'gemini-3-flash-preview',
  'kima-mini': 'gemini-3.5-flash-lite',
};

type GeminiPart =
  | { text: string; thought?: boolean; thoughtSignature?: string }
  | { inlineData: { mimeType: string; data: string } }
  | { fileData: { mimeType: string; fileUri: string } }
  | {
      functionCall: { name: string; args?: Record<string, unknown> };
      thoughtSignature?: string;
    }
  | {
      functionResponse: {
        name: string;
        response: { output: string };
      };
    };

interface GeminiStreamPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: {
    name?: string;
    args?: Record<string, unknown>;
  };
}

interface GeminiStreamChunk {
  candidates?: Array<{
    content?: {
      parts?: GeminiStreamPart[];
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
  error?: {
    code?: number;
    message?: string;
  };
}

export interface StreamExecutionResult {
  rawThoughts: string;
  draftText: string;
  mcpInvocations?: McpToolInvocationRecord[];
  usage?: EngineUsageStats;
  errorMessage?: string;
}

function delayWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Aborted'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  signal: AbortSignal,
  maxRetries = 2
): Promise<Response> {
  let attempt = 0;
  while (true) {
    const res = await fetch(url, init);
    if (
      attempt < maxRetries &&
      !signal.aborted &&
      (res.status === 429 || res.status === 503 || res.status >= 500)
    ) {
      attempt += 1;
      await res.text().catch(() => {});
      const waitMs = res.status === 429 ? 3200 * attempt : 900 * attempt;
      await delayWithAbort(waitMs, signal);
      continue;
    }
    return res;
  }
}

function extractReadableApiError(status: number, rawBody: string): string {
  try {
    const parsed = JSON.parse(rawBody) as { error?: { message?: string } };
    if (parsed.error?.message) {
      return sanitizeErrorMessage(`API Error (${status}): ${parsed.error.message}`);
    }
  } catch {
    // non-JSON body
  }
  return sanitizeErrorMessage(`API Error (${status}): ${rawBody || 'Request failed'}`);
}

export function resolveGeminiModelId(modelId: string): string {
  return GEMINI_MODEL_MAP[modelId] ?? 'gemini-3-flash-preview';
}

/**
 * Splits inline `<think>...</think>` reasoning spans from content deltas
 * for providers like DeepSeek/Ollama/OpenRouter that embed reasoning in tags.
 */
function createThinkTagRouter(
  onThought: (text: string) => void,
  onText: (text: string) => void
) {
  let pending = '';
  let insideThink = false;

  const push = (chunk: string) => {
    if (!chunk) return;
    pending += chunk;

    while (pending.length > 0) {
      if (!insideThink) {
        const openIdx = pending.indexOf('<think>');
        if (openIdx >= 0) {
          const before = pending.slice(0, openIdx);
          if (before) onText(before);
          pending = pending.slice(openIdx + '<think>'.length);
          insideThink = true;
          continue;
        }
        // Hold tail if partial "<think" prefix could be split across frames
        const tailIdx = pending.lastIndexOf('<');
        if (tailIdx >= 0 && pending.length - tailIdx < '<think>'.length) {
          const safe = pending.slice(0, tailIdx);
          if (safe) onText(safe);
          pending = pending.slice(tailIdx);
          return;
        }
        onText(pending);
        pending = '';
        return;
      } else {
        const closeIdx = pending.indexOf('</think>');
        if (closeIdx >= 0) {
          const thought = pending.slice(0, closeIdx);
          if (thought) onThought(thought);
          pending = pending.slice(closeIdx + '</think>'.length);
          insideThink = false;
          continue;
        }
        const tailIdx = pending.lastIndexOf('<');
        if (tailIdx >= 0 && pending.length - tailIdx < '</think>'.length) {
          const safe = pending.slice(0, tailIdx);
          if (safe) onThought(safe);
          pending = pending.slice(tailIdx);
          return;
        }
        onThought(pending);
        pending = '';
        return;
      }
    }
  };

  const flush = () => {
    if (!pending) return;
    if (insideThink) onThought(pending);
    else onText(pending);
    pending = '';
  };

  return { push, flush };
}

function getGeminiFallbackCandidates(
  primary: string,
  preventWeakFallback = false
): string[] {
  const base =
    primary === 'gemini-3-flash-preview'
      ? [
          'gemini-3-flash-preview',
          'gemini-3.5-flash',
          'gemini-3.1-flash-lite',
          'gemini-3.5-flash-lite',
        ]
      : primary === 'gemini-3.5-flash'
        ? [
            'gemini-3.5-flash',
            'gemini-3-flash-preview',
            'gemini-3.1-flash-lite',
            'gemini-3.5-flash-lite',
          ]
        : [primary, 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'];

  if (preventWeakFallback) {
    const strong = base.filter((m) => !m.includes('-lite'));
    return strong.length > 0 ? strong : [primary];
  }
  return base;
}

async function streamGemini(params: {
  requestId?: string;
  apiKey: string;
  modelId: string;
  profile: EffortProfile;
  systemPrompt: string;
  prompt: string;
  history: ChatHistoryTurn[];
  attachments: ChatEngineAttachment[];
  mcpBridge?: McpToolBridge;
  agentToolCtx?: AgentToolContext;
  requestApproval?: ApprovalRequestHandler;
  maxToolRounds?: number;
  preventWeakModelFallback?: boolean;
  signal: AbortSignal;
  onStatusPhase?: (phase: string) => void;
  onThoughtDelta: (delta: string) => void;
  onTextDelta: (delta: string) => void;
  onToolInvocation?: (record: McpToolInvocationRecord) => void;
  onCompactedNotice?: (summary: string) => void;
}): Promise<StreamExecutionResult> {
  const targetModel = resolveGeminiModelId(params.modelId);
  const fallbackModels = getGeminiFallbackCandidates(
    targetModel,
    Boolean(params.preventWeakModelFallback)
  );
  let modelIdx = 0;
  let transientSwitchCount = 0;

  const contents: Array<{ role: 'user' | 'model'; parts: GeminiPart[] }> = [];
  for (const turn of params.history) {
    if (!turn.content.trim()) continue;
    contents.push({
      role: turn.role === 'user' ? 'user' : 'model',
      parts: [{ text: turn.content }],
    });
  }

  const uploadedRemoteFileNames: string[] = [];
  const userParts: GeminiPart[] = [];
  for (const att of params.attachments) {
    if (att.dataBase64) {
      userParts.push({
        inlineData: {
          mimeType: att.type || 'image/png',
          data: att.dataBase64,
        },
      });
    } else if (att.category === 'media' && att.filePath) {
      const uploaded = await uploadMediaToGeminiFileApi({
        apiKey: params.apiKey,
        filePath: att.filePath,
        mimeType: att.type || 'video/mp4',
        displayName: att.name,
        signal: params.signal,
        onPhase: params.onStatusPhase,
      });
      uploadedRemoteFileNames.push(uploaded.name);
      userParts.push({
        fileData: {
          mimeType: uploaded.mimeType,
          fileUri: uploaded.uri,
        },
      });
    } else if (att.keyframes && att.keyframes.length > 0) {
      for (const kf of att.keyframes.slice(0, 6)) {
        userParts.push({ text: `[Video frame at ${kf.timeLabel}]` });
        userParts.push({
          inlineData: { mimeType: 'image/jpeg', data: kf.base64Jpeg },
        });
      }
    }
  }

  userParts.push({
    text: params.prompt.trim() || 'Please analyze the attached context.',
  });
  contents.push({ role: 'user', parts: userParts });

  const mcpTools = params.mcpBridge?.getToolsForInference(24, params.prompt) ?? [];
  const mcpDeclarations =
    mcpTools.length > 0 && params.mcpBridge
      ? params.mcpBridge.toGeminiDeclarations(mcpTools)
      : [];
  const localDeclarations = params.agentToolCtx
    ? getLocalAgentGeminiDeclarations()
    : [];
  const functionDeclarations = [...mcpDeclarations, ...localDeclarations];

  let rawThoughts = '';
  let draftText = '';
  const mcpInvocations: McpToolInvocationRecord[] = [];
  let promptTokens = 0;
  let completionTokens = 0;
  let repairAttempts = 0;
  let lastFailureSignature = '';
  let consecutiveFailureCount = 0;
  let emptyTurnNudges = 0;
  let hasCompactedMidStream = false;

  const MAX_TOOL_ROUNDS = Math.max(8, Math.min(60, Number(params.maxToolRounds ?? 28)));

  try {
  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    if (params.signal.aborted) throw new Error('Aborted');

    // Structured Context Compaction for long multi-round sessions
    if (contents.length >= 22) {
      const head = contents.slice(0, 2);
      const middle = contents.slice(2, contents.length - 6);
      const tail = contents.slice(contents.length - 6);
      const filesSummary: string[] = [];
      const errorsSummary: string[] = [];
      for (const turn of middle) {
        for (const p of turn.parts) {
          if ('functionResponse' in p) {
            const out = String(p.functionResponse.response?.output || '');
            if (out.includes('Saved ')) filesSummary.push(out.split('\n')[0].slice(0, 140));
            if (out.includes('COMMAND_ERROR:') || out.includes('failed')) {
              errorsSummary.push(out.slice(0, 160));
            }
          }
        }
      }
      const compactSummary = `[Structured Context Summary]\nFiles & changes built earlier: ${filesSummary.slice(-12).join('; ') || 'see recent turns'}\nResolved/observed issues: ${errorsSummary.slice(-6).join('; ') || 'none'}`;
      contents.splice(0, contents.length, ...head, { role: 'user', parts: [{ text: compactSummary }] }, ...tail);
      if (!hasCompactedMidStream) {
        hasCompactedMidStream = true;
        params.onCompactedNotice?.('Compacted long execution context while preserving created files and error history.');
      }
    }

    const roundStartDraftLen = draftText.length;
    const activeModel = fallbackModels[modelIdx] ?? targetModel;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:streamGenerateContent?alt=sse&key=${encodeURIComponent(
      params.apiKey.trim()
    )}`;

    const body: Record<string, unknown> = {
      systemInstruction: {
        parts: [{ text: params.systemPrompt }],
      },
      contents,
      generationConfig: {
        temperature: params.profile.temperature,
        maxOutputTokens: params.profile.maxOutputTokens,
        thinkingConfig: {
          thinkingLevel: params.profile.geminiThinkingLevel,
          includeThoughts: params.profile.includeThoughts,
        },
      },
    };

    if (functionDeclarations.length > 0) {
      body.tools = [{ functionDeclarations }];
    }

    const response = await fetchWithRetry(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: params.signal,
        body: JSON.stringify(body),
      },
      params.signal
    );

    if (!response.ok || !response.body) {
      const errText = await response.text().catch(() => '');
      const isDailyOrPermanentQuota =
        response.status === 404 ||
        (response.status === 429 &&
          /free_tier_requests|limit:\s*0|PerDay|Please retry in \d+h/i.test(errText));
      if (isDailyOrPermanentQuota && fallbackModels.length > 1) {
        fallbackModels.splice(modelIdx, 1);
        modelIdx = modelIdx % fallbackModels.length;
        if (params.profile.includeThoughts) {
          const fallbackNote = '\n\nAdjusting KIMA reasoning route due to capacity limits...\n\n';
          rawThoughts += fallbackNote;
          params.onThoughtDelta(fallbackNote);
        }
        round -= 1;
        continue;
      }
      if (isDailyOrPermanentQuota && params.preventWeakModelFallback) {
        return {
          rawThoughts,
          draftText,
          mcpInvocations,
          errorMessage:
            'KIMA high-capacity reasoning reached a temporary quota limit, and automatic light fallback is disabled in Engine Settings.',
        };
      }
      if (
        (response.status === 429 || response.status === 503) &&
        transientSwitchCount < 6 &&
        fallbackModels.length > 0
      ) {
        transientSwitchCount += 1;
        await delayWithAbort(response.status === 429 ? 5000 : 3500, params.signal);
        modelIdx = (modelIdx + 1) % fallbackModels.length;
        if (params.profile.includeThoughts) {
          const fallbackNote = '\n\nRecovering KIMA reasoning session after transient availability spike...\n\n';
          rawThoughts += fallbackNote;
          params.onThoughtDelta(fallbackNote);
        }
        round -= 1;
        continue;
      }
      return {
        rawThoughts,
        draftText,
        mcpInvocations,
        errorMessage: extractReadableApiError(response.status, errText),
      };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    const roundModelParts: GeminiPart[] = [];
    const roundFunctionCalls: Array<{
      name: string;
      args: Record<string, unknown>;
    }> = [];
    let streamErrorMessage: string | null = null;

    try {
      while (true) {
        if (params.signal.aborted) throw new Error('Aborted');
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const jsonStr = trimmed.replace(/^data:\s*/, '');
          if (!jsonStr || jsonStr === '[DONE]') continue;

          try {
            const chunk = JSON.parse(jsonStr) as GeminiStreamChunk;
            if (chunk.error?.message) {
              streamErrorMessage = chunk.error.message;
              break;
            }

            if (chunk.usageMetadata) {
              promptTokens = Math.max(
                promptTokens,
                Number(chunk.usageMetadata.promptTokenCount ?? 0)
              );
              completionTokens = Math.max(
                completionTokens,
                Number(chunk.usageMetadata.candidatesTokenCount ?? 0)
              );
            }

            const parts = chunk.candidates?.[0]?.content?.parts;
            if (!parts) continue;

            for (const part of parts) {
              if (part.functionCall?.name) {
                const fcPart: GeminiPart = {
                  functionCall: {
                    name: part.functionCall.name,
                    args: part.functionCall.args ?? {},
                  },
                };
                if (part.thoughtSignature) {
                  fcPart.thoughtSignature = part.thoughtSignature;
                }
                roundModelParts.push(fcPart);
                roundFunctionCalls.push({
                  name: part.functionCall.name,
                  args: part.functionCall.args ?? {},
                });
                continue;
              }

              if (!part.text) continue;
              if (part.thought === true) {
                rawThoughts += part.text;
                params.onThoughtDelta(part.text);
                const tPart: GeminiPart = { text: part.text, thought: true };
                if (part.thoughtSignature) {
                  tPart.thoughtSignature = part.thoughtSignature;
                }
                roundModelParts.push(tPart);
              } else {
                draftText += part.text;
                params.onTextDelta(part.text);
                roundModelParts.push({ text: part.text });
              }
            }
          } catch {
            // Ignore incomplete SSE frames cleanly
          }
        }
        if (streamErrorMessage) break;
      }
    } finally {
      reader.releaseLock();
    }

    if (streamErrorMessage) {
      const isTransientStreamErr =
        /high demand|quota|rate limit|overloaded|unavailable|try again|429|503/i.test(
          streamErrorMessage
        );
      if (isTransientStreamErr && transientSwitchCount < 6 && fallbackModels.length > 0) {
        transientSwitchCount += 1;
        await delayWithAbort(4500, params.signal);
        modelIdx = (modelIdx + 1) % fallbackModels.length;
        if (params.profile.includeThoughts) {
          const fallbackNote = '\n\nRecovering KIMA reasoning stream after transient interruption...\n\n';
          rawThoughts += fallbackNote;
          params.onThoughtDelta(fallbackNote);
        }
        round -= 1;
        continue;
      }
      return {
        rawThoughts,
        draftText,
        mcpInvocations,
        errorMessage: sanitizeErrorMessage(streamErrorMessage),
      };
    }

    if (roundFunctionCalls.length === 0 || (!params.mcpBridge && !params.agentToolCtx)) {
      if (
        roundFunctionCalls.length === 0 &&
        draftText.length === roundStartDraftLen &&
        (params.mcpBridge || params.agentToolCtx) &&
        emptyTurnNudges < 2
      ) {
        emptyTurnNudges += 1;
        if (roundModelParts.length > 0) {
          contents.push({ role: 'model', parts: roundModelParts });
        }
        contents.push({
          role: 'user',
          parts: [
            {
              text: 'You produced no tool calls and no final answer in that turn. Execute any remaining workspace/server tools (such as kima_write_files, kima_run_command, kima_start_dev_server) now or write your complete final summary.',
            },
          ],
        });
        continue;
      }
      break;
    }

    // Execute requested local/MCP tools and feed functionResponse parts into next turn
    contents.push({ role: 'model', parts: roundModelParts });
    const functionResponseParts: GeminiPart[] = [];

    for (const call of roundFunctionCalls) {
      if (params.signal.aborted) break;

      if (params.agentToolCtx && LOCAL_TOOL_NAMES.has(call.name)) {
        const preCheck = runPreToolUseHooks({
          toolName: call.name,
          serverId: 'kima-local',
          args: call.args,
          folderPath: params.agentToolCtx.folderPath,
          autonomyLevel: params.agentToolCtx.autonomyLevel,
        });
        if (!preCheck.allowed) {
          functionResponseParts.push({
            functionResponse: {
              name: call.name,
              response: {
                output: preCheck.blockedReason || 'Blocked by PreToolUse hook.',
              },
            },
          });
          continue;
        }

        const tStart = Date.now();
        const rawLocalOut = await invokeLocalAgentTool(
          params.agentToolCtx,
          call.name,
          call.args
        );
        const postOut = runPostToolUseHooks({
          toolName: call.name,
          serverId: 'kima-local',
          outputText: rawLocalOut,
          ok: !rawLocalOut.startsWith('COMMAND_ERROR:'),
          durationMs: Math.max(10, Date.now() - tStart),
        });
        let outputText = postOut.outputText;
        const isLocalFailure =
          outputText.startsWith('COMMAND_ERROR:') ||
          outputText.startsWith('Edit failed:') ||
          outputText.startsWith('Failed starting server:') ||
          outputText.startsWith('Error:') ||
          outputText.startsWith('Browser verify error:');

        if (isLocalFailure) {
          const failSig = `${call.name}:${JSON.stringify(call.args)}`;
          if (failSig === lastFailureSignature) {
            consecutiveFailureCount += 1;
          } else {
            lastFailureSignature = failSig;
            consecutiveFailureCount = 1;
          }

          if (consecutiveFailureCount > 2) {
            outputText += `\n[KIMA Loop Guard]: Blocked repeating identical failing call (${call.name}) ${consecutiveFailureCount} times consecutively. Change your approach, inspect existing files or dependencies first, or report the exact blocker honestly.`;
          } else if (consecutiveFailureCount === 2) {
            outputText += `\n[KIMA Recovery Escalation]: Two consecutive failures detected. STOP repeating the same command or edit; inspect package.json, postcss.config.js, tailwind.config.js, imports, and error lines to perform root-cause repair.`;
            if (params.profile.includeThoughts) {
              const note = '\n\nEscalating to root-cause diagnosis after consecutive failures...\n\n';
              rawThoughts += note;
              params.onThoughtDelta(note);
            }
          } else if (outputText.startsWith('COMMAND_ERROR:') && repairAttempts < 3) {
            repairAttempts += 1;
            outputText += `\n[KIMA Self-Repair ${repairAttempts}/3]: Inspect the exact error above inside your thinking trace, fix the affected source code, and re-run verification.`;
            if (params.profile.includeThoughts) {
              const note = `\n\nCommand failed — diagnosing root cause for self-repair attempt ${repairAttempts}/3...\n\n`;
              rawThoughts += note;
              params.onThoughtDelta(note);
            }
          }
        } else {
          lastFailureSignature = '';
          consecutiveFailureCount = 0;
        }
        functionResponseParts.push({
          functionResponse: {
            name: call.name,
            response: { output: outputText },
          },
        });
        continue;
      }

      if (!params.mcpBridge) continue;

      const mcpToolMeta = params.mcpBridge.findToolByCallableName(call.name);
      const mcpPre = runPreToolUseHooks({
        toolName: mcpToolMeta?.name || call.name,
        serverId: mcpToolMeta?.serverId || 'mcp',
        args: call.args,
        folderPath: params.agentToolCtx?.folderPath ?? null,
        autonomyLevel: params.agentToolCtx?.autonomyLevel ?? 'default',
        annotations: mcpToolMeta?.annotations,
      });
      if (!mcpPre.allowed) {
        functionResponseParts.push({
          functionResponse: {
            name: call.name,
            response: { output: mcpPre.blockedReason || 'Blocked by PreToolUse hook.' },
          },
        });
        continue;
      }

      // Write-Action / Tool-Annotation Approval Gate linked to Execution Autonomy
      const autonomy = params.agentToolCtx?.autonomyLevel ?? 'default';
      if (
        params.mcpBridge.requiresApproval(call.name, autonomy) &&
        params.requestApproval
      ) {
        const meta = params.mcpBridge.describeWriteAction(call.name, call.args);
        const approvalReq: WriteApprovalRequest = {
          approvalId: `apr-${crypto.randomUUID().slice(0, 8)}`,
          requestId: params.requestId || 'chat',
          actionSignature: `${meta.serverId}:${meta.toolName}`,
          ...meta,
        };
        const decision = await params.requestApproval(approvalReq);
        if (!decision.approved) {
          const cancelledRecord: McpToolInvocationRecord = {
            id: `mcpcall-${crypto.randomUUID().slice(0, 8)}`,
            serverId: meta.serverId,
            serverName: meta.serverName,
            toolName: meta.toolName,
            activityLabel: `${meta.serverName} · Action cancelled`,
            durationMs: 0,
            ok: false,
            preview: decision.redirectInstruction || 'Cancelled by user prior to execution.',
          };
          mcpInvocations.push(cancelledRecord);
          params.onToolInvocation?.(cancelledRecord);

          functionResponseParts.push({
            functionResponse: {
              name: call.name,
              response: {
                output: decision.redirectInstruction
                  ? `User redirected: ${decision.redirectInstruction}`
                  : 'Action cancelled by user. Do not perform this write action; politely confirm cancellation.',
              },
            },
          });
          continue;
        }
      }

      const tStart = Date.now();
      const toolRes = await params.mcpBridge.invokeTool(call.name, call.args);
      const durationMs = Math.max(10, Date.now() - tStart);
      const postMcp = runPostToolUseHooks({
        toolName: toolRes.toolName,
        serverId: toolRes.serverId,
        outputText: toolRes.outputText,
        ok: toolRes.ok,
        durationMs,
      });
      toolRes.outputText = postMcp.outputText;

      const record: McpToolInvocationRecord = {
        id: `mcpcall-${crypto.randomUUID().slice(0, 8)}`,
        serverId: toolRes.serverId,
        serverName: toolRes.serverName,
        toolName: toolRes.toolName,
        activityLabel: toolRes.activityLabel,
        durationMs,
        ok: toolRes.ok,
        preview: toolRes.outputText.slice(0, 220),
      };
      mcpInvocations.push(record);
      params.onToolInvocation?.(record);

      if (params.profile.includeThoughts) {
        const thoughtNote = `\n\n${toolRes.activityLabel} (${durationMs}ms). Reviewing returned result.\n\n`;
        rawThoughts += thoughtNote;
        params.onThoughtDelta(thoughtNote);
      }

      functionResponseParts.push({
        functionResponse: {
          name: call.name,
          response: { output: toolRes.outputText },
        },
      });
    }

    contents.push({ role: 'user', parts: functionResponseParts });
  }

  return {
    rawThoughts,
    draftText,
    mcpInvocations: mcpInvocations.length > 0 ? mcpInvocations : undefined,
    usage:
      promptTokens > 0 || completionTokens > 0
        ? {
            promptTokens,
            completionTokens,
            totalTokens: promptTokens + completionTokens,
          }
        : undefined,
  };
  } finally {
    for (const remoteName of uploadedRemoteFileNames) {
      void deleteGeminiUploadedFile(params.apiKey, remoteName);
    }
  }
}

async function streamAnthropic(params: {
  provider: ProviderConfig;
  profile: EffortProfile;
  systemPrompt: string;
  prompt: string;
  history: ChatHistoryTurn[];
  attachments: ChatEngineAttachment[];
  signal: AbortSignal;
  onThoughtDelta: (delta: string) => void;
  onTextDelta: (delta: string) => void;
}): Promise<StreamExecutionResult> {
  const messages: Array<{
    role: 'user' | 'assistant';
    content: Array<Record<string, unknown>>;
  }> = [];

  for (const turn of params.history) {
    if (!turn.content.trim()) continue;
    messages.push({
      role: turn.role,
      content: [{ type: 'text', text: turn.content }],
    });
  }

  const userContent: Array<Record<string, unknown>> = [];
  for (const att of params.attachments) {
    if (att.dataBase64 && att.type.startsWith('image/')) {
      userContent.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: att.type || 'image/png',
          data: att.dataBase64,
        },
      });
    } else if (att.keyframes && att.keyframes.length > 0) {
      for (const kf of att.keyframes.slice(0, 6)) {
        userContent.push({ type: 'text', text: `[Video frame ${att.name} at ${kf.timeLabel}]` });
        userContent.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: 'image/jpeg',
            data: kf.base64Jpeg,
          },
        });
      }
    }
  }
  userContent.push({
    type: 'text',
    text: params.prompt.trim() || 'Please analyze the attached context.',
  });
  messages.push({ role: 'user', content: userContent });

  const budgetTokens =
    params.profile.level === 'medium'
      ? 1024
      : params.profile.level === 'high'
        ? 2500
        : params.profile.level === 'extra' || params.profile.level === 'max'
          ? 4096
          : 0;

  const payload: Record<string, unknown> = {
    model: params.provider.model || 'claude-sonnet-4-20250514',
    max_tokens: Math.max(params.profile.maxOutputTokens, budgetTokens + 1024),
    system: params.systemPrompt,
    messages,
    stream: true,
  };

  if (params.profile.includeThoughts && budgetTokens > 0) {
    payload.thinking = { type: 'enabled', budget_tokens: budgetTokens };
  } else {
    payload.temperature = params.profile.temperature;
  }

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': params.provider.apiKey,
      'anthropic-version': '2023-06-01',
    },
    signal: params.signal,
    body: JSON.stringify(payload),
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    return {
      rawThoughts: '',
      draftText: '',
      errorMessage: `Anthropic API Error (${response.status}): ${errText || 'Request failed'}`,
    };
  }

  let rawThoughts = '';
  let draftText = '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      if (params.signal.aborted) throw new Error('Aborted');
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.replace(/^data:\s*/, '');
        if (!jsonStr || jsonStr === '[DONE]') continue;

        try {
          const evt = JSON.parse(jsonStr) as {
            type?: string;
            error?: { message?: string };
            delta?: {
              type?: string;
              thinking?: string;
              text?: string;
            };
          };
          if (evt.error?.message) {
            return { rawThoughts, draftText, errorMessage: evt.error.message };
          }
          if (evt.type === 'content_block_delta') {
            if (evt.delta?.type === 'thinking_delta' && evt.delta.thinking) {
              rawThoughts += evt.delta.thinking;
              params.onThoughtDelta(evt.delta.thinking);
            } else if (evt.delta?.type === 'text_delta' && evt.delta.text) {
              draftText += evt.delta.text;
              params.onTextDelta(evt.delta.text);
            }
          }
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  return { rawThoughts, draftText };
}

async function streamOpenAICompatible(params: {
  provider: ProviderConfig;
  profile: EffortProfile;
  systemPrompt: string;
  prompt: string;
  history: ChatHistoryTurn[];
  attachments: ChatEngineAttachment[];
  signal: AbortSignal;
  onThoughtDelta: (delta: string) => void;
  onTextDelta: (delta: string) => void;
}): Promise<StreamExecutionResult> {
  const baseUrl =
    params.provider.baseUrl?.replace(/\/$/, '') || 'https://api.openai.com/v1';

  const messages: Array<{
    role: 'system' | 'user' | 'assistant';
    content: string | Array<Record<string, unknown>>;
  }> = [{ role: 'system', content: params.systemPrompt }];

  for (const turn of params.history) {
    if (!turn.content.trim()) continue;
    messages.push({ role: turn.role, content: turn.content });
  }

  const visualParts: Array<Record<string, unknown>> = [];
  for (const a of params.attachments) {
    if (a.dataBase64 && a.type.startsWith('image/')) {
      visualParts.push({
        type: 'image_url',
        image_url: { url: `data:${a.type || 'image/png'};base64,${a.dataBase64}` },
      });
    } else if (a.keyframes && a.keyframes.length > 0) {
      for (const kf of a.keyframes.slice(0, 6)) {
        visualParts.push({ type: 'text', text: `[Video frame ${a.name} at ${kf.timeLabel}]` });
        visualParts.push({
          type: 'image_url',
          image_url: { url: `data:image/jpeg;base64,${kf.base64Jpeg}` },
        });
      }
    }
  }
  if (visualParts.length > 0) {
    const contentParts: Array<Record<string, unknown>> = [
      ...visualParts,
      {
        type: 'text',
        text: params.prompt.trim() || 'Please analyze the attached context.',
      },
    ];
    messages.push({ role: 'user', content: contentParts });
  } else {
    messages.push({ role: 'user', content: params.prompt.trim() });
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.provider.apiKey) {
    headers.Authorization = `Bearer ${params.provider.apiKey}`;
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      model: params.provider.model || 'gpt-4o-mini',
      messages,
      temperature: params.profile.temperature,
      max_tokens: params.profile.maxOutputTokens,
      stream: true,
    }),
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    return {
      rawThoughts: '',
      draftText: '',
      errorMessage: `API Error (${response.status}): ${errText || 'Request failed'}`,
    };
  }

  let rawThoughts = '';
  let draftText = '';
  const router = createThinkTagRouter(
    (t) => {
      rawThoughts += t;
      params.onThoughtDelta(t);
    },
    (c) => {
      draftText += c;
      params.onTextDelta(c);
    }
  );

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      if (params.signal.aborted) throw new Error('Aborted');
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.replace(/^data:\s*/, '');
        if (!jsonStr || jsonStr === '[DONE]') continue;

        try {
          const chunk = JSON.parse(jsonStr) as {
            error?: { message?: string };
            choices?: Array<{
              delta?: {
                content?: string;
                reasoning_content?: string;
                reasoning?: string;
              };
            }>;
          };
          if (chunk.error?.message) {
            return { rawThoughts, draftText, errorMessage: chunk.error.message };
          }
          const delta = chunk.choices?.[0]?.delta;
          if (!delta) continue;
          const reasoningChunk = delta.reasoning_content || delta.reasoning;
          if (reasoningChunk) {
            rawThoughts += reasoningChunk;
            params.onThoughtDelta(reasoningChunk);
          }
          if (delta.content) {
            router.push(delta.content);
          }
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }
  } finally {
    reader.releaseLock();
    router.flush();
  }

  return { rawThoughts, draftText };
}

async function streamOllama(params: {
  provider: ProviderConfig;
  profile: EffortProfile;
  systemPrompt: string;
  prompt: string;
  history: ChatHistoryTurn[];
  attachments: ChatEngineAttachment[];
  signal: AbortSignal;
  onThoughtDelta: (delta: string) => void;
  onTextDelta: (delta: string) => void;
}): Promise<StreamExecutionResult> {
  const baseUrl =
    params.provider.baseUrl?.replace(/\/$/, '') || 'http://127.0.0.1:11434';

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: params.systemPrompt },
    ...params.history
      .filter((t) => t.content.trim())
      .map((t) => ({ role: t.role, content: t.content })),
  ];

  const userMsg: Record<string, unknown> = {
    role: 'user',
    content: params.prompt.trim() || 'Please analyze the attached context.',
  };
  const images: string[] = [];
  for (const a of params.attachments) {
    if (a.dataBase64 && a.type.startsWith('image/')) images.push(a.dataBase64);
    else if (a.keyframes) {
      for (const kf of a.keyframes.slice(0, 4)) images.push(kf.base64Jpeg);
    }
  }
  if (images.length > 0) userMsg.images = images;
  messages.push(userMsg);

  const response = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      model: params.provider.model || 'deepseek-r1:7b',
      messages,
      think: params.profile.includeThoughts,
      stream: true,
      options: { temperature: params.profile.temperature },
    }),
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    return {
      rawThoughts: '',
      draftText: '',
      errorMessage: `Ollama Error (${response.status}): ${errText || 'Request failed'}`,
    };
  }

  let rawThoughts = '';
  let draftText = '';
  const router = createThinkTagRouter(
    (t) => {
      rawThoughts += t;
      params.onThoughtDelta(t);
    },
    (c) => {
      draftText += c;
      params.onTextDelta(c);
    }
  );

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      if (params.signal.aborted) throw new Error('Aborted');
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const item = JSON.parse(trimmed) as {
            error?: string;
            message?: { content?: string; thinking?: string };
          };
          if (item.error) {
            return { rawThoughts, draftText, errorMessage: item.error };
          }
          if (item.message?.thinking) {
            rawThoughts += item.message.thinking;
            params.onThoughtDelta(item.message.thinking);
          }
          if (item.message?.content) {
            router.push(item.message.content);
          }
        } catch {
          // ignore partial NDJSON line
        }
      }
    }
  } finally {
    reader.releaseLock();
    router.flush();
  }

  return { rawThoughts, draftText };
}

export async function streamModelResponse(params: {
  requestId?: string;
  provider: ProviderConfig;
  modelId: string;
  profile: EffortProfile;
  systemPrompt: string;
  prompt: string;
  history: ChatHistoryTurn[];
  attachments: ChatEngineAttachment[];
  mcpBridge?: McpToolBridge;
  agentToolCtx?: AgentToolContext;
  requestApproval?: ApprovalRequestHandler;
  maxToolRounds?: number;
  preventWeakModelFallback?: boolean;
  signal: AbortSignal;
  onStatusPhase?: (phase: string) => void;
  onThoughtDelta: (delta: string) => void;
  onTextDelta: (delta: string) => void;
  onToolInvocation?: (record: McpToolInvocationRecord) => void;
  onCompactedNotice?: (summary: string) => void;
}): Promise<StreamExecutionResult> {
  const { provider } = params;

  if (provider.provider !== 'ollama' && !provider.apiKey.trim()) {
    return {
      rawThoughts: '',
      draftText: '',
      errorMessage:
        'No local provider credentials configured in .env (GEMINI_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY, OPENROUTER_API_KEY, or OLLAMA_URL).',
    };
  }

  switch (provider.provider) {
    case 'anthropic':
      return streamAnthropic(params);
    case 'openai':
    case 'openrouter':
      return streamOpenAICompatible(params);
    case 'ollama':
      return streamOllama(params);
    case 'gemini':
    default:
      return streamGemini({
        requestId: params.requestId,
        apiKey: provider.apiKey,
        modelId: params.modelId,
        profile: params.profile,
        systemPrompt: params.systemPrompt,
        prompt: params.prompt,
        history: params.history,
        attachments: params.attachments,
        mcpBridge: params.mcpBridge,
        agentToolCtx: params.agentToolCtx,
        requestApproval: params.requestApproval,
        maxToolRounds: params.maxToolRounds,
        preventWeakModelFallback: params.preventWeakModelFallback,
        signal: params.signal,
        onStatusPhase: params.onStatusPhase,
        onThoughtDelta: params.onThoughtDelta,
        onTextDelta: params.onTextDelta,
        onToolInvocation: params.onToolInvocation,
        onCompactedNotice: params.onCompactedNotice,
      });
  }
}

export async function runAdversarialVerifierPass(params: {
  provider: ProviderConfig;
  modelId: string;
  userPrompt: string;
  filesDigest: string;
  preventWeakModelFallback?: boolean;
  signal: AbortSignal;
}): Promise<{ passed: boolean; critique: string }> {
  if (params.signal.aborted) return { passed: true, critique: '' };
  if (params.provider.provider !== 'gemini' || !params.provider.apiKey.trim()) {
    return { passed: true, critique: '' };
  }

  const candidates = getGeminiFallbackCandidates(
    resolveGeminiModelId(params.modelId),
    Boolean(params.preventWeakModelFallback)
  );

  for (const model of candidates) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        params.provider.apiKey.trim()
      )}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: params.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: 'You are an adversarial QA auditor. Compare every requirement in the user request against the actual workspace source files and build summary. Reply ONLY with "PASS" if all requested features, styling configs, and real interactive handlers exist; otherwise list ONLY the exact missing items or empty/broken handlers concisely.',
              },
            ],
          },
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `User Requirements:\n${params.userPrompt}\n\nActual Workspace Files & Code Excerpts:\n${params.filesDigest.slice(0, 14000)}`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.15,
            maxOutputTokens: 1024,
          },
        }),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as GeminiStreamChunk;
      const raw = data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim();
      if (!raw) return { passed: true, critique: '' };
      const cleaned = sanitizePrivacyOutput(raw);
      if (/^PASS\b/i.test(cleaned)) {
        return { passed: true, critique: '' };
      }
      return { passed: false, critique: cleaned };
    } catch {
      // try next candidate
    }
  }
  return { passed: true, critique: '' };
}

export async function runSinglePassVerification(params: {
  provider: ProviderConfig;
  modelId: string;
  prompt: string;
  draft: string;
  signal: AbortSignal;
}): Promise<string | null> {
  if (params.signal.aborted) return null;
  if (params.provider.provider !== 'gemini' || !params.provider.apiKey.trim()) {
    return null;
  }

  const targetModel = resolveGeminiModelId(params.modelId);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${encodeURIComponent(
    params.provider.apiKey.trim()
  )}`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: 'You are a strict technical reviewer. Given a user request and a draft answer, respond ONLY with "PASS" if the draft is accurate, safe, and complete, or return a refined final version directly in the same language.',
            },
          ],
        },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `User Request:\n${params.prompt}\n\nDraft Response:\n${params.draft}`,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 4096,
        },
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as GeminiStreamChunk;
    const text = data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!text || text.toUpperCase() === 'PASS') return null;
    return text;
  } catch {
    return null;
  }
}
