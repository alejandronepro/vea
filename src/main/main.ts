/**
 * Vea — Electron entry point.
 *
 * Lifecycle only: everything else lives in windows / ipc / store / protocols.
 */

import { app, BrowserWindow } from 'electron';
import { registerIpc } from './ipc';
import { registerHandlers, registerSchemes } from './protocols';
import { appendErrorLog, load } from './store';
import { createControlWindow, getControlWindow, openOutputWindow, watchDisplays, setOutputDisplay } from './windows';
import type { Settings } from '../shared/types';
import { DEFAULT_SETTINGS } from '../shared/schema';
import { dataDir, ensureDir } from './paths';

// Schemes must be declared before the app is ready.
registerSchemes();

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
  if (settings.openOutputOnLaunch !== false) openOutputWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createControlWindow();
    else getControlWindow()?.focus();
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

process.on('uncaughtException', (err) => {
  console.error('[vea] uncaught exception:', err);
  appendErrorLog(`main uncaught: ${err.message}`, err.stack);
});

process.on('unhandledRejection', (reason) => {
  console.error('[vea] unhandled rejection:', reason);
  appendErrorLog(`main unhandled rejection: ${String(reason)}`);
});
