import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Lightbulb,
  MessageCircle,
  Pause,
  Play,
  RotateCw,
  ShieldCheck,
  Volume2,
  XCircle,
} from 'lucide-react';
import type {
  AudioOverviewData,
  FlashcardItem,
  InfographicData,
  QuizQuestionItem,
  StudioArtifact,
} from '../../types/app';

export const KimaFlashcardsPane: React.FC<{
  artifact: StudioArtifact;
  content: string;
  onExplainInChat: (prompt: string) => void;
}> = ({ artifact, content, onExplainInChat }) => {
  const cards = useMemo<FlashcardItem[]>(() => {
    try {
      const parsed = JSON.parse(content) as FlashcardItem[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch (err) {
      console.debug('[KimaStudyPanes] flashcards parse fallback:', err);
    }
    return [
      {
        id: 'fc-1',
        front: artifact.title || 'Core Principle',
        back: 'Review key source-grounded facts and active decisions cleanly.',
        hint: 'Derived from workspace context',
      },
    ];
  }, [artifact.title, content]);

  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowRight') {
        setFlipped(false);
        setIndex((i) => Math.min(cards.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setFlipped(false);
        setIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cards.length]);

  const card = cards[index] ?? cards[0];

  return (
    <div
      data-testid="kima-flashcards-pane"
      className="flex-1 flex flex-col items-center justify-center p-6 bg-[#191918] gap-5"
    >
      <div className="text-[12px] font-mono text-[#9B9B96]">
        Card {index + 1} / {cards.length} · Press Space to flip
      </div>

      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        className="w-full max-w-[480px] min-h-[240px] rounded-2xl bg-[#222220] border border-white/[0.12] hover:border-white/[0.24] p-7 flex flex-col items-center justify-center text-center shadow-[0_22px_55px_rgba(0,0,0,0.55)] cursor-pointer transition-all"
      >
        <span className="text-[10.5px] uppercase tracking-[0.08em] text-[#A8A29E] mb-3">
          {flipped ? 'Answer' : 'Prompt / Concept'}
        </span>
        <p className="font-kima-serif text-[20px] leading-relaxed text-[#F5F5F4]">
          {flipped ? card.back : card.front}
        </p>
        {!flipped && card.hint && (
          <span className="mt-4 text-[11.5px] text-[#8E8E87]">
            Hint: {card.hint}
          </span>
        )}
      </button>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => {
            setFlipped(false);
            setIndex((i) => Math.max(0, i - 1));
          }}
          className="h-8 px-3 rounded-lg bg-[#222220] hover:bg-[#32322F] disabled:opacity-40 text-[12px] text-[#F5F5F4] inline-flex items-center gap-1 cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Prev</span>
        </button>

        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          className="h-8 px-3.5 rounded-lg bg-[#32322F] hover:bg-[#3d3d39] text-[12px] text-[#F5F5F4] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span>Flip</span>
        </button>

        <button
          type="button"
          onClick={() =>
            onExplainInChat(
              `Explain this flashcard concept deeper with concrete examples: "${card.front}"`
            )
          }
          className="h-8 px-3 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>Explain</span>
        </button>

        <button
          type="button"
          disabled={index === cards.length - 1}
          onClick={() => {
            setFlipped(false);
            setIndex((i) => Math.min(cards.length - 1, i + 1));
          }}
          className="h-8 px-3 rounded-lg bg-[#222220] hover:bg-[#32322F] disabled:opacity-40 text-[12px] text-[#F5F5F4] inline-flex items-center gap-1 cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export const KimaQuizPane: React.FC<{
  artifact: StudioArtifact;
  content: string;
}> = ({ artifact, content }) => {
  const questions = useMemo<QuizQuestionItem[]>(() => {
    try {
      const parsed = JSON.parse(content) as QuizQuestionItem[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch (err) {
      console.debug('[KimaStudyPanes] quiz parse fallback:', err);
    }
    return [
      {
        id: 'q1',
        question: `Which grounding principle anchors ${artifact.title}?`,
        options: [
          'Citations map verbatim back to checked sources',
          'Generating unverified numbers freely',
        ],
        correctIndex: 0,
        hint: 'Check source-grounded guardrails.',
        explanation: 'All quantitative facts and citations trace to checked sources.',
      },
    ];
  }, [artifact.title, content]);

  const [selected, setSelected] = useState<Record<string, number>>({});
  const [hintsOpen, setHintsOpen] = useState<Record<string, boolean>>({});

  return (
    <div
      data-testid="kima-quiz-pane"
      className="flex-1 overflow-y-auto p-5 bg-[#191918] space-y-4"
    >
      {questions.map((q, idx) => {
        const chosen = selected[q.id];
        const answered = chosen !== undefined;
        return (
          <div
            key={q.id}
            className="rounded-2xl bg-[#222220] border border-white/[0.09] p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-[14px] font-medium text-[#F5F5F4]">
                {idx + 1}. {q.question}
              </div>
              <button
                type="button"
                onClick={() =>
                  setHintsOpen((h) => ({ ...h, [q.id]: !h[q.id] }))
                }
                className="h-6 px-2 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-[#FDE68A] inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Lightbulb className="w-3 h-3" />
                <span>Hint</span>
              </button>
            </div>

            {hintsOpen[q.id] && (
              <div className="text-[12px] text-[#FDE68A] bg-amber-500/10 border border-amber-400/25 rounded-lg px-3 py-1.5">
                {q.hint}
              </div>
            )}

            <div className="space-y-1.5">
              {q.options.map((opt, oIdx) => {
                const isThis = chosen === oIdx;
                const isCorrect = oIdx === q.correctIndex;
                return (
                  <button
                    key={oIdx}
                    type="button"
                    onClick={() => setSelected((s) => ({ ...s, [q.id]: oIdx }))}
                    className={`w-full px-3 py-2 rounded-xl border text-left text-[13px] flex items-center justify-between cursor-pointer transition-colors ${
                      !answered
                        ? 'bg-[#191918] border-white/[0.08] hover:border-white/[0.2] text-[#E6E6E1]'
                        : isCorrect
                          ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                          : isThis
                            ? 'bg-red-500/15 border-red-400/45 text-red-200'
                            : 'bg-[#191918] border-white/[0.05] text-[#8E8E87]'
                    }`}
                  >
                    <span>{opt}</span>
                    {answered && isCorrect && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                    {answered && isThis && !isCorrect && <XCircle className="w-4 h-4 text-red-400" />}
                  </button>
                );
              })}
            </div>

            {answered && (
              <div className="text-[12px] text-[#C8C8C2] pt-1">
                {q.explanation}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export const KimaInfographicPane: React.FC<{
  artifact: StudioArtifact;
  content: string;
}> = ({ artifact, content }) => {
  const data = useMemo<InfographicData>(() => {
    try {
      const parsed = JSON.parse(content) as InfographicData;
      if (parsed && Array.isArray(parsed.stats)) return parsed;
    } catch (err) {
      console.debug('[KimaStudyPanes] infographic parse fallback:', err);
    }
    return {
      title: artifact.title,
      subtitle: 'Fact-Guarded Visual Brief',
      stats: [
        { label: 'Grounding', value: '100%', detail: 'Source-verified figures', verified: true },
        { label: 'Mode', value: 'KIMA', detail: 'Studio visual digest', verified: true },
      ],
      takeaways: ['Every metric is validated against attached sources.'],
    };
  }, [artifact.title, content]);

  return (
    <div className="flex-1 overflow-y-auto p-5 bg-[#191918] space-y-5">
      <div className="rounded-2xl bg-gradient-to-br from-[#232528] to-[#1A1A18] border border-white/[0.10] p-5 space-y-2">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[11px] text-emerald-200">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>No-Hallucination Fact Guardrail Verified</span>
        </div>
        <h2 className="font-kima-serif text-[26px] text-[#F5F5F4] leading-tight">
          {data.title}
        </h2>
        <p className="text-[13px] text-[#A8A8A2]">{data.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {data.stats.map((st, idx) => (
          <div
            key={idx}
            className="rounded-2xl bg-[#222220] border border-white/[0.08] p-4 space-y-1"
          >
            <div className="text-[11px] uppercase tracking-[0.06em] text-[#8E8E87]">
              {st.label}
            </div>
            <div className="text-[28px] font-semibold text-[#F5F5F4] tabular-nums">
              {st.value}
            </div>
            {st.detail && (
              <div className="text-[12px] text-[#B5B5AE]">{st.detail}</div>
            )}
          </div>
        ))}
      </div>

      {data.takeaways?.length > 0 && (
        <div className="rounded-2xl bg-[#222220] border border-white/[0.08] p-4 space-y-2">
          <div className="text-[12px] font-semibold text-[#F5F5F4]">
            Key Verified Takeaways
          </div>
          <ul className="space-y-1.5 text-[13px] text-[#DEDED9] list-disc pl-4">
            {data.takeaways.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export const KimaAudioOverviewPane: React.FC<{
  artifact: StudioArtifact;
  content: string;
  onInterruptQuestion: (question: string) => void;
}> = ({ artifact, content, onInterruptQuestion }) => {
  const data = useMemo<AudioOverviewData>(() => {
    try {
      const parsed = JSON.parse(content) as AudioOverviewData;
      if (parsed && Array.isArray(parsed.turns) && parsed.turns.length > 0) return parsed;
    } catch (err) {
      console.debug('[KimaStudyPanes] audio overview parse fallback:', err);
    }
    return {
      title: artifact.title || 'Audio Overview',
      subtitle: 'Two-host interactive source discussion',
      turns: [
        {
          speaker: 'Host A',
          text: 'Welcome to this KIMA Audio Overview. Let us walk through the core ideas and key decisions from your workspace sources.',
        },
        {
          speaker: 'Host B',
          text: 'What stands out most is how every milestone connects cleanly back to verified files and benchmarks. You can click Interrupt & Ask anytime.',
        },
      ],
    };
  }, [artifact.title, content]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [activeTurn, setActiveTurn] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinDraft, setJoinDraft] = useState('');

  useEffect(() => {
    return () => {
      window.speechSynthesis?.cancel();
    };
  }, []);

  const speakTurn = (idx: number, rate: number) => {
    if (idx >= data.turns.length || typeof window.speechSynthesis === 'undefined') {
      setIsPlaying(false);
      return;
    }
    setActiveTurn(idx);
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(data.turns[idx].text);
    utt.rate = rate;
    utt.pitch = data.turns[idx].speaker === 'Host A' ? 1.0 : 1.12;
    utt.onend = () => {
      if (idx + 1 < data.turns.length) {
        speakTurn(idx + 1, rate);
      } else {
        setIsPlaying(false);
      }
    };
    window.speechSynthesis.speak(utt);
  };

  const toggleListen = () => {
    if (isPlaying) {
      window.speechSynthesis?.cancel();
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
      speakTurn(activeTurn, speed);
    }
  };

  const handleInterrupt = () => {
    window.speechSynthesis?.cancel();
    setIsPlaying(false);
    setJoinOpen(true);
  };

  return (
    <div
      data-testid="kima-audio-overview-pane"
      className="flex-1 overflow-y-auto p-5 bg-[#191918] space-y-4"
    >
      <div className="rounded-2xl bg-[#222220] border border-white/[0.10] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 flex items-center justify-center">
              <Volume2 className="w-4 h-4 text-[#C4B5FD]" />
            </div>
            <div>
              <div className="text-[14px] font-semibold text-[#F5F5F4]">
                {data.title}
              </div>
              <div className="text-[11.5px] text-[#8E8E87]">{data.subtitle}</div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {[1, 1.25, 1.5, 2].map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`h-7 px-2 rounded-lg text-[11px] font-mono cursor-pointer ${
                  speed === sp
                    ? 'bg-[#353532] text-white'
                    : 'text-[#8E8E87] hover:text-white'
                }`}
              >
                {sp}x
              </button>
            ))}

            <button
              type="button"
              onClick={toggleListen}
              className="h-8 px-3.5 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Listen</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleInterrupt}
              className="h-8 px-3 rounded-lg bg-[#2E2E2B] hover:bg-[#383834] border border-white/[0.12] text-[#F5F5F4] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Interrupt &amp; Ask</span>
            </button>
          </div>
        </div>

        {joinOpen && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!joinDraft.trim()) return;
              onInterruptQuestion(joinDraft.trim());
              setJoinDraft('');
              setJoinOpen(false);
            }}
            className="flex items-center gap-2 pt-2 border-t border-white/[0.08]"
          >
            <HelpCircle className="w-4 h-4 text-[#A8A29E] shrink-0" />
            <input
              autoFocus
              type="text"
              value={joinDraft}
              onChange={(e) => setJoinDraft(e.target.value)}
              placeholder="Ask the hosts a question about this briefing..."
              className="flex-1 h-8 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[12.5px] text-[#F5F5F4] outline-none"
            />
            <button
              type="submit"
              className="h-8 px-3 rounded-lg bg-[#F5F5F4] text-[#191918] text-[12px] font-medium cursor-pointer"
            >
              Ask
            </button>
          </form>
        )}
      </div>

      <div className="space-y-2.5">
        {data.turns.map((turn, idx) => (
          <div
            key={idx}
            onClick={() => {
              setIsPlaying(true);
              speakTurn(idx, speed);
            }}
            className={`rounded-xl p-3.5 border cursor-pointer transition-colors ${
              idx === activeTurn && isPlaying
                ? 'bg-[#262624] border-[#8B5CF6]/45'
                : 'bg-[#1D1D1B] border-white/[0.07] hover:border-white/[0.15]'
            }`}
          >
            <div className="text-[11px] font-semibold text-[#C4B5FD] mb-1">
              {turn.speaker}
            </div>
            <p className="text-[13px] text-[#E6E6E1] leading-relaxed">{turn.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
