/**
 * Decks, with the operator kept informed.
 *
 * Rendering a PowerPoint takes a few seconds, longer through LibreOffice. That
 * wait happens once per file, ideally when it is added rather than when it is
 * sent, and it is never silent: a toast says it is working and how far along.
 */

import { create } from 'zustand';
import type { Cue, SlideDeck } from '../../shared/types';
import { fileCue, slidesCue } from '../domain/deck';
import { DeckError, cachedDeck, isDeckFile, openDeck } from '../domain/slides';
import { baseName } from '../lib/assetUrl';
import { t } from '../lib/i18n';
import { useLibrary } from './libraryStore';
import { toast } from './uiStore';

/** Fired on `window` with the source path once a deck has been rendered. */
export const DECK_READY = 'vea:deck-ready';

/**
 * Decks being prepared right now, by source path, so a programa row can show
 * its own progress instead of the operator waiting for it to appear. `total`
 * is 0 while the count is not known yet (PowerPoint renders in one go). A
 * failed deck keeps its sentence here until it is tried again.
 */
export type DeckProgress = { done: number; total: number; error?: undefined } | { error: string };
export const useDeckProgress = create<Record<string, DeckProgress>>(() => ({}));

function setProgress(path: string, value: DeckProgress | null): void {
  useDeckProgress.setState((state) => {
    const next = { ...state };
    if (value) next[path] = value;
    else delete next[path];
    return next;
  }, true);
}

const preparing = new Map<string, Promise<SlideDeck | null>>();

/** Render (or fetch) a deck, with progress and errors as toasts. */
export function ensureDeck(path: string): Promise<SlideDeck | null> {
  const running = preparing.get(path);
  if (running) return running;
  const job = prepare(path).finally(() => preparing.delete(path));
  preparing.set(path, job);
  return job;
}

async function prepare(path: string): Promise<SlideDeck | null> {
  const cached = await cachedDeck(path);
  if (cached) {
    setProgress(path, null);
    fillSlideCount(path, cached.slides.length);
    return cached;
  }

  const name = baseName(path);
  setProgress(path, { done: 0, total: 0 });
  toast(`${t('slides.preparing')} ${name}…`);
  try {
    const deck = await openDeck(path, (done, total) => {
      setProgress(path, { done, total });
      toast(`${t('slides.preparing')} ${name}… ${done}/${total}`);
    });
    setProgress(path, null);
    fillSlideCount(path, deck.slides.length);
    toast(`${name}: ${deck.slides.length} ${t('slides.ready')}`, { tone: 'good' });
    window.dispatchEvent(new CustomEvent(DECK_READY, { detail: path }));
    return deck;
  } catch (err) {
    // Main's detail is for the error log; the operator gets a sentence in
    // their language that says what to do.
    console.warn('[vea] deck could not be prepared', path, err);
    const text = deckErrorText(err);
    setProgress(path, { error: text });
    toast(`${name}: ${text}`, { tone: 'warn' });
    return null;
  }
}

/** Rows added before their deck was ready learn how many slides it has. */
function fillSlideCount(path: string, count: number): void {
  useLibrary.getState().setSlideCount(path, count);
}

function deckErrorText(err: unknown): string {
  const reason = err instanceof DeckError ? err.reason : 'failed';
  if (reason === 'no-converter') return t('slides.noConverter');
  if (reason === 'missing') return t('slides.missing');
  if (reason === 'unsupported') return t('slides.unsupported');
  return t('slides.failed');
}

/**
 * The cue for a file. A presentation is rendered first, so the cue knows its
 * slide count and sending it later is instant. Null when it could not be.
 */
export async function cueForFile(path: string, name?: string): Promise<Cue | null> {
  if (!isDeckFile(path)) return fileCue(path, name);
  const deck = await ensureDeck(path);
  return deck ? slidesCue(path, name, deck.slides.length) : null;
}

/**
 * The cue for a file, straight away. A presentation's row goes into the
 * programa now and fills in its slide count when the render finishes; the row
 * shows the progress meanwhile.
 */
export function cueForFileNow(path: string, name?: string): Cue {
  if (!isDeckFile(path)) return fileCue(path, name);
  void ensureDeck(path);
  return slidesCue(path, name);
}

/** Start rendering any decks among newly added files, one after another. */
export function warmDecks(paths: string[]): void {
  const decks = paths.filter(isDeckFile);
  if (decks.length === 0) return;
  void decks.reduce<Promise<unknown>>((chain, path) => chain.then(() => ensureDeck(path)), Promise.resolve());
}
