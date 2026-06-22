/**
 * Simple event bus for notifying the ControlBar about presentation events.
 * Lives in its own file to avoid circular dependencies between
 * ViewsContext and ControlBar.
 */

import type { PresentationPayload, ClockSettings } from '../../shared/types';

// ── Internal coordination events (not sent to IPC) ────────────────────────────

export interface BibleBrowseData {
  bookIdx: number;
  chapter: number;
  verseIndex: number;
  totalVerses: number;
  selectedCount: number;
  presenting: boolean;
}

/** Extended event type for the in-process event bus (superset of IPC payloads). */
export type BusEvent =
  | PresentationPayload
  | { type: 'bible-browse'; data: BibleBrowseData | null };

type Listener = (e: BusEvent) => void;

const listeners = new Set<Listener>();

/** Clock settings getter — set by the App component on settings change */
let clockSettingsGetter: (() => ClockSettings) | null = null;

export function setClockSettingsGetter(fn: () => ClockSettings) {
  clockSettingsGetter = fn;
}

/** Hymn lyric font size (rem) getter — set by the App component on settings change */
let hymnFontSizeGetter: (() => number) | null = null;

export function setHymnFontSizeGetter(fn: () => number) {
  hymnFontSizeGetter = fn;
}

export function notifyPresentation(payload: BusEvent) {
  listeners.forEach((fn) => fn(payload));
}

export function onPresentationEvent(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * Send payload to the presentation screen via IPC, injecting clock settings.
 * Also notifies the ControlBar via the event bus.
 * Use this from panels instead of calling window.veaAPI directly.
 */
export function sendToScreen(payload: PresentationPayload) {
  const clockSettings = clockSettingsGetter?.() ?? { show: false, position: 'top-right' as const };

  const withClock: PresentationPayload =
    payload.type === 'clear' || payload.type === 'settings'
      ? payload
      : ({ ...payload, data: { ...payload.data, _clockSettings: clockSettings } } as PresentationPayload);

  // Inject the hymn lyric font size onto hymn payloads (so the presentation window,
  // which doesn't share React context, renders at the configured size).
  if (withClock.type === 'hymn' && hymnFontSizeGetter) {
    withClock.data._hymnFontSize = hymnFontSizeGetter();
  }

  window.veaAPI?.sendToPresentation(withClock);
  notifyPresentation(payload);
}
