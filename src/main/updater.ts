/**
 * Updates from Vea's own server.
 *
 * The installed workstations pull new versions from a web folder
 * (https://vea.valdezapps.com/updates/, served from a Raspberry Pi; see
 * deploy/web) holding the installer and the `latest.yml` electron-builder
 * writes next to it.
 *
 * Written against Node built-ins rather than electron-updater because Vea
 * ships no node_modules. The update is downloaded in the background and only
 * installed when the operator closes Vea, or asks for it in Settings: a
 * restart in the middle of a service is never the updater's decision.
 *
 * Windows reads `latest.yml` and runs the NSIS installer silently. The Mac
 * reads `mac.yml`, opens the dmg, copies Vea.app out of it ahead of time, and
 * swaps it in for the running bundle once Vea has quit. There is no Apple
 * Developer ID, so Squirrel.Mac cannot be used; the copy is never quarantined
 * (Vea downloads it itself, and clears the attribute anyway), so Gatekeeper
 * does not ask again after the first install.
 *
 * Every release is signed (Ed25519, over its version and sha512) by
 * `scripts/publish-update.mjs`. Whoever controls a network or a source address
 * can serve any file; only the holder of the private key can make Vea run an
 * installer or replace itself.
 */

import { app, net, BrowserWindow } from 'electron';
import { execFile, spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { CH, type UpdateStatus } from '../shared/ipc';
import { appendErrorLog } from './store';

/**
 * Public half of the release signing key. The private half never enters the
 * repo; it lives on the Pi (~/.config/vea/update-signing-key.pem). Replaced in
 * 0.1.6, so 0.1.5 and older reject newer releases and need one manual install.
 */
const RELEASE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAH+k+ihsPBC8iDsjQ6mUAIjF5d/9tVgoghoSzU8R2yX0=
-----END PUBLIC KEY-----`;

const FIRST_CHECK_MS = 30_000;
const CHECK_EVERY_MS = 60 * 60 * 1000;
const MANIFEST_TIMEOUT_MS = 10_000;

const IS_MAC = process.platform === 'darwin';

/** What each platform reads from the source folder. */
const MANIFEST = IS_MAC ? 'mac.yml' : 'latest.yml';
const PACKAGE_EXT = IS_MAC ? '.dmg' : '.exe';
/**
 * Prefixed to the signed text of a Mac release, so a signature made for one
 * platform's file can never be presented as the other's. Windows keeps the
 * bare form older copies already verify.
 */
const SIGNED_PREFIX = IS_MAC ? 'mac\n' : '';

interface Release {
  version: string;
  /** Installer (Windows) or dmg (Mac) file name, relative to the source folder. */
  file: string;
  sha512: string;
  signature: string;
  size: number;
}

let status: UpdateStatus = { state: 'idle', current: app.getVersion() };
/** Windows: the downloaded installer. Mac: the Vea.app copied out of the dmg. */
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

/** True once an update is downloaded and waiting for Vea to quit. */
export function updateReady(): boolean {
  return readyInstaller !== null;
}

/** The running Vea.app on a Mac: three levels up from Contents/MacOS/Vea. */
function macBundle(): string {
  return path.resolve(process.execPath, '..', '..', '..');
}

/**
 * Why this copy cannot update itself, or null when it can. The Windows
 * installer and a Mac copy in a folder it may write to can replace themselves;
 * the portable zip, dev builds and a Mac copy run from the dmg or from where
 * macOS hid it are updated by hand.
 */
function unsupportedReason(): string | null {
  if (!app.isPackaged) return 'dev';
  if (IS_MAC) {
    const bundle = macBundle();
    // Run from the dmg, or from a randomised read-only copy macOS makes of an
    // app opened where it was downloaded (App Translocation).
    if (!bundle.endsWith('.app') || bundle.startsWith('/Volumes/') || bundle.includes('/AppTranslocation/')) {
      return 'move';
    }
    try {
      fs.accessSync(path.dirname(bundle), fs.constants.W_OK);
      fs.accessSync(bundle, fs.constants.W_OK);
    } catch {
      return 'move';
    }
    return null;
  }
  if (process.platform !== 'win32') return 'platform';
  const dir = path.dirname(process.execPath);
  const installed = fs.readdirSync(dir).some((f) => /^Uninstall .*\.exe$/i.test(f));
  return installed ? null : 'portable';
}

/**
 * Where Vea looks for new versions, and (one folder up) the hymn recordings.
 * Fixed: an address typed into Settings only ever pointed a computer at
 * nothing. VEA_UPDATE_URL overrides it for testing.
 */
const UPDATE_URL = 'https://vea.valdezapps.com/updates/';

export function updateSources(): string[] {
  const url = (process.env.VEA_UPDATE_URL ?? UPDATE_URL).trim();
  return [url.endsWith('/') ? url : `${url}/`];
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
    if (readyInstaller) install(readyInstaller, false);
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
  install(readyInstaller, true);
  readyInstaller = null;
  // `exit`, not `quit`: the installer closes Vea regardless, and a close
  // prompt left open would be killed mid-answer.
  app.exit(0);
  return true;
}

function install(file: string, reopen: boolean): void {
  if (IS_MAC) swapMacApp(file, reopen);
  else runInstaller(file, reopen);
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

/**
 * Mac: replace the bundle once this process is gone. A detached shell waits
 * for Vea to exit (a bundle in use is never swapped), moves the old app aside,
 * moves the new one in, and puts the old one back if that fails. The new copy
 * was prepared at download time, so this takes a second.
 */
function swapMacApp(staged: string, reopen: boolean): void {
  const script = `
pid="$1"; new="$2"; app="$3"; reopen="$4"; log="$5"
case "$app" in *.app) ;; *) exit 1 ;; esac
[ -d "$new" ] || exit 1
i=0
while kill -0 "$pid" 2>/dev/null; do
  sleep 0.5; i=$((i+1))
  [ "$i" -gt 240 ] && { echo "$(date) Vea did not quit; update left for next time" >> "$log"; exit 1; }
done
old="$app.vea-old"
rm -rf "$old"
if mv "$app" "$old"; then
  if mv "$new" "$app"; then
    rm -rf "$old"
  else
    echo "$(date) could not move the new Vea in; kept the old one" >> "$log"
    mv "$old" "$app"
  fi
else
  echo "$(date) could not move the old Vea aside" >> "$log"
fi
xattr -dr com.apple.quarantine "$app" 2>/dev/null
[ "$reopen" = 1 ] && open "$app"
exit 0
`;
  const log = path.join(downloadDir(), 'install.log');
  try {
    spawn('/bin/sh', ['-c', script, 'vea-update', String(process.pid), staged, macBundle(), reopen ? '1' : '0', log], {
      detached: true,
      stdio: 'ignore',
    }).unref();
  } catch (err) {
    appendErrorLog(`could not start the Mac update: ${errorText(err)}`);
  }
}

// ── Manifest ────────────────────────────────────────────────────────────────

async function fetchRelease(source: string): Promise<Release> {
  const res = await net.fetch(new URL(MANIFEST, source).toString(), {
    cache: 'no-store',
    signal: AbortSignal.timeout(MANIFEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${MANIFEST}: HTTP ${res.status}`);
  const release = parseManifest(await res.text(), PACKAGE_EXT);

  const signed = Buffer.from(`${SIGNED_PREFIX}${release.version}\n${release.sha512}`);
  const ok = crypto.verify(null, signed, RELEASE_PUBLIC_KEY, Buffer.from(release.signature, 'base64'));
  if (!ok) throw new Error('la firma de la actualización no es válida');
  return release;
}

/**
 * Just enough YAML for electron-builder's `latest.yml` (and the `mac.yml`
 * publish-update.mjs writes): top-level scalars, plus the size inside `files`.
 * A full parser would mean shipping a module.
 */
export function parseManifest(text: string, ext = '.exe'): Release {
  const top = (key: string): string | undefined => {
    const m = text.match(new RegExp(`^${key}:[ \\t]*(.+)$`, 'm'));
    return m?.[1].trim().replace(/^['"]|['"]$/g, '');
  };
  const version = top('version');
  const file = top('path');
  const sha512 = top('sha512');
  const signature = top('signature');
  const size = Number(text.match(/^\s*size:\s*(\d+)/m)?.[1] ?? 0);
  if (!version || !file || !sha512) throw new Error(`${MANIFEST} incompleto`);
  if (!signature) throw new Error('la actualización no está firmada');
  // The installer must sit in the same folder: no paths, no other hosts.
  if (file.includes('/') || file.includes('\\') || !file.toLowerCase().endsWith(ext)) {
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
  if (IS_MAC) return path.join(app.getPath('home'), 'Library', 'Caches', 'Vea', 'updates');
  // Local, not roaming: 80 MB has no business following a profile around.
  const base = process.env.LOCALAPPDATA ?? app.getPath('temp');
  return path.join(base, 'Vea', 'updates');
}

async function download(source: string, release: Release): Promise<string> {
  const dir = downloadDir();
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, release.file);

  // Left over from an earlier run (or an earlier, interrupted install).
  if (fs.existsSync(target) && (await sha512Of(target)) === release.sha512) {
    return IS_MAC ? prepareMacApp(target, release.version) : target;
  }
  for (const old of fs.readdirSync(dir)) {
    // A dmg left mounted is detached by prepareMacApp, never deleted through.
    if (old === 'mnt') continue;
    try {
      fs.rmSync(path.join(dir, old), { force: true, recursive: true });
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
  return IS_MAC ? prepareMacApp(target, release.version) : target;
}

/**
 * Mac: copy Vea.app out of the verified dmg into the updates folder, so the
 * swap at quit is two renames. Mounted without Finder seeing it; `ditto`
 * keeps the bundle's symlinks and signatures as they are.
 */
async function prepareMacApp(dmg: string, version: string): Promise<string> {
  const dir = path.dirname(dmg);
  const mount = path.join(dir, 'mnt');
  const staged = path.join(dir, 'Vea.app');
  fs.rmSync(staged, { recursive: true, force: true });
  if (fs.existsSync(mount)) await run('hdiutil', ['detach', mount, '-force']).catch(() => undefined);
  fs.mkdirSync(mount, { recursive: true });
  await run('hdiutil', ['attach', dmg, '-nobrowse', '-noautoopen', '-readonly', '-mountpoint', mount]);
  try {
    const name = fs.readdirSync(mount).find((f) => f.endsWith('.app'));
    if (!name) throw new Error('el dmg no contiene Vea.app');
    await run('ditto', [path.join(mount, name), staged]);
  } finally {
    await run('hdiutil', ['detach', mount, '-force']).catch(() => undefined);
    fs.rmSync(mount, { recursive: true, force: true });
  }
  await run('xattr', ['-dr', 'com.apple.quarantine', staged]).catch(() => undefined);

  // The signed hash covers the dmg; this catches a dmg of the wrong version.
  const plist = fs.readFileSync(path.join(staged, 'Contents', 'Info.plist'), 'utf8');
  const inside = plist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/)?.[1];
  if (inside !== version) {
    fs.rmSync(staged, { recursive: true, force: true });
    throw new Error(`el dmg contiene la versión ${inside ?? '?'}, no ${version}`);
  }
  return staged;
}

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 120_000 }, (err, _out, stderr) =>
      err ? reject(new Error(`${cmd}: ${(stderr || err.message).trim()}`)) : resolve(),
    );
  });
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
