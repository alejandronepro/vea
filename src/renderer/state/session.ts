/**
 * Crash recovery.
 *
 * A service runs for an hour and the app is one power blip away from losing
 * where it was. The live position is written on every cue change, and on the
 * next launch the operator is offered the option to pick it back up — offered,
 * not applied, because an app that puts a slide on the projector by itself at
 * startup is worse than one that forgets.
 */

import type { SessionState } from '../../shared/schema';
import { DEFAULT_SESSION } from '../../shared/schema';
import { hydrate, persist } from './persist';
import { useLibrary } from './libraryStore';
import { expandCues } from '../domain/deck';
import { usePlayback } from './playbackStore';
import { toast } from './uiStore';
import { t } from '../lib/i18n';

/** Older than this and the service is over; there is nothing to resume. */
const STALE_AFTER_MS = 5 * 60 * 60 * 1000;

export function recordSession(state: SessionState): void {
  persist('session', state);
}

export function clearSession(): void {
  persist('session', DEFAULT_SESSION);
}

/**
 * Offer to resume, if a live service was interrupted recently.
 * Call once, after the library has hydrated.
 */
export async function offerSessionResume(): Promise<void> {
  const saved = await hydrate<SessionState>('session', DEFAULT_SESSION);
  if (!saved.serviceId || saved.cueIndex < 0) return;
  if (Date.now() - saved.savedAt > STALE_AFTER_MS) {
    clearSession();
    return;
  }

  const library = useLibrary.getState();
  const service = library.services.find((item) => item.id === saved.serviceId);
  if (!service || expandCues(service.cues, library.services).length === 0) {
    clearSession();
    return;
  }

  library.setActiveService(service.id);

  toast(`${service.name} — ${t('service.restored')}`, {
    action: {
      label: t('transport.goLive'),
      run: () => {
        void usePlayback
          .getState()
          .start(expandCues(service.cues, library.services), { kind: 'service', serviceId: service.id }, saved.cueIndex);
      },
    },
  });
}
