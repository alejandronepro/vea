/**
 * Avisos en bucle: saved notices shown one after another before the service.
 *
 * It is not a second engine. Each notice goes up through the one engine as a
 * quick send, the same as pressing Enviar on it, and a timer picks the next.
 * The loop steps aside the moment the operator puts anything else on the
 * screen, presses Terminar, or the start time comes.
 */
import { create } from 'zustand';
import type { Cue } from '../../shared/types';
import { usePlayback } from './playbackStore';
import { useOutput } from './outputStore';

interface LoopState {
  running: boolean;
  /** Position in `cues` of what is on screen. */
  index: number;
  cues: Cue[];
  /** "HH:MM" the loop ends at, or '' to run until stopped. */
  until: string;
  start(cues: Cue[], seconds: number, until: string): void;
  stop(): void;
}

let timer: ReturnType<typeof setInterval> | null = null;
let unwatch: (() => void) | null = null;
/** The cue id the loop last sent; anything else on screen means the operator took over. */
let expected: string | null = null;
let sending = false;

/** Milliseconds from now until "HH:MM" today, or null if it has passed or is not set. */
export function msUntil(time: string, now = new Date()): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const at = new Date(now);
  at.setHours(Number(match[1]), Number(match[2]), 0, 0);
  const ms = at.getTime() - now.getTime();
  return ms > 0 ? ms : null;
}

function halt(): void {
  if (timer !== null) clearInterval(timer);
  timer = null;
  unwatch?.();
  unwatch = null;
  expected = null;
}

export const useAnnouncementLoop = create<LoopState>((set, get) => {
  async function show(index: number): Promise<void> {
    const { cues } = get();
    const cue = cues[index % cues.length];
    if (!cue) return;
    sending = true;
    expected = cue.id;
    set({ index: index % cues.length });
    try {
      await usePlayback.getState().quickSend(cue);
    } finally {
      sending = false;
    }
  }

  return {
    running: false,
    index: 0,
    cues: [],
    until: '',

    start(cues, seconds, until) {
      halt();
      if (cues.length === 0) return;
      set({ running: true, cues, until, index: 0 });
      void show(0);
      timer = setInterval(() => {
        const { until: end } = get();
        // The start time has come: the room is about to see the program.
        if (end && msUntil(end) === null) {
          get().stop();
          usePlayback.getState().stop();
          return;
        }
        if (get().cues.length > 1) void show(get().index + 1);
      }, Math.max(3, seconds) * 1000);
      unwatch = usePlayback.subscribe((state) => {
        if (sending || !get().running) return;
        if (state.current?.cue.id !== expected) get().stop();
      });
    },

    stop() {
      halt();
      set({ running: false });
    },
  };
});

/** The screen going black or empty from elsewhere also ends the loop. */
useOutput.subscribe((state) => {
  const loop = useAnnouncementLoop.getState();
  if (loop.running && !sending && state.live.slide.kind === 'blank') loop.stop();
});
