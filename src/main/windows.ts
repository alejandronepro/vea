/**
 * Window manager.
 *
 * Two windows: the control surface and the output (projector) window. 1.x also
 * kept a hidden offscreen window purely to screenshot slides for the preview
 * pane; 2.x renders preview with the same React component in-process, so that
 * window — and the 150 ms capture race it depended on — is gone.
 *
 * Main owns the last OutputState. The output window can be closed, reopened, or
 * moved between displays at any time and will be repainted with current state.
 */

import { app, BrowserWindow, dialog, screen, shell, type Display } from 'electron';
import path from 'path';
import { pathToFileURL } from 'url';
import { CH } from '../shared/ipc';
import type { DisplayInfo, OutputState, OutputWindowState } from '../shared/types';

/**
 * The Vite dev server, used only when `npm run dev` says so.
 *
 * Keying this off `app.isPackaged` (as 1.x did) means `npm start` on a built
 * bundle still tries to load from localhost:5173 — and silently picks up
 * whatever stale dev server happens to be listening there.
 */
const DEV_SERVER_URL = process.env.VEA_DEV_SERVER || 'http://localhost:5173';
const useDevServer = process.env.VEA_DEV === '1';

let controlWindow: BrowserWindow | null = null;
let outputWindow: BrowserWindow | null = null;
/** The Transmisión controls, popped out of the control window. */
let streamWindow: BrowserWindow | null = null;

/** The one window the control window may open itself; see StreamWindow.tsx. */
const STREAM_WINDOW_NAME = 'vea-stream';

/** Preferred output display; 'auto' means "first display that isn't primary". */
let preferredDisplay: number | 'auto' = 'auto';

/** Last state pushed by the control window, replayed to any new output window. */
let lastOutput: OutputState | null = null;

// ── URLs ────────────────────────────────────────────────────────────────────

function rendererURL(route: string): string {
  if (useDevServer) return `${DEV_SERVER_URL}/#${route}`;
  // pathToFileURL, not `file://${path}`: a Windows path has a drive letter and
  // backslashes, which do not make a URL.
  const file = pathToFileURL(path.join(__dirname, '..', 'renderer', 'index.html'));
  return `${file.href}#${route}`;
}

function preloadPath(): string {
  return path.join(__dirname, 'preload.js');
}

// ── Display helpers ─────────────────────────────────────────────────────────

export function describeDisplays(): DisplayInfo[] {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d) => ({
    id: d.id,
    label: d.label || `Pantalla ${d.id}`,
    width: d.size.width,
    height: d.size.height,
    scaleFactor: d.scaleFactor,
    isPrimary: d.id === primaryId,
  }));
}

/** The display the output window should use, or null when none is suitable. */
function targetDisplay(): Display | null {
  const all = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();
  if (preferredDisplay !== 'auto') {
    const match = all.find((d) => d.id === preferredDisplay);
    if (match) return match;
  }
  // Automatic means "the projector", which is never the laptop's own screen.
  // With a MacBook and two monitors, the first non-primary display was often
  // the built-in panel, so the slides covered the operator's laptop. Among
  // several externals, the one nearest 16:9 is the likeliest projector or TV.
  const candidates = all.filter((d) => d.id !== primary.id);
  const external = candidates.filter((d) => !d.internal);
  const pool = external.length > 0 ? external : candidates;
  const offWide = (d: Display) => Math.abs(d.size.width / d.size.height - 16 / 9);
  return [...pool].sort((a, b) => offWide(a) - offWide(b))[0] ?? null;
}

/** A centred 16:9 window on the primary display, for rehearsing without a projector. */
function floatingBounds() {
  const { width, height, x, y } = screen.getPrimaryDisplay().workArea;
  const w = Math.round(Math.min(width * 0.55, height * 0.75 * (16 / 9)));
  const h = Math.round((w * 9) / 16);
  return { x: x + Math.round((width - w) / 2), y: y + Math.round((height - h) / 2), width: w, height: h };
}

// ── Control window ──────────────────────────────────────────────────────────

export function createControlWindow(): BrowserWindow {
  if (controlWindow && !controlWindow.isDestroyed()) {
    controlWindow.focus();
    return controlWindow;
  }

  const { width, height } = screen.getPrimaryDisplay().workArea;

  controlWindow = new BrowserWindow({
    width: Math.min(width, 1560),
    height: Math.min(height, 960),
    minWidth: 1100,
    minHeight: 700,
    title: 'Vea',
    backgroundColor: '#14110F',
    show: false,
    // The title rail is the title bar on every platform. macOS keeps its
    // traffic lights inset in it; on Windows 'hidden' drops the caption and
    // menu but keeps the resize edges, shadow, Aero Snap and double-click to
    // maximize on the rail's drag region, and the rail draws its own logo and
    // minimize / maximize / close buttons.
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 14, y: 14 },
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      // The hymn clock and auto-advance run in this window. If Chromium
      // throttles its timers while the operator is in another app, slides stop
      // following the music mid-verse.
      backgroundThrottling: false,
    },
  });

  controlWindow.once('ready-to-show', () => controlWindow?.show());
  void controlWindow.loadURL(rendererURL('/'));

  // Closing Vea takes the projector with it, so a stray ⌘Q or a click on the
  // red dot mid-service asks first while something is on the screen.
  controlWindow.on('close', (event) => {
    if (!controlWindow || !lastOutput || lastOutput.slide.kind === 'blank') return;
    // Playwright drives the app over the debugging port; a modal there would
    // hang every check script and the Windows CI at its final close.
    if (app.commandLine.hasSwitch('remote-debugging-port')) return;
    const choice = dialog.showMessageBoxSync(controlWindow, {
      type: 'warning',
      buttons: ['Cancelar', 'Cerrar Vea'],
      defaultId: 0,
      cancelId: 0,
      message: '¿Cerrar Vea?',
      detail: 'La pantalla de proyección se apagará.',
    });
    if (choice === 0) event.preventDefault();
  });

  // The maximize button swaps to "restore" when the window fills the screen,
  // however it got there (button, double-click on the rail, Win+Up, snap).
  const sendMaximized = () =>
    controlWindow?.webContents.send(CH.windowMaximized, controlWindow.isMaximized());
  controlWindow.on('maximize', sendMaximized);
  controlWindow.on('unmaximize', sendMaximized);

  controlWindow.on('closed', () => {
    controlWindow = null;
    closeOutputWindow();
    if (streamWindow && !streamWindow.isDestroyed()) streamWindow.close();
  });

  hardenWindow(controlWindow, (url, frameName) =>
    url === 'about:blank' && frameName === STREAM_WINDOW_NAME
      ? {
          action: 'allow',
          overrideBrowserWindowOptions: {
            title: 'Vea — Transmisión',
            backgroundColor: '#14110F',
            minWidth: 720,
            minHeight: 480,
            autoHideMenuBar: true,
          },
        }
      : null,
  );
  // The popped-out controls are a blank page the control window renders
  // into. It gets the same guard against navigating away as every window.
  controlWindow.webContents.on('did-create-window', (child, details) => {
    if (details.frameName !== STREAM_WINDOW_NAME) return;
    streamWindow = child;
    child.setMenuBarVisibility(false);
    hardenWindow(child);
    child.on('closed', () => {
      if (streamWindow === child) streamWindow = null;
    });
  });
  return controlWindow;
}

/**
 * A clicker sends its keys to whichever window has focus, and after a click on
 * the projector that is the output window, which has no controls. The output
 * window reports its keys and they are handed to the control window, so the
 * next press still advances.
 */
export function forwardOutputKey(key: unknown): void {
  const control = getControlWindow();
  if (!control || !key || typeof key !== 'object') return;
  const k = key as Record<string, unknown>;
  if (typeof k.key !== 'string' || k.key.length > 24) return;
  control.webContents.send(CH.outputKey, {
    key: k.key,
    shift: k.shift === true,
    ctrl: k.ctrl === true,
    meta: k.meta === true,
    alt: k.alt === true,
    ...(isLinkTarget(k.link) ? { link: k.link } : {}),
  });
}

function isLinkTarget(value: unknown): boolean {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 && value < 10000;
  return value === 'next' || value === 'previous' || value === 'first' || value === 'last' || value === 'back';
}

export function getControlWindow(): BrowserWindow | null {
  return controlWindow && !controlWindow.isDestroyed() ? controlWindow : null;
}

// ── Output window ───────────────────────────────────────────────────────────

export function openOutputWindow(): OutputWindowState {
  if (outputWindow && !outputWindow.isDestroyed()) {
    placeOutputWindow();
    outputWindow.showInactive();
    return outputWindowState();
  }

  const display = targetDisplay();
  const bounds = display ? display.bounds : floatingBounds();

  outputWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    show: false,
    backgroundColor: '#000000',
    title: 'Vea — Salida',
    skipTaskbar: true,
    fullscreenable: true,
    // macOS: the window covers its display by size and level alone (see
    // placeOutputWindow). No shadow, which would spill onto the next screen.
    enableLargerThanScreen: true,
    hasShadow: false,
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });

  void outputWindow.loadURL(rendererURL('/output'));

  outputWindow.once('ready-to-show', () => {
    if (!outputWindow || outputWindow.isDestroyed()) return;
    placeOutputWindow();
    // showInactive keeps focus on the control window — the operator is typing there.
    outputWindow.showInactive();
    replayOutput();
  });

  // A reload (or a crash recovery) must not leave a black projector.
  outputWindow.webContents.on('did-finish-load', replayOutput);

  outputWindow.on('closed', () => {
    outputWindow = null;
    placedOn = null;
    broadcastOutputWindowState();
  });

  hardenWindow(outputWindow);
  broadcastOutputWindowState();
  return outputWindowState();
}

export function closeOutputWindow(): OutputWindowState {
  if (outputWindow && !outputWindow.isDestroyed()) outputWindow.close();
  outputWindow = null;
  return outputWindowState();
}

export function setOutputDisplay(displayId: number | 'auto'): OutputWindowState {
  preferredDisplay = displayId;
  placeOutputWindow();
  broadcastOutputWindowState();
  return outputWindowState();
}

/** The display the output window was last fitted to, so repeat calls are free. */
let placedOn: { id: number; bounds: Electron.Rectangle } | null = null;

function sameRect(a: Electron.Rectangle, b: Electron.Rectangle): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/**
 * Move the output window onto its target display, or float it when there is none.
 *
 * macOS fires display-metrics-changed for things as small as the menu bar
 * hiding, and more often with several monitors. Re-placing on every one of
 * them toggled fullscreen off and on mid-animation, so the projector flickered
 * and the window could land on the wrong screen. Placement now does nothing
 * unless the target display or its size actually changed.
 *
 * On macOS the window is never put in fullscreen of any kind. Native
 * fullscreen opens a new Space with an animation, which went wrong with two
 * external displays; simple fullscreen hides the menu bar and the Dock for the
 * whole app, so the operator lost the menu bar on their own screen whenever
 * Vea was in front. A borderless window the size of the display, at
 * screen-saver level, covers the projector's menu bar and nothing else.
 */
function placeOutputWindow(): void {
  if (!outputWindow || outputWindow.isDestroyed()) return;
  const win = outputWindow;
  const display = targetDisplay();
  const mac = process.platform === 'darwin';

  if (display) {
    if (placedOn && placedOn.id === display.id && sameRect(placedOn.bounds, display.bounds)) return;

    if (mac) {
      win.setBounds(display.bounds);
    } else {
      // Leaving fullscreen before re-bounding keeps the window from being
      // stranded on the old display.
      if (win.isFullScreen()) win.setFullScreen(false);
      win.setBounds(display.bounds);
      win.setFullScreen(true);
    }
    win.setAlwaysOnTop(true, 'screen-saver');
    // skipTransformProcessType: without it macOS turns Vea into a background
    // agent to honour visibleOnFullScreen, and its icon leaves the Dock.
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    placedOn = { id: display.id, bounds: { ...display.bounds } };
  } else {
    if (!placedOn && !win.isFullScreen()) return;
    if (win.isFullScreen()) win.setFullScreen(false);
    win.setAlwaysOnTop(false);
    win.setVisibleOnAllWorkspaces(false, { skipTransformProcessType: true });
    win.setBounds(floatingBounds());
    placedOn = null;
  }
}

export function outputWindowState(): OutputWindowState {
  const open = !!outputWindow && !outputWindow.isDestroyed();
  const display = open ? targetDisplay() : null;
  return { open, displayId: display?.id ?? null, fullscreen: open && !!display };
}

function broadcastOutputWindowState(): void {
  getControlWindow()?.webContents.send(CH.outputWindowState, outputWindowState());
}

// ── Output state routing ────────────────────────────────────────────────────

export function pushOutput(state: OutputState): void {
  lastOutput = state;
  if (outputWindow && !outputWindow.isDestroyed()) {
    outputWindow.webContents.send(CH.outputState, state);
  }
}

/** Re-send the last known state, e.g. after the output window reloads. */
export function replayOutput(): void {
  if (!lastOutput || !outputWindow || outputWindow.isDestroyed()) return;
  outputWindow.webContents.send(CH.outputState, lastOutput);
}

// ── Display change watching ─────────────────────────────────────────────────

export function watchDisplays(): void {
  const onChange = () => {
    const displays = describeDisplays();
    getControlWindow()?.webContents.send(CH.displaysChanged, displays);
    // A projector unplugged mid-service must not leave a window on a display
    // that no longer exists — fall back to floating on the primary.
    placeOutputWindow();
    broadcastOutputWindowState();
  };

  screen.on('display-added', onChange);
  screen.on('display-removed', onChange);
  screen.on('display-metrics-changed', onChange);
}

// ── Security ────────────────────────────────────────────────────────────────

/**
 * Nothing in Vea should ever navigate away from its own bundle or spawn a
 * window, except the one the control window names (the popped-out stream
 * controls). External links (a media URL the operator pasted) open in the real
 * browser instead.
 */
type OpenHandlerResult = ReturnType<Parameters<Electron.WebContents['setWindowOpenHandler']>[0]>;

function hardenWindow(win: BrowserWindow, allow?: (url: string, frameName: string) => OpenHandlerResult | null): void {
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    const allowed = allow?.(url, frameName);
    if (allowed) return allowed;
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    const current = win.webContents.getURL();
    const sameDocument = url.split('#')[0] === current.split('#')[0];
    if (sameDocument) return; // hash routing
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('[vea] renderer gone:', details.reason);
  });
}
