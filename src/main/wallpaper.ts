/**
 * The computer's own desktop picture, copied into Vea as a background.
 *
 * It is copied rather than linked: Windows rewrites its wallpaper file whenever
 * the picture changes (and a slideshow or Spotlight changes it every day), so a
 * background that pointed at it would change under the operator mid-service.
 */

import { app, nativeImage } from 'electron';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import type { WallpaperResult } from '../shared/ipc';
import { ensureDir } from './paths';

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.bmp', '.webp', '.gif', '.avif']);

function run(command: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: 5000, windowsHide: true }, (error, stdout) => {
      resolve(error ? '' : String(stdout));
    });
  });
}

async function windowsWallpaper(): Promise<string | null> {
  const out = await run('reg', ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper']);
  const match = out.match(/WallPaper\s+REG_\w+\s+(.+)/i);
  const fromRegistry = match?.[1]?.trim();
  if (fromRegistry && fs.existsSync(fromRegistry)) return fromRegistry;

  // A slideshow or a picture set from the Photos app leaves the registry
  // pointing at nothing; Windows keeps the picture it is showing here.
  const appData = process.env.APPDATA;
  const transcoded = appData
    ? path.join(appData, 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper')
    : '';
  return transcoded && fs.existsSync(transcoded) ? transcoded : null;
}

async function macWallpaper(): Promise<string | null> {
  const out = await run('osascript', [
    '-e',
    'tell application "System Events" to get picture of current desktop',
  ]);
  const file = out.trim();
  return file && fs.existsSync(file) ? file : null;
}

async function linuxWallpaper(): Promise<string | null> {
  for (const key of ['picture-uri-dark', 'picture-uri']) {
    const out = (await run('gsettings', ['get', 'org.gnome.desktop.background', key])).trim();
    const uri = out.replace(/^'|'$/g, '');
    if (!uri) continue;
    const file = uri.startsWith('file://') ? decodeURIComponent(uri.slice(7)) : uri;
    if (fs.existsSync(file)) return file;
  }
  return null;
}

export async function importWallpaper(): Promise<WallpaperResult> {
  const source =
    process.platform === 'win32'
      ? await windowsWallpaper()
      : process.platform === 'darwin'
        ? await macWallpaper()
        : await linuxWallpaper();

  if (!source) return { ok: false, reason: 'not-found' };

  try {
    const stat = fs.statSync(source);
    if (!stat.isFile() || stat.size === 0) return { ok: false, reason: 'not-found' };

    const dir = path.join(app.getPath('userData'), 'backgrounds');
    ensureDir(dir);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
    const target = path.join(dir, `fondo-escritorio-${stamp}.jpg`);

    // Saved as a JPEG of projector size: a Mac's own pictures are HEIC, which
    // the screen cannot show, and a 6K original only slows the projector.
    const picture = readPicture(source);
    if (picture) {
      const { width } = picture.getSize();
      const sized = width > 1920 ? picture.resize({ width: 1920, quality: 'best' }) : picture;
      fs.writeFileSync(target, sized.toJPEG(90));
      return { ok: true, path: target };
    }

    // Nothing could decode it: copy it as it is when the screen can show it.
    const ext = path.extname(source).toLowerCase();
    if (!IMAGE_EXT.has(ext)) return { ok: false, reason: 'not-found' };
    const copy = target.replace(/\.jpg$/, ext);
    fs.copyFileSync(source, copy);
    return { ok: true, path: copy };
  } catch (error) {
    return { ok: false, reason: 'failed', message: String(error) };
  }
}

/** The picture decoded, or null. TranscodedWallpaper has no extension, so try its bytes too. */
function readPicture(file: string): Electron.NativeImage | null {
  const fromPath = nativeImage.createFromPath(file);
  if (!fromPath.isEmpty()) return fromPath;
  const fromBytes = nativeImage.createFromBuffer(fs.readFileSync(file));
  return fromBytes.isEmpty() ? null : fromBytes;
}
