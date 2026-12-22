import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { History, ListMusic, Play, Search, Timer, X } from 'lucide-react';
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
import { t } from '../../lib/i18n';
import { TimingEditor } from './TimingEditor';
import { SearchExamples } from './StartCards';
import { HistoryDialog } from './HistoryDialog';
import { ago, lastSung, recentRepeat, shortDay } from '../../state/hymnHistory';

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
      <div className="rule-r flex w-[clamp(calc(208px*var(--ui-scale)),19vw,calc(400px*var(--ui-scale)))] shrink-0 flex-col">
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

        <div className="min-h-0 flex-1 overflow-y-auto py-1.5">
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
          onSearch={(text) => {
            setQuery(text);
            inputRef.current?.focus();
          }}
          onPick={setSelected}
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
  onSearch,
  onPick,
  onJump,
}: {
  onSearch(text: string): void;
  onPick(number: number): void;
  onJump(number: number): void;
}) {
  const recentHymns = useLibrary((s) => s.recents.hymns);
  const [historyOpen, setHistoryOpen] = useState(false);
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

        {/* A new install has no recents: the examples take that place, so the
            page opens on what to type instead of an empty box. */}
        {recent.length === 0 ? (
          <SearchExamples onSearch={onSearch} />
        ) : (
        <section>
          <header className="mb-2 flex items-center gap-2">
            <History size={13} className="text-bone-faint" />
            <h2 className="label">{t('hymnal.recent')}</h2>
            <button
              type="button"
              data-history-open
              onClick={() => setHistoryOpen(true)}
              className="ml-auto text-small text-signal underline-offset-2 hover:underline"
            >
              {t('history.open')}
            </button>
          </header>
          {historyOpen && <HistoryDialog onClose={() => setHistoryOpen(false)} onPick={(n) => { setHistoryOpen(false); onPick(n); }} />}
          {(
            <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(210px*var(--ui-scale)),1fr))] gap-2">
              {recent.map((item) => (
                <div
                  key={item.number}
                  {...dragHymn(item)}
                  className="group flex items-center gap-3 card px-3 py-2.5 transition-colors hover:border-signal-edge"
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
        )}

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
                className="flex items-baseline justify-between gap-3 card px-3 py-2.5 text-left transition-colors hover:border-signal-edge"
              >
                <span className="min-w-0 truncate text-base text-bone">{section.name}</span>
                <span className="num shrink-0 text-small text-bone-faint">
                  {section.first}–{section.last}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

/** When this hymn was last on the screen: amber if it was in the last four weeks. */
function LastSung({ number }: { number: number }) {
  const dates = useLibrary((s) => s.recents.hymnDates);
  const language = useSettings((s) => (s.settings.language === 'en' ? 'en' : 'es'));
  const day = lastSung(dates, number);
  if (!day) return null;
  const recent = !!recentRepeat(dates, number);
  return (
    <>
      <span className="text-bone-faint">·</span>
      <span data-last-sung className={clsx('truncate', recent ? 'text-stage' : 'text-bone-faint')}>
        {t('history.sungAgo').replace('{ago}', ago(day, language)).replace('{day}', shortDay(day, language))}
      </span>
    </>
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
          'group mx-1.5 flex cursor-pointer items-center gap-2.5 rounded-control px-2 py-[7px] transition-colors duration-150',
          active ? 'bg-signal-soft shadow-[inset_0_0_0_1px_var(--signal-edge)]' : 'hover:bg-ink-750',
        )}
      >
        <span
          className={clsx(
            'num w-[36px] shrink-0 text-right text-mid font-semibold tabular-nums',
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
  // The chosen hymn shows dimmed on the monitor and names itself on the big
  // button, the way a chosen verse or message already does.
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
        <span className="hymn-number num shrink-0 text-[56px] font-bold leading-[0.85] tracking-[-0.04em]">
          {hymn.number}
        </span>

        <div className="min-w-0 flex-1">
          <h1 data-hymn-title className="text-head font-semibold leading-tight text-bone">{hymn.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-small text-bone-dim">
            <span className="truncate">{hymn.category}</span>
            {hymn.bibleReference && (
              <>
                <span className="text-bone-faint">·</span>
                <span className="truncate italic text-bone-faint">{hymn.bibleReference}</span>
              </>
            )}
            <LastSung number={hymn.number} />
          </p>
        </div>

        {/* Adjusting a recording's timing is a once-in-a-while repair, not
            part of sending a hymn, so it lives with the hymn's name rather
            than beside Enviar. */}
        {!!hymn.timing?.length && !editing && (
          // An icon with its words on hover: on a laptop the words took the
          // width the hymn's own name needed.
          <IconButton
            label={current ? t('timing.openBusy') : t('timing.open')}
            disabled={!!current}
            onClick={() => setEditing(true)}
            data-timing-open
          >
            <Timer size={14} />
          </IconButton>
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
            <div className="mx-auto flex max-w-[760px] flex-col gap-3.5 px-4 py-4">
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
        'w-full rounded-r-[6px] border-l-2 py-[3px] pl-3 pr-2 text-left text-mid leading-[1.3] transition-[color,background-color,border-color] duration-200',
        live
          ? 'border-onair font-semibold text-onair'
          : 'border-transparent text-bone-soft hover:border-signal-edge hover:bg-ink-750 hover:text-bone',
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
