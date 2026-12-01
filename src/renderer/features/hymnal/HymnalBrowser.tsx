import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { ChevronRight, History, ListMusic, Play, Search, Timer, X } from 'lucide-react';
import { getHymn, hymnal, hymnSlides, searchHymns, type Hymn, type HymnSlide } from '../../domain/hymnal';
import { hymnCue } from '../../domain/deck';
import { addCueToService, sendCue, sendCueSlide, stageCue } from '../../state/actions';
import { cueDragProps } from '../../state/cueDrag';
import { useLibrary } from '../../state/libraryStore';
import { usePlayback } from '../../state/playbackStore';
import { useSettings } from '../../state/settingsStore';
import { useTiming } from '../../state/timingStore';
import { usePreviewPick, useUi } from '../../state/uiStore';
import { Button, Chip, Empty, IconButton, PanelBar, Segmented, Select } from '../../ui';
import { AddToProgram } from '../services/AddToProgram';
import { RowActions } from '../../app/RowActions';
import { t, type MessageKey } from '../../lib/i18n';
import { TimingEditor } from './TimingEditor';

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
  const { query, selected } = useUi((s) => s.panels.hymnal);
  const setPanel = useUi((s) => s.setPanel);
  const setQuery = (value: string) => setPanel('hymnal', { query: value });
  const setSelected = (value: number | null) => setPanel('hymnal', { selected: value });

  const inputRef = useRef<HTMLInputElement>(null);

  // Clearing the search starts over: the open hymn goes with it, so the pane
  // returns to the start grid (or to whatever is on screen) rather than
  // holding a hymn the operator has finished with.
  const clearSearch = () => {
    setPanel('hymnal', { query: '', selected: null });
    inputRef.current?.focus();
  };

  const results = useMemo(() => searchHymns(query), [query]);
  const picked = useMemo(() => (selected !== null ? getHymn(selected) : null), [selected]);

  // With nothing picked, the pane falls back to whatever hymn is on the screen.
  // Coming back to this tab in the middle of a hymn should show that hymn, not
  // an instruction to go and find one.
  const liveNumber = usePlayback((s) => s.current?.hymn?.number ?? null);
  const hymn = picked ?? (liveNumber !== null ? getHymn(liveNumber) : null);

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
      <div className="rule-r flex w-[clamp(calc(220px*var(--ui-scale)),24vw,calc(400px*var(--ui-scale)))] shrink-0 flex-col">
        <div className="rule-b shrink-0 p-2">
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
                  if (event.metaKey || event.ctrlKey) void sendCue(hymnCue(results[0].hymn.number));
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
              {query.trim() ? results.length : hymnal.length}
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
            <Empty icon={<ListMusic size={22} />}>{t('hymnal.noResults')}</Empty>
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
                  onSend={() => void sendCue(hymnCue(item.number))}
                  onStage={() => void stageCue(hymnCue(item.number))}
                />
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Detail */}
      {hymn ? (
        <HymnDetail hymn={hymn} />
      ) : (
        <HymnalStart
          onPick={setSelected}
          onSearch={setQuery}
          onJump={(number) => {
            // The whole list, scrolled so the section starts at the top.
            if (query) setQuery('');
            requestAnimationFrame(() =>
              document
                .querySelector(`[data-hymn="${number}"]`)
                ?.scrollIntoView({ block: 'start' }),
            );
          }}
        />
      )}
    </div>
  );
}

/** The hymnal's own sections, in order, with the numbers each one spans. */
const HYMNAL_SECTIONS: { name: string; first: number; last: number }[] = hymnal.reduce(
  (out, hymn) => {
    const last = out[out.length - 1];
    if (last && last.name === hymn.category) last.last = hymn.number;
    else out.push({ name: hymn.category, first: hymn.number, last: hymn.number });
    return out;
  },
  [] as { name: string; first: number; last: number }[],
);

/**
 * What fills the pane before a hymn is chosen: recents, and the hymnal's
 * sections as a table of contents for the list beside it.
 *
 * It once repeated all 613 hymns as a second list beside the first. The
 * sections do the browsing job without the repeat: pick one and the list on
 * the left scrolls to it.
 */
function HymnalStart({
  onPick,
  onJump,
  onSearch,
}: {
  onPick(number: number): void;
  onJump(number: number): void;
  onSearch(query: string): void;
}) {
  const recentHymns = useLibrary((s) => s.recents.hymns);
  const recent = useMemo(
    () =>
      recentHymns
        .map((number) => hymnal.find((item) => item.number === number))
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
                  key={item.number}
                  {...dragHymn(item)}
                  className="group flex items-center gap-3 rounded-panel border border-ink-600 bg-ink-850 px-3 py-2.5 transition-colors hover:border-signal-edge"
                >
                  <button
                    type="button"
                    onClick={() => onPick(item.number)}
                    onDoubleClick={() => void sendCue(hymnCue(item.number))}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span className="num shrink-0 text-head font-medium leading-none text-signal">
                      {item.number}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-base text-bone">{item.title}</span>
                      <span className="block truncate text-small text-bone-faint">
                        {item.category}
                      </span>
                    </span>
                  </button>
                  <RowActions
                    onStage={() => void stageCue(hymnCue(item.number))}
                    onSend={() => void sendCue(hymnCue(item.number))}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <header className="mb-2 flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <ListMusic size={13} className="text-bone-faint" />
              <h2 className="label">{t('hymnal.sections')}</h2>
            </div>
            <p className="text-small text-bone-faint">{t('hymnal.sectionsHint')}</p>
          </header>

          {/* The list on the left already holds all 613. This is its table of
              contents: the hymnal's own sections, with their numbers, so a
              hymn half remembered as "one of the Hogar ones" is two clicks
              away instead of a long scroll. */}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(210px*var(--ui-scale)),1fr))] gap-2">
            {HYMNAL_SECTIONS.map((section) => (
              <button
                key={section.name}
                type="button"
                onClick={() => onJump(section.first)}
                className="flex items-baseline justify-between gap-3 rounded-panel border border-ink-600 bg-ink-850 px-3 py-2.5 text-left transition-colors hover:border-signal-edge"
              >
                <span className="min-w-0 truncate text-base text-bone">{section.name}</span>
                <span className="num shrink-0 text-small text-bone-faint">
                  {section.first}–{section.last}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* The three ways into the list, each one a live example: the page
            below the sections was an empty void, and the search box takes
            more than numbers — which most operators never find out. */}
        <section>
          <header className="mb-2 flex items-center gap-2">
            <Search size={13} className="text-bone-faint" />
            <h2 className="label">{t('hymnal.howTo')}</h2>
          </header>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(210px*var(--ui-scale)),1fr))] gap-2">
            {SEARCH_EXAMPLES.map(({ label, query }) => (
              <button
                key={label}
                type="button"
                onClick={() => onSearch(query)}
                className="flex flex-col items-start gap-1 rounded-panel border border-dashed border-ink-600 px-3 py-2.5 text-left transition-colors hover:border-signal-edge"
              >
                <span className="text-small text-bone-faint">{t(label)}</span>
                <span className="text-base text-bone-soft">«{query}»</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

const SEARCH_EXAMPLES: { label: MessageKey; query: string }[] = [
  { label: 'hymnal.byNumber', query: '100' },
  { label: 'hymnal.byTitle', query: 'Dulces momentos' },
  { label: 'hymnal.byLyrics', query: 'junto a la cruz' },
];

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
    <li ref={ref} data-hymn={hymn.number}>
      <div
        role="button"
        tabIndex={0}
        {...dragHymn(hymn)}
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
        <RowActions onStage={onStage} onSend={onSend} />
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

  const liveHere = current?.hymn?.number === hymn.number;
  const missing = usePlayback((s) => s.audio.missing && s.audio.hymnNumber === hymn.number) && liveHere;
  const follows = !!hymn.timing?.length && settings.hymnTrack !== 'none' && !missing;
  const adjusted = useTiming((s) => !!s.overrides[hymn.number]);
  usePreviewPick('hymnal', { cue: hymnCue(hymn.number) }, String(hymn.number));

  // The editor plays the recording itself, off air, so it is closed whenever
  // the hymn changes or something goes to the screen.
  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [hymn.number]);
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
      <header {...dragHymn(hymn)} className="rule-b flex shrink-0 cursor-grab items-center gap-4 px-5 py-3.5">
        <span className="num shrink-0 text-[52px] font-medium leading-[0.85] tracking-tight text-signal">
          {hymn.number}
        </span>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-head font-semibold leading-tight text-bone">{hymn.title}</h1>
          <p className="mt-1 flex items-center gap-2 text-small text-bone-dim">
            <span className="truncate">{hymn.category}</span>
            {hymn.bibleReference && (
              <>
                <span className="text-bone-faint">·</span>
                <span className="truncate italic text-bone-faint">{hymn.bibleReference}</span>
              </>
            )}
          </p>
        </div>

        {/* Adjusting a recording's timing is a once-in-a-while repair, not
            part of sending a hymn, so it lives with the hymn's name rather
            than beside Enviar. */}
        {!!hymn.timing?.length && !editing && (
          <Button
            tone="quiet"
            size="sm"
            icon={<Timer size={12} />}
            title={current ? t('timing.openBusy') : undefined}
            disabled={!!current}
            onClick={() => setEditing(true)}
          >
            {t('timing.open')}
          </Button>
        )}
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
                  key={`${hymn.number}-${section.variant}-${section.marker}-${sectionIndex}`}
                  hymn={hymn}
                  section={section}
                  repeat={
                    section.variant === 'chorus' &&
                    sections.slice(0, sectionIndex).some((before) => before.variant === 'chorus')
                  }
                  liveHere={liveHere}
                  liveSlide={slideIndex}
                  scrollerRef={scrollerRef}
                />
              ))}
            </div>
          </div>

          <PanelBar
            className="cq"
            actions={
              <>
                <AddToProgram onAdd={() => addCueToService(hymnCue(hymn.number))} />
                <Button
                  tone="solid"
                  icon={<Play size={12} />}
                  onClick={() => void sendCue(hymnCue(hymn.number))}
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
            {/* The left side gives way first: Enviar is the one control in
                this bar that must always be whole, and on a 1366px laptop the
                chips used to push it off the edge. Whether the slides follow
                the music now rides on the choices' own hover text, and a
                missing recording is said in the bottom bar. */}
            <div className="flex min-w-0 items-center gap-2 overflow-hidden">
              <Segmented
                className="cq-wide"
                value={settings.hymnTrack}
                onChange={(value) => updateSettings({ hymnTrack: value })}
                options={[
                  { value: 'none', label: t('hymnal.lyricsOnly'), title: t('hymnal.lyricsOnlyHint') },
                  { value: 'instrumental', label: t('hymnal.instrumental'), title: follows ? t('hymnal.autoplay') : undefined },
                  { value: 'sung', label: t('hymnal.sung'), title: follows ? t('hymnal.autoplay') : undefined },
                ]}
              />
              {/* A laptop at Windows' 125% zoom leaves this bar too narrow for
                  three words side by side; the same choice as a dropdown. */}
              <Select
                className="cq-narrow !w-auto"
                aria-label={t('hymnal.track')}
                value={settings.hymnTrack}
                onChange={(event) => updateSettings({ hymnTrack: event.target.value as typeof settings.hymnTrack })}
              >
                <option value="none">{t('hymnal.lyricsOnly')}</option>
                <option value="instrumental">{t('hymnal.instrumental')}</option>
                <option value="sung">{t('hymnal.sung')}</option>
              </Select>
              {adjusted && <Chip>{t('timing.edited')}</Chip>}
            </div>
          </PanelBar>
        </>
      )}
    </div>
  );
}

function SectionBlock({
  hymn,
  section,
  repeat = false,
  liveHere,
  liveSlide,
  scrollerRef,
}: {
  hymn: Hymn;
  section: Section;
  /** A chorus already printed above: one line until it is sung or opened. */
  repeat?: boolean;
  liveHere: boolean;
  liveSlide: number;
  scrollerRef: React.RefObject<HTMLDivElement>;
}) {
  const first = section.slides[0].index;
  const last = section.slides[section.slides.length - 1].index;
  const active = liveHere && liveSlide >= first && liveSlide <= last;
  const [opened, setOpened] = useState(false);

  // The same four lines printed after every stanza made a hymn three times as
  // long to scroll as it is to sing. A repeat is one dimmed line that still
  // sends the chorus; it opens on its own while it is on the screen.
  if (repeat && !active && !opened) {
    const firstLine = section.slides[0].slide.content.replace(/\*/g, '').split('\n')[0];
    return (
      <section data-chorus-repeat>
        <div className="group flex h-row items-center gap-1">
          <IconButton label={t('hymnal.showChorus')} size="sm" onClick={() => setOpened(true)}>
            <ChevronRight size={12} />
          </IconButton>
          <button
            type="button"
            title={t('hymnal.sendSection')}
            onClick={() => void sendCueSlide(hymnCue(hymn.number), first)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-control px-1.5 py-[2px] text-left hover:bg-ink-800"
          >
            <span className="shrink-0 text-small font-semibold text-signal">{sectionLabel(section)}</span>
            <span className="truncate text-small italic text-bone-faint">{firstLine}…</span>
          </button>
        </div>
      </section>
    );
  }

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
          onClick={() => void sendCueSlide(hymnCue(hymn.number), first)}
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
            onSend={() => void sendCueSlide(hymnCue(hymn.number), index)}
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
        'w-full border-l-[3px] py-[2px] pl-3 pr-2 text-left text-mid leading-[1.3] transition-colors',
        // On air: the words stay white and bold so they are as easy to read
        // as the rest of the page; the red is the bar and a faint wash.
        live
          ? 'border-onair bg-onair-soft font-semibold text-bone'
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

/** A hymn picked up from any list drops into the programa as its own item. */
function dragHymn(hymn: Pick<Hymn, 'number' | 'title'>) {
  return cueDragProps(() => [hymnCue(hymn.number)], `${hymn.number} ${hymn.title}`);
}
