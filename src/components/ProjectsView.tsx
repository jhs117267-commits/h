import React, { useState } from 'react';
import {
  Folder,
  FolderKanban,
  FolderOpen,
  Loader2,
  MessageSquarePlus,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { ProjectItem } from '../types/app';

interface ProjectsViewProps {
  projects: ProjectItem[];
  activeProjectId: string | null;
  onRefresh: () => Promise<void>;
  onOpenProjectChat: (projectId: string) => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  activeProjectId,
  onRefresh,
  onOpenProjectChat,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [workspaceRoot, setWorkspaceRoot] = useState('');
  const [instructions, setInstructions] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [reindexingId, setReindexingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const openCreateModal = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setWorkspaceRoot('');
    setInstructions('');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEditModal = (proj: ProjectItem) => {
    setEditingId(proj.id);
    setName(proj.name);
    setDescription(proj.description);
    setWorkspaceRoot(proj.workspaceRoot || '');
    setInstructions(proj.instructions);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handlePickFolder = async () => {
    const picked = await window.kimaAPI?.projects.pickFolder();
    if (picked) {
      setWorkspaceRoot(picked);
      if (!name.trim()) {
        const folderBase = picked.split(/[\\/]/).filter(Boolean).pop();
        if (folderBase) setName(folderBase);
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Project name is required.');
      return;
    }
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await window.kimaAPI?.projects.save({
        id: editingId ?? undefined,
        name: name.trim(),
        description: description.trim(),
        workspaceRoot: workspaceRoot.trim() || null,
        instructions: instructions.trim(),
      });
      await onRefresh();
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save project.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleReindex = async (projectId: string) => {
    setReindexingId(projectId);
    try {
      await window.kimaAPI?.projects.reindex(projectId);
      await onRefresh();
    } finally {
      setReindexingId(null);
    }
  };

  const handleDelete = async (projectId: string) => {
    await window.kimaAPI?.projects.delete(projectId);
    await onRefresh();
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 pt-5 pb-12">
      <div className="max-w-[920px] mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-kima-serif text-[28px] text-[#F5F5F4] tracking-[-0.015em]">
              Projects
            </h1>
            <p className="text-[13px] text-[#9B9B96] mt-0.5">
              Organize workspaces with dedicated local codebase indexing and custom instructions
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="h-9 px-3.5 rounded-xl bg-[#F5F5F4] hover:bg-white text-[#191918] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4 stroke-[2.2]" />
            <span>New Project</span>
          </button>
        </div>

        {projects.length === 0 ? (
          <div className="rounded-2xl bg-[#222220] border border-white/[0.08] p-10 text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-2xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center mb-3.5">
              <FolderKanban className="w-6 h-6 text-[#B5B5AE]" />
            </div>
            <h2 className="text-[16px] font-medium text-[#F5F5F4] mb-1">
              No projects created yet
            </h2>
            <p className="text-[13px] text-[#9B9B96] max-w-[420px] mb-5 leading-relaxed">
              Create a project to link a local Windows folder (Electron, Roblox Studio, Unity, or Node) and attach tailored instructions for KIMA.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="h-9 px-4 rounded-xl bg-[#F5F5F4] hover:bg-white text-[#191918] text-[13px] font-medium cursor-pointer"
            >
              Create first project
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {projects.map((proj) => {
              const isActive = proj.id === activeProjectId;
              const isReindexing = reindexingId === proj.id;
              return (
                <div
                  key={proj.id}
                  className={`rounded-2xl bg-[#222220] border p-4 flex flex-col justify-between gap-3 transition-colors ${
                    isActive
                      ? 'border-white/[0.22] bg-[#252523]'
                      : 'border-white/[0.08] hover:border-white/[0.14]'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-[15px] font-semibold text-[#F5F5F4] truncate">
                            {proj.name}
                          </h3>
                          {isActive && (
                            <span className="px-1.5 py-0.5 rounded bg-white/[0.10] text-[#F5F5F4] text-[10.5px] font-medium">
                              Active
                            </span>
                          )}
                        </div>
                        {proj.description && (
                          <p className="text-[12.5px] text-[#9B9B96] mt-0.5 line-clamp-2">
                            {proj.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(proj)}
                          aria-label={`Edit ${proj.name}`}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(proj.id)}
                          aria-label={`Delete ${proj.name}`}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-[#f87171] hover:bg-white/[0.08] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {proj.workspaceRoot && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#191918] border border-white/[0.07] text-[12px]">
                        <span className="flex items-center gap-1.5 min-w-0 text-[#C8C8C2] font-mono truncate">
                          <Folder className="w-3.5 h-3.5 text-[#8E8E87] shrink-0" />
                          <span className="truncate">{proj.workspaceRoot}</span>
                        </span>
                        <span className="text-[11px] text-[#8E8E87] shrink-0">
                          {proj.filesIndexed} files
                        </span>
                      </div>
                    )}

                    {proj.detectedStack.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {proj.detectedStack.map((tech) => (
                          <span
                            key={tech}
                            className="px-2 py-0.5 rounded-md bg-white/[0.06] text-[11px] text-[#C8C8C2]"
                          >
                            {tech}
                          </span>
                        ))}
                      </div>
                    )}

                    {proj.instructions && (
                      <p className="text-[12px] text-[#8E8E87] line-clamp-2 italic">
                        &ldquo;{proj.instructions}&rdquo;
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                    {proj.workspaceRoot ? (
                      <button
                        type="button"
                        disabled={isReindexing}
                        onClick={() => void handleReindex(proj.id)}
                        className="h-8 px-2.5 rounded-lg text-[12px] text-[#B5B5AE] hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            isReindexing ? 'animate-spin' : ''
                          }`}
                        />
                        <span>Re-index</span>
                      </button>
                    ) : (
                      <span className="text-[11.5px] text-[#787872]">
                        No linked folder
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenProjectChat(proj.id)}
                      className="h-8 px-3 rounded-lg bg-[#353532] hover:bg-[#40403C] text-[#F5F5F4] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      <span>Open Project Chat</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Project Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="w-[480px] max-w-full rounded-2xl bg-[#222220] border border-white/[0.10] shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[15.5px] font-semibold text-[#F5F5F4]">
                {editingId ? 'Edit Project' : 'New Project'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close project modal"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] text-[#C8C8C2] mb-1">
                Project Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Roblox Obby Engine or KIMA Desktop"
                className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] text-[#F5F5F4] outline-none"
              />
            </div>

            <div>
              <label className="block text-[12px] text-[#C8C8C2] mb-1">
                Description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief summary of goals and stack"
                className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] text-[#F5F5F4] outline-none"
              />
            </div>

            <div>
              <label className="block text-[12px] text-[#C8C8C2] mb-1">
                Local Workspace Folder (optional — auto-indexed into SQLite FTS5)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={workspaceRoot}
                  onChange={(e) => setWorkspaceRoot(e.target.value)}
                  placeholder="F:\my-project"
                  className="flex-1 h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[12.5px] font-mono text-[#F5F5F4] outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handlePickFolder()}
                  className="h-9 px-3 rounded-lg bg-[#353532] hover:bg-[#40403C] text-[12.5px] text-[#F5F5F4] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Browse</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[12px] text-[#C8C8C2] mb-1">
                Custom Project Instructions
              </label>
              <textarea
                rows={3}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Rules, conventions, or architecture constraints KIMA should always follow inside this project..."
                className="w-full p-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[12.5px] text-[#F5F5F4] resize-none outline-none leading-relaxed"
              />
            </div>

            {errorMsg && (
              <div className="rounded-lg bg-red-500/10 border border-red-400/25 px-3 py-2 text-[12px] text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-9 px-3.5 rounded-lg text-[13px] text-[#9B9B96] hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="h-9 px-4 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[13px] font-medium cursor-pointer flex items-center gap-1.5"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Project</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
