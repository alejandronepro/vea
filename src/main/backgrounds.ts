/**
 * The template backgrounds that ship with Vea.
 *
 * They are painted by `scripts/make-backgrounds.py` into `public/backgrounds/`,
 * which the renderer build copies next to its own files. Picking one copies it
 * into Vea's own folder, so it becomes an ordinary library picture: it can be
 * the house background, a service's background, or removed, like any other.
 */

import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import type { WallpaperResult } from '../shared/ipc';
import { ensureDir, resourceRoot } from './paths';

/** Built renderer first; the source folder covers the dev server. */
function templateDir(): string | null {
  const candidates = [
    path.join(__dirname, '..', 'renderer', 'backgrounds'),
    path.join(resourceRoot(), 'public', 'backgrounds'),
  ];
  return candidates.find((dir) => fs.existsSync(dir)) ?? null;
}

export function installTemplateBackground(id: unknown): WallpaperResult {
  // The id arrives from the renderer: a bare slug, never a path.
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id)) return { ok: false, reason: 'not-found' };
  const dir = templateDir();
  const source = dir && path.join(dir, `${id}.jpg`);
  if (!source || !fs.existsSync(source)) return { ok: false, reason: 'not-found' };

  try {
    const targetDir = path.join(app.getPath('userData'), 'backgrounds');
    ensureDir(targetDir);
    const target = path.join(targetDir, `${id}.jpg`);
    // Read and write rather than copyFile: in a packaged build the source is
    // inside app.asar, which only Electron's patched read understands.
    if (!fs.existsSync(target)) fs.writeFileSync(target, fs.readFileSync(source));
    return { ok: true, path: target };
  } catch (error) {
    return { ok: false, reason: 'failed', message: String(error) };
  }
}
