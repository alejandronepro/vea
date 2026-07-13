/**
 * Simple event bus for notifying the ControlBar about presentation events.
 * Lives in its own file to avoid circular dependencies between
 * ViewsContext and ControlBar.
 */

import type { PresentationPayload, ClockSettings } from '../../shared/types';
import { flyTo } from './flyTo';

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

// ── Preview / Program staging ─────────────────────────────────────────────────
//
// In "preview" mode, ad-hoc present actions are staged to the Preview monitor
// instead of going straight to the live Output. The operator reviews the staged
// slide and then "takes" it to Output. Navigation of content that is already live
// (same content identity) keeps flowing straight to Output, so live control is
// never interrupted.

export type PresentMode = 'direct' | 'preview';

let presentModeGetter: (() => PresentMode) | null = null;
export function setPresentModeGetter(fn: () => PresentMode) { presentModeGetter = fn; }
export function getPresentMode(): PresentMode { return presentModeGetter?.() ?? 'direct'; }

/** Stable content-identity key — used to tell "navigate live content" from "stage something new". */
function payloadKey(p: PresentationPayload): string {
  const d = p.data as Record<string, unknown> | null;
  switch (p.type) {
    case 'hymn':       return `hymn:${d?.number}`;
    case 'bible':      return `bible:${d?.bookIdx}:${d?.chapter}`;
    case 'background': return `background:${d?.src ?? d?.name ?? ''}`;
    case 'media':      return 'media';
    case 'countdown':  return 'countdown';
    case 'message':    return 'message';
    default:           return p.type;
  }
}

/** Identity of the content currently shown on the live Output (null when cleared). */
let liveKey: string | null = null;

let stagedPreview: PresentationPayload | null = null;
const previewListeners = new Set<(p: PresentationPayload | null) => void>();

export function onPreviewEvent(fn: (p: PresentationPayload | null) => void): () => void {
  previewListeners.add(fn);
  return () => { previewListeners.delete(fn); };
}

function notifyPreview() { previewListeners.forEach((fn) => fn(stagedPreview)); }

export function getStagedPreview(): PresentationPayload | null { return stagedPreview; }
export function hasStagedPreview(): boolean { return stagedPreview !== null; }

export function stageToPreview(payload: PresentationPayload) {
  stagedPreview = payload;
  notifyPreview();
}

export function clearPreview() {
  if (stagedPreview) {
    stagedPreview = null;
    notifyPreview();
    // Distinct from a "take" — lets panels (e.g. HymnalPanel) drop their staged badge.
    window.dispatchEvent(new CustomEvent('vea:preview-discarded'));
  }
}

/** Push the staged preview slide to the live Output. */
export function takePreviewToLive() {
  if (!stagedPreview) return;
  const p = stagedPreview;
  // Visual cue: the staged thumbnail flies up into the Output monitor.
  flyTo(
    document.querySelector('[data-fly-target="preview"]') as HTMLElement | null,
    document.querySelector('[data-fly-target="output"]')
  );
  stagedPreview = null;
  notifyPreview();
  sendToScreen(p, { force: true });
  // Let panels with deferred side-effects (e.g. hymn audio) react to the take.
  window.dispatchEvent(new CustomEvent('vea:preview-taken', { detail: p }));
}

/**
 * Send payload to the presentation screen via IPC, injecting clock settings.
 * Also notifies the ControlBar via the event bus.
 * Use this from panels instead of calling window.veaAPI directly.
 *
 * In "preview" mode a fresh present action is staged to the Preview monitor;
 * pass `{ force: true }` (used by Take and by live-content navigation) to send
 * straight to Output.
 */
export function sendToScreen(payload: PresentationPayload, opts?: { force?: boolean }) {
  const isControl = payload.type === 'clear' || payload.type === 'settings';
  const key = isControl ? null : payloadKey(payload);

  // Route to the Preview monitor when staging is on and this isn't already-live content.
  if (getPresentMode() === 'preview' && !opts?.force && !isControl && key !== liveKey) {
    stageToPreview(payload);
    return;
  }

  // Going live — track what's on Output so its navigation keeps flowing through.
  if (payload.type === 'clear') liveKey = null;
  else if (!isControl) liveKey = key;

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
