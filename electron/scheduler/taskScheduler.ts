import crypto from 'node:crypto';
import { Notification } from 'electron';
import type { GoogleAuthService } from '../auth/googleAuth';
import type { UsageTracker } from '../billing/usageTracker';
import { orchestrateChatStream } from '../engine/orchestrator';
import type { McpManager } from '../mcp/mcpManager';
import type {
  LocalSqliteStorage,
  ScheduleFrequency,
  StoredScheduledTask,
  StoredTaskRun,
} from '../storage';

export function computeNextRunAt(
  frequency: ScheduleFrequency,
  timeOfDay: string,
  dayOfWeek = 1,
  fromMs = Date.now()
): number {
  const [hhRaw, mmRaw] = timeOfDay.split(':');
  const hh = Math.min(23, Math.max(0, Number(hhRaw || 9)));
  const mm = Math.min(59, Math.max(0, Number(mmRaw || 0)));

  if (frequency === 'hourly') {
    const next = new Date(fromMs);
    next.setMinutes(mm, 0, 0);
    if (next.getTime() <= fromMs) {
      next.setHours(next.getHours() + 1);
    }
    return next.getTime();
  }

  if (frequency === 'daily' || frequency === 'once') {
    const next = new Date(fromMs);
    next.setHours(hh, mm, 0, 0);
    if (next.getTime() <= fromMs) {
      next.setDate(next.getDate() + 1);
    }
    return next.getTime();
  }

  // weekly
  const next = new Date(fromMs);
  next.setHours(hh, mm, 0, 0);
  const targetDay = Math.min(6, Math.max(0, dayOfWeek));
  const diff = (targetDay - next.getDay() + 7) % 7;
  next.setDate(next.getDate() + diff);
  if (next.getTime() <= fromMs) {
    next.setDate(next.getDate() + 7);
  }
  return next.getTime();
}

export class KimaTaskScheduler {
  private timer: NodeJS.Timeout | null = null;
  private runningIds = new Set<string>();

  constructor(
    private storage: LocalSqliteStorage,
    private authService: GoogleAuthService,
    private mcpManager: McpManager,
    private usageTracker: UsageTracker,
    private onTaskFinished?: (task: StoredScheduledTask, run: StoredTaskRun) => void,
    private onNotificationClick?: (task: StoredScheduledTask) => void
  ) {}

  start(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      void this.tick();
    }, 30_000);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  listTasks(): StoredScheduledTask[] {
    return this.storage.listScheduledTasks();
  }

  listRuns(taskId: string): StoredTaskRun[] {
    return this.storage.listTaskRuns(taskId, 20);
  }

  createTask(input: {
    name: string;
    prompt: string;
    frequency: ScheduleFrequency;
    timeOfDay: string;
    dayOfWeek?: number;
    notifyOnComplete: boolean;
  }): StoredScheduledTask {
    const now = Date.now();
    const task: StoredScheduledTask = {
      id: `task-${crypto.randomUUID().slice(0, 8)}`,
      name: input.name.trim(),
      prompt: input.prompt.trim(),
      frequency: input.frequency,
      timeOfDay: input.timeOfDay || '08:30',
      dayOfWeek: input.dayOfWeek,
      nextRunAt: computeNextRunAt(
        input.frequency,
        input.timeOfDay || '08:30',
        input.dayOfWeek ?? 1,
        now
      ),
      lastRunAt: null,
      enabled: true,
      notifyOnComplete: input.notifyOnComplete,
      createdAt: now,
      updatedAt: now,
    };
    return this.storage.saveScheduledTask(task);
  }

  toggleTask(taskId: string, enabled: boolean): StoredScheduledTask | null {
    const existing = this.storage.getScheduledTask(taskId);
    if (!existing) return null;
    const now = Date.now();
    return this.storage.saveScheduledTask({
      ...existing,
      enabled,
      nextRunAt: enabled
        ? computeNextRunAt(
            existing.frequency,
            existing.timeOfDay,
            existing.dayOfWeek,
            now
          )
        : existing.nextRunAt,
      updatedAt: now,
    });
  }

  deleteTask(taskId: string): void {
    this.storage.deleteScheduledTask(taskId);
  }

  private async tick(): Promise<void> {
    const now = Date.now();
    const due = this.storage
      .listScheduledTasks()
      .filter((t) => t.enabled && t.nextRunAt <= now && !this.runningIds.has(t.id));

    for (const task of due) {
      await this.executeTask(task);
    }
  }

  async runTaskNow(taskId: string): Promise<StoredTaskRun> {
    const task = this.storage.getScheduledTask(taskId);
    if (!task) {
      throw new Error('Scheduled task not found.');
    }
    return this.executeTask(task);
  }

  private async executeTask(task: StoredScheduledTask): Promise<StoredTaskRun> {
    if (this.runningIds.has(task.id)) {
      const latest = this.storage.listTaskRuns(task.id, 1)[0];
      if (latest) return latest;
    }

    this.runningIds.add(task.id);
    const startedAt = Date.now();
    const runId = `run-${crypto.randomUUID().slice(0, 8)}`;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 90_000);
      const settings = this.storage.getSettings();
      const activeUser = this.authService.getActiveUser();

      const res = await orchestrateChatStream({
        request: {
          requestId: runId,
          prompt: task.prompt,
          modelId: settings.selectedModelId || 'kima-pro',
          effortLevel: 'medium',
          conversationId: null,
          isTemporary: false,
          attachments: [],
          history: [],
        },
        storage: this.storage,
        mcpManager: this.mcpManager,
        usageTracker: this.usageTracker,
        userId: activeUser?.id || 'local-scheduler',
        signal: controller.signal,
        emit: () => {},
      }).finally(() => clearTimeout(timeout));

      const finishedAt = Date.now();
      const preview = res.reply.trim().slice(0, 1200) || 'Completed with empty output.';
      const isOk = !res.aborted && !/^unable to complete request:/i.test(preview);

      const run = this.storage.insertTaskRun({
        id: runId,
        taskId: task.id,
        status: isOk ? 'success' : 'error',
        summary: isOk
          ? `${task.name} completed (${Math.round((finishedAt - startedAt) / 100) / 10}s)`
          : `${task.name} reported an issue`,
        outputPreview: preview,
        startedAt,
        finishedAt,
      });

      const nextEnabled = task.frequency === 'once' ? false : task.enabled;
      const updatedTask = this.storage.saveScheduledTask({
        ...task,
        enabled: nextEnabled,
        lastRunAt: finishedAt,
        nextRunAt: computeNextRunAt(
          task.frequency,
          task.timeOfDay,
          task.dayOfWeek,
          finishedAt
        ),
        updatedAt: finishedAt,
      });

      if (task.notifyOnComplete && Notification.isSupported()) {
        const n = new Notification({
          title: `KIMA Automation · ${task.name}`,
          body: preview.replace(/[#`*]/g, '').slice(0, 160),
          silent: false,
        });
        n.on('click', () => {
          this.onNotificationClick?.(updatedTask);
        });
        n.show();
      }

      this.onTaskFinished?.(updatedTask, run);
      return run;
    } catch (err) {
      const finishedAt = Date.now();
      const msg = err instanceof Error ? err.message : 'Scheduled execution failed.';
      const run = this.storage.insertTaskRun({
        id: runId,
        taskId: task.id,
        status: 'error',
        summary: `${task.name} failed`,
        outputPreview: msg,
        startedAt,
        finishedAt,
      });
      this.onTaskFinished?.(task, run);
      return run;
    } finally {
      this.runningIds.delete(task.id);
    }
  }
}
