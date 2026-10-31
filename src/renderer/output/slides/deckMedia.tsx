/**
 * Videos and sounds embedded in a PowerPoint slide.
 *
 * Every window that paints the live slide plays its videos, muted, over the
 * slide's picture: the projector, the program monitor, the presenter view. The
 * sound is played once, by `DeckMediaHost` in the control window, the same way
 * a media cue's sound is only heard from one place. All of them follow the
 * same `mediaControl` state, so they start, pause and seek together.
 *
 * Until a video starts, nothing is drawn over the picture, which already shows
 * its poster frame in place, exactly as PowerPoint does.
 */

import { createContext, useContext, useEffect, useRef, useState, type RefObject } from 'react';
import type { DeckMedia, DeckMediaControl } from '../../../shared/types';
import { assetUrl } from '../../lib/assetUrl';
import { useSlideMedia } from '../../state/slideMedia';

/** True where slides are shown but nothing plays: the preview, "next", thumbnails. */
export const StillMedia = createContext(false);

/** Drive one media element from a slide's media settings and its control state. */
export function useDeckMediaElement(
  ref: RefObject<HTMLMediaElement | null>,
  media: DeckMedia,
  control: DeckMediaControl | null | undefined,
  onStart?: () => void,
  join?: () => { position: number; playing: boolean } | null,
): void {
  const applied = useRef<number | null>(null);
  const started = useRef(false);
  const finished = useRef(false);
  const onStartRef = useRef(onStart);
  onStartRef.current = onStart;

  const play = (element: HTMLMediaElement, fromTop: boolean) => {
    if (fromTop || !started.current || finished.current || element.ended) element.currentTime = media.trimStart;
    started.current = true;
    finished.current = false;
    void element.play().catch(() => undefined);
  };

  const apply = (element: HTMLMediaElement, command: DeckMediaControl) => {
    switch (command.command) {
      case 'play':
        play(element, false);
        break;
      case 'restart':
        play(element, true);
        break;
      case 'pause':
        element.pause();
        break;
      case 'seek':
        if (typeof command.at === 'number') {
          element.currentTime = Math.max(media.trimStart, command.at);
          finished.current = false;
        }
        break;
    }
  };

  // Settings and the end of a trimmed or looping clip.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.volume = Math.max(0, Math.min(1, media.volume));
    // A trimmed clip loops by hand, so the trim is kept on every pass.
    const plainLoop = media.loop && media.trimStart === 0 && media.trimEnd === 0;
    element.loop = plainLoop;

    const reachedEnd = () => {
      if (media.loop) {
        element.currentTime = media.trimStart;
        void element.play().catch(() => undefined);
      } else {
        element.pause();
        finished.current = true;
      }
    };
    const onTime = () => {
      if (media.trimEnd > 0 && Number.isFinite(element.duration) && element.currentTime >= element.duration - media.trimEnd) {
        reachedEnd();
      }
    };
    const onEnded = () => {
      if (!plainLoop) reachedEnd();
    };
    const onPlaying = () => onStartRef.current?.();
    element.addEventListener('timeupdate', onTime);
    element.addEventListener('ended', onEnded);
    element.addEventListener('playing', onPlaying);
    return () => {
      element.removeEventListener('timeupdate', onTime);
      element.removeEventListener('ended', onEnded);
      element.removeEventListener('playing', onPlaying);
    };
  }, [ref, media.volume, media.loop, media.trimStart, media.trimEnd]);

  // What the slide asks for when it appears, then each command once.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (applied.current === null) {
      applied.current = control?.id ?? 0;
      // A window that opens mid-clip (the presenter view, say) picks it up
      // where the sound is rather than starting it again.
      const joined = join?.();
      if (joined) {
        started.current = true;
        element.currentTime = joined.position;
        if (joined.playing) void element.play().catch(() => undefined);
        return;
      }
      if (media.trimStart > 0) element.currentTime = media.trimStart;
      if (control ? control.command !== 'pause' : media.autoplay) play(element, true);
      return;
    }
    if (!control || applied.current === control.id) return;
    applied.current = control.id;
    apply(element, control);
    // `apply` and `play` only close over `media`, which is fixed for a mounted clip.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [control?.id]);
}

/** A video over the slide's picture. Muted: the sound is `DeckMediaHost`'s. */
export function DeckMediaClip({ media, control }: { media: DeckMedia; control: DeckMediaControl | null | undefined }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [shown, setShown] = useState(false);
  useDeckMediaElement(ref, media, control, () => setShown(true), () => {
    const status = useSlideMedia.getState();
    return status.src === media.src && status.started ? { position: status.position, playing: status.playing } : null;
  });

  if (media.kind !== 'video') return null;

  const box = media.fullScreen
    ? { left: 0, top: 0, width: '100%', height: '100%', background: '#000', objectFit: 'contain' as const }
    : {
        left: `${media.x * 100}%`,
        top: `${media.y * 100}%`,
        width: `${media.w * 100}%`,
        height: `${media.h * 100}%`,
        objectFit: 'fill' as const,
      };

  return (
    <video
      ref={ref}
      src={assetUrl(media.src)}
      data-deck-media=""
      muted
      playsInline
      preload="auto"
      style={{ position: 'absolute', ...box, opacity: shown ? 1 : 0, display: 'block' }}
    />
  );
}

/** Whether a slide has media that waits for a press, and has not had it yet. */
export function waitsForPress(media: DeckMedia[] | undefined, control: DeckMediaControl | null | undefined): boolean {
  return !!media?.some((m) => !m.autoplay) && !control;
}

export function useStillMedia(): boolean {
  return useContext(StillMedia);
}
