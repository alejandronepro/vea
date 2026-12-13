/**
 * USB sticks: noticed when plugged in, listed, and copied from.
 *
 * Vea ships no native modules, so drives are found by looking: every few
 * seconds the places a stick appears are read (drive letters on Windows,
 * /Volumes on a Mac, /media on Linux), and only when that list changes is the
 * system asked which of them are USB. That question is slow (PowerShell or
 * diskutil), the look is not.
 *
 * A file added from a stick is copied into Vea first, so the program still
 * runs after the stick goes back in someone's pocket.
 */

import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { app } from 'electron';
import { CH, type UsbDrive, type UsbFile } from '../shared/ipc';
import { BROWSEABLE } from './paths';
import { appendErrorLog } from './store';
import { getControlWindow } from './windows';

const POLL_MS = 3000;
/** Enough for any sermon stick; a backup drive with a photo library stops here. */
const MAX_FILES = 400;
const MAX_DEPTH = 5;
/** Folders on a stick that are the system's, never the presenter's. */
const SKIP = new Set(['system volume information', '$recycle.bin', 'recycler', 'found.000', 'lost+found']);

let drives: UsbDrive[] = [];
let seen = '';
let timer: ReturnType<typeof setInterval> | null = null;
let checking = false;

export function startDriveWatch(): void {
  if (timer) return;
  void check();
  timer = setInterval(() => void check(), POLL_MS);
}

export function usbDrives(): UsbDrive[] {
  return drives;
}

/** True when `target` is on a USB stick Vea knows about. */
export function onUsbDrive(target: string): boolean {
  const resolved = path.resolve(target);
  return drives.some((drive) => {
    const rel = path.relative(drive.path, resolved);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  });
}

async function check(): Promise<void> {
  if (checking) return;
  checking = true;
  try {
    const mounted = candidates();
    const key = mounted.join('|');
    if (key === seen) return;
    seen = key;
    const found = mounted.length ? await classify(mounted) : [];
    const before = drives.map((d) => d.path).join('|');
    drives = found;
    if (found.map((d) => d.path).join('|') !== before) getControlWindow()?.webContents.send(CH.usbDrives, drives);
  } catch (err) {
    appendErrorLog('usb: checking drives failed', String(err));
  } finally {
    checking = false;
  }
}

/** Mounted volumes other than the system's own, cheaply. */
function candidates(): string[] {
  if (process.platform === 'win32') {
    const system = (process.env.SystemDrive ?? 'C:').toUpperCase();
    return 'DEFGHIJKLMNOPQRSTUVWXYZ'
      .split('')
      .map((letter) => `${letter}:`)
      .filter((drive) => drive !== system && exists(`${drive}\\`))
      .map((drive) => `${drive}\\`);
  }
  if (process.platform === 'darwin') return children('/Volumes').filter((dir) => !isBootVolume(dir));
  const user = os.userInfo().username;
  return [
    ...children(path.join('/media', user)),
    ...children('/media').filter((dir) => path.basename(dir) !== user),
    ...children(path.join('/run/media', user)),
  ];
}

function exists(dir: string): boolean {
  try {
    fs.readdirSync(dir);
    return true;
  } catch {
    return false;
  }
}

function children(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => (d.isDirectory() || d.isSymbolicLink()) && !d.name.startsWith('.'))
      .map((d) => path.join(dir, d.name))
      .filter(exists)
      .sort();
  } catch {
    return [];
  }
}

function isBootVolume(dir: string): boolean {
  try {
    return fs.realpathSync(dir) === '/';
  } catch {
    return true;
  }
}

function run(cmd: string, args: string[], timeout = 15000): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 1 << 20 }, (err, stdout) =>
      err ? reject(err) : resolve(String(stdout)),
    ),
  );
}

/** Which mounted volumes are USB, with the name printed on them. */
async function classify(mounted: string[]): Promise<UsbDrive[]> {
  if (process.platform === 'win32') {
    const script =
      "$ErrorActionPreference='SilentlyContinue';" +
      'Get-Volume | Where-Object DriveLetter | ForEach-Object {' +
      ' $disk = $_ | Get-Partition | Get-Disk;' +
      ' [pscustomobject]@{ l = [string]$_.DriveLetter; n = $_.FileSystemLabel; t = [string]$_.DriveType; b = [string]$disk.BusType }' +
      '} | ConvertTo-Json -Compress';
    let rows: { l: string; n: string | null; t: string; b: string }[] = [];
    try {
      const out = (await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script])).trim();
      const parsed = out ? JSON.parse(out) : [];
      rows = Array.isArray(parsed) ? parsed : [parsed];
    } catch (err) {
      appendErrorLog('usb: PowerShell could not list volumes', String(err));
    }
    return mounted.flatMap((root) => {
      const letter = root[0];
      const row = rows.find((r) => r.l?.toUpperCase() === letter);
      if (!row || !(row.t === 'Removable' || row.b === 'USB')) return [];
      return [{ path: root, label: row.n?.trim() || 'USB', letter: `${letter}:` }];
    });
  }
  if (process.platform === 'darwin') {
    const out: UsbDrive[] = [];
    for (const root of mounted) {
      try {
        const info = await run('diskutil', ['info', '-plist', root]);
        const flag = (key: string) => new RegExp(`<key>${key}</key>\\s*<true/>`).test(info);
        const text = (key: string) => new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(info)?.[1] ?? '';
        const bus = text('BusProtocol');
        if (bus === 'Disk Image') continue;
        if (bus === 'USB' || flag('RemovableMedia') || flag('Ejectable') || flag('External')) {
          out.push({ path: root, label: path.basename(root), letter: null });
        }
      } catch {
        // gone again, or not a disk
      }
    }
    return out;
  }
  return mounted.map((root) => ({ path: root, label: path.basename(root), letter: null }));
}

/** The files on a stick Vea can show, folders included, newest first. */
export function usbFiles(root: unknown): { files: UsbFile[]; more: boolean } {
  if (typeof root !== 'string' || !drives.some((d) => d.path === root)) return { files: [], more: false };
  const files: UsbFile[] = [];
  let more = false;
  const walk = (dir: string, depth: number) => {
    if (files.length >= MAX_FILES) return void (more = true);
    let items: fs.Dirent[];
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      // "._name" is the Mac's shadow of a file, and hidden folders are the system's.
      if (item.name.startsWith('.') || item.name.startsWith('~$')) continue;
      const full = path.join(dir, item.name);
      if (item.isDirectory()) {
        if (depth < MAX_DEPTH && !SKIP.has(item.name.toLowerCase())) walk(full, depth + 1);
        continue;
      }
      if (!item.isFile() || !BROWSEABLE.has(path.extname(item.name).slice(1).toLowerCase())) continue;
      if (files.length >= MAX_FILES) return void (more = true);
      try {
        const stat = fs.statSync(full);
        files.push({
          name: item.name,
          path: full,
          folder: path.relative(root, dir).split(path.sep).filter(Boolean).join(' › '),
          sizeBytes: stat.size,
          modifiedAt: stat.mtimeMs,
        });
      } catch {
        // unreadable: left out
      }
    }
  };
  walk(root, 0);
  files.sort((a, b) => b.modifiedAt - a.modifiedAt);
  return { files, more };
}

function importDir(): string {
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return path.join(app.getPath('userData'), 'usb', day);
}

/**
 * Copies files from a stick into Vea and returns where each landed, in order
 * (null for one that could not be copied). The same file copied twice the
 * same day is not copied again.
 */
export async function usbImport(paths: unknown): Promise<(string | null)[]> {
  if (!Array.isArray(paths)) return [];
  const dir = importDir();
  fs.mkdirSync(dir, { recursive: true });
  const out: (string | null)[] = [];
  for (const raw of paths.slice(0, MAX_FILES)) {
    if (typeof raw !== 'string' || !onUsbDrive(raw)) {
      out.push(null);
      continue;
    }
    const source = path.resolve(raw);
    const ext = path.extname(source).slice(1).toLowerCase();
    if (!BROWSEABLE.has(ext)) {
      out.push(null);
      continue;
    }
    try {
      const stat = fs.statSync(source);
      const stem = path.basename(source, path.extname(source)).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').slice(0, 100) || 'archivo';
      let target = '';
      for (let n = 1; ; n++) {
        target = path.join(dir, `${n === 1 ? stem : `${stem} (${n})`}.${ext}`);
        if (!fs.existsSync(target)) break;
        if (fs.statSync(target).size === stat.size) break; // already brought in
      }
      if (!fs.existsSync(target)) {
        const partial = `${target}.part`;
        await fs.promises.copyFile(source, partial);
        await fs.promises.utimes(partial, stat.atime, stat.mtime);
        await fs.promises.rename(partial, target);
      }
      out.push(target);
    } catch (err) {
      appendErrorLog(`usb: could not copy ${source}`, String(err));
      out.push(null);
    }
  }
  return out;
}

/** Safely remove a stick. False with a reason when the system refused. */
export async function usbEject(root: unknown): Promise<{ ok: boolean; message?: string }> {
  const drive = drives.find((d) => d.path === root);
  if (!drive) return { ok: false, message: 'missing' };
  try {
    if (process.platform === 'win32') {
      const letter = drive.path.slice(0, 2);
      await run('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `(New-Object -ComObject Shell.Application).Namespace(17).ParseName('${letter}').InvokeVerb('Eject'); Start-Sleep -Milliseconds 1500`,
      ]);
      if (exists(drive.path)) return { ok: false, message: 'busy' };
    } else if (process.platform === 'darwin') {
      await run('diskutil', ['eject', drive.path], 30000);
    } else {
      await run('umount', [drive.path]);
    }
  } catch (err) {
    appendErrorLog(`usb: eject ${drive.path} failed`, String(err));
    return { ok: false, message: 'busy' };
  }
  void check();
  return { ok: true };
}
