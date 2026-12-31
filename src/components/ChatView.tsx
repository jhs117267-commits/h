import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Bot,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  FileCode2,
  FileDiff,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Globe,
  History,
  Image,
  ListChecks,
  Loader2,
  MessageSquarePlus,
  Monitor,
  Pencil,
  Plug,
  Presentation,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Tag,
  Target,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import kimaMascot from '../assets/kima-mascot.png';
import { COMPANY_NAME, KIMA_MODELS } from '../config/models';
import type { LiveThinkingState } from '../services/thinking/thinkingTypes';
import type {
  ApprovalResolutionPayload,
  AttachmentItem,
  ChatMessage,
  CitationPill,
  ClarificationCardData,
  CodeOperationRecord,
  CoworkScheduleProposal,
  LensMode,
  McpServerState,
  McpToolInvocationRecord,
  NotebookSourceBrief,
  StudioArtifact,
  SubAgentRecord,
  WorkspaceMode,
} from '../types/app';
import { AttachmentCards } from './AttachmentCards';
import {
  ChecklistCard,
  ClarificationCard,
  ExecutionTraceCard,
  ExplorationCard,
  InlineDiffCard,
  LivePreviewCard,
  SkillsAuditCard,
  SmartApprovalCard,
  WorkedStepsCard,
} from './ChatCards';
import { ConnectorIcon } from './ConnectorIcon';
import { MarkdownRenderer } from './MarkdownRenderer';
import { MemoryBadge } from './MemoryBadge';
import { ThinkingBlock } from './ThinkingBlock';

interface ChatViewProps {
  messages: ChatMessage[];
  workspaceMode?: WorkspaceMode;
  lensMode?: LensMode;
  servers?: McpServerState[];
  artifacts?: StudioArtifact[];
  activeStudioTabId?: string | null;
  isStudioOpen?: boolean;
  isTemporaryChat?: boolean;
  liveThinking?: LiveThinkingState | null;
  parentConversationId?: string | null;
  branchedFromTitle?: string | null;
  sourceBrief?: NotebookSourceBrief | null;
  liveVoiceActive?: boolean;
  liveVoiceShareScreen?: boolean;
  voicePreference?: string;
  muteLiveVoiceSpeech?: boolean;
  onChangeVoicePreference?: (voice: string) => void;
  onToggleMuteLiveVoiceSpeech?: () => void;
  onSaveVoiceTranscript?: (transcript: string, voice: string, durationSec: number) => void;
  onOpenSideQuestion?: () => void;
  onOpenTeamMonitor?: () => void;
  onOpenFilePath?: (filePath: string) => void;
  onRewindToMessage?: (msg: ChatMessage) => void;
  onSaveAsSkill?: (msg: ChatMessage) => void;
  onToggleLiveVoiceShareScreen?: () => void;
  onCloseLiveVoice?: () => void;
  onInterruptLiveVoice?: () => void;
  onOpenParentConversation?: (id: string) => void;
  onOpenSubAgentChat?: (conversationId: string) => void;
  onBranchFromMessage?: (messageId: string) => void;
  onSaveToNote?: (msg: ChatMessage) => void;
  onOpenCitation?: (cit: CitationPill) => void;
  onOpenBrowserUrl?: (url: string) => void;
  onSubmitClarification?: (
    msgId: string,
    card: ClarificationCardData,
    answers: Record<string, string>,
    skipped?: boolean
  ) => void;
  onAskSuggestedQuestion?: (question: string) => void;
  onAutoLabelSources?: () => void;
  onRegenerateMessage?: (assistantMessageId: string) => void;
  onEditUserMessage?: (userMessageId: string, updatedText: string) => void;
  onResolveApproval?: (
    approvalId: string,
    payload: boolean | ApprovalResolutionPayload
  ) => void;
  onConnectIntegration?: (serverId: string) => Promise<void>;
  onToggleStudioArtifact?: (artifactId: string) => void;
  onPreviewMedia?: (att: AttachmentItem, startSec?: number) => void;
  onApproveScheduleProposal?: (
    msgId: string,
    proposal: CoworkScheduleProposal
  ) => Promise<void>;
  onCancelScheduleProposal?: (msgId: string) => void;
}

const SubAgentCardsRow: React.FC<{
  subAgents: SubAgentRecord[];
  onOpenChat?: (convId: string) => void;
}> = ({ subAgents, onOpenChat }) => {
  if (!subAgents || subAgents.length === 0) return null;
  return (
    <div
      data-testid="subagent-cards"
      className="my-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2"
    >
      {subAgents.map((sa) => (
        <div
          key={sa.id}
          className="rounded-xl bg-[#222220] border border-white/[0.09] px-3 py-2 flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0">
            {sa.status === 'running' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A8A29E] shrink-0" />
            ) : (
              <Bot className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-[#F5F5F4] truncate">
                {sa.title}
              </div>
              {sa.summary && (
                <div className="text-[11px] text-[#8E8E87] truncate">
                  {sa.summary}
                </div>
              )}
            </div>
          </div>
          {onOpenChat && (
            <button
              type="button"
              onClick={() => onOpenChat(sa.conversationId)}
              className="h-6 px-2.5 rounded-lg bg-[#32322F] hover:bg-[#3e3e3a] text-[11px] font-medium text-[#F5F5F4] shrink-0 cursor-pointer whitespace-nowrap"
            >
              Open chat
            </button>
          )}
        </div>
      ))}
    </div>
  );
};

const CitationPillsRow: React.FC<{
  citations: CitationPill[];
  onOpenCitation?: (cit: CitationPill) => void;
}> = ({ citations, onOpenCitation }) => {
  const [hoverId, setHoverId] = useState<string | null>(null);
  if (!citations || citations.length === 0) return null;

  return (
    <div
      data-testid="domain-citation-pills"
      className="mt-2.5 flex flex-wrap items-center gap-1.5 relative"
    >
      {citations.map((cit) => (
        <div
          key={cit.id}
          className="relative"
          onMouseEnter={() => setHoverId(cit.id)}
          onMouseLeave={() => setHoverId(null)}
        >
          <button
            type="button"
            onClick={() => onOpenCitation?.(cit)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.045] hover:bg-white/[0.10] border border-white/[0.09] text-[11.5px] text-[#C8C8C2] hover:text-[#F5F5F4] transition-colors max-w-[220px] cursor-pointer"
          >
            <Globe className="w-3 h-3 text-[#A8A29E] shrink-0" />
            <span className="truncate">
              {cit.domainOrFile ||
                (cit as unknown as { sourceName?: string }).sourceName ||
                cit.label}
            </span>
          </button>

          {hoverId === cit.id && cit.excerpt && (
            <div className="absolute left-0 bottom-full mb-1.5 w-[290px] rounded-xl bg-[#222220] border border-white/[0.12] p-2.5 shadow-[0_18px_45px_rgba(0,0,0,0.68)] z-40 pointer-events-none">
              <div className="text-[10.5px] font-medium text-[#F5F5F4] truncate mb-1">
                {cit.label}
              </div>
              <p className="text-[11.5px] text-[#DEDED9] leading-snug line-clamp-4">
                {cit.excerpt}
              </p>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

const CoworkIntegrationsTimeline: React.FC<{
  records: McpToolInvocationRecord[];
  servers: McpServerState[];
}> = ({ records, servers }) => {
  const [expanded, setExpanded] = useState(true);
  const [openResultId, setOpenResultId] = useState<string | null>(null);
  if (records.length === 0) return null;

  return (
    <div className="mb-3">
      <button
        type="button"
        onClick={() => setExpanded((p) => !p)}
        className="inline-flex items-center gap-1.5 text-[12px] text-[#9B9B96] hover:text-[#F5F5F4] py-1 cursor-pointer"
      >
        <span>
          Used {records.length} integration{records.length > 1 ? 's' : ''}
        </span>
        {expanded ? (
          <ChevronDown className="w-3.5 h-3.5" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5" />
        )}
      </button>

      {expanded && (
        <div className="mt-1 ml-2 pl-4 border-l border-white/[0.12] space-y-2.5">
          {records.map((inv) => {
            const srv = servers.find((s) => s.id === inv.serverId);
            const isResultOpen = openResultId === inv.id;
            return (
              <div key={inv.id} className="relative">
                <div className="flex items-center gap-2 text-[12.5px] text-[#ECECE9]">
                  {srv ? (
                    <ConnectorIcon iconId={srv.iconId} alt={srv.name} size="sm" />
                  ) : (
                    <Plug className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                  )}
                  <span className="truncate font-medium">
                    {inv.activityLabel || `${inv.serverName} · ${inv.toolName}`}
                  </span>
                </div>
                {inv.preview && (
                  <button
                    type="button"
                    onClick={() =>
                      setOpenResultId(isResultOpen ? null : inv.id)
                    }
                    className="ml-6 mt-0.5 text-[11px] text-[#8E8E87] hover:text-[#C8C8C2] cursor-pointer"
                  >
                    {isResultOpen ? 'Hide result' : 'Result'}
                  </button>
                )}
                {isResultOpen && inv.preview && (
                  <div className="ml-6 mt-1 rounded-lg bg-[#141413] border border-white/[0.07] p-2 text-[11.5px] font-mono text-[#B5B5AE] whitespace-pre-wrap break-words max-h-[140px] overflow-y-auto">
                    {inv.preview}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const CoworkScheduleCard: React.FC<{
  proposal: CoworkScheduleProposal;
  onSchedule: () => Promise<void>;
  onCancel: () => void;
}> = ({ proposal, onSchedule, onCancel }) => {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (proposal.cancelled) {
    return null;
  }

  if (proposal.createdTaskId) {
    return (
      <div className="my-2.5 rounded-xl bg-[#222220] border border-white/[0.09] px-3.5 py-2 flex items-center justify-between gap-3 text-[12px]">
        <div className="flex items-center gap-2 min-w-0 text-[#F5F5F4]">
          <CalendarClock className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
          <span className="truncate font-medium">
            Created scheduled task: {proposal.name}
          </span>
        </div>
        <span className="text-[#8E8E87] capitalize shrink-0">
          {proposal.frequency} · {proposal.timeOfDay}
        </span>
      </div>
    );
  }

  return (
    <div
      data-testid="cowork-schedule-card"
      className="my-3 rounded-2xl bg-[#222220] border border-white/[0.11] p-4 space-y-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.4)]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <CalendarClock className="w-4 h-4 text-[#A8A29E] mt-0.5 shrink-0" />
          <div className="min-w-0">
            <div className="text-[13.5px] font-medium text-[#F5F5F4] truncate">
              Schedule task · {proposal.name}
            </div>
            <div className="text-[12px] text-[#9B9B96] capitalize">
              {proposal.frequency} at {proposal.timeOfDay}
            </div>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setDetailsOpen((p) => !p)}
        className="inline-flex items-center gap-1 text-[12px] text-[#9B9B96] hover:text-white cursor-pointer"
      >
        {detailsOpen ? (
          <ChevronDown className="w-3.5 h-3.5" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5" />
        )}
        <span>Details</span>
      </button>

      {detailsOpen && (
        <div className="rounded-xl bg-[#191918] border border-white/[0.07] p-3 text-[12px] text-[#C8C8C2] leading-relaxed whitespace-pre-wrap">
          {proposal.prompt}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.10] text-[12.5px] text-[#D4D4CE] cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void onSchedule().finally(() => setBusy(false));
          }}
          className="h-8 px-3.5 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>Schedule</span>
        </button>
      </div>
    </div>
  );
};

const CodeOpsList: React.FC<{ operations: CodeOperationRecord[] }> = ({
  operations,
}) => {
  if (operations.length === 0) return null;
  return (
    <div className="mb-2.5 space-y-1">
      {operations.map((op) => (
        <div
          key={op.id}
          className="flex items-center gap-2 text-[12.5px] text-[#C8C8C2]"
        >
          <ListChecks className="w-3.5 h-3.5 text-[#8E8E87] shrink-0" />
          <span className="font-mono text-[#F5F5F4]">{op.label}</span>
          {op.deltaLines !== undefined && (
            <span className="font-mono text-[11.5px] text-[#A8A29E]">
              +{op.deltaLines}
            </span>
          )}
        </div>
      ))}
    </div>
  );
};

const ActivityBar: React.FC<{ records: McpToolInvocationRecord[] }> = ({
  records,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  if (records.length === 0) return null;

  return (
    <div className="mb-2.5 space-y-1.5">
      {records.map((inv) => {
        const isOpen = expandedId === inv.id;
        return (
          <div
            key={inv.id}
            className="rounded-xl bg-white/[0.035] border border-white/[0.08] overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setExpandedId(isOpen ? null : inv.id)}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 min-w-0 text-[12px] text-[#DEDED9]">
                <Plug
                  className={`w-3.5 h-3.5 shrink-0 ${
                    inv.ok ? 'text-[#F5F5F4]' : 'text-[#A8A29E]'
                  }`}
                />
                <span className="truncate font-medium">
                  {inv.activityLabel || `${inv.serverName} · ${inv.toolName}`}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[#8E8E87] shrink-0">
                {inv.durationMs > 0 && <span>{inv.durationMs}ms</span>}
                {isOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </span>
            </button>
            {isOpen && inv.preview && (
              <div className="px-3 py-2 border-t border-white/[0.06] bg-[#141413]/70 text-[11.5px] font-mono text-[#AEAEA8] whitespace-pre-wrap break-words max-h-[160px] overflow-y-auto">
                {inv.preview}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export const ChatView: React.FC<ChatViewProps> = ({
  messages,
  workspaceMode = 'chat',
  lensMode = 'developer',
  servers = [],
  artifacts = [],
  activeStudioTabId = null,
  isStudioOpen = false,
  isTemporaryChat = false,
  liveThinking = null,
  parentConversationId = null,
  branchedFromTitle = null,
  sourceBrief = null,
  liveVoiceActive = false,
  liveVoiceShareScreen = false,
  voicePreference = 'Zephyr',
  muteLiveVoiceSpeech = false,
  onChangeVoicePreference,
  onToggleMuteLiveVoiceSpeech,
  onSaveVoiceTranscript,
  onOpenSideQuestion,
  onOpenTeamMonitor,
  onOpenFilePath,
  onRewindToMessage,
  onSaveAsSkill,
  onToggleLiveVoiceShareScreen,
  onCloseLiveVoice,
  onInterruptLiveVoice,
  onOpenParentConversation,
  onOpenSubAgentChat,
  onBranchFromMessage,
  onSaveToNote,
  onOpenCitation,
  onOpenBrowserUrl,
  onSubmitClarification,
  onAskSuggestedQuestion,
  onAutoLabelSources,
  onRegenerateMessage,
  onEditUserMessage,
  onResolveApproval,
  onConnectIntegration,
  onToggleStudioArtifact,
  onPreviewMedia,
  onApproveScheduleProposal,
  onCancelScheduleProposal,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const prevMsgCountRef = useRef(messages.length);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [zoomedImg, setZoomedImg] = useState<{ url: string; title: string } | null>(null);
  const [hoveredNavIdx, setHoveredNavIdx] = useState<number | null>(null);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [voiceTranscriptDraft, setVoiceTranscriptDraft] = useState(
    'Ready for voice conversation while background tasks continue.'
  );
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!liveVoiceActive) {
      setVoiceSeconds(0);
      return;
    }
    const id = window.setInterval(() => {
      setVoiceSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [liveVoiceActive]);

  const handleContainerScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 100;
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const addedMessage = messages.length > prevMsgCountRef.current;
    prevMsgCountRef.current = messages.length;

    if (addedMessage) {
      const last = messages[messages.length - 1];
      if (last?.role === 'user') {
        isNearBottomRef.current = true;
      }
    }

    if (isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [
    messages,
    liveThinking?.streamingText,
    liveThinking?.rawThoughts,
    liveThinking?.pendingApproval,
  ]);

  const getModelName = (modelId: string) =>
    KIMA_MODELS.find((m) => m.id === modelId)?.name ?? COMPANY_NAME;

  const handleCopyText = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = content;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  const beginEdit = (msg: ChatMessage) => {
    setEditingMsgId(msg.id);
    setEditDraft(msg.content);
  };

  const commitEdit = (id: string) => {
    const trimmed = editDraft.trim();
    setEditingMsgId(null);
    if (trimmed) {
      onEditUserMessage?.(id, trimmed);
    }
  };

  const renderConnectActions = (ids?: string[]) => {
    if (!ids || ids.length === 0 || !onConnectIntegration) return null;
    const targets = ids
      .map((id) => servers.find((s) => s.id === id))
      .filter((s): s is McpServerState => Boolean(s));
    if (targets.length === 0) return null;

    return (
      <div className="mt-3 flex flex-wrap gap-2">
        {targets.map((srv) => {
          const isConnected = srv.status === 'connected';
          const isBusy = connectingId === srv.id;
          return (
            <button
              key={srv.id}
              type="button"
              disabled={isBusy || isConnected}
              onClick={() => {
                setConnectingId(srv.id);
                void onConnectIntegration(srv.id).finally(() =>
                  setConnectingId(null)
                );
              }}
              className={`h-9 px-3.5 rounded-xl border text-[12.5px] font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                isConnected
                  ? 'bg-white/[0.08] border-white/[0.14] text-[#F5F5F4]'
                  : 'bg-[#262624] hover:bg-[#32322F] border-white/[0.12] text-[#F5F5F4]'
              }`}
            >
              <ConnectorIcon iconId={srv.iconId} alt={srv.name} size="sm" />
              {isBusy ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Connecting {srv.name}...</span>
                </>
              ) : isConnected ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#F5F5F4]" />
                  <span>{srv.name} Connected</span>
                </>
              ) : (
                <span>Connect {srv.name}</span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="relative flex-1 flex min-h-0 overflow-hidden">
      <div
        ref={scrollContainerRef}
        onScroll={handleContainerScroll}
        className="flex-1 overflow-y-auto px-4 pt-4 pb-24"
      >
        <div className="w-full max-w-[720px] mx-auto space-y-6">
          {(onOpenSideQuestion || onOpenTeamMonitor) && (
            <div className="flex items-center justify-end gap-1.5">
              {onOpenSideQuestion && (
                <button
                  type="button"
                  data-testid="open-side-question-btn"
                  onClick={onOpenSideQuestion}
                  className="h-7 px-2.5 rounded-lg bg-[#222220] hover:bg-[#32322F] border border-white/[0.08] text-[11.5px] text-[#E6E6E1] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5 text-[#A8A29E]" />
                  <span>Side Question</span>
                </button>
              )}
              {onOpenTeamMonitor && (
                <button
                  type="button"
                  data-testid="open-team-monitor-btn"
                  onClick={onOpenTeamMonitor}
                  className="h-7 px-2.5 rounded-lg bg-[#222220] hover:bg-[#32322F] border border-white/[0.08] text-[11.5px] text-[#E6E6E1] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Users className="w-3.5 h-3.5 text-[#A8A29E]" />
                  <span>Team</span>
                </button>
              )}
            </div>
          )}
        {isTemporaryChat && (
          <div className="flex justify-center">
            <span className="text-[11.5px] text-[#9B9B96] px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.07]">
              Temporary Chat — not saved to history or memory
            </span>
          </div>
        )}

        {parentConversationId && (
          <div
            data-testid="continued-from-divider"
            className="flex items-center gap-3 py-1"
          >
            <div className="flex-1 h-px bg-white/[0.08]" />
            <button
              type="button"
              onClick={() => onOpenParentConversation?.(parentConversationId)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#222220] hover:bg-[#32322F] border border-white/[0.10] text-[11.5px] text-[#C8C8C2] hover:text-white cursor-pointer"
            >
              <GitBranch className="w-3 h-3 text-[#A8A29E]" />
              <span>
                Continued from {branchedFromTitle || 'chat'}
              </span>
            </button>
            <div className="flex-1 h-px bg-white/[0.08]" />
          </div>
        )}

        {sourceBrief && (
          <div
            data-testid="notebook-source-brief"
            className="rounded-xl bg-[#222220] border border-white/[0.08] p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-medium text-[#F5F5F4]">
                <FileText className="w-3.5 h-3.5 text-[#A8A29E]" />
                <span>{sourceBrief.title}</span>
              </div>
              {onAutoLabelSources && (
                <button
                  type="button"
                  onClick={onAutoLabelSources}
                  className="h-6 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-[#F5F5F4] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Tag className="w-3 h-3 text-[#A8A29E]" />
                  <span>Auto-Label</span>
                </button>
              )}
            </div>
            <p className="text-[12.5px] text-[#B5B5AE] leading-relaxed">
              {sourceBrief.summary}
            </p>
            {sourceBrief.suggestedQuestions.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {sourceBrief.suggestedQuestions.map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onAskSuggestedQuestion?.(q)}
                    className="px-2.5 py-1 rounded-lg bg-[#191918] hover:bg-[#32322F] border border-white/[0.08] text-[11.5px] text-[#DEDED9] text-left cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {messages.map((msg) =>
          msg.role === 'user' ? (
            <div
              key={msg.id}
              ref={(el) => {
                msgRefs.current[msg.id] = el;
              }}
              className="group flex flex-col items-end gap-1.5"
            >
              {msg.attachments && msg.attachments.length > 0 && (
                <div className="flex justify-end w-full">
                  <AttachmentCards
                    attachments={msg.attachments}
                    onPreviewMedia={onPreviewMedia}
                    compact
                  />
                </div>
              )}

              {editingMsgId === msg.id ? (
                <div className="w-full max-w-[85%] rounded-2xl bg-[#242422] border border-white/[0.18] p-3 space-y-2.5">
                  <textarea
                    autoFocus
                    rows={3}
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        commitEdit(msg.id);
                      }
                      if (e.key === 'Escape') {
                        setEditingMsgId(null);
                      }
                    }}
                    className="w-full bg-transparent text-[14.5px] leading-relaxed text-[#F5F5F4] resize-none outline-none"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingMsgId(null)}
                      className="px-3 py-1 rounded-lg text-[12px] text-[#9B9B96] hover:text-[#F5F5F4] hover:bg-white/[0.06] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => commitEdit(msg.id)}
                      className="px-3 py-1 rounded-lg text-[12px] font-medium bg-[#F5F5F4] text-[#191918] hover:bg-white cursor-pointer"
                    >
                      Save &amp; Resend
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div
                    dir="auto"
                    className="bg-[#242422] border border-white/[0.08] text-[#F5F5F4] rounded-2xl px-4 py-2.5 max-w-[82%] text-[14.5px] leading-relaxed whitespace-pre-wrap"
                  >
                    {msg.content}
                  </div>
                  <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-1 pr-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyText(msg.id, msg.content)}
                      aria-label="Copy message"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11.5px] text-[#9B9B96] hover:text-[#F5F5F4] hover:bg-white/[0.05] transition-colors cursor-pointer"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3 h-3 text-[#F5F5F4]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                    {onEditUserMessage && !liveThinking?.isStreaming && (
                      <button
                        type="button"
                        onClick={() => beginEdit(msg)}
                        aria-label="Edit message"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11.5px] text-[#9B9B96] hover:text-[#F5F5F4] hover:bg-white/[0.05] transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div
              key={msg.id}
              ref={(el) => {
                msgRefs.current[msg.id] = el;
              }}
              className="group flex flex-col gap-1.5 max-w-[96%]"
            >
              <div className="flex items-center gap-2">
                <img
                  src={kimaMascot}
                  alt={COMPANY_NAME}
                  draggable={false}
                  className="w-5 h-5 object-contain select-none"
                />
                <span className="text-[12.5px] font-semibold tracking-wide text-[#F5F5F4]">
                  {getModelName(msg.modelId)}
                </span>
              </div>
              <div className="pl-7 min-w-0">
                {msg.compacted && (
                  <div
                    data-testid="compacted-session-row"
                    className="mb-2 inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.07] text-[11.5px] text-[#9B9B96]"
                  >
                    <span>Compacted session summary</span>
                  </div>
                )}

                {msg.thinking && <ThinkingBlock trace={msg.thinking} />}

                {msg.explorations && (
                  <ExplorationCard explorations={msg.explorations} />
                )}

                {msg.workedSteps && msg.workedSteps.length > 0 && (
                  <WorkedStepsCard
                    steps={msg.workedSteps}
                    totalDurationMs={msg.thinking?.durationMs}
                    lensMode={lensMode}
                    onZoomImage={(url, title) => setZoomedImg({ url, title })}
                  />
                )}

                {msg.executionTrace && (
                  <ExecutionTraceCard trace={msg.executionTrace} />
                )}

                {msg.goalProgress && (
                  <div
                    data-testid="goal-progress-card"
                    className="my-2 rounded-xl bg-[#222220] border border-white/[0.09] px-3 py-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11.5px] min-w-0">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#F5F5F4] min-w-0 flex-1">
                        <Target className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                        <span className="truncate">{msg.goalProgress.title}</span>
                      </span>
                      <span className="text-[10.5px] font-mono uppercase text-[#A8A29E] shrink-0">
                        {msg.goalProgress.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {msg.goalProgress.milestones.map((ms) => (
                        <span
                          key={ms.id}
                          className={`px-2 py-0.5 rounded-md text-[10.5px] border ${
                            ms.status === 'done'
                              ? 'bg-[#2A2A27] border-white/[0.12] text-[#F5F5F4]'
                              : 'bg-[#191918] border-white/[0.07] text-[#8E8E87]'
                          }`}
                        >
                          {ms.status === 'done' ? '✓ ' : ''}
                          {ms.title}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {msg.hookEvents && msg.hookEvents.length > 0 && (
                  <div
                    data-testid="message-hook-events"
                    className="my-2 space-y-1"
                  >
                    {msg.hookEvents.map((hk, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg bg-[#222220] border border-white/[0.10] px-2.5 py-1.5 flex items-center gap-2 text-[11.5px] text-[#F5F5F4]"
                      >
                        <ShieldAlert className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                        <span className="font-mono text-[10.5px] text-[#A8A29E] shrink-0">
                          [{hk.lifecycle} · {hk.decision}]
                        </span>
                        <span className="truncate">{hk.reason || hk.toolName}</span>
                      </div>
                    ))}
                  </div>
                )}

                {onOpenFilePath && (() => {
                  const fileSet = new Set<string>();
                  for (const d of msg.inlineDiffs || []) {
                    if (d.filePath) fileSet.add(d.filePath);
                  }
                  for (const s of msg.workedSteps || []) {
                    if ((s.kind === 'created' || s.kind === 'edited') && s.filePath) {
                      fileSet.add(s.filePath);
                    }
                  }
                  const files = Array.from(fileSet).slice(0, 12);
                  if (files.length === 0) return null;
                  return (
                    <div
                      data-testid="message-file-links"
                      className="mb-2.5 flex flex-wrap items-center gap-1.5"
                    >
                      {files.map((fp) => {
                        const base = fp.split(/[/\\]/).pop() || fp;
                        const low = base.toLowerCase();
                        const Icon = low.endsWith('.svg')
                          ? Image
                          : low.endsWith('.csv')
                            ? FileSpreadsheet
                            : low.endsWith('.md')
                              ? FileText
                              : FileCode2;
                        return (
                          <button
                            key={fp}
                            type="button"
                            onClick={() => onOpenFilePath(fp)}
                            className="h-7 px-2.5 rounded-lg bg-[#222220] hover:bg-[#32322F] border border-white/[0.09] text-[11.5px] font-mono text-[#F5F5F4] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Icon className="w-3 h-3 text-[#A8A29E] shrink-0" />
                            <span>{base}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}

                {msg.mcpInvocations && (
                  lensMode === 'knowledge' || workspaceMode === 'cowork' ? (
                    <CoworkIntegrationsTimeline
                      records={msg.mcpInvocations}
                      servers={servers}
                    />
                  ) : (
                    <ActivityBar records={msg.mcpInvocations} />
                  )
                )}

                {lensMode === 'developer' && msg.codeOperations && msg.codeOperations.length > 0 && (
                  <CodeOpsList operations={msg.codeOperations} />
                )}

                {msg.inlineDiffs &&
                  msg.inlineDiffs.map((df) => (
                    <InlineDiffCard
                      key={df.id}
                      diff={df}
                      defaultExpanded={lensMode === 'developer'}
                    />
                  ))}

                {msg.livePreviews &&
                  msg.livePreviews.map((pv) => (
                    <LivePreviewCard
                      key={pv.id}
                      preview={pv}
                      onOpenBrowser={(u) => onOpenBrowserUrl?.(u)}
                    />
                  ))}

                {msg.studioArtifactId && (() => {
                  const art = artifacts.find((a) => a.id === msg.studioArtifactId);
                  if (!art) return null;
                  const isActiveOpen = isStudioOpen && activeStudioTabId === art.id;
                  const icon =
                    art.kind === 'slides' ? (
                      <Presentation className="w-4 h-4 text-[#F5F5F4]" />
                    ) : art.kind === 'preview' ? (
                      <Code2 className="w-4 h-4 text-[#F5F5F4]" />
                    ) : art.kind === 'diff' ? (
                      <FileDiff className="w-4 h-4 text-[#F5F5F4]" />
                    ) : (
                      <FileText className="w-4 h-4 text-[#F5F5F4]" />
                    );
                  return (
                    <button
                      type="button"
                      onClick={() => onToggleStudioArtifact?.(art.id)}
                      className="mb-3 w-full max-w-[380px] rounded-xl bg-[#222220] hover:bg-[#2A2A27] border border-white/[0.10] px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0">
                          {icon}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-[#F5F5F4] truncate">
                            {art.title}
                          </div>
                          <div className="text-[11px] text-[#8E8E87] capitalize">
                            KIMA {art.kind.replace('_', ' ')} · Rev {art.currentVersion}
                          </div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-white/[0.08] text-[11.5px] font-medium text-[#F5F5F4] shrink-0 whitespace-nowrap">
                        {isActiveOpen ? 'Viewing in panel' : 'Open'}
                      </span>
                    </button>
                  );
                })()}

                <MarkdownRenderer
                  content={msg.content}
                  onOpenFilePath={onOpenFilePath}
                  onTimestampClick={(() => {
                    if (!onPreviewMedia) return undefined;
                    const recentVideo = [...messages]
                      .reverse()
                      .flatMap((m) => m.attachments || [])
                      .find(
                        (a) =>
                          a.category === 'media' || a.type.startsWith('video/')
                      );
                    if (!recentVideo) return undefined;
                    return (sec: number) => onPreviewMedia(recentVideo, sec);
                  })()}
                />

                {msg.clarificationCard && (
                  <ClarificationCard
                    card={msg.clarificationCard}
                    onSubmit={(answers) =>
                      onSubmitClarification?.(msg.id, msg.clarificationCard!, answers, false)
                    }
                    onSkip={() =>
                      onSubmitClarification?.(msg.id, msg.clarificationCard!, {}, true)
                    }
                  />
                )}

                {msg.checklist && msg.checklist.length > 0 && (
                  <ChecklistCard items={msg.checklist} />
                )}

                {msg.skillsAudit && msg.skillsAudit.length > 0 && (
                  <SkillsAuditCard entries={msg.skillsAudit} />
                )}

                {msg.subAgents && msg.subAgents.length > 0 && (
                  <SubAgentCardsRow
                    subAgents={msg.subAgents}
                    onOpenChat={onOpenSubAgentChat}
                  />
                )}

                {msg.proposedSchedule && onApproveScheduleProposal && onCancelScheduleProposal && (
                  <CoworkScheduleCard
                    proposal={msg.proposedSchedule}
                    onSchedule={() =>
                      onApproveScheduleProposal(msg.id, msg.proposedSchedule!)
                    }
                    onCancel={() => onCancelScheduleProposal(msg.id)}
                  />
                )}

                {renderConnectActions(msg.suggestedConnectIds)}

                {workspaceMode === 'code' && (msg.usage || msg.thinking) && (
                  <div className="mt-2 inline-flex items-center gap-2 text-[11px] font-mono text-[#787872]">
                    <span>
                      {msg.thinking
                        ? `${Math.max(1, Math.round(msg.thinking.durationMs / 1000))}s`
                        : ''}
                    </span>
                    {msg.usage && (
                      <span>
                        · {(msg.usage.totalTokens / 1000).toFixed(1)}k tokens
                      </span>
                    )}
                  </div>
                )}

                {msg.citations && msg.citations.length > 0 ? (
                  <CitationPillsRow
                    citations={msg.citations}
                    onOpenCitation={onOpenCitation}
                  />
                ) : (
                  msg.sources &&
                  msg.sources.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      {msg.sources.map((src, sIdx) => (
                        <a
                          key={`${src.url}-${sIdx}`}
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[11.5px] text-[#C8C8C2] hover:text-[#F5F5F4] transition-colors max-w-[240px]"
                        >
                          <Globe className="w-3 h-3 text-[#8E8E87] shrink-0" />
                          <span className="truncate">{src.title}</span>
                        </a>
                      ))}
                    </div>
                  )
                )}

                {msg.memoryUpdates && msg.memoryUpdates.length > 0 && (
                  <MemoryBadge updates={msg.memoryUpdates} />
                )}

                <div className="mt-1.5 opacity-75 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyText(msg.id, msg.content)}
                    aria-label="Copy response"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] text-[#9B9B96] hover:text-[#F5F5F4] hover:bg-white/[0.05] transition-colors cursor-pointer"
                  >
                    {copiedId === msg.id ? (
                      <>
                        <Check className="w-3 h-3 text-[#F5F5F4]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  {onSaveToNote && (
                    <button
                      type="button"
                      onClick={() => onSaveToNote(msg)}
                      aria-label="Save to Note"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] text-[#9B9B96] hover:text-[#F5F5F4] hover:bg-white/[0.05] transition-colors cursor-pointer"
                    >
                      <BookmarkPlus className="w-3 h-3" />
                      <span>Save to Note</span>
                    </button>
                  )}
                  {onBranchFromMessage && (
                    <button
                      type="button"
                      onClick={() => onBranchFromMessage(msg.id)}
                      aria-label="Branch from here"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] text-[#9B9B96] hover:text-[#F5F5F4] hover:bg-white/[0.05] transition-colors cursor-pointer"
                    >
                      <GitBranch className="w-3 h-3" />
                      <span>Branch from here</span>
                    </button>
                  )}
                  {onRegenerateMessage && !liveThinking?.isStreaming && (
                    <button
                      type="button"
                      onClick={() => onRegenerateMessage(msg.id)}
                      aria-label="Regenerate response"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] text-[#9B9B96] hover:text-[#F5F5F4] hover:bg-white/[0.05] transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Regenerate</span>
                    </button>
                  )}
                  {onRewindToMessage && msg.checkpointId && !liveThinking?.isStreaming && (
                    <button
                      type="button"
                      onClick={() => onRewindToMessage(msg)}
                      data-testid="rewind-to-here-btn"
                      aria-label="Rewind to Here"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] text-[#9B9B96] hover:text-[#F5F5F4] hover:bg-white/[0.05] transition-colors cursor-pointer"
                    >
                      <History className="w-3 h-3" />
                      <span>Rewind to Here</span>
                    </button>
                  )}
                  {onSaveAsSkill && !liveThinking?.isStreaming && (
                    <button
                      type="button"
                      onClick={() => onSaveAsSkill(msg)}
                      data-testid="save-as-skill-btn"
                      aria-label="Save as Skill"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] text-[#9B9B96] hover:text-[#F5F5F4] hover:bg-white/[0.05] transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Save as Skill</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        )}

        {liveThinking && liveThinking.isStreaming && (
          <div className="flex flex-col gap-1.5 max-w-[96%]">
            <div className="flex items-center gap-2">
              <img
                src={kimaMascot}
                alt={COMPANY_NAME}
                draggable={false}
                className="w-5 h-5 object-contain select-none"
              />
              <span className="text-[12.5px] font-semibold tracking-wide text-[#F5F5F4]">
                {COMPANY_NAME}
              </span>
            </div>
            <div className="pl-7">
              <ThinkingBlock
                isStreaming
                elapsedMs={liveThinking.elapsedMs}
                statusPhase={liveThinking.statusPhase}
                thoughtTitle={liveThinking.thoughtTitle}
                trace={{
                  durationMs: liveThinking.elapsedMs,
                  effortLevel: liveThinking.effortLevel,
                  rawThoughts: liveThinking.rawThoughts,
                }}
              />

              {liveThinking.explorations && (
                <ExplorationCard explorations={liveThinking.explorations} />
              )}

              {liveThinking.checklist && liveThinking.checklist.length > 0 && (
                <ChecklistCard
                  items={liveThinking.checklist}
                  elapsedMs={liveThinking.elapsedMs}
                />
              )}

              {liveThinking.hookEvents && liveThinking.hookEvents.length > 0 && (
                <div
                  data-testid="live-hook-events"
                  className="my-1.5 space-y-1"
                >
                  {liveThinking.hookEvents.slice(-3).map((hk, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg bg-[#222220] border border-white/[0.10] px-2.5 py-1.5 flex items-center gap-2 text-[11.5px] text-[#F5F5F4]"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                      <span className="font-mono text-[11px] text-[#A8A29E]">
                        [{hk.lifecycle}]
                      </span>
                      <span className="truncate">{hk.reason || `${hk.toolName}: ${hk.decision}`}</span>
                    </div>
                  ))}
                </div>
              )}

              {liveThinking.workedSteps && liveThinking.workedSteps.length > 0 && (
                <WorkedStepsCard
                  steps={liveThinking.workedSteps}
                  totalDurationMs={liveThinking.elapsedMs}
                  lensMode={lensMode}
                  onZoomImage={(url, title) => setZoomedImg({ url, title })}
                />
              )}

              {liveThinking.executionTrace && (
                <ExecutionTraceCard trace={liveThinking.executionTrace} />
              )}

              {liveThinking.inlineDiffs &&
                liveThinking.inlineDiffs.map((df) => (
                  <InlineDiffCard key={df.id} diff={df} defaultExpanded={lensMode === 'developer'} />
                ))}

              {liveThinking.livePreviews &&
                liveThinking.livePreviews.map((pv) => (
                  <LivePreviewCard
                    key={pv.id}
                    preview={pv}
                    onOpenBrowser={(u) => onOpenBrowserUrl?.(u)}
                  />
                ))}

              <ActivityBar records={liveThinking.mcpInvocations} />

              {liveThinking.subAgents && liveThinking.subAgents.length > 0 && (
                <SubAgentCardsRow
                  subAgents={liveThinking.subAgents}
                  onOpenChat={onOpenSubAgentChat}
                />
              )}

              {liveThinking.hookEvents && liveThinking.hookEvents.length > 0 && (
                <div data-testid="message-hook-events" className="my-2 space-y-1">
                  {liveThinking.hookEvents.map((hk, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg bg-[#222220] border border-white/[0.10] px-2.5 py-1.5 flex items-center gap-2 text-[11.5px] text-[#F5F5F4]"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                      <span className="font-mono text-[10.5px] text-[#A8A29E] shrink-0">
                        [{hk.lifecycle} · {hk.decision}]
                      </span>
                      <span className="truncate">{hk.reason || hk.toolName}</span>
                    </div>
                  ))}
                </div>
              )}

              {liveThinking.pendingApproval && (
                <SmartApprovalCard
                  request={liveThinking.pendingApproval}
                  lensMode={lensMode}
                  busy={approvalBusy}
                  onResolve={(payload) => {
                    if (!liveThinking.pendingApproval || !onResolveApproval) return;
                    setApprovalBusy(true);
                    void Promise.resolve(
                      onResolveApproval(liveThinking.pendingApproval.approvalId, payload)
                    ).finally(() => setApprovalBusy(false));
                  }}
                />
              )}

              {liveThinking.streamingText && (
                <MarkdownRenderer
                  content={liveThinking.streamingText}
                  isStreaming
                />
              )}
              {liveThinking.memoryUpdates.length > 0 && (
                <MemoryBadge updates={liveThinking.memoryUpdates} />
              )}
            </div>
          </div>
        )}

        {/* Ambient Live Voice Orb with Voice Picker, Timer, Transcript & Mute Speech */}
        {liveVoiceActive && (
          <div
            data-testid="live-voice-orb"
            className="flex flex-col items-center gap-2 pt-2"
          >
            <div className="rounded-2xl bg-[#222220] border border-white/[0.14] px-4 py-2.5 shadow-[0_14px_40px_rgba(0,0,0,0.55)] flex flex-wrap items-center gap-2.5 max-w-[96%]">
              <div className="relative w-7 h-7 rounded-full bg-[#F5F5F4] animate-pulse flex items-center justify-center shrink-0">
                <Volume2 className="w-3.5 h-3.5 text-[#191918]" />
              </div>
              <span className="text-[12.5px] font-medium text-[#F5F5F4]">
                KIMA Live Voice
              </span>
              <span className="text-[11px] font-mono text-[#A8A29E] tabular-nums">
                {String(Math.floor(voiceSeconds / 60)).padStart(2, '0')}:
                {String(voiceSeconds % 60).padStart(2, '0')}
              </span>
              <select
                aria-label="Voice Picker"
                data-testid="voice-picker-select"
                value={voicePreference}
                onChange={(e) => onChangeVoicePreference?.(e.target.value)}
                className="h-6 px-2 rounded-lg bg-[#191918] border border-white/[0.10] text-[11px] text-[#F5F5F4] outline-none cursor-pointer"
              >
                {['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir'].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onToggleMuteLiveVoiceSpeech}
                className={`h-6 px-2 rounded-full text-[11px] inline-flex items-center gap-1 border cursor-pointer ${
                  muteLiveVoiceSpeech
                    ? 'bg-[#2E2E2B] border-white/[0.25] text-[#F5F5F4]'
                    : 'bg-white/[0.05] border-white/[0.10] text-[#A8A29E]'
                }`}
              >
                {muteLiveVoiceSpeech ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                <span>{muteLiveVoiceSpeech ? 'Muted' : 'Silent Read'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleLiveVoiceShareScreen}
                className={`h-6 px-2 rounded-full text-[11px] inline-flex items-center gap-1 border cursor-pointer ${
                  liveVoiceShareScreen
                    ? 'bg-[#2E2E2B] border-white/[0.25] text-[#F5F5F4]'
                    : 'bg-white/[0.05] border-white/[0.10] text-[#A8A29E]'
                }`}
              >
                <Monitor className="w-3 h-3" />
                <span>{liveVoiceShareScreen ? 'Screen Shared' : 'Share Screen'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveVoiceTranscript?.(voiceTranscriptDraft, voicePreference, voiceSeconds);
                  setVoiceTranscriptDraft('Voice note saved to conversation.');
                }}
                className="h-6 px-2.5 rounded-full bg-[#F5F5F4] text-[#191918] text-[11px] font-medium cursor-pointer"
              >
                Save Transcript
              </button>
              <button
                type="button"
                onClick={onInterruptLiveVoice}
                className="h-6 px-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[#F5F5F4] text-[11px] cursor-pointer"
              >
                Interrupt
              </button>
              <button
                type="button"
                onClick={onCloseLiveVoice}
                aria-label="Close Live Voice"
                className="text-[#8E8E87] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="text-[11.5px] text-[#A8A29E] px-3 py-1 rounded-lg bg-[#191918] border border-white/[0.06] max-w-[460px] truncate">
              {voiceTranscriptDraft}
            </div>
          </div>
        )}
        {/* Full-screen Thumbnail Zoom Modal for Inline E2E Captures */}
        {zoomedImg && (
          <div
            onClick={() => setZoomedImg(null)}
            className="fixed inset-0 z-80 bg-black/80 backdrop-blur-xs flex items-center justify-center p-6 cursor-zoom-out"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-[920px] w-full rounded-2xl bg-[#222220] border border-white/[0.14] overflow-hidden shadow-2xl"
            >
              <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between text-[13px] text-[#F5F5F4]">
                <span className="truncate">{zoomedImg.title}</span>
                <button
                  type="button"
                  onClick={() => setZoomedImg(null)}
                  className="text-[#8E8E87] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <img
                src={zoomedImg.url}
                alt={zoomedImg.title}
                className="w-full max-h-[75vh] object-contain bg-[#141413]"
              />
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Conversation Navigator Rail for fast jumping across long threads */}
      {messages.length >= 2 && (
        <nav
          aria-label="Conversation Navigator Rail"
          data-testid="conversation-nav-rail"
          className="hidden sm:flex flex-col items-end justify-center gap-1.5 pr-2 pl-1 py-4 select-none shrink-0 relative z-10"
        >
          {messages.map((m, idx) => (
            <div
              key={m.id}
              className="relative flex items-center"
              onMouseEnter={() => setHoveredNavIdx(idx)}
              onMouseLeave={() => setHoveredNavIdx(null)}
            >
              {hoveredNavIdx === idx && (
                <div className="absolute right-5 top-1/2 -translate-y-1/2 w-[210px] rounded-xl bg-[#222220] border border-white/[0.12] px-2.5 py-2 shadow-[0_14px_38px_rgba(0,0,0,0.65)] pointer-events-none z-40">
                  <div className="text-[10.5px] font-mono text-[#A8A29E] mb-0.5">
                    #{idx + 1} · {m.role === 'user' ? 'You' : COMPANY_NAME}
                  </div>
                  <div className="text-[11.5px] text-[#F5F5F4] line-clamp-2 leading-snug">
                    {m.content || '(media / action step)'}
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  msgRefs.current[m.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                aria-label={`Jump to message ${idx + 1}`}
                className={`h-1 rounded-full transition-all cursor-pointer ${
                  hoveredNavIdx === idx
                    ? 'w-4 bg-[#F5F5F4]'
                    : m.role === 'user'
                      ? 'w-3 bg-white/30 hover:bg-white/70'
                      : 'w-2 bg-white/15 hover:bg-white/50'
                }`}
              />
            </div>
          ))}
        </nav>
      )}
    </div>
  );
};
