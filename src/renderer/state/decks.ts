/**
 * Decks, with the operator kept informed.
 *
 * Rendering a PowerPoint takes a few seconds, longer through LibreOffice. That
 * wait happens once per file, ideally when it is added rather than when it is
 * sent, and it is never silent: a toast says it is working and how far along.
 */

import type { Cue, SlideDeck } from '../../shared/types';
import { fileCue, slidesCue } from '../domain/deck';
import { DeckError, cachedDeck, isDeckFile, openDeck } from '../domain/slides';
import { baseName } from '../lib/assetUrl';
import { t } from '../lib/i18n';
import { toast } from './uiStore';

/** Fired on `window` with the source path once a deck has been rendered. */
export const DECK_READY = 'vea:deck-ready';

/** Render (or fetch) a deck, with progress and errors as toasts. */
export async function ensureDeck(path: string): Promise<SlideDeck | null> {
  const cached = await cachedDeck(path);
  if (cached) return cached;

  const name = baseName(path);
  toast(`${t('slides.preparing')} ${name}…`);
  try {
    const deck = await openDeck(path, (done, total) =>
      toast(`${t('slides.preparing')} ${name}… ${done}/${total}`),
    );
    toast(`${name}: ${deck.slides.length} ${t('slides.ready')}`, { tone: 'good' });
    window.dispatchEvent(new CustomEvent(DECK_READY, { detail: path }));
    return deck;
  } catch (err) {
    // Main's detail is for the error log; the operator gets a sentence in
    // their language that says what to do.
    console.warn('[vea] deck could not be prepared', path, err);
    toast(`${name}: ${deckErrorText(err)}`, { tone: 'warn' });
    return null;
  }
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

/** Start rendering any decks among newly added files, one after another. */
export function warmDecks(paths: string[]): void {
  const decks = paths.filter(isDeckFile);
  if (decks.length === 0) return;
  void decks.reduce<Promise<unknown>>((chain, path) => chain.then(() => ensureDeck(path)), Promise.resolve());
}
