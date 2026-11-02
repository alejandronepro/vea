/**
 * The hymn backing track.
 *
 * Exactly one <audio> element exists for the life of the app. 1.x created a new
 * one per hymn from two different places, which is how a stopped hymn could
 * keep playing under the next one. Reusing a single element means "stop" is
 * always total, and a hymn that starts while another is fading takes over
 * cleanly.
 */


const FADE_MS = 550;

export interface AudioSnapshot {
  hymnNumber: number | null;
  hasTrack: boolean;
  /** The hymn asked for a recording and none was found: slides move by hand. */
  missing: boolean;
  playing: boolean;
  /** Playback position in ms. */
  position: number;
  /** Track length in ms; 0 until metadata arrives. */
  duration: number;
}

type Listener = (snapshot: AudioSnapshot) => void;

let element: HTMLAudioElement | null = null;
let fadeFrame: number | null = null;
let onEnded: (() => void) | null = null;

let snapshot: AudioSnapshot = {
  hymnNumber: null,
  hasTrack: false,
  missing: false,
  playing: false,
  position: 0,
  duration: 0,
};

const listeners = new Set<Listener>();

function emit(patch: Partial<AudioSnapshot>): void {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((listener) => listener(snapshot));
}

export function subscribeAudio(listener: Listener): () => void {
  listeners.add(listener);
  listener(snapshot);
  return () => listeners.delete(listener);
}

export function audioSnapshot(): AudioSnapshot {
  return snapshot;
}

function ensureElement(): HTMLAudioElement {
  if (element) return element;

  const audio = new Audio();
  audio.preload = 'auto';

  audio.addEventListener('loadedmetadata', () => {
    emit({ duration: Number.isFinite(audio.duration) ? audio.duration * 1000 : 0 });
  });
  audio.addEventListener('timeupdate', () => emit({ position: audio.currentTime * 1000 }));
  audio.addEventListener('play', () => emit({ playing: true }));
  audio.addEventListener('pause', () => emit({ playing: false }));
  audio.addEventListener('ended', () => {
    emit({ playing: false });
    onEnded?.();
  });
  audio.addEventListener('error', () => {
    // A missing recording is ordinary: most installs have the instrumental set
    // only. Report it as "no track" rather than as a failure — but say so, or
    // the operator waits through silence for slides that will never move.
    // Said where the hymn is shown (its footer and the bar), not in a toast:
    // a toast sat over the program's live row, once for every hymn.
    emit({
      hasTrack: false,
      playing: false,
      duration: 0,
      missing: Boolean(audio.getAttribute('src')?.startsWith('vea-hymn://')),
    });
  });

  element = audio;
  return audio;
}

function cancelFade(): void {
  if (fadeFrame !== null) {
    cancelAnimationFrame(fadeFrame);
    fadeFrame = null;
  }
}

/** Load a hymn's recording and begin playing. Resolves once playback starts. */
export async function playHymn(
  number: number,
  track: 'instrumental' | 'sung',
  handlers: { onEnded?: () => void; startMs?: number } = {},
): Promise<boolean> {
  const audio = ensureElement();
  cancelFade();
  onEnded = handlers.onEnded ?? null;
  const startMs = Math.max(0, handlers.startMs ?? 0);

  audio.pause();
  audio.volume = 1;
  audio.currentTime = 0;
  audio.src = `vea-hymn://${track}/${number}`;
  // Set before playback begins, this becomes where playback begins: a hymn
  // sent from its third stanza starts there, rather than at the top for a
  // moment while a seek catches up.
  if (startMs > 0) audio.currentTime = startMs / 1000;

  emit({ hymnNumber: number, hasTrack: true, missing: false, playing: false, position: startMs, duration: 0 });

  try {
    await audio.play();
    return true;
  } catch {
    // Autoplay refusal or a missing file — the hymn still runs, just manually.
    emit({ hasTrack: false, playing: false });
    return false;
  }
}

export function resumeTrack(): void {
  const audio = element;
  if (!audio || !snapshot.hasTrack) return;
  cancelFade();
  audio.volume = 1;
  void audio.play().catch(() => undefined);
}

export function pauseTrack(): void {
  element?.pause();
}

export function toggleTrack(): void {
  if (snapshot.playing) pauseTrack();
  else resumeTrack();
}

export function seekTrack(ms: number): void {
  const audio = element;
  if (!audio || !snapshot.hasTrack) return;
  const seconds = Math.max(0, ms / 1000);
  const limit = Number.isFinite(audio.duration) ? audio.duration : seconds;
  audio.currentTime = Math.min(seconds, limit);
  emit({ position: audio.currentTime * 1000 });
}

/**
 * Stop, easing the volume down first so a hymn never ends on a cut. The element
 * is reset immediately in every other respect, so a track starting in the same
 * tick is unaffected by the fade still running.
 */
export function stopTrack(fade = true): void {
  const audio = element;
  onEnded = null;
  cancelFade();

  if (!audio) {
    emit({ hymnNumber: null, hasTrack: false, missing: false, playing: false, position: 0, duration: 0 });
    return;
  }

  const finish = () => {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    audio.volume = 1;
    emit({ hymnNumber: null, hasTrack: false, missing: false, playing: false, position: 0, duration: 0 });
  };

  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!fade || reduceMotion || audio.paused || audio.ended) {
    finish();
    return;
  }

  const from = audio.volume;
  const start = performance.now();
  const step = (now: number) => {
    // `now` is the frame's own timestamp, which can predate the call that
    // scheduled it. Unclamped, that made progress negative, asked for a volume
    // above 1, and threw — leaving the recording playing under a blank screen,
    // which is the one failure this fade exists to avoid.
    const progress = Math.min(1, Math.max(0, (now - start) / FADE_MS));
    audio.volume = Math.min(1, Math.max(0, from * (1 - progress)));
    if (progress < 1) {
      fadeFrame = requestAnimationFrame(step);
    } else {
      fadeFrame = null;
      finish();
    }
  };
  fadeFrame = requestAnimationFrame(step);
}
