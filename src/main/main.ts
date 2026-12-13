/**
 * Vea — Electron entry point.
 *
 * Lifecycle only: everything else lives in windows / ipc / store / protocols.
 */

import { app, BrowserWindow } from 'electron';
import fs from 'fs';
import path from 'path';
import { registerIpc } from './ipc';
import { registerHandlers, registerSchemes } from './protocols';
import { appendErrorLog, load } from './store';
import { createControlWindow, getControlWindow, openOutputWindow, watchDisplays, setOutputDisplay } from './windows';
import type { Settings } from '../shared/types';
import { DEFAULT_SETTINGS } from '../shared/schema';
import { dataDir, ensureDir } from './paths';
import { startUpdater, updateReady } from './updater';
import { startHymnSync } from './hymnSync';
import { stopDownloads } from './downloader';
import { startRemote, stopRemote } from './remote';
import { loadSyncConfig } from './programSync';
import { startInbox } from './inbox';
import { startDriveWatch } from './drives';
import { startStream, stopStream } from './stream';
import { obsConnect, obsDisconnect } from './obs';
import { obsLaunch } from './obsSetup';
import { obsWhere } from '../shared/types';
import { scheduleAutoBackup } from './backup';

// Schemes must be declared before the app is ready.
registerSchemes();

// A presenter's screen comes in over WebRTC on the church network, with no
// STUN server. Chromium normally hides this computer's address behind a
// random .local name, which a laptop on Wi-Fi may not be able to look up;
// offering the real address lets the presenter's browser reach Vea directly.
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns');

// A PC whose graphics driver keeps crashing Chromium's GPU process would
// otherwise close Vea a few seconds after every launch ("GPU process isn't
// usable"). After repeated GPU crashes we leave a marker and restart in
// software rendering, which sticks; VEA_DISABLE_GPU=1 forces it. On the
// Windows VMs we test on, the crash is the GPU sandbox itself, so the fallback
// drops that too: the safe mode has to be one that starts.
const softwareMarker = path.join(app.getPath('userData'), 'software-rendering');
if (process.env.VEA_DISABLE_GPU === '1' || fs.existsSync(softwareMarker)) {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu-sandbox');
}
let gpuCrashes = 0;
app.on('child-process-gone', (_event, details) => {
  if (details.type !== 'GPU' || details.reason === 'clean-exit') return;
  gpuCrashes += 1;
  appendErrorLog(`gpu process gone (${details.reason}), ${gpuCrashes} this run`);
  if (gpuCrashes >= 3 && !fs.existsSync(softwareMarker)) {
    try {
      fs.mkdirSync(path.dirname(softwareMarker), { recursive: true });
      fs.writeFileSync(softwareMarker, 'GPU process crashed repeatedly; delete this file to retry the GPU.\n');
    } catch {
      // Best effort: without the marker the restart below would loop.
      return;
    }
    app.relaunch();
    app.exit(0);
  }
});

// A second copy of Vea fighting over the same projector and the same JSON files
// is never what the operator wants — focus the running one instead.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = getControlWindow();
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  void app.whenReady().then(start);
}

function start(): void {
  ensureDir(dataDir());
  loadSyncConfig();
  registerHandlers();
  registerIpc();
  watchDisplays();

  createControlWindow();

  // Restoring the operator's display choice before the first slide means the
  // projector is already correct when they hit Go Live.
  let settings = DEFAULT_SETTINGS;
  try {
    settings = load('settings') as Settings;
  } catch (err) {
    appendErrorLog('failed to read settings at startup', String(err));
  }

  if (settings.outputDisplay !== undefined) setOutputDisplay(settings.outputDisplay);
  if (settings.openOutputOnLaunch === true) openOutputWindow();

  startUpdater();
  startHymnSync();
  startInbox();
  startDriveWatch();
  scheduleAutoBackup();
  if (settings.phoneRemote === true) void startRemote();
  if (settings.stream?.enabled === true) void startStream({ lan: settings.stream.lan, key: settings.stream.key });
  if (settings.obs?.enabled === true && settings.obs.host) obsConnect(settings.obs);
  if (settings.obs?.launchWithVea === true && obsWhere(settings.obs) === 'here') void obsLaunch();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createControlWindow();
    else getControlWindow()?.focus();
  });
}

// A download left running would keep yt-dlp (and, through it, Vea.exe as its
// JavaScript runtime) alive after the window closes, and hold the files an
// update needs to replace.
app.on('will-quit', () => {
  stopDownloads();
  stopRemote();
  stopStream();
  obsDisconnect();
});

app.on('window-all-closed', () => {
  // On a Mac, closing the window normally leaves Vea in the Dock. With an
  // update waiting, closing it means "done for today": quit so it installs.
  if (process.platform !== 'darwin' || updateReady()) app.quit();
});

process.on('uncaughtException', (err) => {
  console.error('[vea] uncaught exception:', err);
  appendErrorLog(`main uncaught: ${err.message}`, err.stack);
});

process.on('unhandledRejection', (reason) => {
  console.error('[vea] unhandled rejection:', reason);
  appendErrorLog(`main unhandled rejection: ${String(reason)}`);
});
