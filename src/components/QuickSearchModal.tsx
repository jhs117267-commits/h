import React, { useEffect, useMemo, useState } from 'react';
import {
  Code2,
  FileDiff,
  FileText,
  FolderOpen,
  MessageSquare,
  Presentation,
  Search,
  X,
} from 'lucide-react';
import type {
  Conversation,
  StudioArtifact,
  WorkspaceFileEntry,
} from '../types/app';

interface QuickSearchModalProps {
  isOpen: boolean;
  conversations: Conversation[];
  artifacts: StudioArtifact[];
  onClose: () => void;
  onSelectConversation: (id: string) => void;
  onOpenArtifact: (artifactId: string) => void;
  onAttachWorkspaceFile?: (file: WorkspaceFileEntry) => void;
}

export const QuickSearchModal: React.FC<QuickSearchModalProps> = ({
  isOpen,
  conversations,
  artifacts,
  onClose,
  onSelectConversation,
  onOpenArtifact,
  onAttachWorkspaceFile,
}) => {
  const [tab, setTab] = useState<'chats' | 'files'>('chats');
  const [query, setQuery] = useState('');
  const [workspaceFiles, setWorkspaceFiles] = useState<WorkspaceFileEntry[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || tab !== 'files') return;
    void window.kimaAPI?.workspace
      .searchFiles(query.trim(), 20)
      .then((res) => setWorkspaceFiles(res || []))
      .catch(() => setWorkspaceFiles([]));
  }, [isOpen, tab, query]);

  const filteredConvs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations.slice(0, 20);
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, query]);

  const filteredArtifacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return artifacts.slice(0, 20);
    return artifacts.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        (a.tag || '').toLowerCase().includes(q)
    );
  }, [artifacts, query]);

  if (!isOpen) return null;

  const getArtifactIcon = (kind: StudioArtifact['kind']) => {
    switch (kind) {
      case 'slides':
        return <Presentation className="w-4 h-4 text-[#A8A29E]" />;
      case 'preview':
        return <Code2 className="w-4 h-4 text-[#A8A29E]" />;
      case 'diff':
        return <FileDiff className="w-4 h-4 text-[#A8A29E]" />;
      default:
        return <FileText className="w-4 h-4 text-[#A8A29E]" />;
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Quick Search"
      onClick={onClose}
      className="fixed inset-0 z-65 bg-black/65 backdrop-blur-xs flex items-start justify-center pt-[12vh] p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[560px] max-w-full rounded-2xl bg-[#222220] border border-white/[0.11] shadow-[0_24px_65px_rgba(0,0,0,0.72)] overflow-hidden"
      >
        <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[#9B9B96] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats, KIMA Docs, slides & indexed workspace files..."
            className="flex-1 min-w-0 bg-transparent text-[13.5px] text-[#F5F5F4] placeholder:text-[#787872] outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="w-6 h-6 rounded-md text-[#8E8E87] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="px-3.5 py-2 border-b border-white/[0.06] flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('chats')}
            className={`h-7 px-3 rounded-lg text-[12px] font-medium cursor-pointer transition-colors ${
              tab === 'chats'
                ? 'bg-[#353532] text-[#F5F5F4]'
                : 'text-[#9B9B96] hover:text-white'
            }`}
          >
            Chats ({filteredConvs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('files')}
            className={`h-7 px-3 rounded-lg text-[12px] font-medium cursor-pointer transition-colors ${
              tab === 'files'
                ? 'bg-[#353532] text-[#F5F5F4]'
                : 'text-[#9B9B96] hover:text-white'
            }`}
          >
            Files &amp; Docs ({filteredArtifacts.length})
          </button>
        </div>

        <div className="max-h-[360px] overflow-y-auto p-2 space-y-1">
          {tab === 'chats' ? (
            filteredConvs.length === 0 ? (
              <div className="py-10 text-center text-[13px] text-[#8E8E87]">
                No matching conversations found
              </div>
            ) : (
              filteredConvs.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectConversation(c.id);
                    onClose();
                  }}
                  className="w-full px-3 py-2 rounded-xl hover:bg-[#30302D] flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MessageSquare className="w-4 h-4 text-[#9B9B96] shrink-0" />
                    <span className="text-[13px] text-[#F5F5F4] truncate">
                      {c.title}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#787872] uppercase shrink-0">
                    {c.workspaceMode || 'chat'}
                  </span>
                </button>
              ))
            )
          ) : (
            <div className="space-y-2">
              {filteredArtifacts.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#787872]">
                    Saved Studio Docs &amp; Decks
                  </div>
                  {filteredArtifacts.map((art) => (
                    <button
                      key={art.id}
                      type="button"
                      onClick={() => {
                        onOpenArtifact(art.id);
                        onClose();
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-[#30302D] flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {getArtifactIcon(art.kind)}
                        <span className="text-[13px] text-[#F5F5F4] truncate">
                          {art.title}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-[#8E8E87] shrink-0">
                        v{art.currentVersion}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {workspaceFiles.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#787872]">
                    Indexed Project Files
                  </div>
                  {workspaceFiles.map((wf) => (
                    <button
                      key={wf.id}
                      type="button"
                      onClick={() => {
                        onAttachWorkspaceFile?.(wf);
                        onClose();
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-[#30302D] flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FolderOpen className="w-4 h-4 text-[#A8A29E] shrink-0" />
                        <span className="text-[12.5px] font-mono text-[#E6E6E1] truncate">
                          {wf.relativePath}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#787872] shrink-0">
                        @{wf.relativePath}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {filteredArtifacts.length === 0 && workspaceFiles.length === 0 && (
                <div className="py-10 text-center text-[13px] text-[#8E8E87]">
                  No saved documents, decks, or workspace files found
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
