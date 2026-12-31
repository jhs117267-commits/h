import { Menu, Tray, nativeImage } from 'electron';

export class TrayManager {
  private tray: Tray | null = null;
  private pulseSummary = 'Pulse: Quiet';

  constructor(
    private iconPath: string | undefined,
    private handlers: {
      onShowMain: () => void;
      onToggleOverlay: () => void;
      onAbortControl: () => void;
      onRunPulseCheck?: () => void;
      onQuit: () => void;
    }
  ) {}

  init(): void {
    if (this.tray) return;
    const icon = this.iconPath
      ? nativeImage.createFromPath(this.iconPath)
      : nativeImage.createEmpty();

    this.tray = new Tray(icon);
    this.rebuildMenu();
    this.tray.on('click', () => this.handlers.onShowMain());
  }

  updatePulseSummary(alertCount: number): void {
    this.pulseSummary = alertCount > 0 ? `Pulse: ${alertCount} active` : 'Pulse: Quiet';
    this.rebuildMenu();
  }

  private rebuildMenu(): void {
    if (!this.tray) return;
    this.tray.setToolTip(`KIMA (${this.pulseSummary}) — Alt+Space for Floating Assistant`);

    const menu = Menu.buildFromTemplate([
      { label: 'Open KIMA', click: () => this.handlers.onShowMain() },
      {
        label: 'Floating Assistant (Alt+Space)',
        click: () => this.handlers.onToggleOverlay(),
      },
      {
        label: `Run Pulse Check Now (${this.pulseSummary})`,
        click: () => this.handlers.onRunPulseCheck?.(),
      },
      {
        label: 'Stop Active Control (Esc)',
        click: () => this.handlers.onAbortControl(),
      },
      { type: 'separator' },
      { label: 'Quit KIMA', click: () => this.handlers.onQuit() },
    ]);

    this.tray.setContextMenu(menu);
  }

  dispose(): void {
    this.tray?.destroy();
    this.tray = null;
  }
}
