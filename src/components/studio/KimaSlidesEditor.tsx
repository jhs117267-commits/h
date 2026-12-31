import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Play,
  Plus,
  X,
} from 'lucide-react';
import type {
  ArtifactVersion,
  SlideCardItem,
  StudioArtifact,
} from '../../types/app';

interface KimaSlidesEditorProps {
  artifact: StudioArtifact;
  activeVersion: ArtifactVersion;
  onSaveSlidesVersion: (
    slides: SlideCardItem[],
    summary: string
  ) => Promise<void>;
  onAskKimaInChat: (prompt: string) => void;
}

const SLIDE_THEME_STYLES: Record<
  SlideCardItem['theme'],
  { bg: string; accent: string; sub: string; cardBg: string }
> = {
  pine: {
    bg: 'bg-[#1D352B] text-[#F5F1E6]',
    accent: 'text-[#E8B14A]',
    sub: 'text-[#B9CFC3]',
    cardBg: 'bg-black/25',
  },
  charcoal: {
    bg: 'bg-[#1E1E1C] text-[#F5F5F4]',
    accent: 'text-[#60A5FA]',
    sub: 'text-[#A8A8A1]',
    cardBg: 'bg-white/[0.05]',
  },
  editorial: {
    bg: 'bg-[#2A221E] text-[#FAF5F0]',
    accent: 'text-[#F59E0B]',
    sub: 'text-[#D6C7B8]',
    cardBg: 'bg-black/25',
  },
  midnight: {
    bg: 'bg-[#131926] text-[#F8FAFC]',
    accent: 'text-[#38BDF8]',
    sub: 'text-[#94A3B8]',
    cardBg: 'bg-white/[0.06]',
  },
  slate: {
    bg: 'bg-[#17202B] text-[#F8FAFC]',
    accent: 'text-[#34D399]',
    sub: 'text-[#94A3B8]',
    cardBg: 'bg-black/25',
  },
};

const DEFAULT_SLIDES: SlideCardItem[] = [
  {
    id: 'sl-1',
    title: 'KIMA Presentation Deck',
    subtitle: 'Executive Overview',
    bullets: ['Modular workspace vision', 'Local-first privacy & security'],
    layout: 'cover',
    theme: 'pine',
  },
];

export const KimaSlidesEditor: React.FC<KimaSlidesEditorProps> = ({
  artifact,
  activeVersion,
  onSaveSlidesVersion,
  onAskKimaInChat,
}) => {
  const [slides, setSlides] = useState<SlideCardItem[]>(
    activeVersion.slides && activeVersion.slides.length > 0
      ? activeVersion.slides
      : DEFAULT_SLIDES
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [zoom, setZoom] = useState(92);
  const [isPresenting, setIsPresenting] = useState(false);

  // @KIMA Pin Comment popover state
  const [pinCommentOpen, setPinCommentOpen] = useState(false);
  const [pinInstruction, setPinInstruction] = useState('');
  const [isUpdatingSlide, setIsUpdatingSlide] = useState(false);

  useEffect(() => {
    const incoming =
      activeVersion.slides && activeVersion.slides.length > 0
        ? activeVersion.slides
        : DEFAULT_SLIDES;
    setSlides(incoming);
    setCurrentIndex((prev) => Math.min(prev, incoming.length - 1));
  }, [activeVersion.id, activeVersion.slides]);

  useEffect(() => {
    if (!isPresenting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPresenting(false);
      if (e.key === 'ArrowRight' || e.key === ' ') {
        setCurrentIndex((i) => Math.min(i + 1, slides.length - 1));
      }
      if (e.key === 'ArrowLeft') {
        setCurrentIndex((i) => Math.max(i - 1, 0));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPresenting, slides.length]);

  const activeSlide = slides[currentIndex] ?? slides[0];
  const palette = SLIDE_THEME_STYLES[activeSlide.theme || 'pine'];

  const updateCurrentSlide = (patch: Partial<SlideCardItem>) => {
    setSlides((prev) =>
      prev.map((sl, idx) => (idx === currentIndex ? { ...sl, ...patch } : sl))
    );
  };

  const handleAddSlide = async () => {
    const nextSlide: SlideCardItem = {
      id: `sl-${Date.now()}`,
      title: `Slide ${slides.length + 1}`,
      subtitle: 'Key Highlight',
      bullets: ['Key point one', 'Key point two'],
      layout: 'bullets',
      theme: activeSlide.theme || 'pine',
    };
    const next = [...slides, nextSlide];
    setSlides(next);
    setCurrentIndex(next.length - 1);
    await onSaveSlidesVersion(next, `Added slide ${next.length}`);
  };

  const handleSubmitPinComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInstruction.trim() || isUpdatingSlide) return;
    setIsUpdatingSlide(true);
    try {
      const res = await window.kimaAPI?.studio.aiTransform({
        artifactId: artifact.id,
        action: 'slide_comment',
        instruction: pinInstruction.trim(),
        fullContent: artifact.title,
        slideIndex: currentIndex,
        slides,
      });
      if (res?.ok && res.updatedSlides) {
        setSlides(res.updatedSlides);
        await onSaveSlidesVersion(
          res.updatedSlides,
          `@KIMA refined slide ${currentIndex + 1}`
        );
        setPinCommentOpen(false);
        setPinInstruction('');
      }
    } finally {
      setIsUpdatingSlide(false);
    }
  };

  const handleExportHtmlDeck = async () => {
    const serialized = slides
      .map(
        (sl, i) => `<section class="slide theme-${sl.theme} ${
          i === 0 ? 'active' : ''
        }" data-idx="${i}">
          <div class="meta">${artifact.title} · Slide ${i + 1}/${slides.length}</div>
          <h1>${sl.title.replace(/</g, '&lt;')}</h1>
          ${sl.subtitle ? `<h3>${sl.subtitle.replace(/</g, '&lt;')}</h3>` : ''}
          <ul>${sl.bullets
            .map((b) => `<li>${b.replace(/</g, '&lt;')}</li>`)
            .join('')}</ul>
        </section>`
      )
      .join('\n');

    const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${artifact.title}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#111;color:#f5f5f4;font-family:Segoe UI,system-ui,sans-serif;overflow:hidden}
.deck{width:100vw;height:100vh;position:relative}
.slide{position:absolute;inset:0;padding:8vh 8vw;display:none;flex-direction:column;justify-content:center}
.slide.active{display:flex}.theme-pine{background:#1d352b;color:#f5f1e6}.theme-charcoal{background:#191918}.theme-slate{background:#17202b}
h1{font-family:Georgia,serif;font-size:46px;margin:12px 0}h3{font-size:22px;color:#e8b14a;margin:0 0 18px}
ul{font-size:22px;line-height:1.65;padding-left:24px}.meta{font-size:12px;letter-spacing:.1em;text-transform:uppercase;opacity:.65}
.nav{position:fixed;bottom:20px;right:24px;display:flex;gap:8px}button{background:rgba(0,0,0,.45);color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:8px;padding:8px 14px;cursor:pointer}
</style></head><body><div class="deck">${serialized}</div>
<div class="nav"><button onclick="go(-1)">Prev</button><button onclick="go(1)">Next</button></div>
<script>let idx=0,s=[...document.querySelectorAll('.slide')];function go(d){s[idx].classList.remove('active');idx=Math.max(0,Math.min(s.length-1,idx+d));s[idx].classList.add('active')}addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key===' ')go(1);if(e.key==='ArrowLeft')go(-1)})</script>
</body></html>`;

    const cleanName = artifact.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'kima-slides';
    await window.kimaAPI?.studio.saveHtmlExport({
      defaultFileName: `${cleanName}.html`,
      content: html,
    });
  };

  return (
    <div
      className={`${
        isPresenting
          ? 'fixed inset-0 z-70 bg-[#111110]'
          : 'flex-1 relative min-h-0 bg-[#191918]'
      } flex flex-col`}
    >
      {/* Top Controls Bar */}
      <div className="px-4 py-2 border-b border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleAddSlide()}
            className="h-7 px-2.5 rounded-lg bg-[#222220] hover:bg-[#32322F] border border-white/[0.08] text-[12px] text-[#F5F5F4] inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add slide</span>
          </button>

          <select
            aria-label="Slide theme"
            value={activeSlide.theme || 'pine'}
            onChange={(e) => {
              const t = e.target.value as SlideCardItem['theme'];
              const updated = slides.map((s) => ({ ...s, theme: t }));
              setSlides(updated);
              void onSaveSlidesVersion(updated, `Changed theme to ${t}`);
            }}
            className="h-7 px-2 rounded-lg bg-[#222220] border border-white/[0.08] text-[11.5px] text-[#E6E6E1] outline-none cursor-pointer"
          >
            <option value="pine">Pine &amp; Cream</option>
            <option value="charcoal">Charcoal Minimal</option>
            <option value="editorial">Editorial Warm</option>
            <option value="midnight">Midnight Tech</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPinCommentOpen((p) => !p)}
            title="Pin @KIMA Comment on this slide"
            className={`h-7 px-2.5 rounded-lg border text-[12px] inline-flex items-center gap-1 cursor-pointer ${
              pinCommentOpen
                ? 'bg-[#353532] border-white/[0.20] text-white'
                : 'bg-[#222220] hover:bg-[#32322F] border-white/[0.08] text-[#E6E6E1]'
            }`}
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>@KIMA Comment</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportHtmlDeck()}
            className="h-7 px-2.5 rounded-lg bg-[#222220] hover:bg-[#32322F] border border-white/[0.08] text-[12px] text-[#E6E6E1] inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export HTML</span>
          </button>

          <button
            type="button"
            onClick={() => setIsPresenting((p) => !p)}
            className="h-7 px-2.5 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            {isPresenting ? (
              <>
                <Minimize2 className="w-3 h-3" />
                <span>Exit</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3 fill-current" />
                <span>Present</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Center 16:9 Stage */}
      <div className="flex-1 flex items-center justify-center p-5 overflow-hidden relative">
        <div
          style={{ width: `${zoom}%`, maxWidth: isPresenting ? '1080px' : '640px' }}
          className={`aspect-video rounded-2xl ${palette.bg} border border-white/[0.12] shadow-[0_24px_65px_rgba(0,0,0,0.62)] p-7 flex flex-col justify-center relative transition-all`}
        >
          <div className="text-[10.5px] uppercase tracking-[0.12em] opacity-65 mb-2">
            {artifact.title} · {currentIndex + 1} / {slides.length}
          </div>

          <input
            type="text"
            value={activeSlide.title}
            onChange={(e) => updateCurrentSlide({ title: e.target.value })}
            onBlur={() =>
              void onSaveSlidesVersion(slides, `Edited slide ${currentIndex + 1}`)
            }
            aria-label="Slide title"
            className="bg-transparent font-kima-serif text-[26px] leading-tight font-medium outline-none w-full mb-2 border-b border-transparent focus:border-white/20"
          />

          {activeSlide.subtitle !== undefined && (
            <input
              type="text"
              value={activeSlide.subtitle}
              onChange={(e) => updateCurrentSlide({ subtitle: e.target.value })}
              onBlur={() =>
                void onSaveSlidesVersion(slides, `Edited slide ${currentIndex + 1}`)
              }
              aria-label="Slide subtitle"
              className={`bg-transparent text-[14px] font-medium ${palette.accent} outline-none w-full mb-3`}
            />
          )}

          <div
            className={
              activeSlide.layout === 'cards'
                ? 'grid grid-cols-2 gap-2.5 mt-1'
                : 'space-y-2 mt-1'
            }
          >
            {activeSlide.bullets.map((bullet, bIdx) => (
              <div
                key={bIdx}
                className={
                  activeSlide.layout === 'cards'
                    ? `rounded-xl ${palette.cardBg} border border-white/10 p-2.5 min-w-0`
                    : 'flex items-start gap-2.5 min-w-0'
                }
              >
                {activeSlide.layout !== 'cards' && (
                  <span
                    aria-hidden="true"
                    className={`w-1.5 h-1.5 rounded-full bg-current ${palette.accent} mt-[0.52em] shrink-0`}
                  />
                )}
                <input
                  type="text"
                  value={bullet}
                  onChange={(e) => {
                    const nextBullets = [...activeSlide.bullets];
                    nextBullets[bIdx] = e.target.value;
                    updateCurrentSlide({ bullets: nextBullets });
                  }}
                  onBlur={() =>
                    void onSaveSlidesVersion(
                      slides,
                      `Edited bullet on slide ${currentIndex + 1}`
                    )
                  }
                  className={`bg-transparent text-[13.5px] leading-[1.45] ${palette.sub} outline-none w-full min-w-0`}
                />
              </div>
            ))}
          </div>
        </div>

        {/* @KIMA Pin Comment Popover (docked bottom-right without obscuring slide title) */}
        {pinCommentOpen && (
          <form
            onSubmit={(e) => void handleSubmitPinComment(e)}
            role="dialog"
            aria-label="Slide @KIMA comment"
            className="absolute bottom-4 right-5 z-30 w-[300px] max-w-[calc(100%-32px)] rounded-2xl bg-[#222220] border border-white/[0.14] shadow-[0_18px_50px_rgba(0,0,0,0.68)] p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-medium text-[#F5F5F4] inline-flex items-center gap-1.5">
                <MessageSquarePlus className="w-3.5 h-3.5 text-[#A8A29E]" />
                @KIMA Slide Pin Comment
              </span>
              <button
                type="button"
                onClick={() => setPinCommentOpen(false)}
                className="text-[#8E8E87] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <textarea
              autoFocus
              rows={2}
              value={pinInstruction}
              onChange={(e) => setPinInstruction(e.target.value)}
              placeholder="@KIMA make this slide punchier or switch to cards layout..."
              className="w-full rounded-xl bg-[#191918] border border-white/[0.09] p-2.5 text-[12.5px] text-[#F5F5F4] outline-none resize-none"
            />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  onAskKimaInChat(
                    `@KIMA Slide ${currentIndex + 1} ("${activeSlide.title}"): `
                  )
                }
                className="h-7 px-2.5 rounded-lg bg-[#2D2D2A] hover:bg-[#383834] text-[11.5px] text-[#E6E6E1] cursor-pointer"
              >
                Ask in Chat
              </button>
              <button
                type="submit"
                disabled={isUpdatingSlide || !pinInstruction.trim()}
                className="h-7 px-3 rounded-lg bg-[#F5F5F4] hover:bg-white disabled:opacity-65 text-[#191918] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                {isUpdatingSlide && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>Apply Slide</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Bottom Thumbnail Strip + Navigation & Zoom */}
      <div className="border-t border-white/[0.06] bg-[#161615] px-4 py-2.5 flex items-center justify-between gap-4 shrink-0">
        {/* Horizontal Thumbnail Strip */}
        <div
          aria-label="Slide thumbnails"
          className="flex items-center gap-2 overflow-x-auto pb-0.5 flex-1"
        >
          {slides.map((sl, idx) => {
            const st = SLIDE_THEME_STYLES[sl.theme || 'pine'];
            return (
              <button
                key={sl.id}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                className={`relative w-[92px] aspect-video rounded-lg ${st.bg} p-1.5 text-left shrink-0 border transition-all cursor-pointer ${
                  idx === currentIndex
                    ? 'border-[#F5F5F4] ring-1 ring-white/30 scale-[1.03]'
                    : 'border-white/[0.10] opacity-65 hover:opacity-100'
                }`}
              >
                <div className="text-[8.5px] font-semibold truncate">
                  {sl.title}
                </div>
                <div className="text-[7px] opacity-60 truncate mt-0.5">
                  {sl.bullets[0] || ''}
                </div>
                <span className="absolute bottom-1 right-1 px-1 rounded bg-black/55 text-[8.5px] font-mono text-white">
                  {idx + 1}
                </span>
              </button>
            );
          })}
        </div>

        {/* Slide Index & Zoom */}
        <div className="flex items-center gap-2 shrink-0 text-[12px] text-[#C8C8C2]">
          <button
            type="button"
            disabled={currentIndex === 0}
            onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
            aria-label="Previous slide"
            className="w-7 h-7 rounded-lg hover:bg-white/[0.08] disabled:opacity-35 flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-mono tabular-nums">
            {currentIndex + 1} / {slides.length}
          </span>
          <button
            type="button"
            disabled={currentIndex >= slides.length - 1}
            onClick={() =>
              setCurrentIndex((i) => Math.min(slides.length - 1, i + 1))
            }
            aria-label="Next slide"
            className="w-7 h-7 rounded-lg hover:bg-white/[0.08] disabled:opacity-35 flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() =>
              setZoom((z) => (z >= 100 ? 78 : z === 78 ? 92 : 100))
            }
            className="px-2 py-1 rounded-lg bg-[#222220] border border-white/[0.08] font-mono text-[11px] hover:bg-[#32322F] cursor-pointer"
            title="Cycle stage zoom"
          >
            <Maximize2 className="w-3 h-3 inline mr-1" />
            {zoom}%
          </button>
        </div>
      </div>
    </div>
  );
};
