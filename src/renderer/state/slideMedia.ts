/**
 * How the live slide's video is doing, as heard from the control window.
 *
 * `DeckMediaHost` plays the sound of a PowerPoint slide's media and reports
 * here, so the transport bar and the presenter view can show play/pause and
 * the time without reaching into a window's video elements.
 */

import { create } from 'zustand';
import type { DeckMedia, SlidePayload } from '../../shared/types';

export interface SlideMediaStatus {
  /** The file being reported on, or null when the live slide has none. */
  src: string | null;
  started: boolean;
  playing: boolean;
  /** Seconds, from the start of the file. */
  position: number;
  duration: number;
}

export const IDLE: SlideMediaStatus = { src: null, started: false, playing: false, position: 0, duration: 0 };

export const useSlideMedia = create<SlideMediaStatus>(() => IDLE);

/** The media of a slide, when it is a PowerPoint slide that has any. */
export function slideMediaOf(slide: SlidePayload | null | undefined): DeckMedia[] {
  return slide?.kind === 'deck' ? (slide.data.media ?? []) : [];
}
