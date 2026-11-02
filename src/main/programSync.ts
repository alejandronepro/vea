/**
 * Program sync, the disk half.
 *
 * The operator picks a folder both computers can see. Vea keeps its files in a
 * `Vea` folder inside it:
 *
 *   Vea/programas/<id>.json   one program, or a tombstone for a deleted one
 *   Vea/carpetas/<id>.json    one folder of the Programas list
 *   Vea/medios/               pictures, videos and slides the programs use
 *
 * Media paths are written relative (`@sync/medios/…`) and resolved against the
 * folder on whichever computer reads them, because the shared folder is at a
 * different path on each one. The merge itself is `mergeSync` in shared.
 */

import { app, dialog, shell } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { addAllowedRoot, ensureDir, isAllowedPath, isInside } from './paths';
import { appendErrorLog } from './store';
import { getControlWindow } from './windows';
import {
  mergeSync,
  type ProgramSyncInfo,
  type ProgramSyncResult,
  type SyncSnapshot,
  type SyncTombstone,
  type SyncedService,
} from '../shared/programSync';
import type { Asset, AssetKind, Cue, Service, ServiceFolder } from '../shared/types';

const FORMAT = 'vea-program';
const SYNC_PREFIX = '@sync/';
/** Cue kinds whose `ref` is a file on disk. */
const FILE_KINDS = new Set<Cue['kind']>(['image', 'media', 'slides']);

interface SyncConfig {
  dir: string | null;
  deleted: SyncTombstone[];
  lastSync: string | null;
}

let config: SyncConfig = { dir: null, deleted: [], lastSync: null };
let lastError: string | null = null;
let running: Promise<ProgramSyncResult> | null = null;

function configFile(): string {
  return path.join(app.getPath('userData'), 'program-sync.json');
}

export function loadSyncConfig(): void {
  try {
    const raw = JSON.parse(fs.readFileSync(configFile(), 'utf8')) as Partial<SyncConfig>;
    config = {
      dir: typeof raw.dir === 'string' && raw.dir ? raw.dir : null,
      deleted: Array.isArray(raw.deleted) ? raw.deleted.filter(isTombstone) : [],
      lastSync: typeof raw.lastSync === 'string' ? raw.lastSync : null,
    };
  } catch {
    /* first run, or unreadable: sync stays off */
  }
  const root = syncRoot();
  if (root) addAllowedRoot(root);
}

function saveConfig(): void {
  try {
    const file = configFile();
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(config, null, 2));
    fs.renameSync(`${file}.tmp`, file);
  } catch (err) {
    appendErrorLog('could not save program-sync.json', String(err));
  }
}

/** `<dir>/Vea`, unless the operator already picked a folder called Vea. */
function syncRoot(): string | null {
  if (!config.dir) return null;
  return path.basename(config.dir).toLowerCase() === 'vea' ? config.dir : path.join(config.dir, 'Vea');
}

export function syncInfo(): ProgramSyncInfo {
  return { dir: config.dir, root: syncRoot(), lastSync: config.lastSync, error: lastError };
}

export async function chooseSyncFolder(): Promise<ProgramSyncInfo> {
  const parent = getControlWindow();
  const options: Electron.OpenDialogOptions = {
    title: 'Carpeta compartida para los programas',
    buttonLabel: 'Usar esta carpeta',
    properties: ['openDirectory', 'createDirectory'],
  };
  const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
  if (result.canceled || !result.filePaths[0]) return syncInfo();
  config.dir = result.filePaths[0];
  config.lastSync = null;
  lastError = null;
  saveConfig();
  const root = syncRoot();
  if (root) addAllowedRoot(root);
  return syncInfo();
}

export function stopSync(): ProgramSyncInfo {
  config.dir = null;
  config.lastSync = null;
  lastError = null;
  saveConfig();
  return syncInfo();
}

export async function revealSyncFolder(): Promise<void> {
  const root = syncRoot();
  if (!root) return;
  ensureDir(root);
  await shell.openPath(root);
}

/** Remember deletes straight away, so closing Vea before the next run loses none. */
export function noteDeleted(list: unknown): void {
  if (!Array.isArray(list)) return;
  const fresh = list.filter(isTombstone);
  if (fresh.length === 0) return;
  const byId = new Map(config.deleted.map((t) => [t.id, t]));
  for (const t of fresh) byId.set(t.id, t);
  config.deleted = [...byId.values()];
  saveConfig();
}

/** One run at a time; a second ask while one is going waits for it. */
export function runSync(snapshot: unknown): Promise<ProgramSyncResult> {
  if (running) return running;
  running = doSync(snapshot).finally(() => {
    running = null;
  });
  return running;
}

async function doSync(raw: unknown): Promise<ProgramSyncResult> {
  const root = syncRoot();
  if (!root) return { ok: false, info: syncInfo() };

  try {
    if (!config.dir || !fs.existsSync(config.dir)) {
      throw new UserError('No se encuentra la carpeta compartida. Conecta la unidad o elige otra carpeta.');
    }
    const snapshot = readSnapshot(raw);
    const programsDir = path.join(root, 'programas');
    const foldersDir = path.join(root, 'carpetas');
    const mediaDir = path.join(root, 'medios');
    for (const dir of [programsDir, foldersDir, mediaDir]) ensureDir(dir);

    const remote = readRemote(root);
    const assetsById = new Map(snapshot.assets.map((a) => [a.id, a]));
    const local = {
      services: snapshot.services.map((service): SyncedService => {
        const asset = service.backgroundId ? assetsById.get(service.backgroundId) : undefined;
        return asset ? { ...service, background: { name: asset.name, kind: asset.kind, path: asset.path } } : service;
      }),
      folders: snapshot.folders,
      deleted: config.deleted,
    };

    const { pull, push, keepDeleted } = mergeSync(local, remote);

    // ── Write what is newer here ─────────────────────────────────────────────
    for (const service of push.services) {
      const portable = await portableService(service, root, mediaDir);
      writeRecord(path.join(programsDir, fileName(service.id)), { format: FORMAT, version: 1, service: portable });
    }
    for (const folder of push.folders) {
      writeRecord(path.join(foldersDir, fileName(folder.id)), { format: FORMAT, version: 1, folder });
    }
    for (const t of push.deleted) {
      const dir = t.kind === 'folder' ? foldersDir : programsDir;
      writeRecord(path.join(dir, fileName(t.id)), { format: FORMAT, version: 1, deleted: t });
    }

    // ── Bring in what is newer there ─────────────────────────────────────────
    const assets: Asset[] = [];
    const byPath = new Map(snapshot.assets.map((a) => [path.resolve(a.path), a]));
    const services: Service[] = pull.services.map(({ background, ...service }) => {
      if (!background) return { ...service, backgroundId: null };
      const key = path.resolve(background.path);
      let asset = byPath.get(key);
      if (!asset) {
        asset = {
          id: `ast_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          name: background.name,
          kind: background.kind,
          path: background.path,
          addedAt: new Date().toISOString(),
        };
        byPath.set(key, asset);
        assets.push(asset);
      }
      return { ...service, backgroundId: asset.id };
    });

    config.deleted = keepDeleted;
    config.lastSync = new Date().toISOString();
    lastError = null;
    saveConfig();

    const pushed = push.services.length + push.folders.length + push.deleted.length;
    const pulled = services.length + pull.folders.length + pull.removeServices.length + pull.removeFolders.length;
    return { ok: true, pull: { ...pull, services, assets }, pushed, pulled, info: syncInfo() };
  } catch (err) {
    lastError =
      err instanceof UserError
        ? err.message
        : 'No se pudo usar la carpeta compartida. Revisa que exista y que se pueda escribir en ella.';
    appendErrorLog('program sync failed', err instanceof Error ? (err.stack ?? err.message) : String(err));
    return { ok: false, info: syncInfo() };
  }
}

class UserError extends Error {}

// ── Reading the folder ──────────────────────────────────────────────────────

function readRemote(root: string): { services: SyncedService[]; folders: ServiceFolder[]; deleted: SyncTombstone[] } {
  const services = new Map<string, SyncedService>();
  const folders = new Map<string, ServiceFolder>();
  const deleted = new Map<string, SyncTombstone>();

  const keepNewest = <T extends { id: string }>(map: Map<string, T>, value: T, stamp: (v: T) => string) => {
    const have = map.get(value.id);
    if (!have || stamp(value) > stamp(have)) map.set(value.id, value);
  };

  for (const file of jsonFiles(path.join(root, 'programas'))) {
    const record = readRecord(file);
    if (!record) continue;
    if (isTombstone(record.deleted)) keepNewest(deleted, { ...record.deleted, kind: 'service' }, (t) => t.at);
    else if (isService(record.service)) keepNewest(services, resolveService(record.service, root), (s) => s.updatedAt);
  }
  for (const file of jsonFiles(path.join(root, 'carpetas'))) {
    const record = readRecord(file);
    if (!record) continue;
    if (isTombstone(record.deleted)) keepNewest(deleted, { ...record.deleted, kind: 'folder' }, (t) => t.at);
    else if (isFolder(record.folder)) keepNewest(folders, record.folder, (f) => f.updatedAt ?? f.createdAt);
  }

  return { services: [...services.values()], folders: [...folders.values()], deleted: [...deleted.values()] };
}

function jsonFiles(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.json') && !name.startsWith('.'))
      .map((name) => path.join(dir, name));
  } catch {
    return [];
  }
}

interface RecordFile {
  format?: string;
  service?: unknown;
  folder?: unknown;
  deleted?: unknown;
}

function readRecord(file: string): RecordFile | null {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as RecordFile;
    return raw && typeof raw === 'object' && raw.format === FORMAT ? raw : null;
  } catch {
    // Half-downloaded by the cloud drive: the next run reads it whole.
    return null;
  }
}

function resolveService(service: SyncedService, root: string): SyncedService {
  const resolve = (ref: string) =>
    ref.startsWith(SYNC_PREFIX) ? safeJoin(root, ref.slice(SYNC_PREFIX.length)) ?? ref : ref;
  return {
    ...service,
    cues: service.cues.map((cue) => (FILE_KINDS.has(cue.kind) ? { ...cue, ref: resolve(cue.ref) } : cue)),
    background: service.background && { ...service.background, path: resolve(service.background.path) },
  };
}

/** A relative path from a file someone else wrote, kept inside the root. */
function safeJoin(root: string, rel: string): string | null {
  const target = path.resolve(root, ...rel.split('/'));
  return isInside(root, target) ? target : null;
}

// ── Writing the folder ──────────────────────────────────────────────────────

/** Copy the program's files into `medios/` and point at them relatively. */
async function portableService(service: SyncedService, root: string, mediaDir: string): Promise<SyncedService> {
  const portable = async (ref: string): Promise<string> => {
    if (!ref || /^[a-z][a-z0-9+.-]*:\/\//i.test(ref)) return ref; // a URL
    const abs = path.resolve(ref);
    if (isInside(root, abs)) return SYNC_PREFIX + path.relative(root, abs).split(path.sep).join('/');
    if (!isAllowedPath(abs)) return ref;
    let stat: fs.Stats;
    try {
      stat = fs.statSync(abs);
    } catch {
      return ref; // missing here too; the other computer will say so
    }
    if (!stat.isFile()) return ref;
    const hash = crypto.createHash('sha1').update(`${abs}:${stat.size}`).digest('hex').slice(0, 8);
    const name = `${hash}-${path.basename(abs)}`;
    const dest = path.join(mediaDir, name);
    try {
      if (!fs.existsSync(dest) || fs.statSync(dest).size !== stat.size) {
        const tmp = `${dest}.tmp`;
        await fs.promises.copyFile(abs, tmp);
        await fs.promises.rename(tmp, dest);
      }
    } catch (err) {
      appendErrorLog(`program sync: could not copy ${abs}`, String(err));
      return ref;
    }
    return `${SYNC_PREFIX}medios/${name}`;
  };

  const cues: Cue[] = [];
  for (const cue of service.cues) {
    cues.push(FILE_KINDS.has(cue.kind) ? { ...cue, ref: await portable(cue.ref) } : cue);
  }
  const background = service.background && { ...service.background, path: await portable(service.background.path) };
  return { ...service, cues, ...(background ? { background } : {}) };
}

function fileName(id: string): string {
  return `${id.replace(/[^A-Za-z0-9_-]/g, '_')}.json`;
}

/** Write only when the contents changed, so the cloud drive has nothing to upload. */
function writeRecord(file: string, value: unknown): void {
  const json = JSON.stringify(value, null, 2);
  try {
    if (fs.readFileSync(file, 'utf8') === json) return;
  } catch {
    /* new file */
  }
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.tmp`);
  fs.writeFileSync(tmp, json, 'utf8');
  fs.renameSync(tmp, file);
}

// ── Validation: the snapshot and the folder are both untrusted ─────────────

function readSnapshot(raw: unknown): SyncSnapshot {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Partial<SyncSnapshot>;
  return {
    services: Array.isArray(value.services) ? value.services.filter(isService) : [],
    folders: Array.isArray(value.folders) ? value.folders.filter(isFolder) : [],
    assets: Array.isArray(value.assets) ? value.assets.filter(isAsset) : [],
  };
}

function isTombstone(value: unknown): value is SyncTombstone {
  const t = value as SyncTombstone;
  return !!t && typeof t.id === 'string' && typeof t.at === 'string' && (t.kind === 'service' || t.kind === 'folder');
}

function isService(value: unknown): value is SyncedService {
  const s = value as Service;
  return (
    !!s &&
    typeof s.id === 'string' &&
    typeof s.name === 'string' &&
    typeof s.updatedAt === 'string' &&
    Array.isArray(s.cues) &&
    s.cues.every((c) => !!c && typeof c.id === 'string' && typeof c.kind === 'string' && typeof c.ref === 'string')
  );
}

function isFolder(value: unknown): value is ServiceFolder {
  const f = value as ServiceFolder;
  return !!f && typeof f.id === 'string' && typeof f.name === 'string' && typeof f.createdAt === 'string';
}

function isAsset(value: unknown): value is Asset {
  const a = value as Asset;
  const kinds: AssetKind[] = ['image', 'video', 'audio', 'document'];
  return !!a && typeof a.id === 'string' && typeof a.path === 'string' && kinds.includes(a.kind);
}
