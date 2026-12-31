import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

export interface UiControlNode {
  name: string;
  type: string;
  automationId?: string;
  enabled?: boolean;
  x: number;
  y: number;
  w?: number;
  h?: number;
}

export interface AppshotCaptureResult {
  ok: boolean;
  windowTitle: string;
  width: number;
  height: number;
  uiTexts: string[];
  controls: Array<{ name: string; type: string; x: number; y: number }>;
  imageBase64?: string;
  error?: string;
}

export interface ScreenSnapshot {
  ok: boolean;
  activeWindow: string;
  activeBounds?: { left: number; top: number; right: number; bottom: number };
  cursor?: { x: number; y: number };
  screen: { width: number; height: number };
  windows: string[];
  controls: UiControlNode[];
  imageBase64?: string;
  error?: string;
}

export type ControlLoopPhase =
  | 'idle'
  | 'observe'
  | 'think'
  | 'act'
  | 'verify'
  | 'recover'
  | 'aborted';

export interface ControlStatusEvent {
  active: boolean;
  mode: 'idle' | 'guiding' | 'executing' | 'aborted';
  phase?: ControlLoopPhase;
  step?: number;
  maxSteps?: number;
  message: string;
}

interface PendingCommand {
  resolve: (data: Record<string, unknown>) => void;
  reject: (err: Error) => void;
}

export class WindowsControlService {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private rl: readline.Interface | null = null;
  private queue: PendingCommand[] = [];
  private abortListeners = new Set<(reason: string) => void>();
  private exePath: string;

  constructor() {
    this.exePath = this.resolveHelperPath();
  }

  private resolveHelperPath(): string {
    const candidates = [
      path.join(__dirname, '../../electron/native/kima-control.exe'),
      path.join(__dirname, '../native/kima-control.exe'),
      path.join(process.resourcesPath || '', 'native', 'kima-control.exe'),
      path.join(process.resourcesPath || '', 'kima-control.exe'),
    ];
    const found = candidates.find((p) => p && fs.existsSync(p));
    return found ?? candidates[0];
  }

  private ensureDaemon(): ChildProcessWithoutNullStreams {
    if (this.proc && !this.proc.killed) {
      return this.proc;
    }

    if (!fs.existsSync(this.exePath)) {
      throw new Error(`Native helper missing at ${this.exePath}`);
    }

    const child = spawn(this.exePath, ['daemon'], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const rl = readline.createInterface({ input: child.stdout });
    this.rl = rl;
    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        if (parsed.event === 'ABORT') {
          const reason = String(parsed.reason ?? 'user');
          for (const listener of this.abortListeners) {
            listener(reason);
          }
          return;
        }
        const next = this.queue.shift();
        next?.resolve(parsed);
      } catch {
        const next = this.queue.shift();
        next?.resolve({ ok: false, error: 'Malformed native response' });
      }
    });

    child.on('exit', () => {
      this.rl?.close();
      this.rl = null;
      this.proc = null;
      while (this.queue.length > 0) {
        this.queue.shift()?.reject(new Error('Native daemon exited'));
      }
    });

    this.proc = child;
    return child;
  }

  private sendCommand(commandLine: string): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      try {
        const child = this.ensureDaemon();
        this.queue.push({ resolve, reject });
        child.stdin.write(`${commandLine}\n`);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Control command failed'));
      }
    });
  }

  onAbort(listener: (reason: string) => void): () => void {
    this.abortListeners.add(listener);
    return () => this.abortListeners.delete(listener);
  }

  async startGuard(): Promise<void> {
    await this.sendCommand('guard_start');
  }

  async stopGuard(): Promise<void> {
    await this.sendCommand('guard_stop');
  }

  async focusWindow(titleSubstring: string): Promise<{ ok: boolean; focusedWindow?: string }> {
    const clean = titleSubstring.trim();
    if (!clean) return { ok: false };
    const b64 = Buffer.from(clean, 'utf-8').toString('base64');
    const res = await this.sendCommand(`focus ${b64}`);
    return {
      ok: Boolean(res.ok),
      focusedWindow:
        typeof res.focusedWindow === 'string' ? res.focusedWindow : undefined,
    };
  }

  async takeSnapshot(includeImage = true): Promise<ScreenSnapshot> {
    const res = await this.sendCommand(includeImage ? 'snapshot image' : 'snapshot');
    return res as unknown as ScreenSnapshot;
  }

  async captureAppshot(): Promise<AppshotCaptureResult> {
    const res = await this.sendCommand('appshot');
    return res as unknown as AppshotCaptureResult;
  }

  async moveMouse(x: number, y: number, durationMs = 220): Promise<void> {
    await this.sendCommand(
      `move ${Math.round(x)} ${Math.round(y)} ${Math.round(durationMs)}`
    );
  }

  async clickMouse(
    x: number,
    y: number,
    button: 'left' | 'right' | 'double' = 'left'
  ): Promise<void> {
    await this.sendCommand(`click ${Math.round(x)} ${Math.round(y)} ${button}`);
  }

  async scrollMouse(delta: number): Promise<void> {
    await this.sendCommand(`scroll ${Math.round(delta)}`);
  }

  async typeText(text: string): Promise<void> {
    const b64 = Buffer.from(text, 'utf-8').toString('base64');
    await this.sendCommand(`type ${b64}`);
  }

  async sendHotkey(combo: string): Promise<void> {
    await this.sendCommand(`hotkey "${combo.replace(/"/g, '')}"`);
  }

  async speak(text: string): Promise<void> {
    const clean = text.trim();
    if (!clean) return;
    const b64 = Buffer.from(clean, 'utf-8').toString('base64');
    await this.sendCommand(`speak ${b64}`);
  }

  async stopSpeak(): Promise<void> {
    await this.sendCommand('stop_speak');
  }

  dispose(): void {
    this.abortListeners.clear();
    this.rl?.close();
    this.rl = null;
    if (this.proc && !this.proc.killed) {
      this.proc.kill();
      this.proc = null;
    }
  }
}
