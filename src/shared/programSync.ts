/**
 * Program sync: the shapes and the one merge rule.
 *
 * A shared folder (Google Drive, OneDrive, Dropbox, a USB stick) holds one small
 * file per program and per folder, so two computers editing different programs
 * never touch the same file, and a cloud drive's "conflicted copy" is just one
 * more file to read. Deleting writes a tombstone file in place of the program,
 * so a delete at home also reaches the church.
 *
 * The rule: for each id, whatever happened last wins — an edit or a delete,
 * here or there. Pure, so it can be reasoned about without a disk.
 */

import type { Asset, AssetKind, Service, ServiceFolder } from './types';

export interface SyncTombstone {
  id: string;
  kind: 'service' | 'folder';
  /** ISO time of the delete. */
  at: string;
}

/** A program as written to the shared folder. */
export interface SyncedService extends Service {
  /** The background picture, carried by file since asset ids differ per computer. */
  background?: { name: string; kind: AssetKind; path: string };
}

/** What one side knows. */
export interface SyncSide {
  services: SyncedService[];
  folders: ServiceFolder[];
  deleted: SyncTombstone[];
}

/** What the control window sends: everything it has right now. */
export interface SyncSnapshot {
  services: Service[];
  folders: ServiceFolder[];
  assets: Asset[];
}

/** What the control window should change to match the folder. */
export interface SyncPull {
  services: Service[];
  folders: ServiceFolder[];
  removeServices: string[];
  removeFolders: string[];
  assets: Asset[];
}

/** What should be written to the folder. */
export interface SyncPush {
  services: SyncedService[];
  folders: ServiceFolder[];
  deleted: SyncTombstone[];
}

export interface ProgramSyncInfo {
  /** The folder chosen in Settings, or null when sync is off. */
  dir: string | null;
  /** Where Vea's files actually are inside it. */
  root: string | null;
  lastSync: string | null;
  /** Why the last run failed, in words for the operator. */
  error: string | null;
}

export type ProgramSyncResult =
  | { ok: true; pull: SyncPull; pushed: number; pulled: number; info: ProgramSyncInfo }
  | { ok: false; info: ProgramSyncInfo };

export function folderStamp(folder: ServiceFolder): string {
  return folder.updatedAt ?? folder.createdAt ?? '';
}

type Version<T> = { alive: true; at: string; value: T } | { alive: false; at: string };

function latest<T>(versions: (Version<T> | undefined)[]): Version<T> | undefined {
  let best: Version<T> | undefined;
  for (const v of versions) {
    if (!v) continue;
    // On a tie, keep the program: losing work is worse than an undeleted row.
    if (!best || v.at > best.at || (v.at === best.at && v.alive && !best.alive)) best = v;
  }
  return best;
}

/**
 * Merge one record type. Returns what to pull in, what to remove here, what to
 * write there, and the tombstones still worth keeping on this side.
 */
function mergeRecords<T extends { id: string }>(
  local: T[],
  remote: T[],
  localDeleted: SyncTombstone[],
  remoteDeleted: SyncTombstone[],
  stampOf: (value: T) => string,
): { pull: T[]; remove: string[]; push: T[]; tomb: SyncTombstone[]; keep: SyncTombstone[] } {
  const kind = localDeleted[0]?.kind ?? remoteDeleted[0]?.kind;
  const L = new Map(local.map((v) => [v.id, v]));
  const R = new Map(remote.map((v) => [v.id, v]));
  const LT = new Map(localDeleted.map((t) => [t.id, t]));
  const RT = new Map(remoteDeleted.map((t) => [t.id, t]));
  const ids = new Set([...L.keys(), ...R.keys(), ...LT.keys(), ...RT.keys()]);

  const out = { pull: [] as T[], remove: [] as string[], push: [] as T[], tomb: [] as SyncTombstone[], keep: [] as SyncTombstone[] };

  for (const id of ids) {
    const l = L.get(id);
    const r = R.get(id);
    const lt = LT.get(id);
    const rt = RT.get(id);
    const win = latest<T>([
      l && { alive: true, at: stampOf(l), value: l },
      r && { alive: true, at: stampOf(r), value: r },
      lt && { alive: false, at: lt.at },
      rt && { alive: false, at: rt.at },
    ]);
    if (!win) continue;

    if (win.alive) {
      if (win.value === l) {
        // Ours is newest. Write it unless the folder already has this version.
        if (!r || stampOf(r) !== stampOf(l)) out.push.push(l);
      } else {
        out.pull.push(win.value);
      }
    } else {
      if (l) out.remove.push(id);
      if (!rt || rt.at < win.at) out.tomb.push({ id, kind: lt?.kind ?? rt?.kind ?? kind ?? 'service', at: win.at });
      if (lt) out.keep.push(lt);
    }
  }
  return out;
}

/**
 * Merge this computer with the shared folder.
 *
 * `local.services` should already carry `background` for programs that have one,
 * and remote paths should already be resolved to this computer.
 */
export function mergeSync(
  local: SyncSide,
  remote: SyncSide,
): {
  pull: Omit<SyncPull, 'assets' | 'services'> & { services: SyncedService[] };
  push: SyncPush;
  keepDeleted: SyncTombstone[];
} {
  const svcTombs = (list: SyncTombstone[]) => list.filter((t) => t.kind === 'service');
  const fldTombs = (list: SyncTombstone[]) => list.filter((t) => t.kind === 'folder');

  const s = mergeRecords(
    local.services,
    remote.services,
    svcTombs(local.deleted),
    svcTombs(remote.deleted),
    (v) => v.updatedAt ?? '',
  );
  const f = mergeRecords(local.folders, remote.folders, fldTombs(local.deleted), fldTombs(remote.deleted), folderStamp);

  return {
    pull: { services: s.pull, folders: f.pull, removeServices: s.remove, removeFolders: f.remove },
    push: {
      services: s.push,
      folders: f.push,
      deleted: [
        ...s.tomb.map((t) => ({ ...t, kind: 'service' as const })),
        ...f.tomb.map((t) => ({ ...t, kind: 'folder' as const })),
      ],
    },
    keepDeleted: [...s.keep, ...f.keep],
  };
}
