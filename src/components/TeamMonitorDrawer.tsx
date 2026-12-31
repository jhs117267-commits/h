import React, { useMemo, useState } from 'react';
import {
  Bot,
  EyeOff,
  GitBranch,
  Layers,
  Network,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { SubAgentRecord, TeamMemberMessage } from '../types/app';

interface TeamMonitorDrawerProps {
  isOpen: boolean;
  subAgents: SubAgentRecord[];
  teamMessages: TeamMemberMessage[];
  onOpenSubAgentChat?: (convId: string) => void;
  onClose: () => void;
}

type TeamTab = 'overview' | 'board' | 'members' | 'graph';

export const TeamMonitorDrawer: React.FC<TeamMonitorDrawerProps> = ({
  isOpen,
  subAgents,
  teamMessages,
  onOpenSubAgentChat,
  onClose,
}) => {
  const [tab, setTab] = useState<TeamTab>('overview');
  const [zoom, setZoom] = useState(1);
  const [hideInactive, setHideInactive] = useState(false);
  const [timelineIdx, setTimelineIdx] = useState<number>(-1);
  const [selectedMsg, setSelectedMsg] = useState<TeamMemberMessage | null>(null);

  const visibleMessages = useMemo(() => {
    if (timelineIdx < 0 || timelineIdx >= teamMessages.length) return teamMessages;
    return teamMessages.slice(0, timelineIdx + 1);
  }, [teamMessages, timelineIdx]);

  const filteredAgents = useMemo(() => {
    if (!hideInactive) return subAgents;
    return subAgents.filter((a) => a.status === 'running');
  }, [subAgents, hideInactive]);

  if (!isOpen) return null;

  return (
    <aside
      data-testid="team-monitor-drawer"
      aria-label="Parallel Team Monitor"
      className="w-[380px] shrink-0 h-full bg-[#141413] border-l border-white/[0.08] flex flex-col min-w-0"
    >
      <div className="h-[42px] px-3 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Users className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
          <span className="text-[12.5px] font-medium text-[#F5F5F4] truncate">
            Parallel Team ({subAgents.length})
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Team Monitor"
          className="w-7 h-7 rounded-lg hover:bg-white/[0.06] text-[#A8A29E] hover:text-[#F5F5F4] flex items-center justify-center cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="px-2.5 py-1.5 border-b border-white/[0.07] flex items-center gap-1 shrink-0">
        {(
          [
            ['overview', 'Overview', Layers],
            ['board', 'Board', GitBranch],
            ['members', 'Members', Bot],
            ['graph', 'Graph', Network],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
              tab === id
                ? 'bg-[#2A2A27] text-[#F5F5F4]'
                : 'text-[#A8A29E] hover:text-[#F5F5F4] hover:bg-white/[0.04]'
            }`}
          >
            <Icon className="w-3 h-3" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {tab === 'overview' && (
          <div className="space-y-2.5">
            <div className="rounded-xl bg-[#191918] border border-white/[0.08] p-3 text-[12px] text-[#A8A29E]">
              Workers operate under strict file-ownership isolation so two agents never modify the same file concurrently.
            </div>
            {visibleMessages.length === 0 ? (
              <div className="text-[12px] text-[#787872] py-4 text-center">
                No parallel worker messages recorded yet. Enable Parallel Team Mode from the + menu.
              </div>
            ) : (
              visibleMessages.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl bg-[#191918] border border-white/[0.07] p-2.5 space-y-1 text-[12px]"
                >
                  <div className="flex items-center justify-between text-[#F5F5F4] font-medium">
                    <span>
                      {m.from} → {m.to}
                    </span>
                    <span className="text-[10.5px] font-mono text-[#787872]">
                      {new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  </div>
                  <div className="text-[#A8A29E]">{m.summary}</div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'board' && (
          <div className="space-y-2">
            {(['running', 'completed', 'failed'] as const).map((status) => {
              const col = subAgents.filter((s) => s.status === status);
              return (
                <div
                  key={status}
                  className="rounded-xl bg-[#191918] border border-white/[0.08] p-2.5 space-y-1.5"
                >
                  <div className="text-[11px] uppercase tracking-[0.06em] text-[#A8A29E] flex justify-between">
                    <span>{status}</span>
                    <span>{col.length}</span>
                  </div>
                  {col.length === 0 ? (
                    <div className="text-[11px] text-[#6E6E68]">None</div>
                  ) : (
                    col.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-lg bg-[#222220] px-2.5 py-1.5 text-[12px] text-[#F5F5F4]"
                      >
                        {c.role}
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>
        )}

        {tab === 'members' && (
          <div className="space-y-2">
            {subAgents.map((agent) => (
              <div
                key={agent.id}
                className="rounded-xl bg-[#191918] border border-white/[0.08] p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[12.5px] font-medium text-[#F5F5F4] truncate">
                    {agent.role}
                  </div>
                  <div className="text-[11px] text-[#A8A29E] truncate">
                    {agent.summary || agent.status}
                  </div>
                </div>
                {onOpenSubAgentChat && (
                  <button
                    type="button"
                    onClick={() => onOpenSubAgentChat(agent.conversationId)}
                    className="h-7 px-2.5 rounded-lg bg-[#222220] hover:bg-[#32322F] text-[11px] text-[#F5F5F4] shrink-0 cursor-pointer"
                  >
                    Open
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === 'graph' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.15).toFixed(2)))}
                  aria-label="Zoom out graph"
                  className="w-7 h-7 rounded-lg bg-[#222220] hover:bg-[#32322F] text-[#F5F5F4] flex items-center justify-center cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.45, +(z + 0.15).toFixed(2)))}
                  aria-label="Zoom in graph"
                  className="w-7 h-7 rounded-lg bg-[#222220] hover:bg-[#32322F] text-[#F5F5F4] flex items-center justify-center cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setHideInactive((p) => !p)}
                className={`h-7 px-2.5 rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer border ${
                  hideInactive
                    ? 'bg-[#353532] border-white/[0.16] text-[#F5F5F4]'
                    : 'bg-[#191918] border-white/[0.08] text-[#A8A29E]'
                }`}
              >
                <EyeOff className="w-3 h-3" />
                <span>Hide inactive</span>
              </button>
            </div>

            {teamMessages.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10.5px] text-[#A8A29E]">
                  <span>Timeline Scrubber</span>
                  <span className="font-mono">
                    {timelineIdx < 0 ? teamMessages.length : timelineIdx + 1} / {teamMessages.length}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, teamMessages.length - 1)}
                  value={timelineIdx < 0 ? Math.max(0, teamMessages.length - 1) : timelineIdx}
                  onChange={(e) => setTimelineIdx(Number(e.target.value))}
                  aria-label="Team timeline scrubber"
                  className="w-full accent-[#F5F5F4] cursor-pointer"
                />
              </div>
            )}

            <div className="rounded-xl bg-[#191918] border border-white/[0.08] p-4 overflow-auto">
              <div
                style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
                className="flex flex-col items-center gap-4 transition-transform"
              >
                <div className="px-3.5 py-1.5 rounded-xl bg-[#2A2A27] border border-white/[0.15] text-[12px] font-medium text-[#F5F5F4]">
                  Coordinator
                </div>

                <div className="w-px h-4 bg-white/[0.16]" />

                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {filteredAgents.length === 0 ? (
                    <span className="text-[11.5px] text-[#787872]">No visible workers</span>
                  ) : (
                    filteredAgents.map((a) => {
                      const relatedMsg = visibleMessages.find(
                        (m) => m.to === a.role || m.from === a.role
                      );
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => relatedMsg && setSelectedMsg(relatedMsg)}
                          className="px-3 py-1.5 rounded-xl bg-[#222220] hover:bg-[#32322F] border border-white/[0.10] text-left cursor-pointer space-y-0.5"
                        >
                          <div className="text-[11.5px] font-medium text-[#F5F5F4]">{a.role}</div>
                          <div className="text-[10px] font-mono text-[#A8A29E]">{a.status}</div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {selectedMsg && (
              <div className="rounded-xl bg-[#222220] border border-white/[0.12] p-2.5 text-[11.5px] space-y-1">
                <div className="font-medium text-[#F5F5F4]">
                  {selectedMsg.from} → {selectedMsg.to}
                </div>
                <div className="text-[#A8A29E]">{selectedMsg.summary}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
