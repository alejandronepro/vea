/**
 * Updates from Vea's own server.
 *
 * The installed workstations pull new versions from a web folder
 * (https://vea.valdezapps.com/updates/ by default, served from a Raspberry Pi;
 * see deploy/web) holding the installer and the `latest.yml` electron-builder
 * writes next to it. Sources are tried in order, so a second address can stand
 * in when the first does not answer.
 *
 * Written against Node built-ins rather than electron-updater because Vea
 * ships no node_modules. The update is downloaded in the background and only
 * installed when the operator closes Vea, or asks for it in Settings: a
 * restart in the middle of a service is never the updater's decision.
 *
 * Every release is signed (Ed25519, over its version and sha512) by
 * `scripts/publish-update.mjs`. Whoever controls a network or a source address
 * can serve any file; only the holder of the private key can make Vea run an
 * installer.
 */

import { app, net, BrowserWindow } from 'electron';
import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { CH, type UpdateStatus } from '../shared/ipc';
import { DEFAULT_SETTINGS } from '../shared/schema';
import type { Settings } from '../shared/types';
import { appendErrorLog, load } from './store';

/** Public half of the release signing key. The private half never enters the repo. */
const RELEASE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAojJUZetYCnbdUdQuhvJRVT9RhiCQMwidCn0VHDOJmV0=
-----END PUBLIC KEY-----`;

const FIRST_CHECK_MS = 30_000;
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;
const MANIFEST_TIMEOUT_MS = 10_000;

interface Release {
  version: string;
  /** Installer file name, relative to the source folder. */
  file: string;
  sha512: string;
  signature: string;
  size: number;
}

let status: UpdateStatus = { state: 'idle', current: app.getVersion() };
let readyInstaller: string | null = null;
let checking = false;
let timer: NodeJS.Timeout | null = null;

export function getUpdateStatus(): UpdateStatus {
  return status;
}

function setStatus(next: Omit<UpdateStatus, 'current'>): void {
  status = { ...next, current: app.getVersion() };
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(CH.updateStatus, status);
  }
}

/**
 * Why this copy cannot update itself, or null when it can. Only the Windows
 * installer can replace itself; the portable zip and dev builds are updated by
 * hand.
 */
function unsupportedReason(): string | null {
  if (!app.isPackaged) return 'dev';
  if (process.platform !== 'win32') return 'platform';
  const dir = path.dirname(process.execPath);
  const installed = fs.readdirSync(dir).some((f) => /^Uninstall .*\.exe$/i.test(f));
  return installed ? null : 'portable';
}

export function updateSources(): string[] {
  let settings: Partial<Settings> = DEFAULT_SETTINGS;
  try {
    settings = load('settings') as Partial<Settings>;
  } catch {
    /* defaults */
  }
  const list = Array.isArray(settings.updateSources) ? settings.updateSources : DEFAULT_SETTINGS.updateSources;
  return list
    .filter((s): s is string => typeof s === 'string')
    .map((s) => s.trim())
    .filter((s) => /^https?:\/\//i.test(s))
    .map((s) => (s.endsWith('/') ? s : `${s}/`));
}

export function startUpdater(): void {
  const reason = unsupportedReason();
  if (reason) {
    setStatus({ state: 'unsupported', message: reason });
    return;
  }
  timer = setTimeout(function tick() {
    void checkForUpdates();
    timer = setTimeout(tick, CHECK_EVERY_MS);
  }, FIRST_CHECK_MS);

  // The operator closed Vea: the one moment an install interrupts nothing.
  app.on('will-quit', () => {
    if (timer) clearTimeout(timer);
    if (readyInstaller) runInstaller(readyInstaller, false);
  });
}

export async function checkForUpdates(): Promise<UpdateStatus> {
  if (status.state === 'unsupported' || checking) return status;
  if (readyInstaller) return status;
  checking = true;
  const sources = updateSources();
  let lastError = 'No hay ninguna dirección de actualización configurada.';
  try {
    setStatus({ state: 'checking' });
    for (const source of sources) {
      let release: Release;
      try {
        release = await fetchRelease(source);
      } catch (err) {
        lastError = `${source}: ${errorText(err)}`;
        continue;
      }
      if (compareVersions(release.version, app.getVersion()) <= 0) {
        setStatus({ state: 'up-to-date', source, checkedAt: Date.now() });
        return status;
      }
      try {
        readyInstaller = await download(source, release);
        setStatus({ state: 'ready', version: release.version, source, checkedAt: Date.now() });
        return status;
      } catch (err) {
        lastError = `${source}: ${errorText(err)}`;
        appendErrorLog(`update download failed: ${lastError}`);
      }
    }
    setStatus({ state: 'error', message: lastError, checkedAt: Date.now() });
    return status;
  } finally {
    checking = false;
  }
}

/** Quit and install now. Settings asks the operator first. */
export function installNow(): boolean {
  if (!readyInstaller) return false;
  runInstaller(readyInstaller, true);
  readyInstaller = null;
  // `exit`, not `quit`: the installer closes Vea regardless, and a close
  // prompt left open would be killed mid-answer.
  app.exit(0);
  return true;
}

function runInstaller(file: string, reopen: boolean): void {
  // The same switches electron-updater uses: silent, and marked as an update
  // so the old version's uninstaller keeps shortcuts and settings.
  const args = ['/S', '--updated'];
  if (reopen) args.push('--force-run');
  try {
    spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } catch (err) {
    appendErrorLog(`could not start the update installer: ${errorText(err)}`);
  }
}

// ── Manifest ────────────────────────────────────────────────────────────────

async function fetchRelease(source: string): Promise<Release> {
  const res = await net.fetch(new URL('latest.yml', source).toString(), {
    cache: 'no-store',
    signal: AbortSignal.timeout(MANIFEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`latest.yml: HTTP ${res.status}`);
  const release = parseManifest(await res.text());

  const signed = Buffer.from(`${release.version}\n${release.sha512}`);
  const ok = crypto.verify(null, signed, RELEASE_PUBLIC_KEY, Buffer.from(release.signature, 'base64'));
  if (!ok) throw new Error('la firma de la actualización no es válida');
  return release;
}

/**
 * Just enough YAML for electron-builder's `latest.yml`: top-level scalars,
 * plus the size inside `files`. A full parser would mean shipping a module.
 */
export function parseManifest(text: string): Release {
  const top = (key: string): string | undefined => {
    const m = text.match(new RegExp(`^${key}:[ \\t]*(.+)$`, 'm'));
    return m?.[1].trim().replace(/^['"]|['"]$/g, '');
  };
  const version = top('version');
  const file = top('path');
  const sha512 = top('sha512');
  const signature = top('signature');
  const size = Number(text.match(/^\s+size:\s*(\d+)/m)?.[1] ?? 0);
  if (!version || !file || !sha512) throw new Error('latest.yml incompleto');
  if (!signature) throw new Error('la actualización no está firmada');
  // The installer must sit in the same folder: no paths, no other hosts.
  if (file.includes('/') || file.includes('\\') || !file.toLowerCase().endsWith('.exe')) {
    throw new Error(`nombre de instalador no válido: ${file}`);
  }
  return { version, file, sha512, signature, size };
}

/** Compare `1.2.3` style versions. A pre-release sorts before its release. */
export function compareVersions(a: string, b: string): number {
  const split = (v: string) => {
    const [core, pre] = v.replace(/^v/, '').split('-', 2);
    return { nums: core.split('.').map((n) => parseInt(n, 10) || 0), pre: pre ?? null };
  };
  const x = split(a);
  const y = split(b);
  for (let i = 0; i < 3; i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d !== 0) return Math.sign(d);
  }
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  return x.pre < y.pre ? -1 : 1;
}

// ── Download ────────────────────────────────────────────────────────────────

function downloadDir(): string {
  // Local, not roaming: 80 MB has no business following a profile around.
  const base = process.env.LOCALAPPDATA ?? app.getPath('temp');
  return path.join(base, 'Vea', 'updates');
}

async function download(source: string, release: Release): Promise<string> {
  const dir = downloadDir();
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, release.file);

  // Left over from an earlier run (or an earlier, interrupted install).
  if (fs.existsSync(target) && (await sha512Of(target)) === release.sha512) return target;
  for (const old of fs.readdirSync(dir)) {
    try {
      fs.rmSync(path.join(dir, old), { force: true });
    } catch {
      /* in use; harmless */
    }
  }

  setStatus({ state: 'downloading', version: release.version, source, progress: 0 });
  const res = await net.fetch(new URL(encodeURIComponent(release.file), source).toString(), { cache: 'no-store' });
  if (!res.ok || !res.body) throw new Error(`${release.file}: HTTP ${res.status}`);

  const total = release.size || Number(res.headers.get('content-length') ?? 0);
  const partial = `${target}.partial`;
  const out = fs.createWriteStream(partial);
  const hash = crypto.createHash('sha512');
  let received = 0;
  let lastReport = 0;
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
      received += value.length;
      if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()));
      if (total && Date.now() - lastReport > 500) {
        lastReport = Date.now();
        setStatus({ state: 'downloading', version: release.version, source, progress: received / total });
      }
    }
    await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())));
  } catch (err) {
    out.destroy();
    fs.rmSync(partial, { force: true });
    throw err;
  }

  if (hash.digest('base64') !== release.sha512) {
    fs.rmSync(partial, { force: true });
    throw new Error('el instalador descargado está dañado (sha512 distinto)');
  }
  fs.renameSync(partial, target);
  return target;
}

function sha512Of(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha512');
    fs.createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('base64')))
      .on('error', reject);
  });
}

function errorText(err: unknown): string {
  if (err instanceof Error) return err.name === 'TimeoutError' ? 'no responde' : err.message;
  return String(err);
}
