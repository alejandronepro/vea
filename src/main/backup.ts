/**
 * Backups.
 *
 * Everything an operator built in Vea (programs, folders, saved messages and
 * ticker notices, hymn timings, settings) is a handful of JSON files on one
 * church computer. A backup is all of them in one file, so a computer that
 * dies, or a new one, is a minute's work instead of a month's.
 *
 * Vea writes one by itself on each day it is opened, into Documents › Vea ›
 * Copias de seguridad: outside Vea's own folder so an uninstall cannot take
 * them, and where a cloud drive that syncs Documents picks them up. The
 * operator can also save one anywhere (a USB stick) and restore any of them.
 *
 * A backup holds the same `{ version, data }` envelopes the store writes, so a
 * backup from an older Vea runs through the same migrations on the way in.
 */

import { app, BrowserWindow, dialog, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import type { BackupInfo, BackupResult } from '../shared/ipc';
import { SCHEMA_VERSION, type StoreKey } from '../shared/schema';
import { ensureDir } from './paths';
import { appendErrorLog, freezeStore, load, readEnvelope, save } from './store';
import { getControlWindow } from './windows';

const FORMAT = 'vea-backup';

/**
 * What a backup carries. Not `session`: that is where this computer was in a
 * service, not something built. Not the paired phones, the sync folder or the
 * signing of the remote's certificate either: those belong to this computer.
 */
const KEYS: StoreKey[] = [
  'services',
  'service-folders',
  'message-presets',
  'ticker-presets',
  'slide-sets',
  'assets',
  'hymn-timing',
  'recents',
  'settings',
  'ui',
];

/** How many automatic copies to keep. A little over a week of daily ones. */
const KEEP = 10;
const AUTO_PREFIX = 'Vea copia ';
const EXT = '.json';

interface BackupFile {
  format: typeof FORMAT;
  app: string;
  createdAt: string;
  stores: Partial<Record<StoreKey, { version: number; data: unknown }>>;
}

export function backupDir(): string {
  return path.join(app.getPath('documents'), 'Vea', 'Copias de seguridad');
}

function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function snapshot(): BackupFile {
  const stores: BackupFile['stores'] = {};
  for (const key of KEYS) stores[key] = { version: SCHEMA_VERSION, data: load(key) };
  return { format: FORMAT, app: app.getVersion(), createdAt: new Date().toISOString(), stores };
}

function writeFile(file: string): void {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(snapshot(), null, 1), 'utf-8');
  fs.renameSync(tmp, file);
}

function autoCopies(): { file: string; mtime: number }[] {
  try {
    return fs
      .readdirSync(backupDir())
      .filter((name) => name.startsWith(AUTO_PREFIX) && name.endsWith(EXT))
      .map((name) => {
        const file = path.join(backupDir(), name);
        return { file, mtime: fs.statSync(file).mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);
  } catch {
    return [];
  }
}

/** Today's copy, once a day, keeping the last few. Never throws. */
export function autoBackup(): void {
  try {
    writeFile(path.join(backupDir(), `${AUTO_PREFIX}${today()}${EXT}`));
    for (const old of autoCopies().slice(KEEP)) fs.rmSync(old.file, { force: true });
  } catch (err) {
    appendErrorLog(`automatic backup failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * The daily copy is written a little after launch, when nothing else is
 * starting, and again each day a Vea left open all week crosses midnight.
 */
export function scheduleAutoBackup(): void {
  let last = '';
  const tick = () => {
    if (last === today()) return;
    last = today();
    autoBackup();
  };
  setTimeout(tick, 20_000);
  setInterval(tick, 60 * 60_000).unref();
}

export function backupInfo(): BackupInfo {
  const latest = autoCopies()[0];
  return { folder: backupDir(), lastAuto: latest ? latest.mtime : null };
}

export async function saveBackupAs(): Promise<BackupResult> {
  const parent = getControlWindow() ?? BrowserWindow.getFocusedWindow();
  const options: Electron.SaveDialogOptions = {
    title: 'Guardar una copia de seguridad',
    defaultPath: path.join(app.getPath('documents'), `Copia de Vea ${today()}${EXT}`),
    filters: [{ name: 'Copia de Vea', extensions: ['json'] }],
  };
  const picked = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
  if (picked.canceled || !picked.filePath) return { ok: false };
  try {
    writeFile(picked.filePath);
    return { ok: true, file: picked.filePath };
  } catch (err) {
    return { ok: false, error: `No se pudo guardar la copia: ${err instanceof Error ? err.message : String(err)}` };
  }
}

function parse(file: string): BackupFile | string {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return 'Ese archivo no es una copia de Vea.';
  }
  const b = raw as Partial<BackupFile> | null;
  if (!b || b.format !== FORMAT || !b.stores || typeof b.stores !== 'object') {
    return 'Ese archivo no es una copia de Vea.';
  }
  const versions = Object.values(b.stores).map((env) => (env && typeof env === 'object' ? (env as { version?: unknown }).version : 0));
  if (versions.some((v) => typeof v === 'number' && v > SCHEMA_VERSION)) {
    return 'Esa copia es de una versión más nueva de Vea. Actualice Vea y vuelva a intentarlo.';
  }
  return b as BackupFile;
}

/**
 * Pick a backup, confirm, and put it back. The current data is saved first,
 * as a copy of its own, so a restore of the wrong file can itself be undone.
 * Vea restarts afterwards, so every window and service starts from the
 * restored data.
 */
export async function restoreBackup(): Promise<BackupResult> {
  const parent = getControlWindow() ?? BrowserWindow.getFocusedWindow();
  const openOptions: Electron.OpenDialogOptions = {
    title: 'Restaurar una copia de seguridad',
    defaultPath: fs.existsSync(backupDir()) ? backupDir() : app.getPath('documents'),
    properties: ['openFile'],
    filters: [{ name: 'Copia de Vea', extensions: ['json'] }],
  };
  const picked = parent ? await dialog.showOpenDialog(parent, openOptions) : await dialog.showOpenDialog(openOptions);
  const file = picked.filePaths[0];
  if (picked.canceled || !file) return { ok: false };

  const backup = parse(file);
  if (typeof backup === 'string') return { ok: false, error: backup };

  const services = (backup.stores.services?.data as unknown[] | undefined)?.length ?? 0;
  const when = new Date(backup.createdAt).toLocaleString('es', { dateStyle: 'long', timeStyle: 'short' });
  const confirmOptions: Electron.MessageBoxOptions = {
    type: 'question',
    buttons: ['Restaurar y reiniciar', 'Cancelar'],
    defaultId: 0,
    cancelId: 1,
    title: 'Restaurar copia',
    message: `¿Restaurar la copia del ${when}?`,
    detail: `Tiene ${services} ${services === 1 ? 'programa' : 'programas'}. Reemplaza los programas, avisos y ajustes de esta computadora, y Vea se reinicia. Lo que hay ahora se guarda antes como otra copia.`,
  };
  const answer = parent ? await dialog.showMessageBox(parent, confirmOptions) : await dialog.showMessageBox(confirmOptions);
  if (answer.response !== 0) return { ok: false };

  try {
    writeFile(path.join(backupDir(), `Vea antes de restaurar ${today()} ${Date.now()}${EXT}`));
  } catch (err) {
    return { ok: false, error: `No se pudo guardar lo que hay ahora, así que no se restauró nada: ${err instanceof Error ? err.message : String(err)}` };
  }

  for (const key of KEYS) {
    const env = backup.stores[key];
    if (!env) continue;
    const data = readEnvelope(key, env);
    if (data !== undefined) save(key, data);
  }
  freezeStore();
  app.relaunch();
  app.quit();
  return { ok: true, file };
}

export function revealBackups(): void {
  ensureDir(backupDir());
  void shell.openPath(backupDir());
}
