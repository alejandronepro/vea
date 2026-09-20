import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { History, ListMusic, ListPlus, Music2, Play, Search } from 'lucide-react';
import { hymnal, hymnSlides, searchHymns, type Hymn, type HymnSlide } from '../../domain/hymnal';
import { hymnCue } from '../../domain/deck';
import { addCueToService, sendCue } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { usePlayback } from '../../state/playbackStore';
import { useSettings } from '../../state/settingsStore';
import { Button, Chip, Empty, IconButton, Segmented } from '../../ui';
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
  const recentHymns = useLibrary((s) => s.recents.hymns);
  const recentSet = useMemo(() => new Set(recentHymns), [recentHymns]);

  const results = useMemo(() => searchHymns(query), [query]);
  const hymn = useMemo(
    () => results.find((hit) => hit.hymn.number === selected)?.hymn ?? null,
    [results, selected],
  );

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

        {/* Recent picks, named as such. An unlabelled row of numbers above a
            list of numbers is a puzzle, not a shortcut. */}
        {query === '' && recentHymns.length > 0 && (
          <div className="rule-b px-2.5 py-2">
            <p className="mb-1.5 flex items-center gap-1.5 text-micro font-semibold text-bone-faint">
              <History size={11} />
              {t('hymnal.recent')}
            </p>
            <div className="flex flex-wrap gap-1">
              {recentHymns.slice(0, 8).map((number) => (
                <button
                  key={number}
                  type="button"
                  onClick={() => setSelected(number)}
                  className="num h-6 rounded-control border border-ink-600 px-2 text-small text-bone-dim transition-colors hover:border-signal-edge hover:text-signal"
                >
                  {number}
                </button>
              ))}
            </div>
          </div>
        )}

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
                  recent={recentSet.has(item.number)}
                  onSelect={() => setSelected(item.number)}
                  onSend={() => void sendCue(hymnCue(item.number))}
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
        <div className="flex-1">
          <Empty icon={<Music2 size={26} />}>{t('hymnal.empty')}</Empty>
        </div>
      )}
    </div>
  );
}

function HymnRow({
  hymn,
  matchedLyrics,
  query,
  active,
  recent,
  onSelect,
  onSend,
}: {
  hymn: Hymn;
  matchedLyrics: boolean;
  query: string;
  active: boolean;
  recent: boolean;
  onSelect(): void;
  onSend(): void;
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
          <p
            className={clsx(
              'flex items-center gap-1.5 truncate text-base',
              active ? 'text-bone' : 'text-bone-soft',
            )}
          >
            {/* A hymn that was on the screen recently says so, so the list above
                and the list below are telling the same story. */}
            {recent && (
              <History
                size={11}
                aria-label={t('hymnal.recentOne')}
                className="shrink-0 text-signal opacity-70"
              />
            )}
            <span className="truncate">{hymn.title}</span>
          </p>
          {matchedLyrics && (
            <p className="truncate text-small text-bone-faint">{lyricSnippet(hymn, query)}</p>
          )}
        </div>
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

        <div className="flex shrink-0 items-center gap-1.5">
          {/* Three ways to run a hymn, not two. "Solo letra" is the one a
              pianist needs: nothing plays, nothing advances itself. */}
          <Segmented
            size="sm"
            value={settings.hymnTrack}
            onChange={(value) => updateSettings({ hymnTrack: value })}
            options={[
              { value: 'none', label: t('hymnal.lyricsOnly'), title: t('hymnal.lyricsOnlyHint') },
              { value: 'instrumental', label: t('hymnal.instrumental') },
              { value: 'sung', label: t('hymnal.sung') },
            ]}
          />
          <IconButton
            label={t('service.addTo')}
            tone="outline"
            onClick={() => addCueToService(hymnCue(hymn.number))}
          >
            <ListPlus size={14} />
          </IconButton>
          <Button
            tone="solid"
            icon={<Play size={12} />}
            onClick={() => void sendCue(hymnCue(hymn.number))}
          >
            {t('common.send')}
          </Button>
        </div>
      </header>

      {/* The hymn as it is printed — whole stanzas, in order — with the slides
          each one breaks into underneath it. Reading and sending are the same
          view, so the operator never has to hold the mapping in their head. */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-2 p-3">
          {sections.map((section, sectionIndex) => (
            <SectionCard
              key={`${section.variant}-${section.marker}-${sectionIndex}`}
              hymn={hymn}
              section={section}
              liveHere={liveHere}
              liveSlide={slideIndex}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function SectionCard({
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

  const body =
    section.variant === 'title'
      ? hymn.title
      : section.slides
          .map(({ slide }) => slide.content.replace(/\*/g, ''))
          .join('\n')
          .trim();

  return (
    <section
      className={clsx(
        'rounded-panel border bg-ink-850 transition-colors',
        active ? 'border-onair-edge' : 'border-ink-600',
      )}
    >
      <header className="group flex h-row items-center gap-2 px-3">
        <span
          className={clsx(
            'text-small font-semibold',
            section.variant === 'chorus' ? 'text-signal' : 'text-bone-dim',
          )}
        >
          {sectionLabel(section)}
        </span>
        {section.slides.length > 1 && (
          <span className="num text-micro text-bone-faint">
            {section.slides.length} {t('hymnal.slidesIn')}
          </span>
        )}
        <IconButton
          label={t('hymnal.sendSection')}
          size="sm"
          className="reveal ml-auto"
          onClick={() => void sendCue(hymnCue(hymn.number), first)}
        >
          <Play size={11} />
        </IconButton>
      </header>

      <p className="whitespace-pre-line px-3 pb-2.5 text-mid leading-[1.65] text-bone-soft">
        {body}
      </p>

      {/* The slides themselves, small, in reading order. A stanza that fits on
          one slide still shows its chip, so every slide is one click away. */}
      <div className="flex flex-wrap gap-1.5 border-t border-ink-600 p-2">
        {section.slides.map(({ slide, index }) => {
          const on = liveHere && liveSlide === index;
          return (
            <button
              key={index}
              type="button"
              title={t('hymnal.sendSlide')}
              onClick={() => void sendCue(hymnCue(hymn.number), index)}
              className={clsx(
                'flex min-w-[122px] max-w-[190px] flex-1 items-start gap-1.5 rounded-control border px-2 py-1.5 text-left transition-colors',
                on
                  ? 'border-onair bg-onair-soft'
                  : 'border-ink-600 bg-ink-800 hover:border-signal-edge hover:bg-ink-750',
              )}
            >
              <span
                className={clsx(
                  'num shrink-0 text-micro',
                  on ? 'font-semibold text-onair' : 'text-bone-faint',
                )}
              >
                {index + 1}
              </span>
              <span className="line-clamp-2 min-w-0 text-small leading-snug text-bone-dim">
                {slide.variant === 'title'
                  ? hymn.title
                  : slide.content.replace(/\*/g, '').split('\n')[0]}
              </span>
            </button>
          );
        })}
      </div>
    </section>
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
