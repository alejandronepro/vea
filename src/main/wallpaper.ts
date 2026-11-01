/**
 * The computer's own desktop picture, copied into Vea as a background.
 *
 * It is copied rather than linked: Windows rewrites its wallpaper file whenever
 * the picture changes (and a slideshow or Spotlight changes it every day), so a
 * background that pointed at it would change under the operator mid-service.
 */

import { app } from 'electron';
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

    const ext = path.extname(source).toLowerCase();
    // TranscodedWallpaper has no extension; it is a JPEG.
    const keep = IMAGE_EXT.has(ext) ? ext : '.jpg';
    const dir = path.join(app.getPath('userData'), 'backgrounds');
    ensureDir(dir);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
    const target = path.join(dir, `fondo-escritorio-${stamp}${keep}`);
    fs.copyFileSync(source, target);
    return { ok: true, path: target };
  } catch (error) {
    return { ok: false, reason: 'failed', message: String(error) };
  }
}
