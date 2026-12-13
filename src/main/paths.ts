import { app } from 'electron';
import path from 'path';
import fs from 'fs';

export const isDev = !app.isPackaged;

/** Repo root in dev, `resources/` in a packaged build. */
export function resourceRoot(): string {
  return isDev ? path.join(__dirname, '..', '..') : process.resourcesPath;
}

export function hymnAudioDir(track: 'instrumental' | 'sung'): string {
  const folder = track === 'sung' ? 'cantado' : 'instrumental';
  if (isDev) return path.join(resourceRoot(), 'assets', 'hymnal-audio', folder);
  const bundled = path.join(resourceRoot(), 'hymnal-audio', folder);
  if (fs.existsSync(bundled)) return bundled;
  return path.join(installedAudioRoot(), folder);
}

/**
 * Where the recordings live when the app was downloaded without them: the
 * Windows installer and the Mac download from the website. Outside the app,
 * because every update replaces the app whole, and 3.2 GB of mp3 should not
 * travel with every new version. The portable zip and the full Mac build keep
 * them in `resources/`. On Windows this must match `build/installer.nsh`.
 */
export function installedAudioRoot(): string {
  if (process.platform !== 'win32') return path.join(app.getPath('userData'), 'hymnal-audio');
  const local = process.env.LOCALAPPDATA ?? path.join(app.getPath('home'), 'AppData', 'Local');
  return path.join(local, 'Vea', 'hymnal-audio');
}

/**
 * Where the 2.x JSON store and logs live.
 *
 * Deliberately not `vea-data`: that folder belongs to 1.x, some of its
 * filenames collide with ours, and writing there would destroy the very files
 * the importer reads — and the operator's way back to the old build.
 */
export function dataDir(): string {
  return path.join(app.getPath('userData'), 'store');
}

/** The 1.x data folder. Read only, once, to import old services and settings. */
export function legacyDataDir(): string {
  return path.join(app.getPath('userData'), 'vea-data');
}

export function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

/**
 * True when `child` is inside `parent`. Used to keep renderer-supplied paths
 * from escaping the roots we are willing to serve.
 */
export function isInside(parent: string, child: string): boolean {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Directories the renderer may read from: the user's own document folders plus
 * our bundled resources. A local app has no business reading /etc or another
 * user's home, and an absolute path arriving over IPC is untrusted input.
 */
const extraRoots = new Set<string>();

/** Let the renderer read a folder the operator chose, e.g. the shared program folder. */
export function addAllowedRoot(dir: string): void {
  extraRoots.add(path.resolve(dir));
}

export function allowedRoots(): string[] {
  const roots = [
    ...extraRoots,
    resourceRoot(),
    app.getPath('home'),
    app.getPath('desktop'),
    app.getPath('documents'),
    app.getPath('downloads'),
    app.getPath('pictures'),
    app.getPath('music'),
    app.getPath('videos'),
    app.getPath('userData'),
    '/Volumes',
    '/media',
    '/mnt',
    ...windowsDrives(),
  ];
  return roots.filter((r, i) => r && roots.indexOf(r) === i && fs.existsSync(r));
}

/**
 * Drives other than the system one — the USB stick a sermon arrives on. The
 * Windows counterpart of `/Volumes`.
 */
function windowsDrives(): string[] {
  if (process.platform !== 'win32') return [];
  const system = (process.env.SystemDrive ?? 'C:').toUpperCase();
  return 'DEFGHIJKLMNOPQRSTUVWXYZ'
    .split('')
    .map((letter) => `${letter}:`)
    .filter((drive) => drive !== system)
    .map((drive) => `${drive}\\`);
}

export function isAllowedPath(target: string): boolean {
  if (!target) return false;
  const resolved = path.resolve(target);
  return allowedRoots().some((root) => isInside(root, resolved));
}

/** Files Vea can show: pictures, video, sound, PDF and presentations. */
export const BROWSEABLE = new Set([
  'jpg','jpeg','png','webp','gif','bmp','avif',
  'mp4','webm','mov','m4v','mkv','avi',
  'mp3','m4a','wav','ogg','aac','flac',
  'pdf','pptx','ppt','pptm','ppsx','pps','odp',
]);
