import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Eye, History, ListMusic, ListPlus, Music2, Play, Search } from 'lucide-react';
import { getHymn, hymnal, hymnSlides, searchHymns, type Hymn, type HymnSlide } from '../../domain/hymnal';
import { hymnCue } from '../../domain/deck';
import { addCueToService, sendCue, stageCue } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { usePlayback } from '../../state/playbackStore';
import { useSettings } from '../../state/settingsStore';
import { Button, Chip, Empty, IconButton, PanelBar, Segmented } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * The hymnal.
 *
 * Search is the whole navigation: a number, a title, or a line of the lyrics.
 * Categories exist in the data but nobody calls for "a hymn from Culto" — they
 * call for 246 — so the number is the largest thing in every row and typing
 * digits is the fastest possible path to a hymn.
 */
export function HymnalBrowser() {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => searchHymns(query), [query]);
  const picked = useMemo(
    () => results.find((hit) => hit.hymn.number === selected)?.hymn ?? null,
    [results, selected],
  );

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
  }, [query, results]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <div className="flex h-full min-h-0">
      {/* List */}
      <div className="rule-r flex w-[calc(330px*var(--ui-scale))] shrink-0 flex-col">
        <div className="rule-b shrink-0 p-2">
          <div className="searchbar">
            <Search size={14} className="shrink-0 text-bone-faint" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && results[0]) {
                  setSelected(results[0].hymn.number);
                  if (event.metaKey || event.ctrlKey) void sendCue(hymnCue(results[0].hymn.number));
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
      {hymn ? <HymnDetail hymn={hymn} /> : <HymnalStart onPick={setSelected} />}
    </div>
  );
}

/**
 * What fills the pane before a hymn is chosen.
 *
 * An instruction alone left most of the window empty, and the thing an
 * operator most often wants is a hymn they used recently — last week's opening
 * hymn, or the one they were just rehearsing. So the recents live here, at a
 * size worth clicking, instead of as a row of bare numbers squeezed above the
 * list.
 */
function HymnalStart({ onPick }: { onPick(number: number): void }) {
  const recentHymns = useLibrary((s) => s.recents.hymns);
  const recent = useMemo(
    () =>
      recentHymns
        .map((number) => hymnal.find((item) => item.number === number))
        .filter((item): item is Hymn => !!item)
        .slice(0, 12),
    [recentHymns],
  );

  if (recent.length === 0) {
    return (
      <div className="flex-1">
        <Empty icon={<Music2 size={26} />}>{t('hymnal.empty')}</Empty>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[760px] p-5">
        <header className="mb-3 flex items-center gap-2">
          <History size={13} className="text-bone-faint" />
          <h2 className="label">{t('hymnal.recent')}</h2>
        </header>

        <div className="grid grid-cols-[repeat(auto-fill,minmax(216px,1fr))] gap-2">
          {recent.map((item) => (
            <div
              key={item.number}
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
                  <span className="block truncate text-small text-bone-faint">{item.category}</span>
                </span>
              </button>
              <IconButton
                label={t('common.stage')}
                size="sm"
                className="reveal"
                onClick={() => void stageCue(hymnCue(item.number))}
              >
                <Eye size={11} />
              </IconButton>
              <IconButton
                label={t('common.send')}
                size="sm"
                className="reveal"
                onClick={() => void sendCue(hymnCue(item.number))}
              >
                <Play size={11} />
              </IconButton>
            </div>
          ))}
        </div>

        <p className="mt-4 text-small text-bone-faint">{t('hymnal.empty')}</p>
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
          <Eye size={11} />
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

  const liveHere = current?.hymn?.number === hymn.number;

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="rule-b flex shrink-0 items-start gap-3.5 px-4 py-3">
        <span className="num text-[42px] font-medium leading-none tracking-tight text-signal">
          {hymn.number}
        </span>

        <div className="min-w-0 flex-1 pt-0.5">
          <h1 className="truncate text-lead font-semibold text-bone">{hymn.title}</h1>
          <p className="mt-0.5 flex items-center gap-2 text-small text-bone-dim">
            <span className="truncate">{hymn.category}</span>
            {hymn.bibleReference && (
              <span className="truncate italic text-bone-faint">{hymn.bibleReference}</span>
            )}
            {hymn.timing?.length && settings.hymnTrack !== 'none' ? (
              <Chip tone="signal">{t('hymnal.autoplay')}</Chip>
            ) : null}
          </p>
        </div>
      </header>

      {/*
       * The hymn as it is printed — stanzas in order, line by line. There is no
       * separate strip of slide thumbnails any more: the lines *are* the
       * slides, the line on the screen is red, and clicking any line sends the
       * slide it belongs to. One thing to read, one thing to click.
       */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[760px] flex-col gap-4 px-5 py-4">
          {sections.map((section, sectionIndex) => (
            <SectionBlock
              key={`${section.variant}-${section.marker}-${sectionIndex}`}
              hymn={hymn}
              section={section}
              liveHere={liveHere}
              liveSlide={slideIndex}
            />
          ))}
        </div>
      </div>

      <PanelBar
        actions={
          <>
            <IconButton
              label={t('service.addTo')}
              tone="outline"
              onClick={() => addCueToService(hymnCue(hymn.number))}
            >
              <ListPlus size={14} />
            </IconButton>
            <IconButton
              label={t('common.stage')}
              tone="outline"
              onClick={() => void stageCue(hymnCue(hymn.number))}
            >
              <Eye size={14} />
            </IconButton>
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
        {/* Three ways to run a hymn, not two. "Solo letra" is the one a pianist
            needs: nothing plays, nothing advances itself. */}
        <span className="label shrink-0">{t('hymnal.track')}</span>
        <Segmented
          value={settings.hymnTrack}
          onChange={(value) => updateSettings({ hymnTrack: value })}
          options={[
            { value: 'none', label: t('hymnal.lyricsOnly'), title: t('hymnal.lyricsOnlyHint') },
            { value: 'instrumental', label: t('hymnal.instrumental') },
            { value: 'sung', label: t('hymnal.sung') },
          ]}
        />
      </PanelBar>
    </div>
  );
}

function SectionBlock({
  hymn,
  section,
  liveHere,
  liveSlide,
}: {
  hymn: Hymn;
  section: Section;
  liveHere: boolean;
  liveSlide: number;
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
          onClick={() => void sendCue(hymnCue(hymn.number), first)}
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
            onSend={() => void sendCue(hymnCue(hymn.number), index)}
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
 * exactly one clickable line — which is what makes "the red line is the line
 * they are singing" true rather than approximate. While a hymn is running the
 * live line scrolls itself into view, so an operator following a recording
 * never has to chase it with the mouse.
 */
function SlideLines({
  text,
  live,
  onSend,
}: {
  text: string;
  live: boolean;
  onSend(): void;
}) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (live) ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [live]);

  return (
    <button
      ref={ref}
      type="button"
      title={t('hymnal.sendSlide')}
      onClick={onSend}
      className={clsx(
        'w-full border-l-2 py-0.5 pl-3 pr-2 text-left text-mid leading-[1.55] transition-colors',
        live
          ? 'border-onair bg-onair-soft font-medium text-onair'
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
