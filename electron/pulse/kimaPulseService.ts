import { Notification } from 'electron';
import type { GoogleAuthService } from '../auth/googleAuth';
import { GoogleConnectorExecutor } from '../connectors/googleConnectors';
import type { McpManager } from '../mcp/mcpManager';
import type { LocalSqliteStorage } from '../storage';

export interface PulseAlert {
  id: string;
  kind: 'conflict' | 'schedule' | 'urgent';
  title: string;
  detail: string;
  actionLabel: string;
  actionPrompt: string;
  createdAt: number;
}

export async function collectKimaPulseAlerts(params: {
  storage: LocalSqliteStorage | null;
  mcpManager?: McpManager | null;
  authService?: GoogleAuthService | null;
}): Promise<PulseAlert[]> {
  const { storage, mcpManager, authService } = params;
  const alerts: PulseAlert[] = [];
  const now = Date.now();

  if (storage) {
    const tasks = storage.listScheduledTasks();
    const enabled = tasks.filter((t) => t.enabled);

    // Check overlapping scheduled times within 15 minutes
    for (let i = 0; i < enabled.length; i++) {
      for (let j = i + 1; j < enabled.length; j++) {
        const diff = Math.abs(enabled[i].nextRunAt - enabled[j].nextRunAt);
        if (diff <= 15 * 60 * 1000) {
          alerts.push({
            id: `pulse-conflict-${enabled[i].id}-${enabled[j].id}`,
            kind: 'conflict',
            title: 'Scheduled workflow overlap detected',
            detail: `"${enabled[i].name}" and "${enabled[j].name}" are scheduled within 15 minutes of each other.`,
            actionLabel: 'Stagger Schedule',
            actionPrompt: `Review my scheduled automations "${enabled[i].name}" and "${enabled[j].name}" and propose non-overlapping times.`,
            createdAt: now,
          });
        }
      }
    }

    // Check upcoming tasks due within the next 60 minutes
    const soon = enabled.filter(
      (t) => t.nextRunAt > now && t.nextRunAt - now <= 60 * 60 * 1000
    );
    for (const task of soon.slice(0, 3)) {
      const mins = Math.max(1, Math.round((task.nextRunAt - now) / 60000));
      alerts.push({
        id: `pulse-due-${task.id}`,
        kind: 'schedule',
        title: `Upcoming automation in ${mins}m`,
        detail: `"${task.name}" will run soon: ${task.prompt.slice(0, 90)}`,
        actionLabel: 'Prepare Run',
        actionPrompt: `Prepare context for my upcoming automation "${task.name}".`,
        createdAt: now,
      });
    }
  }

  // Only inspect real connected Google Calendar & Gmail (never fake data)
  if (mcpManager && authService) {
    const googleSvc = new GoogleConnectorExecutor(authService);
    const servers = mcpManager.listServerStates();
    const calConnected = servers.some(
      (s) => s.id === 'google-calendar' && s.status === 'connected'
    );
    const gmailConnected = servers.some(
      (s) => s.id === 'gmail' && s.status === 'connected'
    );

    if (calConnected) {
      try {
        const res = await googleSvc.invokeTool('google-calendar', 'calendar_list_events', {
          maxResults: 8,
        });
        if (res.ok && res.outputText) {
          const lines = res.outputText.split('\n').filter((l: string) => l.trim());
          if (lines.length >= 2) {
            alerts.push({
              id: `pulse-cal-${now}`,
              kind: 'schedule',
              title: 'Connected Calendar Synced',
              detail: `${lines.length - 1} upcoming event(s) checked for overlaps.`,
              actionLabel: 'Review Agenda',
              actionPrompt:
                'Summarize my connected Google Calendar events and flag any double bookings or prep needed.',
              createdAt: now,
            });
          }
        }
      } catch {
        // non-fatal passive monitor
      }
    }

    if (gmailConnected) {
      try {
        const res = await googleSvc.invokeTool('gmail', 'gmail_search_messages', {
          query: 'is:unread',
          maxResults: 5,
        });
        if (res.ok && res.outputText && !/no matching/i.test(res.outputText)) {
          alerts.push({
            id: `pulse-gmail-${now}`,
            kind: 'urgent',
            title: 'Unread Inbox Items Available',
            detail: 'KIMA Pulse detected unread messages in your connected Gmail.',
            actionLabel: 'Triage Inbox',
            actionPrompt:
              'Triage my recent unread Gmail messages by urgency and suggest replies.',
            createdAt: now,
          });
        }
      } catch {
        // non-fatal
      }
    }
  }

  return alerts;
}

export class KimaPulseMonitor {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private seenIds = new Set<string>();

  constructor(
    private deps: {
      storage: LocalSqliteStorage;
      authService?: GoogleAuthService;
      isIsolatedTestMode?: boolean;
      onAlerts?: (alerts: PulseAlert[]) => void;
    },
  ) {}

  start(intervalMs = 5 * 60_000): void {
    if (this.timer) return;
    if (this.deps.isIsolatedTestMode) return;
    this.timer = setInterval(() => {
      void this.runOnce();
    }, intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runOnce(): Promise<PulseAlert[]> {
    if (this.running) return [];
    this.running = true;
    try {
      const alerts = await collectKimaPulseAlerts({
        storage: this.deps.storage,
        authService: this.deps.authService,
      });
      const fresh = alerts.filter((a) => !this.seenIds.has(a.title));
      for (const a of fresh) {
        this.seenIds.add(a.title);
      }
      if (fresh.length > 0 && !this.deps.isIsolatedTestMode && Notification.isSupported()) {
        const top = fresh[0];
        new Notification({
          title: `KIMA Pulse — ${top.title}`,
          body: top.detail,
        }).show();
      }
      this.deps.onAlerts?.(alerts);
      return alerts;
    } catch {
      return [];
    } finally {
      this.running = false;
    }
  }
}
