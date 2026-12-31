import React, { useEffect, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  Pause,
  Play,
  Plus,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ScheduleFrequency,
  ScheduledTaskItem,
  TaskRunLog,
} from '../types/app';
import { MarkdownRenderer } from './MarkdownRenderer';

interface AutomationsViewProps {
  tasks: ScheduledTaskItem[];
  onRefresh: () => Promise<void>;
}

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const AutomationsView: React.FC<AutomationsViewProps> = ({
  tasks,
  onRefresh,
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [triggerPreset, setTriggerPreset] = useState<
    'hourly' | 'daily' | 'weekdays' | 'weekly' | 'once' | 'custom'
  >('daily');
  const [frequency, setFrequency] = useState<ScheduleFrequency>('daily');
  const [timeOfDay, setTimeOfDay] = useState('08:30');
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [customCadenceNote, setCustomCadenceNote] = useState('');
  const [notifyOnComplete, setNotifyOnComplete] = useState(true);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [selectedTaskRuns, setSelectedTaskRuns] = useState<{
    task: ScheduledTaskItem;
    runs: TaskRunLog[];
  } | null>(null);

  useEffect(() => {
    const api = window.kimaAPI?.scheduler;
    if (!api) return;
    return api.onTaskCompleted(() => {
      void onRefresh();
    });
  }, [onRefresh]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !prompt.trim()) return;
    const effectivePrompt =
      triggerPreset === 'weekdays'
        ? `[Run on weekdays Mon-Fri] ${prompt.trim()}`
        : triggerPreset === 'custom' && customCadenceNote.trim()
          ? `[Trigger: ${customCadenceNote.trim()}] ${prompt.trim()}`
          : prompt.trim();
    await window.kimaAPI?.scheduler.createTask({
      name: name.trim(),
      prompt: effectivePrompt,
      frequency,
      timeOfDay,
      dayOfWeek: frequency === 'weekly' ? dayOfWeek : undefined,
      notifyOnComplete,
    });
    setName('');
    setPrompt('');
    setCustomCadenceNote('');
    setTriggerPreset('daily');
    setFrequency('daily');
    setShowCreate(false);
    await onRefresh();
  };

  const handleRunNow = async (task: ScheduledTaskItem) => {
    if (runningTaskId) return;
    setRunningTaskId(task.id);
    try {
      await window.kimaAPI?.scheduler.runNow(task.id);
      await onRefresh();
      const runs = (await window.kimaAPI?.scheduler.listRuns(task.id)) ?? [];
      setSelectedTaskRuns({ task, runs });
    } finally {
      setRunningTaskId(null);
    }
  };

  const handleViewRuns = async (task: ScheduledTaskItem) => {
    const runs = (await window.kimaAPI?.scheduler.listRuns(task.id)) ?? [];
    setSelectedTaskRuns({ task, runs });
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 pt-4 pb-12">
      <div className="max-w-[900px] mx-auto space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-kima-serif text-[26px] text-[#F5F5F4] tracking-[-0.015em]">
              Automations
            </h1>
            <p className="text-[12.5px] text-[#9B9B96]">
              Background scheduled tasks that keep running in the Windows System Tray with native notifications
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="h-9 px-3.5 rounded-xl bg-[#F5F5F4] hover:bg-white text-[#191918] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4 stroke-[2.2]" />
            <span>New Automation</span>
          </button>
        </div>

        {tasks.length === 0 ? (
          <div className="rounded-2xl bg-[#222220] border border-white/[0.08] p-8 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-white/[0.06] flex items-center justify-center mx-auto">
              <Clock className="w-5 h-5 text-[#F5F5F4]" />
            </div>
            <div className="space-y-1">
              <h2 className="text-[15px] font-medium text-[#F5F5F4]">
                No scheduled tasks yet
              </h2>
              <p className="text-[12.5px] text-[#9B9B96] max-w-md mx-auto">
                Schedule recurring summaries for Gmail and Google Calendar, periodic codebase audits, or daily briefings.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="h-9 px-4 rounded-xl bg-[#F5F5F4] hover:bg-white text-[#191918] text-[13px] font-medium cursor-pointer"
            >
              Create first automation
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {tasks.map((task) => {
              const isRunning = runningTaskId === task.id;
              return (
                <div
                  key={task.id}
                  className="rounded-2xl bg-[#222220] border border-white/[0.08] p-4 flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-[15px] font-medium text-[#F5F5F4]">
                          {task.name}
                        </h3>
                        <span
                          className={`text-[10.5px] px-2 py-0.5 rounded-full font-medium ${
                            task.enabled
                              ? 'bg-white/[0.10] text-[#F5F5F4]'
                              : 'bg-white/[0.05] text-[#A8A29E]'
                          }`}
                        >
                          {task.enabled ? 'Active' : 'Paused'}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-white/[0.05] text-[#C8C8C2] capitalize">
                          {task.frequency} · {task.timeOfDay}
                        </span>
                        {task.notifyOnComplete && (
                          <span className="text-[11px] text-[#8E8E87] inline-flex items-center gap-1">
                            <Bell className="w-3 h-3" />
                            Windows Toast
                          </span>
                        )}
                      </div>
                      <p className="text-[12.5px] text-[#AEAEA8] line-clamp-2">
                        {task.prompt}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => void handleRunNow(task)}
                        className="h-8 px-3 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {isRunning ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current" />
                        )}
                        <span>Run Now</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void window.kimaAPI?.scheduler
                            .toggleTask(task.id, !task.enabled)
                            .then(onRefresh)
                        }
                        title={task.enabled ? 'Pause automation' : 'Resume automation'}
                        aria-label={task.enabled ? 'Pause task' : 'Resume task'}
                        className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[#F5F5F4] flex items-center justify-center cursor-pointer"
                      >
                        {task.enabled ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void window.kimaAPI?.scheduler
                            .deleteTask(task.id)
                            .then(onRefresh)
                        }
                        aria-label={`Delete ${task.name}`}
                        className="w-8 h-8 rounded-lg text-[#8E8E87] hover:text-[#f87171] hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-[11.5px] text-[#8E8E87]">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      Next run: {new Date(task.nextRunAt).toLocaleString()}
                    </span>

                    <button
                      type="button"
                      onClick={() => void handleViewRuns(task)}
                      className="text-[#A8A29E] hover:text-[#F5F5F4] transition-colors cursor-pointer"
                    >
                      Run History
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Run History Drawer */}
        {selectedTaskRuns && (
          <div
            data-testid="run-history-drawer"
            className="rounded-2xl bg-[#222220] border border-white/[0.10] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[#F5F5F4]">
                Run History · {selectedTaskRuns.task.name}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedTaskRuns(null)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {selectedTaskRuns.runs.length === 0 ? (
              <p className="text-[12.5px] text-[#8E8E87]">No runs recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-[260px] overflow-y-auto">
                {selectedTaskRuns.runs.map((run) => (
                  <div
                    key={run.id}
                    className="rounded-xl bg-[#191918] border border-white/[0.07] p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#F5F5F4]">
                        {run.status === 'success' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#F5F5F4]" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-[#A8A29E]" />
                        )}
                        {run.summary}
                      </span>
                      <span className="text-[#787872]">
                        {new Date(run.finishedAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-[13px] text-[#DEDED9] min-w-0 overflow-x-hidden">
                      <MarkdownRenderer content={run.outputPreview} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create Automation Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="w-[480px] max-w-full rounded-2xl bg-[#222220] border border-white/[0.10] shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-[#F5F5F4]">
                New Scheduled Automation
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] text-[#C8C8C2] mb-1">
                Task Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Morning Inbox & Schedule Briefing"
                className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] text-[#F5F5F4] outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] text-[#C8C8C2] mb-1">
                  Trigger
                </label>
                <select
                  aria-label="Trigger schedule"
                  value={triggerPreset}
                  onChange={(e) => {
                    const next = e.target.value as typeof triggerPreset;
                    setTriggerPreset(next);
                    if (next === 'hourly') setFrequency('hourly');
                    else if (next === 'daily' || next === 'weekdays') setFrequency('daily');
                    else if (next === 'weekly') setFrequency('weekly');
                    else if (next === 'once') setFrequency('once');
                    else setFrequency('daily');
                  }}
                  className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] text-[#F5F5F4] outline-none cursor-pointer"
                >
                  <option value="hourly">Every hour</option>
                  <option value="daily">Every day</option>
                  <option value="weekdays">Every weekday (Mon-Fri)</option>
                  <option value="weekly">Every week</option>
                  <option value="once">Run once</option>
                  <option value="custom">Custom interval</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] text-[#C8C8C2] mb-1">
                  Time
                </label>
                <input
                  type="time"
                  value={timeOfDay}
                  onChange={(e) => setTimeOfDay(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] text-[#F5F5F4] outline-none"
                />
              </div>
            </div>

            {triggerPreset === 'custom' && (
              <div>
                <label className="block text-[12px] text-[#C8C8C2] mb-1">
                  Custom Cadence Note
                </label>
                <input
                  type="text"
                  value={customCadenceNote}
                  onChange={(e) => setCustomCadenceNote(e.target.value)}
                  placeholder="e.g., Every 4 hours on workdays"
                  className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] text-[#F5F5F4] outline-none"
                />
              </div>
            )}

            {frequency === 'weekly' && (
              <div>
                <label className="block text-[12px] text-[#C8C8C2] mb-1">
                  Day of Week
                </label>
                <select
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[13px] text-[#F5F5F4] outline-none cursor-pointer"
                >
                  {WEEKDAYS.map((d, i) => (
                    <option key={d} value={i}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[12px] text-[#C8C8C2] mb-1">
                Instructions
              </label>
              <textarea
                rows={3}
                required
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe in plain language what KIMA should check, summarize, or build when this trigger fires..."
                className="w-full rounded-lg bg-[#191918] border border-white/[0.10] p-2.5 text-[13px] text-[#F5F5F4] outline-none resize-none"
              />
            </div>

            <label className="flex items-center gap-2 text-[12.5px] text-[#D4D4CE] cursor-pointer">
              <input
                type="checkbox"
                checked={notifyOnComplete}
                onChange={(e) => setNotifyOnComplete(e.target.checked)}
                className="rounded accent-[#F5F5F4] cursor-pointer"
              />
              <span>Send native Windows notification on completion</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="h-9 px-3.5 rounded-lg text-[13px] text-[#9B9B96] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[13px] font-medium cursor-pointer"
              >
                Save Automation
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
