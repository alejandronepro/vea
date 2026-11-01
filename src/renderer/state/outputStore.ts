/**
 * What is on the projector, and what is waiting to go there.
 *
 * One `OutputState` object fully describes the screen, which is what lets the
 * output window be closed, reopened, or reloaded mid-service and come back
 * showing exactly the same slide.
 */

import { create } from 'zustand';
import type {
  Cue,
  EffectFrame,
  ImageSlideData,
  MediaSlideData,
  OutputState,
  SlidePayload,
  TickerSettings,
} from '../../shared/types';
import { DEFAULT_SETTINGS } from '../../shared/schema';
import { currentSettings, useSettings } from './settingsStore';

/** A slide plus the words the operator would use for it. */
export interface Staged {
  slide: SlidePayload;
  label: string;
  /**
   * The cue this slide came from. Taking it loads that cue into the playback
   * engine, so the operator lands on a running deck — with its backing track —
   * rather than on a single painted frame.
   */
  cue?: Cue;
  slideIndex: number;
}

interface OutputStore {
  live: OutputState;
  staged: Staged | null;
  /** Bumped when a take happens, so the program monitor can flash once. */
  takeSignal: number;

  send(slide: SlidePayload, label: string): void;
  stage(staged: Staged): void;
  /**
   * Clear the staged slide and report it. Putting it on air is the caller's
   * job — a staged cue goes through the playback engine, not through `send`.
   */
  take(): Staged | null;
  discard(): void;
  clear(): void;

  setBackdrop(backdrop: ImageSlideData | MediaSlideData | null, kind: 'image' | 'media' | null): void;
  /** Put an overlay effect over the background, or take it off with null. */
  setEffect(effect: EffectFrame | null): void;
  setBlack(black: boolean): void;
  setFreeze(freeze: boolean): void;
  /** Change the announcements ticker, save it, and put it on the screen. */
  setTicker(patch: Partial<TickerSettings>): void;
  /** Re-send with the current theme and clock after a settings change. */
  refreshTheme(): void;
  /** Label of whatever is live, for the transport and the program monitor. */
  liveLabel: string;
}

const BLANK: SlidePayload = { kind: 'blank', data: null };

function baseState(): OutputState {
  const settings = currentSettings() ?? DEFAULT_SETTINGS;
  return {
    slide: BLANK,
    backdrop: null,
    backdropKind: null,
    black: false,
    freeze: false,
    theme: settings.theme,
    clock: settings.clock,
    ticker: settings.ticker,
    effect: null,
    revision: 0,
  };
}

function push(state: OutputState): OutputState {
  window.vea?.pushOutput(state);
  return state;
}

export const useOutput = create<OutputStore>((set, get) => ({
  live: baseState(),
  staged: null,
  takeSignal: 0,
  liveLabel: '',

  send(slide, label) {
    const settings = currentSettings();
    const next: OutputState = {
      ...get().live,
      slide,
      // Sending a slide always lifts Black: the operator pressed a thing and
      // expects to see it. Freeze is a deliberate hold, so it stays.
      black: false,
      theme: settings.theme,
      clock: settings.clock,
      ticker: settings.ticker,
      revision: get().live.revision + 1,
    };
    set({ live: push(next), liveLabel: label });
  },

  stage(staged) {
    set({ staged });
  },

  take() {
    const staged = get().staged;
    if (!staged) return null;
    set({ staged: null, takeSignal: get().takeSignal + 1 });
    return staged;
  },

  discard() {
    set({ staged: null });
  },

  clear() {
    const next: OutputState = {
      ...get().live,
      slide: BLANK,
      freeze: false,
      revision: get().live.revision + 1,
    };
    set({ live: push(next), liveLabel: '' });
  },

  setBackdrop(backdrop, kind) {
    const next: OutputState = {
      ...get().live,
      backdrop,
      backdropKind: kind,
      revision: get().live.revision + 1,
    };
    set({ live: push(next) });
  },

  setEffect(effect) {
    const next: OutputState = { ...get().live, effect, revision: get().live.revision + 1 };
    set({ live: push(next) });
  },

  setBlack(black) {
    const next: OutputState = { ...get().live, black, revision: get().live.revision + 1 };
    set({ live: push(next) });
  },

  setFreeze(freeze) {
    const next: OutputState = { ...get().live, freeze, revision: get().live.revision + 1 };
    set({ live: push(next) });
  },

  setTicker(patch) {
    const ticker = { ...currentSettings().ticker, ...patch };
    useSettings.getState().update({ ticker });
    const next: OutputState = { ...get().live, ticker, revision: get().live.revision + 1 };
    set({ live: push(next) });
  },

  refreshTheme() {
    const settings = currentSettings();
    const next: OutputState = {
      ...get().live,
      theme: settings.theme,
      clock: settings.clock,
      ticker: settings.ticker,
      revision: get().live.revision + 1,
    };
    set({ live: push(next) });
  },
}));

/** True when the screen is showing something other than black. */
export function isOnAir(state: OutputState): boolean {
  if (state.black) return false;
  return state.slide.kind !== 'blank' || state.backdrop !== null;
}
