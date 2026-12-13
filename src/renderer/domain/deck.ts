/**
 * Cues become slides here, and nowhere else.
 *
 * 1.x had two presentation engines — one inside the hymnal panel for ad-hoc
 * picks and one inside the rundown context for live services — which drifted
 * apart and fought over the same <audio> element. In 2.x there is a single
 * model: everything the operator can send is a cue, a one-off pick is a deck of
 * one, and this module is the only thing that knows how a cue becomes slides.
 */

import type {
  Cue,
  CueKind,
  CueOptions,
  Language,
  MessageSlideData,
  MessagePreset,
  Service,
  SlidePayload,
  SlideSet,
} from '../../shared/types';
import {
  compactVerses,
  decodeRef,
  formatRef,
  loadChapter,
  superscript,
  versionById,
  versionLabel,
  type BibleRef,
} from './bible';
import { getHymn, hymnSections, hymnSlides, type Hymn, type HymnSection } from './hymnal';
import { DEFAULT_COUNTDOWN_STYLE, DEFAULT_MESSAGE_STYLE } from '../../shared/schema';
import { baseName, kindOf } from '../lib/assetUrl';
import { clockTarget, uid } from '../lib/util';
import { isDeckFile, openDeck } from './slides';

export interface ResolvedCue {
  cue: Cue;
  slides: SlidePayload[];
  /** Present for hymn cues, so the transport can show sections and seek audio. */
  hymn?: Hymn;
  sections?: HymnSection[];
  /** Present for slide decks: speaker notes, one per slide. */
  notes?: string[];
}

const EMPTY: SlidePayload[] = [{ kind: 'blank', data: null }];

// ── Resolution ──────────────────────────────────────────────────────────────

/**
 * Bible cues need a fetch, so results are memoised on the exact inputs that
 * affect them. Hymn and media cues resolve synchronously but go through the
 * same cache so callers have one code path.
 */
const cache = new Map<string, ResolvedCue>();

function cacheKey(cue: Cue, language: Language): string {
  const o = cue.options ?? {};
  return [
    cue.kind,
    cue.ref,
    language,
    (o.versions ?? []).join('+'),
    o.combineVerses ? 'combined' : 'split',
    o.message ? JSON.stringify(o.message) : '',
    o.countdownStyle ? JSON.stringify(o.countdownStyle) : '',
    o.loop ? 'loop' : '',
    o.muted ? 'muted' : '',
    o.slideSet ? o.slideSet.updatedAt : '',
  ].join('|');
}

export function clearDeckCache(): void {
  cache.clear();
}

export async function resolveCue(
  cue: Cue,
  language: Language,
  defaultVersions: string[],
): Promise<ResolvedCue> {
  // A countdown carries the moment it ends and media carries a transport
  // command, so both must be rebuilt every time. Handing back a cached
  // countdown would put an already-expired clock on the screen.
  // A deck is checked against its file every time (main makes that cheap), so
  // an edited PowerPoint is re-rendered rather than shown stale.
  if (cue.kind === 'countdown' || cue.kind === 'media' || cue.kind === 'slides') {
    return build(cue, language, defaultVersions);
  }

  const key = cacheKey(cue, language);
  const hit = cache.get(key);
  if (hit) return { ...hit, cue };

  const resolved = await build(cue, language, defaultVersions);

  // Bound the cache: a long service plus a busy search session should not grow
  // without limit, and re-resolving is cheap.
  if (cache.size > 120) cache.clear();
  cache.set(key, resolved);
  return resolved;
}

async function build(
  cue: Cue,
  language: Language,
  defaultVersions: string[],
): Promise<ResolvedCue> {
  switch (cue.kind) {
    case 'hymn':
      return buildHymn(cue);
    case 'bible':
      return buildBible(cue, language, defaultVersions);
    case 'message':
      return { cue, slides: [buildMessage(cue.ref, cue.options)] };
    case 'countdown':
      return { cue, slides: [buildCountdown(cue)] };
    case 'media':
      return { cue, slides: [buildMedia(cue)] };
    case 'image':
      return { cue, slides: [buildImage(cue)] };
    case 'slides':
      return buildSlides(cue);
    case 'custom':
      return buildCustom(cue);
    case 'screen':
      return { cue, slides: [{ kind: 'screen', data: { id: cue.ref, name: cue.options?.presenter ?? cue.label } }] };
    default:
      return { cue, slides: EMPTY };
  }
}

function buildHymn(cue: Cue): ResolvedCue {
  const hymn = getHymn(parseInt(cue.ref, 10));
  if (!hymn) return { cue, slides: EMPTY };

  const source = hymnSlides(hymn);
  const slides: SlidePayload[] = source.map((slide, index) => ({
    kind: 'hymn',
    data: {
      number: hymn.number,
      title: hymn.title,
      reference: hymn.bibleReference,
      content: slide.content,
      variant: slide.variant,
      marker: slide.marker,
      index,
      total: source.length,
    },
  }));

  return { cue, slides, hymn, sections: hymnSections(source) };
}

async function buildBible(
  cue: Cue,
  language: Language,
  defaultVersions: string[],
): Promise<ResolvedCue> {
  const ref = decodeRef(cue.ref);
  if (!ref) return { cue, slides: EMPTY };

  const versionIds = cue.options?.versions?.length ? cue.options.versions : defaultVersions;
  const columns = await Promise.all(
    versionIds.map(async (id) => ({
      versionId: id,
      versionLabel: versionLabel(id),
      verses: await loadChapter(id, ref.book, ref.chapter),
    })),
  );

  const longest = Math.max(0, ...columns.map((c) => c.verses.length));
  const verses = ref.verses.length ? ref.verses.filter((v) => v <= longest) : range(1, longest);
  if (verses.length === 0) return { cue, slides: EMPTY };

  // One verse per slide by default: it makes Next mean something during a
  // reading, and keeps type large. Combining is a deliberate choice for short
  // passages the congregation should see whole.
  const groups = cue.options?.combineVerses ? [verses] : verses.map((v) => [v]);

  const slides: SlidePayload[] = groups.map((group, index) => ({
    kind: 'bible',
    data: {
      reference: formatRef({ ...ref, verses: group }, language),
      columns: columns
        .map((column) => ({
          versionId: column.versionId,
          versionLabel: column.versionLabel,
          reference: formatRef(
            { ...ref, verses: group },
            versionById(column.versionId)?.language ?? language,
          ),
          text: renderVerses(group, column.verses),
        }))
        .filter((column) => column.text.length > 0),
      index,
      total: groups.length,
    },
  }));

  return { cue, slides: slides.length ? slides : EMPTY };
}

/** Multiple verses get superscript numbers; a single verse gets none. */
function renderVerses(numbers: number[], verses: string[]): string {
  if (numbers.length === 1) return (verses[numbers[0] - 1] ?? '').trim();
  return numbers
    .map((n) => {
      const text = verses[n - 1];
      return text ? `${superscript(n)} ${text.trim()}` : '';
    })
    .filter(Boolean)
    .join(' ');
}

/**
 * Everything a message slide needs, before the operator's choices land on top.
 * Exported because the composer previews against the same defaults, and a cue
 * saved before an option existed must still paint the way it used to.
 */
/** Re-exported: the shape is owned by the persisted schema, which has to be
 *  able to merge a stored style written by an older build over something. */
export const MESSAGE_DEFAULTS = DEFAULT_MESSAGE_STYLE;

/**
 * A saved notice's look. A notice saved before an option existed keeps the
 * look it had, and one saved with the old crawling layout opens as a lower
 * third, the nearest thing that stays still.
 */
export function presetStyle(preset: MessagePreset): Omit<MessageSlideData, 'text'> {
  return {
    ...MESSAGE_DEFAULTS,
    layout: preset.layout === 'ticker' ? 'lower-third' : preset.layout,
    scale: preset.scale,
    bold: preset.bold,
    italic: preset.italic,
    uppercase: preset.uppercase,
    align: preset.align ?? MESSAGE_DEFAULTS.align,
    vAlign: preset.vAlign ?? MESSAGE_DEFAULTS.vAlign,
    color: preset.color ?? MESSAGE_DEFAULTS.color,
    scrim: preset.scrim ?? MESSAGE_DEFAULTS.scrim,
    lineHeight: preset.lineHeight ?? MESSAGE_DEFAULTS.lineHeight,
    tickerSeconds: preset.tickerSeconds ?? MESSAGE_DEFAULTS.tickerSeconds,
  };
}

function buildMessage(text: string, options?: CueOptions): SlidePayload {
  return {
    kind: 'message',
    data: { ...MESSAGE_DEFAULTS, ...(options?.message ?? {}), text },
  };
}

function buildCountdown(cue: Cue): SlidePayload {
  // "@11:00" counts to that hour, worked out when the cue goes on air, so a
  // service prepared on Friday still starts on time on Saturday.
  const target = cue.ref.startsWith('@') ? clockTarget(cue.ref.slice(1)) : null;
  const seconds = Math.max(0, parseInt(cue.ref, 10) || 300);
  return {
    kind: 'countdown',
    data: {
      ...DEFAULT_COUNTDOWN_STYLE,
      ...(cue.options?.countdownStyle ?? {}),
      endsAt: target ?? Date.now() + seconds * 1000,
      frozenMs: null,
      // What the operator typed under the clock, not the rundown's own label —
      // "Cuenta regresiva 5 min" is how the cue is listed, never what the
      // congregation should read.
      message: cue.options?.countdownMessage ?? '',
      doneMessage: cue.options?.countdownDone ?? '',
    },
  };
}

function buildMedia(cue: Cue): SlidePayload {
  return {
    kind: 'media',
    data: {
      src: cue.ref,
      name: cue.title ?? cue.label,
      loop: cue.options?.loop ?? false,
      muted: cue.options?.muted ?? false,
      volume: 1,
      commandId: Date.now(),
      command: 'play',
      seekTo: null,
    },
  };
}

function buildImage(cue: Cue): SlidePayload {
  return {
    kind: 'image',
    data: { src: cue.ref, name: cue.title ?? cue.label, fit: 'cover' },
  };
}

async function buildSlides(cue: Cue): Promise<ResolvedCue> {
  let deck;
  try {
    deck = await openDeck(cue.ref);
  } catch (err) {
    console.warn('[vea] deck could not be opened', cue.ref, err);
    return { cue, slides: EMPTY };
  }
  const total = deck.slides.length;
  const name = cue.title ?? cue.label;
  const slides: SlidePayload[] = deck.slides.map((slide, index) => ({
    kind: 'deck',
    data: {
      src: slide.image,
      next: deck.slides[index + 1]?.image ?? null,
      name,
      index,
      total,
      aspect: deck.width > 0 && deck.height > 0 ? deck.width / deck.height : undefined,
      media: slide.media,
      links: slide.links?.filter((link) => typeof link.to !== 'number' || link.to < total),
      mediaControl: null,
    },
  }));
  return { cue, slides, notes: deck.slides.map((slide) => slide.notes) };
}

function buildCustom(cue: Cue): ResolvedCue {
  const set = cue.options?.slideSet;
  if (!set || set.slides.length === 0) return { cue, slides: EMPTY };
  const name = cue.title ?? cue.label;
  return { cue, slides: customSlides(set, name) };
}

/** A set's slides as the projector paints them. The builder previews with it too. */
export function customSlides(set: SlideSet, name = set.name): SlidePayload[] {
  return set.slides.map((slide, index) => ({
    kind: 'custom',
    data: { ...slide, name, index, total: set.slides.length },
  }));
}

function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let i = from; i <= to; i++) out.push(i);
  return out;
}

// ── Cue construction ────────────────────────────────────────────────────────

function cue(kind: CueKind, ref: string, label: string, extra: Partial<Cue> = {}): Cue {
  return { id: uid('cue'), kind, ref, label, ...extra };
}

export function hymnCue(number: number, options?: CueOptions): Cue {
  const hymn = getHymn(number);
  return cue('hymn', String(number), hymn ? `${number} · ${hymn.title}` : `Himno ${number}`, {
    options,
  });
}

export function bibleCue(ref: BibleRef, language: Language, options?: CueOptions): Cue {
  return cue('bible', `${ref.book}:${ref.chapter}:${compactVerses(ref.verses)}`, formatRef(ref, language), {
    options,
  });
}

export function messageCue(text: string, message?: Partial<MessageSlideData>): Cue {
  const label = text.trim().split('\n')[0].slice(0, 48) || 'Mensaje';
  return cue('message', text, label, { options: message ? { message } : undefined });
}

/** A countdown to a clock time ("HH:MM"), such as the start of the service. */
export function countdownUntilCue(time: string, options?: CueOptions): Cue {
  return cue('countdown', `@${time}`, `Cuenta regresiva hasta las ${time}`, { options });
}

export function countdownCue(seconds: number, label?: string, options?: CueOptions): Cue {
  const minutes = Math.round(seconds / 60);
  return cue('countdown', String(seconds), label ?? `Cuenta regresiva ${minutes} min`, { options });
}

/**
 * A whole service, run where this cue sits.
 *
 * The label is a snapshot of the name at the moment it was added, so a rundown
 * still reads if the nested service is later renamed or deleted; the live deck
 * always goes back to the real service for its cues.
 */
export function serviceCue(service: Service): Cue {
  return cue('service', service.id, service.name);
}

/**
 * A header that splits the rundown into parts: "Escuela Sabática", "Culto
 * divino". It is for the operator's eyes only, so playback never lands on it.
 */
export function sectionCue(name: string): Cue {
  return cue('section', '', name);
}

/** A reminder in the rundown ("El pastor anuncia la ofrenda"). Never projected. */
export function noteCue(text: string): Cue {
  return cue('note', '', text);
}

/** Headers and notes: rows the operator reads that never reach the screen. */
export function isRundownOnly(item: Cue): boolean {
  return item.kind === 'section' || item.kind === 'note';
}

/** A presenter's laptop screen, live, for as long as they share it. */
export function screenCue(id: string, presenter: string, label: string): Cue {
  return cue('screen', id, label, { options: { presenter } });
}

/** A set made in the slide builder. */
export function slideSetCue(set: SlideSet): Cue {
  return cue('custom', set.id, set.name, { options: { slideSet: set } });
}

/** A PowerPoint or PDF, shown one slide at a time. */
export function slidesCue(path: string, name?: string, slideCount?: number): Cue {
  return cue('slides', path, name ?? baseName(path), {
    options: slideCount ? { slideCount } : undefined,
  });
}

/** Pick `slides`, `media` or `image` from the file's own extension. */
export function fileCue(path: string, name?: string, options?: CueOptions): Cue {
  const kind = kindOf(path);
  const label = name ?? baseName(path);
  if (isDeckFile(path)) return slidesCue(path, label, options?.slideCount);
  if (kind === 'image' || kind === 'document') return cue('image', path, label, { options });
  return cue('media', path, label, { options: { loop: kind === 'video', ...options } });
}

/**
 * Replace every nested-service cue with the cues of the service it names.
 *
 * Playback knows nothing about folders or nesting: a deck is a flat list, which
 * is what keeps one engine able to run everything. Expansion happens once, on
 * the way in, and a service that reaches itself — directly or round a longer
 * loop — contributes nothing rather than hanging the app.
 */
export function expandCues(
  cues: Cue[],
  services: Service[],
  seen: ReadonlySet<string> = new Set(),
): Cue[] {
  return cues.flatMap((item) => {
    // Headers and notes are for the operator; there is nothing in them to show.
    if (isRundownOnly(item)) return [];
    if (item.kind !== 'service') return [item];
    if (seen.has(item.ref)) return [];
    const nested = services.find((service) => service.id === item.ref);
    if (!nested) return [];
    return expandCues(nested.cues, services, new Set([...seen, item.ref]));
  });
}

/** How many cues a rundown row stands for, following one level of nesting. */
export function cueCount(item: Cue, services: Service[]): number {
  if (isRundownOnly(item)) return 0;
  if (item.kind !== 'service') return 1;
  return expandCues([item], services).length;
}

/** The label shown in the rundown: the operator's own title wins. */
export function cueTitle(item: Cue): string {
  return item.title?.trim() || item.label;
}

/** Slide count without resolving text — used by the rundown to show "1/9". */
export function estimateSlideCount(item: Cue): number {
  if (item.kind === 'hymn') {
    const hymn = getHymn(parseInt(item.ref, 10));
    return hymn ? hymnSlides(hymn).length : 1;
  }
  if (item.kind === 'slides') return item.options?.slideCount ?? 1;
  if (item.kind === 'custom') return item.options?.slideSet?.slides.length ?? 1;
  if (item.kind === 'bible' && !item.options?.combineVerses) {
    const ref = decodeRef(item.ref);
    return ref && ref.verses.length > 1 ? ref.verses.length : 1;
  }
  return 1;
}
