/**
 * The hymn recordings, fetched from Vea's server.
 *
 * The installers and the Mac download leave the 3.2 GB of recordings out (an
 * NSIS installer cannot hold them, and they are not free to download). The
 * server that holds the releases also holds them, behind a password, at
 * `../hymns/` beside each update source, with a `hymns.json` listing every
 * file and its size. On
 * launch Vea fetches what is missing into `installedAudioRoot()`, one file at
 * a time, resuming a file cut off halfway. Until a hymn has arrived,
 * `vea-hymn://` plays it straight from the server (see `remoteHymnUrl`).
 *
 * A copy with the recordings bundled (the portable zip, the full Mac build)
 * never downloads anything.
 */

import { app, net, BrowserWindow } from 'electron';
import fs from 'fs';
import path from 'path';
import { CH, type HymnSyncStatus } from '../shared/ipc';
import { DEFAULT_SETTINGS } from '../shared/schema';
import type { Settings } from '../shared/types';
import { installedAudioRoot, resourceRoot } from './paths';
import { load } from './store';
import { updateSources } from './updater';

const FIRST_SYNC_MS = 20_000;
const RETRY_MS = 30 * 60 * 1000;
const MANIFEST_TIMEOUT_MS = 10_000;

interface HymnFile {
  /** `instrumental/001.mp3` or `cantado/001.mp3`. */
  path: string;
  size: number;
}

/** The source that last answered, and what it holds. */
let server: { base: string; files: HymnFile[]; auth?: string } | null = null;
let status: HymnSyncStatus = { state: 'idle', have: 0, total: 0 };
let running = false;
let timer: NodeJS.Timeout | null = null;

export function getHymnSyncStatus(): HymnSyncStatus {
  return status;
}

function setStatus(next: HymnSyncStatus): void {
  status = next;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(CH.hymnSyncStatus, status);
  }
}

function bundled(): boolean {
  return app.isPackaged && fs.existsSync(path.join(resourceRoot(), 'hymnal-audio', 'instrumental'));
}

/** Every update source has the hymns one folder up: `…/updates/` → `…/hymns/`. */
function hymnSources(): string[] {
  return updateSources().map((s) => new URL('../hymns/', s).toString());
}

/** The hymn password, sent only over HTTPS. */
function authFor(base: string): string | undefined {
  let settings: Partial<Settings> = DEFAULT_SETTINGS;
  try {
    settings = load('settings') as Partial<Settings>;
  } catch {
    /* defaults */
  }
  const password = typeof settings.hymnPassword === 'string' ? settings.hymnPassword.trim() : '';
  if (!password || !base.startsWith('https:')) return undefined;
  return `Basic ${Buffer.from(`vea:${password}`).toString('base64')}`;
}

export function startHymnSync(): void {
  if (!app.isPackaged) return;
  if (bundled()) {
    setStatus({ state: 'bundled', have: 0, total: 0 });
    return;
  }
  countLocal();
  // Ask the server what it holds right away, so a hymn sent in the first
  // minute can already stream; the download itself waits a little.
  void findServer().catch(() => undefined);
  timer = setTimeout(function tick() {
    void syncHymns().then(() => {
      if (status.state !== 'complete') timer = setTimeout(tick, RETRY_MS);
    });
  }, FIRST_SYNC_MS);
  app.on('will-quit', () => {
    if (timer) clearTimeout(timer);
  });
}

/** How many recordings are already on disk, before the server is asked. */
function countLocal(): void {
  const root = installedAudioRoot();
  let have = 0;
  for (const folder of ['instrumental', 'cantado']) {
    try {
      have += fs.readdirSync(path.join(root, folder)).filter((f) => f.endsWith('.mp3')).length;
    } catch {
      /* not there yet */
    }
  }
  setStatus({ ...status, have });
}

export async function syncHymns(): Promise<HymnSyncStatus> {
  if (running || status.state === 'bundled' || !app.isPackaged) return status;
  running = true;
  try {
    const found = await findServer();
    await download(found.base, found.files, found.auth);
  } catch (err) {
    setStatus({ ...status, state: 'error', message: errorText(err) });
  } finally {
    running = false;
  }
  return status;
}

/** The first source whose manifest answers, remembered for streaming. */
async function findServer(): Promise<NonNullable<typeof server>> {
  let lastError = 'No hay ninguna dirección configurada.';
  for (const base of hymnSources()) {
    try {
      const auth = authFor(base);
      const files = await fetchManifest(base, auth);
      server = { base, files, auth };
      if (status.state !== 'downloading') setStatus({ state: 'idle', have: status.have, total: files.length });
      return server;
    } catch (err) {
      lastError = `${base}: ${errorText(err)}`;
    }
  }
  throw new Error(lastError);
}

async function fetchManifest(base: string, auth?: string): Promise<HymnFile[]> {
  const res = await net.fetch(new URL('hymns.json', base).toString(), {
    cache: 'no-store',
    headers: auth ? { Authorization: auth } : {},
    signal: AbortSignal.timeout(MANIFEST_TIMEOUT_MS),
  });
  if (res.status === 401) throw new Error('hace falta la contraseña de los himnos');
  if (!res.ok) throw new Error(`hymns.json: HTTP ${res.status}`);
  const data = (await res.json()) as { files?: unknown };
  const files = Array.isArray(data.files) ? data.files : [];
  // Only plain `<folder>/<NNN>.mp3` names: the manifest decides what gets
  // written to disk, so it must not be able to name anything else.
  return files.filter(
    (f): f is HymnFile =>
      !!f &&
      typeof f === 'object' &&
      typeof (f as HymnFile).path === 'string' &&
      /^(instrumental|cantado)\/\d{3}\.mp3$/.test((f as HymnFile).path) &&
      Number.isInteger((f as HymnFile).size),
  );
}

async function download(base: string, files: HymnFile[], auth?: string): Promise<void> {
  const root = installedAudioRoot();
  const sizeOf = (f: string) => {
    try {
      return fs.statSync(f).size;
    } catch {
      return -1;
    }
  };
  const missing = files.filter((f) => sizeOf(path.join(root, f.path)) !== f.size);
  const total = files.length;
  let have = total - missing.length;
  const totalBytes = missing.reduce((n, f) => n + f.size, 0);
  let doneBytes = 0;

  if (!missing.length) {
    setStatus({ state: 'complete', have, total });
    return;
  }
  setStatus({ state: 'downloading', have, total, progress: 0 });

  for (const file of missing) {
    const target = path.join(root, file.path);
    const partial = `${target}.partial`;
    fs.mkdirSync(path.dirname(target), { recursive: true });

    // Resume a file cut off by a closed laptop or a dropped connection.
    let offset = Math.max(0, sizeOf(partial));
    if (offset > file.size) {
      fs.rmSync(partial, { force: true });
      offset = 0;
    }
    const headers: Record<string, string> = auth ? { Authorization: auth } : {};
    if (offset) headers.Range = `bytes=${offset}-`;
    const res = await net.fetch(new URL(file.path, base).toString(), { headers });
    if (res.status === 401) throw new Error('hace falta la contraseña de los himnos');
    if (!res.ok || !res.body) throw new Error(`${file.path}: HTTP ${res.status}`);
    if (offset && res.status !== 206) offset = 0; // the server ignored the range

    const out = fs.createWriteStream(partial, { flags: offset ? 'a' : 'w' });
    const reader = res.body.getReader();
    let lastReport = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        doneBytes += value.length;
        if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()));
        if (Date.now() - lastReport > 500) {
          lastReport = Date.now();
          setStatus({ state: 'downloading', have, total, progress: totalBytes ? doneBytes / totalBytes : 0 });
        }
      }
      await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())));
    } catch (err) {
      out.destroy();
      throw err;
    }

    if (sizeOf(partial) !== file.size) {
      fs.rmSync(partial, { force: true });
      throw new Error(`${file.path}: tamaño incorrecto`);
    }
    fs.renameSync(partial, target);
    have += 1;
  }
  setStatus({ state: 'complete', have, total });
}

/**
 * Where to stream a recording that is not on disk yet, or null when no server
 * has answered. Lets a fresh install play every hymn on its first Saturday.
 */
export function remoteHymnUrl(relative: string): { url: string; auth?: string } | null {
  if (!server || !server.files.some((f) => f.path === relative)) return null;
  return { url: new URL(relative, server.base).toString(), auth: server.auth };
}

function errorText(err: unknown): string {
  if (err instanceof Error) return err.name === 'TimeoutError' ? 'no responde' : err.message;
  return String(err);
}
