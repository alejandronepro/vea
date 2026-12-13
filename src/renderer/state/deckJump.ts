import { create } from 'zustand';
import type { DeckLinkTarget } from '../../shared/types';
import { usePlayback } from './playbackStore';

/**
 * Following a button on a PowerPoint slide.
 *
 * A jump moves the cursor of the deck on screen, as a slide chip does. After a
 * jump to a given slide, "Volver" offers the way back, because a button pressed
 * by mistake on a monitor is easy to do and hard to undo by counting slides.
 */

interface Back {
  cueId: string;
  /** The slide the jump left. */
  slideIndex: number;
}

export const useDeckJump = create<{ back: Back | null }>(() => ({ back: null }));

/** The slide shown before this one in the same deck: PowerPoint's "Last slide viewed". */
let lastViewed: { cueId: string; slideIndex: number } | null = null;
let shown: { cueId: string; slideIndex: number } | null = null;

usePlayback.subscribe((state) => {
  const cueId = state.current?.cue.id ?? null;
  if (!cueId) {
    shown = lastViewed = null;
    if (useDeckJump.getState().back) useDeckJump.setState({ back: null });
    return;
  }
  if (shown && shown.cueId === cueId && shown.slideIndex === state.slideIndex) return;
  lastViewed = shown && shown.cueId === cueId ? shown : null;
  shown = { cueId, slideIndex: state.slideIndex };
  const back = useDeckJump.getState().back;
  // Another item, or back where the jump started: nothing left to go back to.
  if (back && (back.cueId !== cueId || back.slideIndex === state.slideIndex)) useDeckJump.setState({ back: null });
});

export function followDeckLink(to: DeckLinkTarget): void {
  const playback = usePlayback.getState();
  const current = playback.current;
  if (!current) return;
  const from = playback.slideIndex;
  const last = current.slides.length - 1;

  if (to === 'next') return void playback.next();
  if (to === 'previous') return void playback.previous();
  const target =
    to === 'first' ? 0 : to === 'last' ? last : to === 'back' ? (lastViewed?.slideIndex ?? null) : to;
  if (target === null || target < 0 || target > last || target === from) return;

  useDeckJump.setState({ back: { cueId: current.cue.id, slideIndex: from } });
  void playback.goToSlide(target);
}

export function goBackFromJump(): void {
  const back = useDeckJump.getState().back;
  const playback = usePlayback.getState();
  if (!back || playback.current?.cue.id !== back.cueId) return;
  useDeckJump.setState({ back: null });
  void playback.goToSlide(back.slideIndex);
}
