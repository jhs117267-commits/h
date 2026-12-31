import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Code2,
  FileDiff,
  FileText,
  Film,
  GitBranch,
  Globe,
  HelpCircle,
  Layers,
  Plus,
  Presentation,
  Search,
  Table,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { StudioArtifact, StudioArtifactKind } from '../types/app';

interface ArtifactsViewProps {
  artifacts: StudioArtifact[];
  onOpenArtifact: (artifact: StudioArtifact) => void;
  onCreateArtifact: (kind: StudioArtifactKind) => Promise<void>;
  onDeleteArtifact: (artifactId: string) => Promise<void>;
}

const ARTIFACT_ICON = (kind: StudioArtifactKind) => {
  switch (kind) {
    case 'slides':
      return <Presentation className="w-4 h-4 text-[#A8A29E]" />;
    case 'sheet':
      return <Table className="w-4 h-4 text-[#A8A29E]" />;
    case 'mindmap':
      return <GitBranch className="w-4 h-4 text-[#A8A29E]" />;
    case 'flashcards':
      return <BookOpen className="w-4 h-4 text-[#A8A29E]" />;
    case 'quiz':
      return <HelpCircle className="w-4 h-4 text-[#A8A29E]" />;
    case 'infographic':
      return <BarChart3 className="w-4 h-4 text-[#A8A29E]" />;
    case 'audio_overview':
      return <Volume2 className="w-4 h-4 text-[#A8A29E]" />;
    case 'video':
      return <Film className="w-4 h-4 text-[#A8A29E]" />;
    case 'preview':
      return <Code2 className="w-4 h-4 text-[#A8A29E]" />;
    case 'diff':
      return <FileDiff className="w-4 h-4 text-[#A8A29E]" />;
    case 'browser':
      return <Globe className="w-4 h-4 text-[#A8A29E]" />;
    default:
      return <FileText className="w-4 h-4 text-[#A8A29E]" />;
  }
};

export const ArtifactsView: React.FC<ArtifactsViewProps> = ({
  artifacts,
  onOpenArtifact,
  onCreateArtifact,
  onDeleteArtifact,
}) => {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return artifacts.filter((a) => {
      if (kindFilter !== 'all' && a.kind !== kindFilter) return false;
      if (!q) return true;
      return a.title.toLowerCase().includes(q) || a.kind.toLowerCase().includes(q);
    });
  }, [artifacts, query, kindFilter]);

  return (
    <div className="flex-1 overflow-y-auto px-6 pt-4 pb-12">
      <div className="max-w-[920px] mx-auto space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-kima-serif text-[26px] text-[#F5F5F4] tracking-[-0.015em]">
              Artifacts
            </h1>
            <p className="text-[12.5px] text-[#9B9B96]">
              All Living Docs, Slides, Excel Sheets, Mind Maps, Study Cards, Audio Overviews, Video Studios, and Sites
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['doc', 'Doc'],
                ['slides', 'Slides'],
                ['sheet', 'Sheet'],
                ['mindmap', 'Mind Map'],
                ['preview', 'Site'],
              ] as Array<[StudioArtifactKind, string]>
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => void onCreateArtifact(k)}
                className="h-8 px-2.5 rounded-lg bg-[#222220] hover:bg-[#32322F] border border-white/[0.09] text-[12px] text-[#F5F5F4] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-[#8E8E87] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search artifacts..."
              className="w-full h-9 pl-9 pr-3 rounded-xl bg-[#222220] border border-white/[0.09] text-[13px] text-[#F5F5F4] placeholder:text-[#787872] outline-none"
            />
          </div>

          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            aria-label="Filter artifact type"
            className="h-9 px-3 rounded-xl bg-[#222220] border border-white/[0.09] text-[12.5px] text-[#E6E6E1] outline-none cursor-pointer"
          >
            <option value="all">All types</option>
            <option value="doc">Docs</option>
            <option value="slides">Slides</option>
            <option value="sheet">Excel Sheets</option>
            <option value="mindmap">Mind Maps</option>
            <option value="flashcards">Flashcards</option>
            <option value="quiz">Quiz</option>
            <option value="infographic">Infographic</option>
            <option value="audio_overview">Audio Overview</option>
            <option value="video">Video Studio</option>
            <option value="preview">Sites / HTML</option>
            <option value="diff">Code Diffs</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl bg-[#222220] border border-white/[0.08] p-10 text-center space-y-2">
            <Layers className="w-6 h-6 text-[#8E8E87] mx-auto" />
            <div className="text-[14px] font-medium text-[#F5F5F4]">
              No artifacts match this filter
            </div>
            <p className="text-[12px] text-[#9B9B96]">
              Create a Doc, Slide Deck, Excel Sheet, Mind Map, or Website from the buttons above or in chat.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filtered.map((art) => (
              <div
                key={art.id}
                onClick={() => onOpenArtifact(art)}
                className="group rounded-2xl bg-[#222220] hover:bg-[#282825] border border-white/[0.08] p-3.5 cursor-pointer transition-colors flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0">
                      {ARTIFACT_ICON(art.kind)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium text-[#F5F5F4] truncate">
                        {art.title}
                      </div>
                      <div className="text-[11px] text-[#8E8E87] capitalize">
                        {art.kind.replace('_', ' ')} · Rev {art.currentVersion}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onDeleteArtifact(art.id);
                    }}
                    aria-label={`Delete ${art.title}`}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-[#8E8E87] hover:text-[#f87171] hover:bg-white/[0.06] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#7E7E78] pt-1 border-t border-white/[0.05]">
                  <span>{new Date(art.updatedAt).toLocaleDateString()}</span>
                  <span className="text-[#C8C8C2] group-hover:text-white">
                    Open in Studio
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
