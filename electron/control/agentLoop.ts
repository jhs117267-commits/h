import { resolveGeminiModelId } from '../engine/apiStreamer';
import { resolveActiveProvider } from '../engine/envLoader';
import type {
  ControlStatusEvent,
  ScreenSnapshot,
  WindowsControlService,
} from './windowsControlService';

export interface ControlGoalRequest {
  goal: string;
  mode: 'guide' | 'execute';
  speakEnabled: boolean;
}

export interface ControlStepPlan {
  action: 'focus' | 'move' | 'click' | 'type' | 'hotkey' | 'scroll' | 'done';
  targetTitle?: string;
  x?: number;
  y?: number;
  button?: 'left' | 'right' | 'double';
  text?: string;
  keys?: string;
  delta?: number;
  narration: string;
}

interface VerificationCheck {
  verified: boolean;
  note: string;
}

export class ComputerControlAgent {
  private isAborted = false;
  private isRunning = false;
  private unsubscribeAbort: (() => void) | null = null;

  constructor(
    private control: WindowsControlService,
    private onStatus: (evt: ControlStatusEvent) => void
  ) {}

  abort(reason = 'manual'): void {
    this.isAborted = true;
    this.isRunning = false;
    void this.control.stopGuard().catch(() => {});
    void this.control.stopSpeak().catch(() => {});
    this.onStatus({
      active: false,
      mode: 'aborted',
      phase: 'aborted',
      message:
        reason === 'escape'
          ? 'Stopped immediately via Escape key.'
          : reason === 'manual_mouse'
            ? 'Stopped immediately because you moved the mouse.'
            : 'Control stopped by user.',
    });
  }

  private summarizeSnapshotChange(
    before: ScreenSnapshot,
    after: ScreenSnapshot,
    action: ControlStepPlan
  ): VerificationCheck {
    const windowChanged = before.activeWindow !== after.activeWindow;
    const beforeNames = new Set((before.controls || []).map((c) => `${c.type}:${c.name}`));
    let newControls = 0;
    for (const c of after.controls || []) {
      if (!beforeNames.has(`${c.type}:${c.name}`)) newControls++;
    }

    if (action.action === 'focus') {
      const target = (action.targetTitle || '').toLowerCase();
      const ok = Boolean(target && after.activeWindow.toLowerCase().includes(target));
      return {
        verified: ok || windowChanged,
        note: ok
          ? `Focused window "${after.activeWindow}"`
          : `Active window is "${after.activeWindow}" (target "${action.targetTitle || ''}" may still be loading)`,
      };
    }

    if (action.action === 'type' || action.action === 'hotkey' || action.action === 'scroll') {
      return {
        verified: true,
        note: windowChanged
          ? `Transitioned to "${after.activeWindow}"`
          : newControls > 0
            ? `Observed ${newControls} updated UI element(s)`
            : 'Input delivered to active window',
      };
    }

    if (windowChanged || newControls > 0) {
      return {
        verified: true,
        note: windowChanged
          ? `Switched focus to "${after.activeWindow}"`
          : `UI updated (${newControls} new control(s) visible)`,
      };
    }

    return {
      verified: false,
      note: 'No foreground window or UIA control tree change observed after click.',
    };
  }

  async runGoal(params: {
    request: ControlGoalRequest;
    modelId: string;
  }): Promise<{ reply: string; aborted: boolean }> {
    const { request, modelId } = params;
    if (this.isRunning) {
      return { reply: 'Another control task is already active.', aborted: false };
    }

    const provider = resolveActiveProvider(modelId);
    if (provider.provider === 'gemini' && !provider.apiKey.trim()) {
      return {
        reply: 'Provider credentials in .env are required for Second Brain planning.',
        aborted: false,
      };
    }

    this.isRunning = true;
    this.isAborted = false;
    this.unsubscribeAbort?.();
    this.unsubscribeAbort = this.control.onAbort((reason) => {
      this.abort(reason);
    });

    const maxSteps = 8;

    try {
      await this.control.startGuard();

      if (request.mode === 'guide') {
        this.onStatus({
          active: true,
          mode: 'guiding',
          phase: 'observe',
          message: 'Observe: Reading active screen & UI Automation tree...',
        });
        const snap = await this.control.takeSnapshot(true);
        if (this.isAborted) return { reply: 'Guidance cancelled.', aborted: true };

        this.onStatus({
          active: true,
          mode: 'guiding',
          phase: 'think',
          message: 'Think: Analyzing visible controls for step-by-step guidance...',
        });

        const reply = await this.askGuidance({
          goal: request.goal,
          snapshot: snap,
          apiKey: provider.apiKey,
          modelId,
        });

        if (this.isAborted) return { reply: 'Guidance cancelled.', aborted: true };

        if (request.speakEnabled) {
          void this.control.speak(reply.slice(0, 320));
        }

        this.onStatus({
          active: false,
          mode: 'idle',
          phase: 'idle',
          message: 'Guidance ready.',
        });
        return { reply, aborted: false };
      }

      // OTAVR Autonomous Control Loop: Observe -> Think -> Act -> Verify -> Recover
      const logSteps: string[] = [];
      let lastVerifyNote = 'Initial observation.';
      let lastFocusedTarget = '';

      for (let step = 1; step <= maxSteps; step++) {
        if (this.isAborted) {
          return {
            reply:
              logSteps.length > 0
                ? `Stopped after ${logSteps.length} step(s):\n${logSteps.join('\n')}`
                : 'Control stopped.',
            aborted: true,
          };
        }

        // 1. OBSERVE
        this.onStatus({
          active: true,
          mode: 'executing',
          phase: 'observe',
          step,
          maxSteps,
          message: `Observe (${step}/${maxSteps}): Capturing UIA tree & screen...`,
        });

        const beforeSnap = await this.control.takeSnapshot(true);
        if (this.isAborted) break;

        // 2. THINK
        this.onStatus({
          active: true,
          mode: 'executing',
          phase: 'think',
          step,
          maxSteps,
          message: `Think (${step}/${maxSteps}): Planning next safe Windows action...`,
        });

        const nextAction = await this.decideNextAction({
          goal: request.goal,
          history: logSteps,
          lastVerifyNote,
          snapshot: beforeSnap,
          apiKey: provider.apiKey,
          modelId,
        });

        if (!nextAction || this.isAborted) break;

        if (nextAction.action === 'done') {
          logSteps.push(`• ${nextAction.narration}`);
          if (request.speakEnabled && nextAction.narration) {
            void this.control.speak(nextAction.narration);
          }
          this.onStatus({
            active: false,
            mode: 'idle',
            phase: 'idle',
            message: nextAction.narration,
          });
          return { reply: nextAction.narration, aborted: false };
        }

        // 3. ACT
        this.onStatus({
          active: true,
          mode: 'executing',
          phase: 'act',
          step,
          maxSteps,
          message: `Act (${step}/${maxSteps}): ${nextAction.narration}`,
        });

        if (request.speakEnabled && nextAction.narration) {
          void this.control.speak(nextAction.narration);
        }

        if (nextAction.action === 'focus' && nextAction.targetTitle) {
          lastFocusedTarget = nextAction.targetTitle;
        }
        await this.performAction(nextAction);
        if (this.isAborted) break;

        await new Promise((r) => setTimeout(r, 320));
        if (this.isAborted) break;

        // 4. VERIFY
        this.onStatus({
          active: true,
          mode: 'executing',
          phase: 'verify',
          step,
          maxSteps,
          message: `Verify (${step}/${maxSteps}): Confirming UI state transition...`,
        });

        const afterSnap = await this.control.takeSnapshot(false);
        const verification = this.summarizeSnapshotChange(beforeSnap, afterSnap, nextAction);
        lastVerifyNote = verification.note;

        // 5. RECOVER (if click/focus produced zero detectable delta)
        if (!verification.verified && nextAction.action === 'click') {
          this.onStatus({
            active: true,
            mode: 'executing',
            phase: 'recover',
            step,
            maxSteps,
            message: `Recover (${step}/${maxSteps}): Refocusing target window & retrying context...`,
          });

          const refocusName = lastFocusedTarget || beforeSnap.activeWindow;
          if (refocusName && !refocusName.toLowerCase().includes('kima')) {
            await this.control.focusWindow(refocusName);
            await new Promise((r) => setTimeout(r, 160));
          }
          lastVerifyNote = `${verification.note} Attempted foreground focus recovery; consider alternative control or hotkey.`;
        }

        logSteps.push(`• ${nextAction.narration} (${lastVerifyNote})`);
      }

      this.onStatus({
        active: false,
        mode: this.isAborted ? 'aborted' : 'idle',
        phase: this.isAborted ? 'aborted' : 'idle',
        message: this.isAborted ? 'Control aborted.' : 'Task completed.',
      });

      return {
        reply: logSteps.length > 0 ? logSteps.join('\n') : 'Completed.',
        aborted: this.isAborted,
      };
    } finally {
      this.isRunning = false;
      this.unsubscribeAbort?.();
      this.unsubscribeAbort = null;
      await this.control.stopGuard().catch(() => {});
    }
  }

  private async performAction(step: ControlStepPlan): Promise<void> {
    if (this.isAborted) return;
    switch (step.action) {
      case 'focus':
        if (step.targetTitle) {
          await this.control.focusWindow(step.targetTitle);
        }
        break;
      case 'move':
        if (typeof step.x === 'number' && typeof step.y === 'number') {
          await this.control.moveMouse(step.x, step.y);
        }
        break;
      case 'click':
        if (typeof step.x === 'number' && typeof step.y === 'number') {
          await this.control.clickMouse(step.x, step.y, step.button ?? 'left');
        }
        break;
      case 'scroll':
        await this.control.scrollMouse(step.delta ?? -240);
        break;
      case 'type':
        if (step.text) {
          await this.control.typeText(step.text);
        }
        break;
      case 'hotkey':
        if (step.keys) {
          await this.control.sendHotkey(step.keys);
        }
        break;
    }
  }

  private async askGuidance(params: {
    goal: string;
    snapshot: ScreenSnapshot;
    apiKey: string;
    modelId: string;
  }): Promise<string> {
    const { goal, snapshot, apiKey, modelId } = params;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${resolveGeminiModelId(
      modelId
    )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

    const controlsList = (snapshot.controls || [])
      .slice(0, 24)
      .map((c) => `${c.name} (${c.type} @ ${c.x},${c.y})`)
      .join(', ');

    const parts: Array<Record<string, unknown>> = [];
    if (snapshot.imageBase64) {
      parts.push({
        inlineData: { mimeType: 'image/png', data: snapshot.imageBase64 },
      });
    }
    parts.push({
      text: `Active window: "${snapshot.activeWindow}". Visible controls: [${controlsList}]. Open windows: [${(snapshot.windows || []).slice(0, 8).join(', ')}]. User asks: "${goal}". Give concise, clear step-by-step guidance in the user's language.`,
    });

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: 'You are KIMA, a calm Windows desktop co-pilot looking at the user screen. Give crisp, practical instructions.',
            },
          ],
        },
        contents: [{ role: 'user', parts }],
      }),
    });

    if (!res.ok) return 'Unable to analyze screen right now.';
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return (
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim() || 'Ready.'
    );
  }

  private async decideNextAction(params: {
    goal: string;
    history: string[];
    lastVerifyNote: string;
    snapshot: ScreenSnapshot;
    apiKey: string;
    modelId: string;
  }): Promise<ControlStepPlan | null> {
    const { goal, history, lastVerifyNote, snapshot, apiKey, modelId } = params;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${resolveGeminiModelId(
      modelId
    )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

    const controlsList = (snapshot.controls || [])
      .slice(0, 28)
      .map(
        (c) =>
          `{"name":"${c.name}","type":"${c.type}","x":${c.x},"y":${c.y},"enabled":${
            c.enabled !== false
          }}`
      )
      .join(', ');

    const parts: Array<Record<string, unknown>> = [];
    if (snapshot.imageBase64) {
      parts.push({
        inlineData: { mimeType: 'image/png', data: snapshot.imageBase64 },
      });
    }
    parts.push({
      text: `Goal: "${goal}"\nActive Window: "${snapshot.activeWindow}" (${snapshot.screen?.width}x${snapshot.screen?.height})\nOpen Windows: [${(snapshot.windows || []).slice(0, 10).join(', ')}]\nUI Controls: [${controlsList}]\nLast verification note: ${lastVerifyNote}\nCompleted steps:\n${history.join('\n') || 'None'}\n\nReturn ONLY raw JSON for the next safe OTAVR action: {"action":"focus|move|click|type|hotkey|scroll|done","targetTitle":"","x":0,"y":0,"button":"left","text":"","keys":"","delta":0,"narration":"brief explanation"}. Prefer "focus" with "targetTitle" if the target window is behind, or "hotkey" like "win+r" to launch an app cleanly.`,
    });

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: 'You are KIMA Computer Control executing an Observe-Think-Act-Verify-Recover loop on Windows. Output ONLY valid JSON matching the requested schema. Never perform destructive actions.',
            },
          ],
        },
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 512 },
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw =
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim() ?? '';

    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    try {
      return JSON.parse(jsonMatch[0]) as ControlStepPlan;
    } catch {
      return null;
    }
  }
}
