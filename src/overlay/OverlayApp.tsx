import React, { useEffect, useState } from 'react';
import {
  ArrowUp,
  Mic,
  MousePointer,
  OctagonX,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import kimaMascot from '../assets/kima-mascot.png';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import type { ControlStatusEvent } from '../types/app';

const PHASE_LABELS: Record<string, string> = {
  observe: 'Observe',
  think: 'Think',
  act: 'Act',
  verify: 'Verify',
  recover: 'Recover',
  aborted: 'Stopped',
};

export const OverlayApp: React.FC = () => {
  const [isBubbleOpen, setIsBubbleOpen] = useState(true);
  const [mode, setMode] = useState<'guide' | 'execute'>('guide');
  const [speakEnabled, setSpeakEnabled] = useState(true);
  const [goal, setGoal] = useState('');
  const [reply, setReply] = useState(
    'Ready to guide or control Windows via Observe-Think-Act-Verify. Press Esc or move the mouse abruptly anytime to stop.'
  );
  const [status, setStatus] = useState<ControlStatusEvent>({
    active: false,
    mode: 'idle',
    phase: 'idle',
    message: 'Idle',
  });
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    const root = document.getElementById('root');
    if (root) root.style.background = 'transparent';

    const unsub = window.kimaAPI?.control?.onStatus((evt) => {
      setStatus(evt);
    });
    return () => {
      unsub?.();
    };
  }, []);

  const enablePointer = () => {
    window.kimaAPI?.overlay?.setIgnoreMouseEvents(false);
  };

  const passThroughPointer = () => {
    window.kimaAPI?.overlay?.setIgnoreMouseEvents(true, true);
  };

  const handleToggleSpeak = () => {
    const next = !speakEnabled;
    setSpeakEnabled(next);
    if (!next) {
      void window.kimaAPI?.control?.stopSpeak();
    }
  };

  const handleRun = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = goal.trim();
    if (!trimmed || isRunning) return;

    setIsRunning(true);
    setReply('Observing active desktop and UI Automation controls...');
    try {
      const res = await window.kimaAPI?.control?.runGoal({
        goal: trimmed,
        mode,
        speakEnabled,
      });
      if (res) {
        setReply(res.reply);
      }
      setGoal('');
    } finally {
      setIsRunning(false);
    }
  };

  const handleAbort = () => {
    window.kimaAPI?.control?.abort();
    setIsRunning(false);
  };

  const activePhaseLabel =
    status.phase && PHASE_LABELS[status.phase] ? PHASE_LABELS[status.phase] : null;

  return (
    <div className="w-screen h-screen bg-transparent relative pointer-events-none select-none">
      <div
        onMouseEnter={enablePointer}
        onMouseLeave={passThroughPointer}
        className="pointer-events-auto fixed right-7 bottom-8 flex items-end gap-3.5"
      >
        {/* Chat & OTAVR Control Bubble */}
        {isBubbleOpen && (
          <div className="w-[376px] rounded-2xl bg-[#191918]/95 backdrop-blur-md border border-white/[0.12] shadow-[0_22px_55px_rgba(0,0,0,0.65)] p-3.5 text-[#F5F5F4]">
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMode('guide')}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer ${
                    mode === 'guide'
                      ? 'bg-[#353532] text-[#F5F5F4]'
                      : 'text-[#9B9B96] hover:text-[#F5F5F4]'
                  }`}
                >
                  Guide
                </button>
                <button
                  type="button"
                  onClick={() => setMode('execute')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer ${
                    mode === 'execute'
                      ? 'bg-[#353532] text-[#F5F5F4]'
                      : 'text-[#9B9B96] hover:text-[#F5F5F4]'
                  }`}
                >
                  <MousePointer className="w-3 h-3" />
                  <span>Control</span>
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleToggleSpeak}
                  aria-label={speakEnabled ? 'Mute voice' : 'Unmute voice'}
                  title={speakEnabled ? 'Mute voice' : 'Unmute voice'}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#F5F5F4] hover:bg-[#32322F] cursor-pointer"
                >
                  {speakEnabled ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-[#9B9B96]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => window.kimaAPI?.overlay?.hide()}
                  aria-label="Hide overlay"
                  title="Hide (Alt+Space)"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-[#F5F5F4] hover:bg-[#32322F] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* OTAVR Phase & Reply Area */}
            <div className="max-h-[176px] overflow-y-auto rounded-xl bg-[#141413] border border-white/[0.07] p-2.5 text-[12.5px] leading-relaxed text-[#E6E6E1] mb-2.5 whitespace-pre-wrap">
              {(status.active || status.mode === 'aborted') && (
                <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-white/[0.07] text-[11.5px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {activePhaseLabel && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10.5px] font-medium shrink-0 ${
                          status.phase === 'recover' || status.phase === 'aborted'
                            ? 'bg-white/[0.12] text-[#F5F5F4]'
                            : 'bg-white/[0.08] text-[#D6D3D1]'
                        }`}
                      >
                        {activePhaseLabel}
                      </span>
                    )}
                    <span className="truncate text-[#C8C8C2]">{status.message}</span>
                  </div>
                  {status.active && (
                    <button
                      type="button"
                      onClick={handleAbort}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#c42b1c]/25 text-[#fca5a5] hover:bg-[#c42b1c]/40 cursor-pointer shrink-0"
                    >
                      <OctagonX className="w-3 h-3" />
                      <span>Stop (Esc)</span>
                    </button>
                  )}
                </div>
              )}
              <MarkdownRenderer content={reply} variant="thinking" />
            </div>

            {/* Prompt Bar */}
            <form
              onSubmit={(e) => void handleRun(e)}
              className="flex items-center gap-1.5 rounded-xl bg-[#242422] border border-white/[0.1] px-2.5 py-1.5"
            >
              <input
                type="text"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder={
                  mode === 'guide'
                    ? 'Ask KIMA about this screen...'
                    : 'Tell KIMA what to do on Windows...'
                }
                className="flex-1 bg-transparent text-[13px] text-[#F5F5F4] placeholder:text-[#9B9B96] outline-none"
              />
              <button
                type="button"
                aria-label="Voice input"
                onClick={() => {
                  const win = window as unknown as {
                    webkitSpeechRecognition?: new () => {
                      lang: string;
                      onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
                      start: () => void;
                    };
                  };
                  if (win.webkitSpeechRecognition) {
                    const rec = new win.webkitSpeechRecognition();
                    rec.lang = 'en-US';
                    rec.onresult = (ev) => {
                      const t = ev.results[0]?.[0]?.transcript ?? '';
                      if (t) setGoal(t);
                    };
                    rec.start();
                  }
                }}
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#F5F5F4] hover:bg-[#32322F] cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5" />
              </button>
              <button
                type="submit"
                disabled={isRunning || !goal.trim()}
                aria-label="Run action"
                className="w-7 h-7 rounded-full bg-[#F5F5F4] hover:bg-white disabled:opacity-40 text-[#191918] flex items-center justify-center cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5 stroke-[2.2]" />
              </button>
            </form>
          </div>
        )}

        {/* Floating Rose Orb */}
        <button
          type="button"
          onClick={() => setIsBubbleOpen((prev) => !prev)}
          aria-label="Toggle KIMA assistant bubble"
          title="KIMA Second Brain (Alt+Space)"
          className="w-14 h-14 rounded-full bg-[#242422]/90 border border-white/[0.14] shadow-[0_14px_34px_rgba(0,0,0,0.55)] hover:scale-105 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
        >
          <img
            src={kimaMascot}
            alt="KIMA"
            draggable={false}
            className="w-10 h-10 object-contain pointer-events-none select-none"
          />
        </button>
      </div>
    </div>
  );
};
