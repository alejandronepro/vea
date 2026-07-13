/**
 * Shared audio helpers for hymn playback.
 *
 * Both presentation engines (the ad-hoc `HymnalPanel` and the live-rundown
 * `ViewsContext`) route their stops through `fadeOutAudio` so a hymn never ends
 * on a cold cut — the track eases out over a few hundred milliseconds while the
 * next slide/item takes over.
 */

interface FadeHandle { raf: number | null; }

/** Per-element fade bookkeeping so a new fade cancels an in-flight one. */
const fades = new WeakMap<HTMLAudioElement, FadeHandle>();

/**
 * Smoothly ramp an audio element's volume to zero, then pause it.
 * Safe to call on an already paused/ended element (no-op). The element is left
 * paused with volume restored to 1 so it can be reused or garbage-collected.
 */
export function fadeOutAudio(audio: HTMLAudioElement | null, ms = 600): void {
  if (!audio) return;

  // Nothing to fade — just make sure it's stopped and volume is reset.
  if (audio.paused || audio.ended) {
    audio.pause();
    audio.volume = 1;
    return;
  }

  // Cancel any fade already running on this element.
  const existing = fades.get(audio);
  if (existing?.raf != null) cancelAnimationFrame(existing.raf);

  // Respect reduced-motion: cut (but still clean) rather than animate.
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || ms <= 0) {
    audio.pause();
    audio.volume = 1;
    fades.delete(audio);
    return;
  }

  const startVol = audio.volume;
  const start = performance.now();
  const handle: FadeHandle = { raf: null };
  fades.set(audio, handle);

  const step = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    audio.volume = Math.max(0, startVol * (1 - t));
    if (t < 1) {
      handle.raf = requestAnimationFrame(step);
    } else {
      audio.pause();
      audio.volume = 1; // restore for reuse
      fades.delete(audio);
    }
  };
  handle.raf = requestAnimationFrame(step);
}
