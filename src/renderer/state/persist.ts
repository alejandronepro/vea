/**
 * Store persistence.
 *
 * Saves are debounced and coalesced per key, so dragging a cue through a
 * rundown writes once when the drag settles rather than on every frame. A save
 * still in flight when the window closes is flushed on `pagehide`.
 */

import type { StoreKey } from '../../shared/schema';
import { debounce } from '../lib/util';

type Saver = ((data: unknown) => void) & { flush: () => void };

const savers = new Map<StoreKey, Saver>();

export function persist(key: StoreKey, data: unknown): void {
  let saver = savers.get(key);
  if (!saver) {
    saver = debounce((value: unknown) => {
      void window.vea?.save(key, value).then((result) => {
        if (!result?.ok) console.error(`[vea] could not save ${key}:`, result?.error);
      });
    }, 400) as Saver;
    savers.set(key, saver);
  }
  saver(data);
}

export function flushAll(): void {
  savers.forEach((saver) => saver.flush());
}

export async function hydrate<T>(key: StoreKey, fallback: T): Promise<T> {
  try {
    const value = await window.vea?.load<T>(key);
    return (value ?? fallback) as T;
  } catch (err) {
    console.error(`[vea] could not load ${key}:`, err);
    return fallback;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushAll);
  window.addEventListener('beforeunload', flushAll);
}
