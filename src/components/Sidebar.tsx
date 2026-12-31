import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  GitBranch,
  History,
  Layers,
  ListFilter,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  Conversation,
  McpServerState,
  ProjectItem,
  PulseAlert,
  UserProfile,
} from '../types/app';

export type MainWorkspaceView =
  | 'chat'
  | 'projects'
  | 'plugins'
  | 'automations'
  | 'artifacts';

interface SidebarProps {
  isOpen: boolean;
  activeView: MainWorkspaceView;
  conversations: Conversation[];
  projects: ProjectItem[];
  activeConversationId: string | null;
  searchQuery: string;
  user: UserProfile | null;
  language: AppLanguage;
  runningConversationId?: string | null;
  waitingForInputConversationId?: string | null;
  servers?: McpServerState[];
  pulseAlerts?: PulseAlert[];
  onRefreshPulse?: () => void;
  onPulseAction?: (alert: PulseAlert) => void;
  onSearchChange: (q: string) => void;
  onNewChat: (projectId?: string | null) => void;
  onOpenQuickSearch: () => void;
  onNavigateView: (view: MainWorkspaceView) => void;
  onSelectConversation: (id: string) => void;
  onConversationDragStart?: (convId: string) => void;
  onConversationDragEnd?: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onTogglePinConversation: (id: string, pinned: boolean) => void;
  onToggleArchiveConversation?: (id: string, archived: boolean) => void;
  onMarkAllRead?: () => void;
  onReorderConversation?: (id: string, direction: 'up' | 'down') => void;
  onDeleteConversation: (id: string) => void;
  onOpenSettings: () => void;
  onChangeLanguage: (lang: AppLanguage) => void;
  onOpenHelp: () => void;
  onLogout: () => void;
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'now';
  const mins = Math.round(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.round(hrs / 24);
  return `${days}d`;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  activeView,
  conversations,
  projects,
  activeConversationId,
  searchQuery,
  runningConversationId = null,
  waitingForInputConversationId = null,
  servers = [],
  onSearchChange,
  onNewChat,
  onOpenQuickSearch,
  onNavigateView,
  onSelectConversation,
  onConversationDragStart,
  onConversationDragEnd,
  onRenameConversation,
  onTogglePinConversation,
  onToggleArchiveConversation,
  onMarkAllRead,
  onReorderConversation,
  onDeleteConversation,
  onOpenSettings,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [hideRecents, setHideRecents] = useState(false);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});
  const [projectFilter, setProjectFilter] = useState('');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [groupBy, setGroupBy] = useState<'status' | 'project' | 'none'>('status');
  const [sortBy, setSortBy] = useState<'updated' | 'manual'>('updated');
  const [autoPin, setAutoPin] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [archivedOnly, setArchivedOnly] = useState(false);
  const [customizationsExpanded, setCustomizationsExpanded] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const beginRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setDraftTitle(conv.title);
  };

  const commitRename = (id: string) => {
    if (draftTitle.trim()) {
      onRenameConversation(id, draftTitle.trim());
    }
    setEditingId(null);
  };

  const visibleConversations = useMemo(() => {
    let list = conversations.filter((c) => {
      if (archivedOnly ? !c.archived : Boolean(c.archived)) return false;
      if (unreadOnly && !c.unread) return false;
      return true;
    });
    if (sortBy === 'manual') {
      list = [...list].sort(
        (a, b) => (a.manualOrder ?? 0) - (b.manualOrder ?? 0) || b.updatedAt - a.updatedAt
      );
    } else {
      list = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
    }
    return list;
  }, [conversations, archivedOnly, unreadOnly, sortBy]);

  const standaloneConvs = useMemo(
    () =>
      groupBy === 'none'
        ? visibleConversations
        : visibleConversations.filter((c) => !c.projectId),
    [visibleConversations, groupBy]
  );

  const pinnedList = standaloneConvs.filter(
    (c) => c.pinned || (autoPin && runningConversationId === c.id)
  );
  const pinnedIds = new Set(pinnedList.map((c) => c.id));
  const runningList = standaloneConvs.filter(
    (c) => !pinnedIds.has(c.id) && runningConversationId === c.id
  );
  const idleList = standaloneConvs.filter(
    (c) => !pinnedIds.has(c.id) && runningConversationId !== c.id
  );

  const filteredProjects = projects.filter((p) =>
    !projectFilter.trim()
      ? true
      : p.name.toLowerCase().includes(projectFilter.trim().toLowerCase())
  );

  const renderConvItem = (conv: Conversation, nestedInProject = false) => {
    const isActive = activeView === 'chat' && conv.id === activeConversationId;
    const isEditing = editingId === conv.id;
    const isRunning = runningConversationId === conv.id;
    const isWaitingInput = waitingForInputConversationId === conv.id;

    return (
      <div
        key={conv.id}
        draggable={!isEditing}
        onDragStart={(e) => {
          e.dataTransfer.setData('application/x-kima-conv', conv.id);
          e.dataTransfer.effectAllowed = 'copyMove';
          onConversationDragStart?.(conv.id);
        }}
        onDragEnd={() => onConversationDragEnd?.()}
        onClick={() => {
          if (!isEditing) onSelectConversation(conv.id);
        }}
        className={`group flex flex-col justify-center rounded-lg text-[12.5px] cursor-pointer transition-colors px-2.5 ${
          nestedInProject ? 'py-1.5 ml-3' : 'py-1.5'
        } ${
          isActive
            ? 'bg-white/[0.09] text-white font-medium'
            : 'text-[#B5B5AE] hover:bg-white/[0.05] hover:text-[#F5F5F4]'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {isRunning ? (
              <span
                title={isWaitingInput ? 'Waiting for input' : 'Active agent running'}
                className="w-2 h-2 rounded-full bg-[#F5F5F4] animate-pulse shrink-0 ml-0.5 mr-0.5"
              />
            ) : conv.unread ? (
              <span
                title="Unread activity"
                className="w-1.5 h-1.5 rounded-full bg-[#F5F5F4] shrink-0 ml-1 mr-0.5"
              />
            ) : (
              <MessageSquare className="w-3.5 h-3.5 shrink-0 text-[#A8A29E]" />
            )}
            {isEditing ? (
              <input
                autoFocus
                value={draftTitle}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setDraftTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename(conv.id);
                  if (e.key === 'Escape') setEditingId(null);
                }}
                className="w-full bg-[#191918] border border-white/[0.15] rounded px-1.5 py-0.5 text-[12px] text-[#F5F5F4] outline-none"
              />
            ) : (
              <span className="truncate">{conv.title}</span>
            )}
          </div>

          {isEditing ? (
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  commitRename(conv.id);
                }}
                aria-label="Confirm rename"
                className="p-1 rounded hover:bg-white/[0.08] text-[#F5F5F4] cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingId(null);
                }}
                aria-label="Cancel rename"
                className="p-1 rounded hover:bg-white/[0.08] text-[#9B9B96] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-0.5 shrink-0">
              <span className="text-[10.5px] text-[#787872] font-mono group-hover:hidden">
                {formatRelativeTime(conv.updatedAt)}
              </span>
              <div className="hidden group-hover:flex items-center gap-0.5">
                {sortBy === 'manual' && onReorderConversation && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReorderConversation(conv.id, 'up');
                      }}
                      title="Move up"
                      aria-label="Move conversation up"
                      className="p-0.5 rounded hover:bg-white/[0.08] text-[#8E8E87] hover:text-[#F5F5F4] cursor-pointer"
                    >
                      <ArrowUp className="w-2.5 h-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReorderConversation(conv.id, 'down');
                      }}
                      title="Move down"
                      aria-label="Move conversation down"
                      className="p-0.5 rounded hover:bg-white/[0.08] text-[#8E8E87] hover:text-[#F5F5F4] cursor-pointer"
                    >
                      <ArrowDown className="w-2.5 h-2.5" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePinConversation(conv.id, !conv.pinned);
                  }}
                  title={conv.pinned ? 'Unpin' : 'Pin'}
                  aria-label={conv.pinned ? 'Unpin conversation' : 'Pin conversation'}
                  className="p-1 rounded hover:bg-white/[0.08] text-[#8E8E87] hover:text-[#F5F5F4] cursor-pointer"
                >
                  {conv.pinned ? (
                    <PinOff className="w-3 h-3" />
                  ) : (
                    <Pin className="w-3 h-3" />
                  )}
                </button>
                {onToggleArchiveConversation && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleArchiveConversation(conv.id, !conv.archived);
                    }}
                    title={conv.archived ? 'Unarchive' : 'Archive'}
                    aria-label={conv.archived ? 'Unarchive conversation' : 'Archive conversation'}
                    className="p-1 rounded hover:bg-white/[0.08] text-[#8E8E87] hover:text-[#F5F5F4] cursor-pointer"
                  >
                    <Archive className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    beginRename(conv);
                  }}
                  title="Rename"
                  aria-label="Rename conversation"
                  className="p-1 rounded hover:bg-white/[0.08] text-[#8E8E87] hover:text-[#F5F5F4] cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteConversation(conv.id);
                  }}
                  title="Delete"
                  aria-label="Delete conversation"
                  className="p-1 rounded hover:bg-white/[0.08] text-[#8E8E87] hover:text-[#f87171] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
        </div>

        {isWaitingInput && (
          <div className="pl-5 mt-0.5 text-[10.5px] font-medium text-[#E7E5E4]">
            Waiting for input
          </div>
        )}

        {(conv.gitBranch || conv.worktreePath) && (
          <div className="pl-5 mt-0.5 flex items-center gap-1 text-[10.5px] font-mono text-[#A8A29E] truncate">
            <GitBranch className="w-2.5 h-2.5 text-[#A8A29E] shrink-0" />
            <span className="truncate">
              {conv.gitBranch || 'worktree'}
              {conv.worktreePath ? ' · worktree' : ''}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      aria-hidden={!isOpen}
      className={`shrink-0 bg-[#141413] transition-[width,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] overflow-visible flex flex-col select-none relative z-20 ${
        isOpen
          ? 'w-[252px] opacity-100 border-r border-white/[0.06]'
          : 'w-0 opacity-0 pointer-events-none border-r-0 overflow-hidden'
      }`}
    >
      <div
        className={`w-[252px] h-full flex flex-col px-2.5 pb-2 pt-2 transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isOpen ? 'translate-x-0' : '-translate-x-3'
        }`}
      >
        {/* Top Unified Workstation Navigation */}
        <nav aria-label="Unified workspace navigation" className="space-y-0.5 mb-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNewChat(null)}
            className="w-full h-8 px-2.5 rounded-lg text-[13px] text-[#E6E6E1] hover:text-white hover:bg-white/[0.06] flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Plus className="w-4 h-4 text-[#D4D4CE] stroke-[1.9]" />
              <span>New Conversation</span>
            </span>
            <span className="text-[10.5px] text-[#787872] font-mono">Ctrl+N</span>
          </button>

          <button
            type="button"
            onClick={onOpenQuickSearch}
            className="w-full h-8 px-2.5 rounded-lg text-[13px] text-[#E6E6E1] hover:text-white hover:bg-white/[0.06] flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <History className="w-4 h-4 text-[#D4D4CE] stroke-[1.75]" />
              <span>Conversation History</span>
            </span>
            <span className="text-[10.5px] text-[#787872] font-mono">Ctrl+K</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateView('automations')}
            className={`w-full h-8 px-2.5 rounded-lg text-[13px] flex items-center gap-2.5 transition-colors cursor-pointer ${
              activeView === 'automations'
                ? 'bg-white/[0.09] text-white font-medium'
                : 'text-[#E6E6E1] hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Clock className="w-4 h-4 text-[#D4D4CE] stroke-[1.75]" />
            <span>Automations</span>
          </button>

          <div className="space-y-0.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onNavigateView('plugins')}
                className={`flex-1 h-8 px-2.5 rounded-lg text-[13px] flex items-center gap-2.5 transition-colors cursor-pointer ${
                  activeView === 'plugins'
                    ? 'bg-white/[0.09] text-white font-medium'
                    : 'text-[#E6E6E1] hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4 text-[#D4D4CE] stroke-[1.75]" />
                <span>Customizations</span>
              </button>
              <button
                type="button"
                data-testid="sidebar-customizations-toggle"
                onClick={() => setCustomizationsExpanded((p) => !p)}
                aria-label="Toggle quick customizations drawer"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8E8E87] hover:text-[#F5F5F4] hover:bg-white/[0.06] cursor-pointer shrink-0"
              >
                {customizationsExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            {customizationsExpanded && (
              <div
                data-testid="sidebar-customizations-quicklist"
                className="ml-4 pl-2.5 border-l border-white/[0.08] space-y-0.5 py-0.5"
              >
                {(servers.length > 0 ? servers.slice(0, 4) : []).map((srv) => (
                  <button
                    key={srv.id}
                    type="button"
                    onClick={() => onNavigateView('plugins')}
                    className="w-full px-2 py-1 rounded text-[11.5px] text-[#A8A29E] hover:text-[#F5F5F4] hover:bg-white/[0.04] flex items-center justify-between cursor-pointer"
                  >
                    <span className="truncate">{srv.name}</span>
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        srv.status === 'connected' ? 'bg-[#F5F5F4]' : 'bg-[#5A5A54]'
                      }`}
                    />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onNavigateView('plugins')}
                  className="w-full px-2 py-1 rounded text-left text-[11px] text-[#787872] hover:text-[#F5F5F4] cursor-pointer"
                >
                  Manage plugins &amp; skills →
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigateView('artifacts')}
            className={`w-full h-8 px-2.5 rounded-lg text-[13px] flex items-center gap-2.5 transition-colors cursor-pointer ${
              activeView === 'artifacts'
                ? 'bg-white/[0.09] text-white font-medium'
                : 'text-[#E6E6E1] hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Layers className="w-4 h-4 text-[#D4D4CE] stroke-[1.75]" />
            <span>Artifacts</span>
          </button>
        </nav>

        {searchQuery.length > 0 && (
          <div className="relative mb-2 px-0.5 shrink-0">
            <Search className="w-3.5 h-3.5 text-[#85857E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter history..."
              aria-label="Search conversations"
              className="w-full h-7 pl-8 pr-7 rounded-lg bg-[#191918] border border-white/[0.09] focus:border-white/[0.18] text-[12px] text-[#F5F5F4] placeholder:text-[#787872] outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E87] hover:text-[#F5F5F4] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {/* Scrollable Projects & Conversations List */}
        <div className="flex-1 overflow-y-auto space-y-3 pr-0.5 min-h-0">
          {/* Collapsible Projects Folders */}
          <div>
            <div className="px-2 flex items-center justify-between mb-1">
              <button
                type="button"
                onClick={() => onNavigateView('projects')}
                className={`text-[11px] font-medium uppercase tracking-[0.06em] cursor-pointer transition-colors ${
                  activeView === 'projects'
                    ? 'text-[#F5F5F4]'
                    : 'text-[#787872] hover:text-[#C8C8C2]'
                }`}
              >
                Projects
              </button>
              <button
                type="button"
                onClick={() => onNavigateView('projects')}
                title="Add or manage projects"
                aria-label="Manage projects"
                className="w-5 h-5 rounded flex items-center justify-center text-[#787872] hover:text-[#F5F5F4] hover:bg-white/[0.06] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>

            {projects.length > 3 && (
              <div className="px-1.5 mb-1.5">
                <input
                  type="text"
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  placeholder="Filter projects..."
                  className="w-full h-6 px-2 rounded-md bg-[#191918] border border-white/[0.06] text-[11px] text-[#E6E6E1] placeholder:text-[#6E6E68] outline-none"
                />
              </div>
            )}

            {filteredProjects.length === 0 ? (
              <button
                type="button"
                onClick={() => onNavigateView('projects')}
                className="w-full px-2.5 py-1.5 text-left text-[12px] text-[#787872] hover:text-[#C8C8C2] rounded-lg hover:bg-white/[0.04] cursor-pointer"
              >
                + Add project workspace
              </button>
            ) : (
              <div className="space-y-0.5">
                {filteredProjects.map((proj) => {
                  const isOpenProj = expandedProjects[proj.id] ?? true;
                  const projConvs = conversations.filter((c) => c.projectId === proj.id);
                  return (
                    <div key={proj.id} className="space-y-0.5">
                      <div className="group flex items-center justify-between px-2 h-8 rounded-lg hover:bg-white/[0.05] text-[12.5px] text-[#E6E6E1]">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedProjects((prev) => ({
                              ...prev,
                              [proj.id]: !isOpenProj,
                            }))
                          }
                          className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {isOpenProj ? (
                            <ChevronDown className="w-3 h-3 text-[#787872] shrink-0" />
                          ) : (
                            <ChevronRight className="w-3 h-3 text-[#787872] shrink-0" />
                          )}
                          {isOpenProj ? (
                            <FolderOpen className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
                          ) : (
                            <Folder className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                          )}
                          <span className="truncate font-medium">{proj.name}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onNewChat(proj.id)}
                          title={`New conversation in ${proj.name}`}
                          aria-label={`New chat in ${proj.name}`}
                          className="opacity-0 group-hover:opacity-100 w-5 h-5 rounded flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      {isOpenProj && (
                        <div className="space-y-0.5">
                          {projConvs.length === 0 ? (
                            <div className="pl-7 py-1 text-[11px] text-[#6E6E68]">
                              No conversations yet
                            </div>
                          ) : (
                            projConvs.map((c) => renderConvItem(c, true))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Standalone Conversations + Status Grouping (Pinned / Running / Idle) + Filter/Sort */}
          <div>
            <div className="px-2 flex items-center justify-between mb-1 relative">
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#787872]">
                {archivedOnly ? 'Archived' : 'Conversations'}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="sidebar-filter-btn"
                  onClick={() => setFilterMenuOpen((p) => !p)}
                  aria-label="Organize and filter conversations"
                  title="Group, Sort & Filter"
                  className={`w-6 h-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                    filterMenuOpen
                      ? 'bg-white/[0.10] text-[#F5F5F4]'
                      : 'text-[#787872] hover:text-[#D4D4CE] hover:bg-white/[0.05]'
                  }`}
                >
                  <ListFilter className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setHideRecents((p) => !p)}
                  aria-label={hideRecents ? 'Show Recents' : 'Hide Recents'}
                  title={hideRecents ? 'Show Recents' : 'Hide Recents'}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] text-[#787872] hover:text-[#D4D4CE] hover:bg-white/[0.05] transition-colors cursor-pointer"
                >
                  {hideRecents ? (
                    <>
                      <Eye className="w-3 h-3" />
                      <span>Show</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3 h-3" />
                      <span>Hide</span>
                    </>
                  )}
                </button>
              </div>

              {filterMenuOpen && (
                <div
                  role="menu"
                  data-testid="sidebar-filter-menu"
                  className="absolute right-0 top-full mt-1 w-[216px] rounded-xl bg-[#222220] border border-white/[0.11] p-2 shadow-[0_20px_50px_rgba(0,0,0,0.72)] z-50 space-y-2 text-[11.5px]"
                >
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.06em] text-[#787872] mb-1">
                      Group By
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          ['status', 'Status'],
                          ['project', 'Project'],
                          ['none', 'None'],
                        ] as const
                      ).map(([gId, gLabel]) => (
                        <button
                          key={gId}
                          type="button"
                          onClick={() => setGroupBy(gId)}
                          className={`h-6 rounded-md cursor-pointer ${
                            groupBy === gId
                              ? 'bg-[#353532] text-[#F5F5F4] font-medium'
                              : 'bg-[#191918] text-[#A8A29E] hover:text-[#F5F5F4]'
                          }`}
                        >
                          {gLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] uppercase tracking-[0.06em] text-[#787872] mb-1">
                      Sort By
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          ['updated', 'Last Updated'],
                          ['manual', 'Manual Order'],
                        ] as const
                      ).map(([sId, sLabel]) => (
                        <button
                          key={sId}
                          type="button"
                          onClick={() => setSortBy(sId)}
                          className={`h-6 rounded-md cursor-pointer ${
                            sortBy === sId
                              ? 'bg-[#353532] text-[#F5F5F4] font-medium'
                              : 'bg-[#191918] text-[#A8A29E] hover:text-[#F5F5F4]'
                          }`}
                        >
                          {sLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-white/[0.08] pt-1.5 space-y-1">
                    {(
                      [
                        ['Auto Pin', autoPin, () => setAutoPin((p) => !p)],
                        ['Unread Only', unreadOnly, () => setUnreadOnly((p) => !p)],
                        ['Archived Only', archivedOnly, () => setArchivedOnly((p) => !p)],
                      ] as const
                    ).map(([label, checked, toggle]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={toggle}
                        className="w-full px-2 h-7 rounded-md hover:bg-[#353532] flex items-center justify-between text-[#E6E6E1] cursor-pointer"
                      >
                        <span>{label}</span>
                        {checked && <Check className="w-3.5 h-3.5 text-[#F5F5F4]" />}
                      </button>
                    ))}
                    {onMarkAllRead && (
                      <button
                        type="button"
                        onClick={() => {
                          onMarkAllRead();
                          setFilterMenuOpen(false);
                        }}
                        className="w-full px-2 h-7 rounded-md hover:bg-[#353532] flex items-center gap-1.5 text-[#A8A29E] hover:text-[#F5F5F4] cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Mark All as Read</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {hideRecents ? (
              <div className="px-2.5 py-3 text-[11.5px] text-[#787872] rounded-lg bg-white/[0.02] border border-white/[0.04] mx-1">
                Recents hidden for privacy.
              </div>
            ) : standaloneConvs.length === 0 ? (
              <div className="px-2.5 py-3 text-[12px] text-[#787872]">
                {searchQuery
                  ? 'No matching conversations'
                  : archivedOnly
                    ? 'No archived chats'
                    : 'No standalone chats yet'}
              </div>
            ) : groupBy === 'status' ? (
              <div className="space-y-2.5">
                {pinnedList.length > 0 && (
                  <div data-testid="sidebar-group-pinned">
                    <div className="px-2.5 mb-0.5 text-[10px] font-medium uppercase tracking-[0.06em] text-[#6E6E68]">
                      Pinned
                    </div>
                    <div className="space-y-0.5">
                      {pinnedList.map((c) => renderConvItem(c))}
                    </div>
                  </div>
                )}

                {runningList.length > 0 && (
                  <div data-testid="sidebar-group-running">
                    <div className="px-2.5 mb-0.5 text-[10px] font-medium uppercase tracking-[0.06em] text-[#F5F5F4]/70">
                      Running
                    </div>
                    <div className="space-y-0.5">
                      {runningList.map((c) => renderConvItem(c))}
                    </div>
                  </div>
                )}

                {idleList.length > 0 && (
                  <div data-testid="sidebar-group-idle">
                    <div className="px-2.5 mb-0.5 text-[10px] font-medium uppercase tracking-[0.06em] text-[#6E6E68]">
                      Idle
                    </div>
                    <div className="space-y-0.5">
                      {idleList.map((c) => renderConvItem(c))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-0.5">
                {standaloneConvs.map((c) => renderConvItem(c))}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Chrome: Settings only */}
        <div className="mt-1.5 pt-2 border-t border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full h-8 px-2.5 rounded-lg text-[12.5px] text-[#F5F5F4] hover:bg-white/[0.06] flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Settings className="w-3.5 h-3.5 text-[#A8A29E]" />
              <span>Settings</span>
            </span>
            <span className="text-[10.5px] text-[#A8A29E] font-mono">Ctrl+,</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
