import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { History, ListMusic, ListPlus, MonitorUp, Play, Search, Timer, X } from 'lucide-react';
import {
  getHymn,
  hymnRef,
  hymnSlides,
  hymnsOf,
  searchHymns,
  type Hymn,
  type HymnalId,
  type HymnSlide,
} from '../../domain/hymnal';
import { hymnCue } from '../../domain/deck';
import { addCueToService, sendCue, sendCueSlide, stageCue } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { usePlayback } from '../../state/playbackStore';
import { useSettings } from '../../state/settingsStore';
import { useTiming } from '../../state/timingStore';
import { useUi } from '../../state/uiStore';
import { Button, Chip, Empty, IconButton, PanelBar, Segmented } from '../../ui';
import { t } from '../../lib/i18n';
import { TimingEditor } from './TimingEditor';
import { HymnImportButton } from './HymnImport';
import { useHymnImport } from '../../state/hymnImportStore';

/**
 * The hymnal.
 *
 * Search is the whole navigation: a number, a title, or a line of the lyrics.
 * Categories exist in the data but nobody calls for "a hymn from Culto" — they
 * call for 246 — so the number is the largest thing in every row and typing
 * digits is the fastest possible path to a hymn.
 */
export function HymnalBrowser() {
  // The search and the open hymn live in the persisted panel state, so walking
  // off to the Bible tab and back returns to the hymn being worked on rather
  // than to an empty field.
  const { book, query, selected } = useUi((s) => s.panels.hymnal);
  const setPanel = useUi((s) => s.setPanel);
  const setQuery = (value: string) => setPanel('hymnal', { query: value });
  const setSelected = (value: number | null) => setPanel('hymnal', { selected: value });
  const other: HymnalId = book === 'es' ? 'en' : 'es';
  // Switching books keeps the search, so a title typed in the wrong book is
  // one click from the right one. The open hymn belongs to the old book.
  const setBook = (value: HymnalId) => {
    setPanel('hymnal', { book: value, selected: null });
    inputRef.current?.focus();
  };
  /** Open a hymn from either book, switching to its book if need be. */
  const open = (item: Hymn) => setPanel('hymnal', { book: item.hymnal, selected: item.number });

  const inputRef = useRef<HTMLInputElement>(null);

  // Clearing the search starts over: the open hymn goes with it, so the pane
  // returns to the start grid (or to whatever is on screen) rather than
  // holding a hymn the operator has finished with.
  const clearSearch = () => {
    setPanel('hymnal', { query: '', selected: null });
    inputRef.current?.focus();
  };

  const imported = useHymnImport((s) => s.hymns);
  const results = useMemo(() => searchHymns(query, book), [query, book, imported]);
  // The other book is searched too, for words rather than numbers: a number
  // means a hymn in the open book, but a title may be in either.
  const otherHits = useMemo(
    () => (query.trim() && !/^\d+$/.test(query.trim()) ? searchHymns(query, other).length : 0),
    [query, other, imported],
  );
  const picked = useMemo(
    () => (selected !== null ? getHymn(selected, book) : null),
    [selected, book, imported],
  );

  // With nothing picked, the pane falls back to whatever hymn is on the screen.
  // Coming back to this tab in the middle of a hymn should show that hymn, not
  // an instruction to go and find one.
  const liveHymn = usePlayback((s) => s.current?.hymn ?? null);
  const hymn = picked ?? liveHymn;

  // Typing a number that exactly matches a hymn selects it, so the detail pane
  // is already showing 246 by the time the operator finishes typing it.
  useEffect(() => {
    const exact = /^\d+$/.test(query.trim()) ? parseInt(query.trim(), 10) : null;
    if (exact !== null && results[0]?.hymn.number === exact) setSelected(exact);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, results]);

  // The field opens with its text selected, so the next number typed replaces
  // the last one instead of being appended to it ("246" then "1" is 1, not 2461).
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  return (
    <div className="flex h-full min-h-0">
      {/* List */}
      <div className="rule-r flex w-[calc(400px*var(--ui-scale))] shrink-0 flex-col">
        <div className="rule-b flex shrink-0 flex-col gap-2 p-2">
          <Segmented
            value={book}
            onChange={setBook}
            className="w-full [&>*]:flex-1"
            options={[
              { value: 'es', label: t('hymnal.bookShort.es'), title: t('hymnal.book.es') },
              { value: 'en', label: t('hymnal.bookShort.en'), title: t('hymnal.book.en') },
            ]}
          />
          <div className="searchbar">
            <Search size={14} className="shrink-0 text-bone-faint" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onFocus={(event) => event.target.select()}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && (query || selected !== null)) {
                  clearSearch();
                  return;
                }
                if (event.key === 'Enter' && results[0]) {
                  setSelected(results[0].hymn.number);
                  if (event.metaKey || event.ctrlKey) void sendCue(hymnCue(results[0].hymn));
                  // Ready for the next number: typing replaces this one.
                  event.currentTarget.select();
                }
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  const index = results.findIndex((hit) => hit.hymn.number === selected);
                  setSelected(results[Math.min(index + 1, results.length - 1)]?.hymn.number ?? null);
                }
                if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  const index = results.findIndex((hit) => hit.hymn.number === selected);
                  setSelected(results[Math.max(index - 1, 0)]?.hymn.number ?? null);
                }
              }}
              placeholder={t('hymnal.search')}
              aria-label={t('hymnal.search')}
            />
            <span className="num shrink-0 text-small text-bone-faint">
              {query.trim() ? results.length : hymnsOf(book).length}
            </span>
            {(query || selected !== null) && (
              <IconButton
                label={t('hymnal.clearSearch')}
                size="sm"
                className="-mr-1.5 shrink-0"
                onClick={clearSearch}
              >
                <X size={13} />
              </IconButton>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {results.length === 0 ? (
            otherHits ? null : <Empty icon={<ListMusic size={22} />}>{t('hymnal.noResults')}</Empty>
          ) : (
            <ul>
              {results.map(({ hymn: item, on }) => (
                <HymnRow
                  key={item.number}
                  hymn={item}
                  matchedLyrics={on === 'lyrics'}
                  query={query}
                  active={item.number === selected}
                  onSelect={() => setSelected(item.number)}
                  onSend={() => void sendCue(hymnCue(item))}
                  onStage={() => void stageCue(hymnCue(item))}
                />
              ))}
            </ul>
          )}
          {otherHits > 0 && (
            <button
              type="button"
              onClick={() => setBook(other)}
              className="flex h-row w-full items-center gap-2 border-t border-ink-700 px-3 text-left text-small text-bone-dim transition-colors hover:bg-ink-800 hover:text-bone"
            >
              <Search size={12} className="shrink-0 text-bone-faint" />
              <span className="min-w-0 flex-1 truncate">
                {t('hymnal.otherBookHits')} · {t(`hymnal.bookShort.${other}`)}
              </span>
              <span className="num shrink-0 text-signal">{otherHits}</span>
            </button>
          )}
        </div>
      </div>

      {/* Detail */}
      {hymn ? <HymnDetail hymn={hymn} /> : <HymnalStart book={book} onPick={open} />}
    </div>
  );
}

/**
 * What fills the pane before a hymn is chosen.
 *
 * It used to be a short row of recents floating in the top-left of an otherwise
 * empty window, with an instruction underneath. Now the recents keep their
 * place at the top and the whole hymnal follows them as a dense grid, so the
 * pane is full at any window height and the operator can browse their way to a
 * hymn they only half remember instead of being told to search for it.
 */
function HymnalStart({ book, onPick }: { book: HymnalId; onPick(hymn: Hymn): void }) {
  const recentHymns = useLibrary((s) => s.recents.hymns);
  // Re-read the book when an import changes it.
  useHymnImport((s) => s.hymns);
  const hymns = hymnsOf(book);
  const recent = useMemo(
    () =>
      recentHymns
        .map((ref) => getHymn(ref))
        .filter((item): item is Hymn => !!item)
        .slice(0, 8),
    [recentHymns],
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex flex-col gap-5 p-4">
        <section>
          <header className="mb-2 flex items-center gap-2">
            <History size={13} className="text-bone-faint" />
            <h2 className="label">{t('hymnal.recent')}</h2>
          </header>

          {recent.length === 0 ? (
            <p className="rounded-panel border border-dashed border-ink-600 px-3.5 py-4 text-small text-bone-faint">
              {t('hymnal.recentEmpty')}
            </p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(210px*var(--ui-scale)),1fr))] gap-2">
              {recent.map((item) => (
                <div
                  key={hymnRef(item)}
                  className="group flex items-center gap-3 rounded-panel border border-ink-600 bg-ink-850 px-3 py-2.5 transition-colors hover:border-signal-edge"
                >
                  <button
                    type="button"
                    onClick={() => onPick(item)}
                    onDoubleClick={() => void sendCue(hymnCue(item))}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span className="num shrink-0 text-head font-medium leading-none text-signal">
                      {item.number}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-base text-bone">{item.title}</span>
                      <span className="block truncate text-small text-bone-faint">
                        {item.hymnal === 'en' ? `${t('hymnal.bookShort.en')} · ` : ''}
                        {item.category}
                      </span>
                    </span>
                  </button>
                  <IconButton
                    label={t('common.stage')}
                    size="sm"
                    className="reveal"
                    onClick={() => void stageCue(hymnCue(item))}
                  >
                    <MonitorUp size={12} />
                  </IconButton>
                  <IconButton
                    label={t('common.send')}
                    size="sm"
                    className="reveal"
                    onClick={() => void sendCue(hymnCue(item))}
                  >
                    <Play size={11} />
                  </IconButton>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <header className="mb-2 flex items-center gap-2">
            <ListMusic size={13} className="text-bone-faint" />
            <h2 className="label">{t('hymnal.browseAll')}</h2>
            <span className="text-micro text-bone-faint">{t(`hymnal.book.${book}`)}</span>
            <span className="num text-micro text-bone-faint">{hymns.length}</span>
          </header>

          {book === 'en' && hymns.length < 695 && (
            <div className="mb-3 flex flex-col items-start gap-2.5 rounded-panel border border-dashed border-ink-600 px-3.5 py-3">
              <p className="max-w-[60ch] text-small text-bone-dim">
                {t('hymnal.englishNote').replace('{n}', String(hymns.length))}
              </p>
              <HymnImportButton />
            </div>
          )}

          <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(230px*var(--ui-scale)),1fr))] gap-x-3">
            {hymns.map((item) => (
              <button
                key={item.number}
                type="button"
                onClick={() => onPick(item)}
                onDoubleClick={() => void sendCue(hymnCue(item))}
                title={item.title}
                className="flex items-baseline gap-2.5 rounded-control px-1.5 py-1 text-left transition-colors hover:bg-ink-800"
              >
                <span className="num w-[34px] shrink-0 text-right text-small text-bone-faint">
                  {item.number}
                </span>
                <span className="min-w-0 truncate text-base text-bone-soft">{item.title}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function HymnRow({
  hymn,
  matchedLyrics,
  query,
  active,
  onSelect,
  onSend,
  onStage,
}: {
  hymn: Hymn;
  matchedLyrics: boolean;
  query: string;
  active: boolean;
  onSelect(): void;
  onSend(): void;
  onStage(): void;
}) {
  const ref = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <li ref={ref}>
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onSelect();
          }
        }}
        onDoubleClick={onSend}
        className={clsx(
          'group flex cursor-pointer items-center gap-2.5 px-2.5 py-1.5 transition-colors',
          active ? 'bg-signal-soft' : 'hover:bg-ink-800',
        )}
      >
        <span
          className={clsx(
            'num w-[38px] shrink-0 text-right text-mid tabular-nums',
            active ? 'font-semibold text-signal' : 'text-bone-dim',
          )}
        >
          {hymn.number}
        </span>
        <div className="min-w-0 flex-1">
          <p className={clsx('truncate text-base', active ? 'text-bone' : 'text-bone-soft')}>
            {hymn.title}
          </p>
          {matchedLyrics && (
            <p className="truncate text-small text-bone-faint">{lyricSnippet(hymn, query)}</p>
          )}
        </div>
        <IconButton
          label={t('common.stage')}
          size="sm"
          className="reveal"
          onClick={(event) => {
            event.stopPropagation();
            onStage();
          }}
        >
          <MonitorUp size={12} />
        </IconButton>
        <IconButton label={t('common.send')} size="sm" className="reveal" onClick={(event) => {
            event.stopPropagation();
            onSend();
        }}>
          <Play size={11} />
        </IconButton>
      </div>
    </li>
  );
}

/** One stanza or chorus, with the slides it was broken into. */
interface Section {
  variant: HymnSlide['variant'];
  marker: string;
  slides: { slide: HymnSlide; index: number }[];
}

/** Consecutive slides sharing a marker are one section, which is how the
 *  hymnal prints them and how the congregation sings them. */
function sectionsOf(slides: HymnSlide[]): Section[] {
  const out: Section[] = [];
  slides.forEach((slide, index) => {
    const last = out[out.length - 1];
    if (last && last.variant === slide.variant && last.marker === slide.marker) {
      last.slides.push({ slide, index });
    } else {
      out.push({ variant: slide.variant, marker: slide.marker, slides: [{ slide, index }] });
    }
  });
  return out;
}

function sectionLabel(section: Section): string {
  if (section.variant === 'title') return t('hymnal.titleSlide');
  if (section.variant === 'chorus') return t('hymnal.chorus');
  return `${t('hymnal.stanza')} ${section.marker}`;
}

function HymnDetail({ hymn }: { hymn: Hymn }) {
  const slides = useMemo(() => hymnSlides(hymn), [hymn]);
  const sections = useMemo(() => sectionsOf(slides), [slides]);
  const settings = useSettings((s) => s.settings);
  const updateSettings = useSettings((s) => s.update);
  const current = usePlayback((s) => s.current);
  const slideIndex = usePlayback((s) => s.slideIndex);

  const liveHere = current?.hymn === hymn;
  const recorded = hymn.hymnal === 'es';
  const follows = recorded && !!hymn.timing?.length && settings.hymnTrack !== 'none';
  const adjusted = useTiming((s) => recorded && !!s.overrides[hymn.number]);

  // The editor plays the recording itself, off air, so it is closed whenever
  // the hymn changes or something goes to the screen.
  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [hymn]);
  useEffect(() => {
    if (current) setEditing(false);
  }, [current]);

  /**
   * The scroller, so the live line can be brought into view against a known
   * box. `scrollIntoView` was reaching past it and moving the whole panel, and
   * an element already partly visible was left where it was — which read as the
   * hymn simply not following the music.
   */
  const scrollerRef = useRef<HTMLDivElement>(null);

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {/*
       * The hymn says its own name at a size worth reading across a desk. The
       * number carries the weight — it is what the platform calls out — and the
       * title sits beside it rather than under it, so the header stays one line
       * tall and the lyrics keep the pane.
       */}
      <header className="rule-b flex shrink-0 items-center gap-4 px-5 py-3.5">
        <span className="num shrink-0 text-[52px] font-medium leading-[0.85] tracking-tight text-signal">
          {hymn.number}
        </span>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-head font-semibold leading-tight text-bone">{hymn.title}</h1>
          <p className="mt-1 flex items-center gap-2 text-small text-bone-dim">
            {!recorded && (
              <>
                <span className="shrink-0 text-bone-soft">{t('hymnal.book.en')}</span>
                <span className="text-bone-faint">·</span>
              </>
            )}
            <span className="truncate">{hymn.category}</span>
            {hymn.bibleReference && (
              <>
                <span className="text-bone-faint">·</span>
                <span className="truncate italic text-bone-faint">{hymn.bibleReference}</span>
              </>
            )}
          </p>
        </div>
      </header>

      {editing ? (
        <TimingEditor hymn={hymn} onClose={() => setEditing(false)} />
      ) : (
        <>
          {/*
           * The hymn as it is printed — stanzas in order, line by line. There is no
           * separate strip of slide thumbnails any more: the lines *are* the
           * slides, and clicking any line sends the slide it belongs to. One thing
           * to read, one thing to click.
           */}
          <div ref={scrollerRef} className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto flex max-w-[760px] flex-col gap-3.5 px-5 py-4">
              {sections.map((section, sectionIndex) => (
                <SectionBlock
                  key={`${section.variant}-${section.marker}-${sectionIndex}`}
                  hymn={hymn}
                  section={section}
                  liveHere={liveHere}
                  liveSlide={slideIndex}
                  scrollerRef={scrollerRef}
                />
              ))}
            </div>
          </div>

          <PanelBar
            actions={
              <>
                <IconButton
                  label={current ? t('timing.openBusy') : t('timing.open')}
                  tone="outline"
                  disabled={!hymn.timing?.length || !!current}
                  onClick={() => setEditing(true)}
                >
                  <Timer size={14} />
                </IconButton>
                <IconButton
                  label={t('service.addTo')}
                  tone="outline"
                  onClick={() => addCueToService(hymnCue(hymn))}
                >
                  <ListPlus size={14} />
                </IconButton>
                <IconButton
                  label={t('common.stage')}
                  tone="outline"
                  onClick={() => void stageCue(hymnCue(hymn))}
                >
                  <MonitorUp size={14} />
                </IconButton>
                <Button
                  tone="solid"
                  icon={<Play size={12} />}
                  onClick={() => void sendCue(hymnCue(hymn))}
                >
                  {t('common.send')}
                </Button>
              </>
            }
          >
            {/*
             * Three ways to run a hymn, not two. "Solo letra" is the one a pianist
             * needs: nothing plays, nothing advances itself — which is exactly what
             * "Avanzar con la música" is the absence of, so the two belong side by
             * side. The word "Pista" is gone: the three choices say what they are,
             * and a label in front of them only cost width.
             */}
            {recorded ? (
            <Segmented
              value={settings.hymnTrack}
              onChange={(value) => updateSettings({ hymnTrack: value })}
              options={[
                { value: 'none', label: t('hymnal.lyricsOnly'), title: t('hymnal.lyricsOnlyHint') },
                { value: 'instrumental', label: t('hymnal.instrumental') },
                { value: 'sung', label: t('hymnal.sung') },
              ]}
            />
            ) : (
              <span className="truncate text-small text-bone-faint">{t('hymnal.englishLyricsOnly')}</span>
            )}
            {follows && <Chip tone="signal">{t('hymnal.autoplay')}</Chip>}
            {adjusted && <Chip>{t('timing.edited')}</Chip>}
          </PanelBar>
        </>
      )}
    </div>
  );
}

function SectionBlock({
  hymn,
  section,
  liveHere,
  liveSlide,
  scrollerRef,
}: {
  hymn: Hymn;
  section: Section;
  liveHere: boolean;
  liveSlide: number;
  scrollerRef: React.RefObject<HTMLDivElement>;
}) {
  const first = section.slides[0].index;
  const last = section.slides[section.slides.length - 1].index;
  const active = liveHere && liveSlide >= first && liveSlide <= last;

  return (
    <section>
      <header className="group mb-1 flex h-6 items-center gap-2">
        <span
          className={clsx(
            'text-small font-semibold',
            active
              ? 'text-onair'
              : section.variant === 'chorus'
                ? 'text-signal'
                : 'text-bone-dim',
          )}
        >
          {sectionLabel(section)}
        </span>
        <IconButton
          label={t('hymnal.sendSection')}
          size="sm"
          className="reveal"
          onClick={() => void sendCueSlide(hymnCue(hymn), first)}
        >
          <Play size={11} />
        </IconButton>
      </header>

      <div className="flex flex-col">
        {section.slides.map(({ slide, index }) => (
          <SlideLines
            key={index}
            text={slide.variant === 'title' ? hymn.title : slide.content.replace(/\*/g, '')}
            live={liveHere && liveSlide === index}
            scrollerRef={scrollerRef}
            onSend={() => void sendCueSlide(hymnCue(hymn), index)}
          />
        ))}
      </div>
    </section>
  );
}

/**
 * One slide's worth of lyric, as the lines it is made of.
 *
 * Nearly every slide in the hymnal is a single line, so this usually renders as
 * exactly one clickable line — which is what makes "the coloured line is the
 * line they are singing" true rather than approximate.
 *
 * The line on screen used to be filled red as well as coloured, which turned a
 * page of lyrics into a page with a red bar stamped across it: the eye went to
 * the block, not to the words. Now the marker is a red rule in the margin and
 * the words themselves change colour and weight, so the live line reads as the
 * *same text*, lit — and the page stays a page.
 */
function SlideLines({
  text,
  live,
  scrollerRef,
  onSend,
}: {
  text: string;
  live: boolean;
  scrollerRef: React.RefObject<HTMLDivElement>;
  onSend(): void;
}) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!live) return;
    const node = ref.current;
    const scroller = scrollerRef.current;
    if (!node || !scroller) return;

    // Centre it in the scroller by hand, measured rather than read off
    // `offsetTop` — the scroller is not a positioned ancestor, so that offset
    // belongs to some box further up the tree. Following a recording means this
    // fires every few seconds, and the line has to land in the same place each
    // time whether it was off-screen, half-visible, or already in view.
    const line = node.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    const top =
      scroller.scrollTop + (line.top - box.top) - scroller.clientHeight / 2 + line.height / 2;
    scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, [live, scrollerRef]);

  return (
    <button
      ref={ref}
      type="button"
      title={t('hymnal.sendSlide')}
      onClick={onSend}
      className={clsx(
        'w-full border-l-2 py-[2px] pl-3 pr-2 text-left text-mid leading-[1.3] transition-colors',
        live
          ? 'border-onair font-semibold text-onair'
          : 'border-transparent text-bone-soft hover:border-signal-edge hover:bg-ink-800 hover:text-bone',
      )}
    >
      <span className="whitespace-pre-line">{text}</span>
    </button>
  );
}

/** The line of lyrics that matched, so a lyrics hit explains itself. */
function lyricSnippet(hymn: Hymn, query: string): string {
  const needle = query
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
  const lines = [...hymn.stanzas, hymn.chorus ?? ''].join('\n').split('\n');
  const hit = lines.find((line) =>
    line
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .includes(needle),
  );
  return hit?.trim().replace(/\*/g, '') ?? '';
}
