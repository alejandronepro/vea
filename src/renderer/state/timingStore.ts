/**
 * Hand-corrected hymn timing.
 *
 * The generated marks come from forced alignment against the sung recordings,
 * and a few hymns land lines early or late. The operator re-times those in the
 * hymnal's timing editor; the result is kept here, per hymn, and laid over the
 * generated data at startup and on every change.
 */

import { create } from 'zustand';
import type { HymnTimingOverrides } from '../../shared/schema';
import { applyTimingOverrides } from '../domain/hymnal';
import { hydrate, persist } from './persist';

interface TimingState {
  overrides: HymnTimingOverrides;
  init(): Promise<void>;
  save(number: number, marks: number[]): void;
  /** Drop the correction and go back to the generated marks. */
  reset(number: number): void;
}

export const useTiming = create<TimingState>((set, get) => {
  function commit(overrides: HymnTimingOverrides): void {
    applyTimingOverrides(overrides);
    set({ overrides });
    persist('hymn-timing', overrides);
  }

  return {
    overrides: {},

    async init() {
      const overrides = await hydrate<HymnTimingOverrides>('hymn-timing', {});
      applyTimingOverrides(overrides);
      set({ overrides });
    },

    save(number, marks) {
      commit({ ...get().overrides, [number]: marks });
    },

    reset(number) {
      const { [number]: _dropped, ...rest } = get().overrides;
      void _dropped;
      commit(rest);
    },
  };
});
