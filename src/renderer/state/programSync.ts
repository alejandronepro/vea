/**
 * Program sync, the control window half.
 *
 * Runs when Vea opens, a few seconds after the operator changes a program,
 * whenever the window comes back to the front, and once a minute — the last one
 * is what makes a program saved at home appear at church without anyone
 * touching anything. Main does the disk work and the merge; this side sends
 * what it has and takes in what was newer.
 */

import { useEffect } from 'react';
import { create } from 'zustand';
import type { ProgramSyncInfo, SyncTombstone } from '../../shared/programSync';
import type { Service, ServiceFolder } from '../../shared/types';
import { useLibrary } from './libraryStore';

const AFTER_EDIT_MS = 3000;
const POLL_MS = 60_000;

interface ProgramSyncState {
  info: ProgramSyncInfo | null;
  busy: boolean;
  /** What the last good run did, for the settings line. */
  last: { pushed: number; pulled: number } | null;
  choose(): Promise<void>;
  stop(): Promise<void>;
  syncNow(): Promise<void>;
}

let applying = false;
/** Deleted here this session: a run already in flight must not bring them back. */
const deletedHere = new Set<string>();
let again = false;

async function run(): Promise<void> {
  const state = useProgramSync.getState();
  if (!state.info?.dir || !window.vea?.syncRun) return;
  if (state.busy) {
    again = true;
    return;
  }
  useProgramSync.setState({ busy: true });
  try {
    const { services, folders, assets } = useLibrary.getState();
    const result = await window.vea.syncRun({ services, folders, assets });
    if (result.ok) {
      applying = true;
      try {
        const pull = result.pull;
        useLibrary.getState().applySync({
          ...pull,
          services: pull.services.filter((s) => !deletedHere.has(s.id)),
          folders: pull.folders.filter((f) => !deletedHere.has(f.id)),
        });
      } finally {
        applying = false;
      }
      useProgramSync.setState({ last: { pushed: result.pushed, pulled: result.pulled } });
    }
    useProgramSync.setState({ info: result.info });
  } catch (err) {
    console.error('[vea] program sync failed:', err);
  } finally {
    useProgramSync.setState({ busy: false });
    if (again) {
      again = false;
      void run();
    }
  }
}

export const useProgramSync = create<ProgramSyncState>((set) => ({
  info: null,
  busy: false,
  last: null,
  async choose() {
    const info = await window.vea.syncChoose();
    set({ info, last: null });
    void run();
  },
  async stop() {
    set({ info: await window.vea.syncStop(), last: null });
  },
  syncNow: run,
}));

let timer: ReturnType<typeof setTimeout> | null = null;
function soon(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void run();
  }, AFTER_EDIT_MS);
}

/** Ids that left the list by the operator's hand become tombstones. */
function deletions(
  next: { services: Service[]; folders: ServiceFolder[] },
  prev: { services: Service[]; folders: ServiceFolder[] },
): SyncTombstone[] {
  const at = new Date().toISOString();
  const gone = <T extends { id: string }>(a: T[], b: T[]) => {
    const keep = new Set(a.map((x) => x.id));
    return b.filter((x) => !keep.has(x.id)).map((x) => x.id);
  };
  return [
    ...gone(next.services, prev.services).map((id) => ({ id, kind: 'service' as const, at })),
    ...gone(next.folders, prev.folders).map((id) => ({ id, kind: 'folder' as const, at })),
  ];
}

/** Mounted once, at the App root, after the library has loaded. */
export function useProgramSyncEngine(ready: boolean): void {
  useEffect(() => {
    if (!ready || !window.vea?.syncInfo) return;
    let cancelled = false;

    void window.vea.syncInfo().then((info) => {
      if (cancelled) return;
      useProgramSync.setState({ info });
      void run();
    });

    const unsubscribe = useLibrary.subscribe((next, prev) => {
      if (next.services === prev.services && next.folders === prev.folders) return;
      if (applying || !useProgramSync.getState().info?.dir) return;
      const deleted = deletions(next, prev);
      if (deleted.length) {
        deleted.forEach((t) => deletedHere.add(t.id));
        void window.vea.syncNoteDeleted(deleted);
      }
      // Put back by undo: its own again.
      for (const s of next.services) deletedHere.delete(s.id);
      for (const f of next.folders) deletedHere.delete(f.id);
      soon();
    });

    const poll = setInterval(() => void run(), POLL_MS);
    const onFocus = () => void run();
    window.addEventListener('focus', onFocus);

    return () => {
      cancelled = true;
      unsubscribe();
      clearInterval(poll);
      window.removeEventListener('focus', onFocus);
    };
  }, [ready]);
}
