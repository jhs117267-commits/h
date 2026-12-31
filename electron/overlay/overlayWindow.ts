import { BrowserWindow, screen } from 'electron';
import path from 'node:path';

export class OverlayWindowManager {
  private overlayWindow: BrowserWindow | null = null;

  constructor(
    private preloadPath: string,
    private isDev: boolean
  ) {}

  create(): BrowserWindow {
    if (this.overlayWindow && !this.overlayWindow.isDestroyed()) {
      return this.overlayWindow;
    }

    const display = screen.getPrimaryDisplay();
    const { x, y, width, height } = display.workArea;

    const win = new BrowserWindow({
      x,
      y,
      width,
      height,
      transparent: true,
      frame: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      hasShadow: false,
      focusable: true,
      show: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        disableBlinkFeatures: 'Auxclick',
      },
    });

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, targetUrl) => {
      const devOrigin = process.env.KIMA_DEV_SERVER_URL || 'http://127.0.0.1:5173';
      if (
        !(this.isDev && targetUrl.startsWith(devOrigin)) &&
        !targetUrl.startsWith('file://')
      ) {
        event.preventDefault();
      }
    });

    win.setAlwaysOnTop(true, 'screen-saver');
    win.setIgnoreMouseEvents(true, { forward: true });

    if (this.isDev) {
      const devOrigin = process.env.KIMA_DEV_SERVER_URL || 'http://127.0.0.1:5173';
      void win.loadURL(`${devOrigin}/#/overlay`);
    } else {
      void win.loadFile(path.join(__dirname, '../../dist/index.html'), {
        hash: 'overlay',
      });
    }

    win.on('closed', () => {
      this.overlayWindow = null;
    });

    this.overlayWindow = win;
    return win;
  }

  toggle(): boolean {
    const win = this.create();
    if (win.isVisible()) {
      win.hide();
      return false;
    }
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');
    return true;
  }

  show(): void {
    const win = this.create();
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');
  }

  hide(): void {
    if (this.overlayWindow && !this.overlayWindow.isDestroyed()) {
      this.overlayWindow.hide();
    }
  }

  setIgnoreMouseEvents(ignore: boolean, forward = true): void {
    if (!this.overlayWindow || this.overlayWindow.isDestroyed()) return;
    if (ignore) {
      this.overlayWindow.setIgnoreMouseEvents(true, { forward });
    } else {
      this.overlayWindow.setIgnoreMouseEvents(false);
    }
  }

  sendToOverlay(channel: string, payload: unknown): void {
    if (this.overlayWindow && !this.overlayWindow.isDestroyed()) {
      this.overlayWindow.webContents.send(channel, payload);
    }
  }

  getWindow(): BrowserWindow | null {
    return this.overlayWindow;
  }
}
