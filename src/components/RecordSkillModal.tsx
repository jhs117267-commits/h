import React, { useEffect, useRef, useState } from 'react';
import { Calendar, CheckCircle2, CircleDot, Loader2, Play, Square, Video, X } from 'lucide-react';
import type { AttachmentItem, RecordedSkillItem } from '../types/app';

interface RecordSkillModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSavedSkill: (skill: RecordedSkillItem) => void;
  onSendSkillToChat: (prompt: string, attachments?: AttachmentItem[]) => void;
  onScheduleSkill: (skill: RecordedSkillItem) => void;
}

interface CapturedStep {
  timestampLabel: string;
  thumbnailDataUrl: string;
  caption: string;
}

export const RecordSkillModal: React.FC<RecordSkillModalProps> = ({
  isOpen,
  onClose,
  onSavedSkill,
  onSendSkillToChat,
  onScheduleSkill,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [steps, setSteps] = useState<CapturedStep[]>([]);
  const [skillName, setSkillName] = useState('');
  const [skillDesc, setSkillDesc] = useState('');
  const [savedSkill, setSavedSkill] = useState<RecordedSkillItem | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const timerRef = useRef<number | null>(null);
  const stepCounterRef = useRef(0);

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopTimer();
  }, []);

  if (!isOpen) return null;

  const captureOneStep = async () => {
    if (!window.kimaAPI?.files) return;
    try {
      const cap = await window.kimaAPI.files.captureScreen();
      stepCounterRef.current += 1;
      const idx = stepCounterRef.current;
      const dataUrl = cap.dataBase64
        ? `data:${cap.type || 'image/png'};base64,${cap.dataBase64}`
        : '';
      const activeWin = await window.kimaAPI.control
        ?.snapshot(false)
        .then((s) => s?.activeWindow)
        .catch(() => undefined);
      setSteps((prev) => [
        ...prev.slice(-7),
        {
          timestampLabel: new Date().toTimeString().slice(0, 8),
          thumbnailDataUrl: dataUrl,
          caption: activeWin
            ? `Step ${idx}: Interact in "${activeWin}"`
            : `Step ${idx}: Captured desktop workflow state`,
        },
      ]);
    } catch {
      // ignore unavailable display frame
    }
  };

  const handleStart = async () => {
    setSavedSkill(null);
    setSteps([]);
    stepCounterRef.current = 0;
    setIsRecording(true);
    await captureOneStep();
    timerRef.current = window.setInterval(() => {
      void captureOneStep();
    }, 2600);
  };

  const handleStop = () => {
    stopTimer();
    setIsRecording(false);
  };

  const handleSaveSkill = async () => {
    if (steps.length === 0 || isSaving) return;
    setIsSaving(true);
    try {
      const name = skillName.trim() || `Desktop Skill (${steps.length} steps)`;
      const description =
        skillDesc.trim() ||
        `Captured ${steps.length}-step repeatable Windows workflow via Record a Skill.`;
      const stepTexts = steps.map((s) => `${s.timestampLabel} — ${s.caption}`);
      const saved = window.kimaAPI?.skills
        ? await window.kimaAPI.skills.saveRecorded({
            name,
            description,
            steps: stepTexts,
          })
        : {
            id: `rskill-${Date.now()}`,
            name,
            description,
            steps: stepTexts,
            createdAt: Date.now(),
          };
      setSavedSkill(saved);
      onSavedSkill(saved);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Record a Skill"
      className="fixed inset-0 z-70 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        handleStop();
        onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[680px] max-w-full rounded-2xl bg-[#222220] border border-white/[0.12] shadow-[0_24px_65px_rgba(0,0,0,0.75)] overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Video className="w-4 h-4 text-[#E14D6A]" />
            <span className="text-[14px] font-semibold text-[#F5F5F4]">
              Record a Skill
            </span>
            {isRecording && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 text-[11px] font-medium">
                <CircleDot className="w-3 h-3 animate-pulse" />
                Recording screen steps...
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              handleStop();
              onClose();
            }}
            aria-label="Close record skill"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12.5px] text-[#B5B5AE]">
              Demonstrate a task once on your screen. KIMA captures each step and saves it as a replayable or schedulable Skill.
            </p>
            <div className="flex items-center gap-2">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={() => void handleStart()}
                  className="h-8 px-3.5 rounded-lg bg-[#E14D6A] hover:bg-[#eb5c78] text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{steps.length > 0 ? 'Record Again' : 'Start Recording'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void captureOneStep()}
                    className="h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-[#F5F5F4] text-[12px] cursor-pointer"
                  >
                    Capture Step
                  </button>
                  <button
                    type="button"
                    onClick={handleStop}
                    className="h-8 px-3.5 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {steps.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {steps.map((st, i) => (
                <div
                  key={i}
                  className="rounded-xl bg-[#191918] border border-white/[0.08] overflow-hidden"
                >
                  {st.thumbnailDataUrl && (
                    <img
                      src={st.thumbnailDataUrl}
                      alt={st.caption}
                      className="w-full h-24 object-cover border-b border-white/[0.06]"
                    />
                  )}
                  <div className="p-2 text-[11px] text-[#DEDED9]">
                    <div className="text-[#8E8E87] font-mono text-[10px]">
                      {st.timestampLabel}
                    </div>
                    <div className="truncate mt-0.5">{st.caption}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {steps.length > 0 && !isRecording && (
            <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
              <input
                type="text"
                value={skillName}
                onChange={(e) => setSkillName(e.target.value)}
                placeholder="Skill name (e.g., Export Weekly Expense Tracker)"
                className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] text-[#F5F5F4] outline-none"
              />
              <input
                type="text"
                value={skillDesc}
                onChange={(e) => setSkillDesc(e.target.value)}
                placeholder="Optional goal or verification rule..."
                className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[12.5px] text-[#F5F5F4] outline-none"
              />

              {savedSkill ? (
                <div className="rounded-xl bg-white/[0.06] border border-white/[0.12] p-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[#F5F5F4] font-medium">
                    <CheckCircle2 className="w-4 h-4" />
                    Saved Skill: {savedSkill.name}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSendSkillToChat(
                          `Analyze and refine my recorded skill "${savedSkill.name}":\n${savedSkill.steps.join('\n')}`
                        );
                        onClose();
                      }}
                      className="h-7 px-3 rounded-lg bg-[#F5F5F4] text-[#191918] text-[12px] font-medium cursor-pointer"
                    >
                      Run in Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onScheduleSkill(savedSkill);
                        onClose();
                      }}
                      className="h-7 px-3 rounded-lg bg-white/[0.08] text-[#F5F5F4] text-[12px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Schedule</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleSaveSkill()}
                    className="h-8 px-4 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save Skill</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
