/**
 * English hymns the church loaded from its own file.
 *
 * Vea ships only the public-domain English hymns; the rest come from here. They
 * are laid over the shipped hymnal at startup and on every change, the same way
 * hand-corrected timing is.
 */

import { create } from 'zustand';
import type { ImportedHymn } from '../../shared/schema';
import { applyImportedHymns } from '../domain/hymnal';
import { parseHymnFile, type ImportResult } from '../domain/hymnImport';
import { hydrate, persist } from './persist';

interface HymnImportState {
  hymns: ImportedHymn[];
  init(): Promise<void>;
  /** Read a file's text and add its hymns. Returns what was read. */
  importText(text: string): ImportResult;
  clear(): void;
}

function valid(list: unknown): ImportedHymn[] {
  return Array.isArray(list)
    ? list.filter(
        (h): h is ImportedHymn =>
          !!h && Number.isInteger(h.number) && typeof h.title === 'string' && Array.isArray(h.stanzas),
      )
    : [];
}

export const useHymnImport = create<HymnImportState>((set, get) => {
  function commit(hymns: ImportedHymn[]): void {
    applyImportedHymns(hymns);
    set({ hymns });
    persist('hymns-imported', hymns);
  }

  return {
    hymns: [],

    async init() {
      const hymns = valid(await hydrate<unknown>('hymns-imported', []));
      applyImportedHymns(hymns);
      set({ hymns });
    },

    importText(text) {
      const result = parseHymnFile(text);
      if (!result.hymns.length) return result;
      // A second file adds to the first; the newer copy of a number wins.
      const merged = new Map(get().hymns.map((h) => [h.number, h]));
      for (const hymn of result.hymns) merged.set(hymn.number, hymn);
      commit([...merged.values()].sort((a, b) => a.number - b.number));
      return result;
    },

    clear() {
      commit([]);
    },
  };
});
