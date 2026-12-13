/**
 * Crash recovery.
 *
 * A service runs for an hour and the app is one power blip away from losing
 * where it was. The screen's position is written on every slide change, and on
 * the next launch the operator is offered the option to pick it back up —
 * offered, not applied, because an app that puts a slide on the projector by
 * itself at startup is worse than one that forgets.
 *
 * The offer is a card that stays above the monitor until it is answered or
 * something else goes on the screen. It used to be a five-second toast that
 * appeared while the opening animation was still up, so it was easy to miss
 * at exactly the moment the operator was most flustered.
 */

import { create } from 'zustand';
import type { Cue } from '../../shared/types';
import type { SessionState } from '../../shared/schema';
import { DEFAULT_SESSION } from '../../shared/schema';
import { hydrate, persist } from './persist';
import { useLibrary } from './libraryStore';
import { cueTitle, expandCues } from '../domain/deck';

/** Older than this and the service is over; there is nothing to resume. */
const STALE_AFTER_MS = 5 * 60 * 60 * 1000;

export interface ResumeOffer {
  /** The program, when the screen was running one. */
  serviceId: string | null;
  serviceName: string | null;
  /** A single pick from the library, when there was no program. */
  cue: Cue | null;
  cueIndex: number;
  slideIndex: number;
  /** What was on the screen, in the operator's words. */
  label: string;
  savedAt: number;
}

export const useResume = create<{ offer: ResumeOffer | null; dismiss(): void }>((set) => ({
  offer: null,
  dismiss: () => set({ offer: null }),
}));

export function recordSession(state: SessionState): void {
  persist('session', state);
}

export function clearSession(): void {
  persist('session', DEFAULT_SESSION);
}

/** Read what was saved and turn it into an offer, or null when there is none. */
export function offerFrom(saved: SessionState, now = Date.now()): ResumeOffer | null {
  if (!saved || saved.cueIndex < 0 || !saved.savedAt) return null;
  if (now - saved.savedAt > STALE_AFTER_MS) return null;

  if (saved.serviceId) {
    const library = useLibrary.getState();
    const service = library.services.find((item) => item.id === saved.serviceId);
    if (!service) return null;
    const deck = expandCues(service.cues, library.services);
    if (deck.length === 0) return null;
    const cue = deck[Math.min(saved.cueIndex, deck.length - 1)];
    return {
      serviceId: service.id,
      serviceName: service.name,
      cue: null,
      cueIndex: saved.cueIndex,
      slideIndex: saved.slideIndex,
      label: saved.label || cueTitle(cue),
      savedAt: saved.savedAt,
    };
  }

  if (!saved.cue) return null;
  return {
    serviceId: null,
    serviceName: null,
    cue: saved.cue,
    cueIndex: 0,
    slideIndex: saved.slideIndex,
    label: saved.label || cueTitle(saved.cue),
    savedAt: saved.savedAt,
  };
}

/**
 * Offer to resume, if the screen was interrupted recently.
 * Call once, after the library has hydrated.
 */
export async function offerSessionResume(): Promise<void> {
  const saved = await hydrate<SessionState>('session', DEFAULT_SESSION);
  const offer = offerFrom(saved);
  if (!offer) {
    if (saved.cueIndex >= 0) clearSession();
    return;
  }
  if (offer.serviceId) useLibrary.getState().setActiveService(offer.serviceId);
  useResume.setState({ offer });
}
