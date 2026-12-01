/**
 * Durable JSON store.
 *
 * Writes go to a temp file that is fsync'd and then renamed over the target, so
 * a crash mid-write leaves either the old file or the new one — never a
 * truncated one. The previous good copy is kept as `<key>.bak`, and a load that
 * hits corrupt JSON falls back to it before falling back to defaults.
 */

import fs from 'fs';
import path from 'path';
import { dataDir, ensureDir, legacyDataDir } from './paths';
import {
  DEFAULTS,
  LEGACY_SOURCES,
  SCHEMA_VERSION,
  isStoreKey,
  migrate,
  type Envelope,
  type StoreKey,
} from '../shared/schema';

let migratedFromLegacy = false;

export function didMigrateFromLegacy(): boolean {
  return migratedFromLegacy;
}

function filePath(key: StoreKey): string {
  return path.join(dataDir(), `${key}.json`);
}

function backupPath(key: StoreKey): string {
  return path.join(dataDir(), `${key}.bak`);
}

function readJSON(file: string): unknown | undefined {
  try {
    const raw = fs.readFileSync(file, 'utf-8');
    if (!raw.trim()) return undefined;
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** Write `contents` to `file` atomically. Throws on failure. */
function writeAtomic(file: string, contents: string): void {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, contents, 'utf-8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

/** Unwrap an envelope, running migrations when the file is from an older build. */
function unwrap(key: StoreKey, raw: unknown): unknown | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const env = raw as Partial<Envelope<unknown>>;
  if (typeof env.version !== 'number' || !('data' in env)) return undefined;
  if (env.version === SCHEMA_VERSION) return env.data;
  if (env.version > SCHEMA_VERSION) {
    // Written by a newer build. Refuse rather than silently downgrade.
    return undefined;
  }
  return migrate(key, env.data, env.version);
}

/**
 * The data inside a stored file's envelope, migrated to this build's shape, or
 * undefined when it is not one or a newer build wrote it. For restoring a
 * backup, which holds the same envelopes the store writes.
 */
export function readEnvelope(key: StoreKey, raw: unknown): unknown | undefined {
  return unwrap(key, raw);
}

export function load(key: string): unknown {
  if (!isStoreKey(key)) throw new Error(`Unknown store key: ${String(key)}`);

  const primary = unwrap(key, readJSON(filePath(key)));
  if (primary !== undefined) return primary;

  const backup = unwrap(key, readJSON(backupPath(key)));
  if (backup !== undefined) {
    console.warn(`[vea] ${key}.json was unreadable; recovered from backup`);
    return backup;
  }

  const legacy = loadLegacy(key);
  if (legacy !== undefined) {
    migratedFromLegacy = true;
    // Persist the import so the 1.x files are only read once.
    try {
      save(key, legacy);
    } catch {
      /* the in-memory value is still good for this session */
    }
    return legacy;
  }

  return DEFAULTS[key];
}

/**
 * While a backup is being restored, the control window still holds the old
 * data and saves it as it closes. Those saves are dropped so they cannot write
 * over what was just restored.
 */
let frozen = false;

export function freezeStore(): void {
  frozen = true;
}

export function save(key: string, data: unknown): void {
  if (!isStoreKey(key)) throw new Error(`Unknown store key: ${String(key)}`);
  if (frozen) return;

  const envelope: Envelope<unknown> = { version: SCHEMA_VERSION, data };
  const json = JSON.stringify(envelope, null, 2);

  // Roll the current file to .bak before replacing it.
  const target = filePath(key);
  if (fs.existsSync(target)) {
    try {
      fs.copyFileSync(target, backupPath(key));
    } catch {
      /* a missing backup is not worth failing the save over */
    }
  }
  writeAtomic(target, json);
}

/**
 * Read a 1.x file (bare JSON, different filenames) and run it through the
 * migration chain. Returns undefined when there is nothing to import.
 */
function loadLegacy(key: StoreKey): unknown | undefined {
  const source = LEGACY_SOURCES[key];
  if (!source) return undefined;

  const file = path.join(legacyDataDir(), `${source}.json`);
  const raw = readJSON(file);
  if (raw === undefined) return undefined;

  // A 1.x file has no envelope. If it does have one, it is a 2.x file we
  // already handled above, so skip it.
  if (raw && typeof raw === 'object' && 'version' in (raw as object) && 'data' in (raw as object)) {
    return undefined;
  }

  console.log(`[vea] importing 1.x data from ${source}.json -> ${key}`);
  return migrate(key, raw, 1);
}

/** Append a line to the crash log next to the data folder. */
export function appendErrorLog(message: string, stack?: string): void {
  try {
    ensureDir(dataDir());
    const line = `[${new Date().toISOString()}] ${message}\n${stack ? `${stack}\n` : ''}`;
    fs.appendFileSync(path.join(dataDir(), 'errors.log'), line, 'utf-8');
  } catch {
    /* logging must never throw */
  }
}
