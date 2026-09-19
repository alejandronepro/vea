import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { ListMusic, ListPlus, Music2, Play, Search } from 'lucide-react';
import { hymnal, hymnSlides, searchHymns, type Hymn } from '../../domain/hymnal';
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
      <div className="rule-r flex w-[320px] shrink-0 flex-col">
        <div className="rule-b flex h-10 shrink-0 items-center gap-2 px-2.5">
          <Search size={13} className="shrink-0 text-bone-faint" />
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
            className="h-full flex-1 bg-transparent text-mid text-bone placeholder:text-bone-faint focus:outline-none"
          />
          <span className="num shrink-0 text-small text-bone-faint">
            {query.trim() ? results.length : hymnal.length}
          </span>
        </div>

        {query === '' && recentHymns.length > 0 && (
          <div className="rule-b flex flex-wrap gap-1 px-2.5 py-2">
            {recentHymns.slice(0, 8).map((number) => (
              <button
                key={number}
                type="button"
                onClick={() => setSelected(number)}
                className="num h-5 rounded-control border border-ink-600 px-1.5 text-small text-bone-dim transition-colors hover:border-signal-edge hover:text-signal"
              >
                {number}
              </button>
            ))}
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
  onSelect,
  onSend,
}: {
  hymn: Hymn;
  matchedLyrics: boolean;
  query: string;
  active: boolean;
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
            'num w-[34px] shrink-0 text-right text-mid tabular-nums',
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
          label={t('common.send')}
          size="sm"
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          onClick={(event) => {
            event.stopPropagation();
            onSend();
          }}
        >
          <Play size={11} />
        </IconButton>
      </div>
    </li>
  );
}

function HymnDetail({ hymn }: { hymn: Hymn }) {
  const slides = useMemo(() => hymnSlides(hymn), [hymn]);
  const settings = useSettings((s) => s.settings);
  const updateSettings = useSettings((s) => s.update);
  const current = usePlayback((s) => s.current);
  const slideIndex = usePlayback((s) => s.slideIndex);

  const liveHere = current?.hymn?.number === hymn.number;

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="rule-b flex shrink-0 items-start gap-3.5 px-4 py-3">
        <span className="num text-[38px] font-medium leading-none tracking-tight text-signal">
          {hymn.number}
        </span>

        <div className="min-w-0 flex-1 pt-0.5">
          <h1 className="truncate text-lead font-semibold text-bone">{hymn.title}</h1>
          <p className="mt-0.5 flex items-center gap-2 text-small text-bone-dim">
            <span className="truncate">{hymn.category}</span>
            {hymn.bibleReference && (
              <span className="truncate italic text-bone-faint">{hymn.bibleReference}</span>
            )}
            {hymn.timing?.length ? <Chip tone="signal">{t('hymnal.autoplay')}</Chip> : null}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Segmented
            size="sm"
            value={settings.hymnTrack}
            onChange={(value) => updateSettings({ hymnTrack: value })}
            options={[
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
          <Button tone="solid" icon={<Play size={12} />} onClick={() => void sendCue(hymnCue(hymn.number))}>
            {t('common.send')}
          </Button>
        </div>
      </header>

      {/* Slide grid. Every slide is one click away, which is what an operator
          needs when the congregation skips a stanza. */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(178px,1fr))] gap-2">
          {slides.map((slide, index) => {
            const active = liveHere && slideIndex === index;
            return (
              <button
                key={index}
                type="button"
                onClick={() => void sendCue(hymnCue(hymn.number), index)}
                className={clsx(
                  'flex min-h-[62px] flex-col rounded-panel border p-2 text-left transition-colors',
                  active
                    ? 'border-onair bg-onair-soft'
                    : 'border-ink-600 bg-ink-850 hover:border-signal-edge hover:bg-ink-800',
                )}
              >
                <div className="mb-1 flex shrink-0 items-center gap-1.5">
                  <span
                    className={clsx(
                      'text-micro font-semibold',
                      slide.variant === 'chorus' ? 'text-signal' : 'text-bone-faint',
                    )}
                  >
                    {slide.variant === 'title'
                      ? t('hymnal.titleSlide')
                      : slide.variant === 'chorus'
                        ? t('hymnal.chorus')
                        : `${t('hymnal.stanza')} ${slide.marker}`}
                  </span>
                  <span className="num ml-auto text-micro text-bone-faint">{index + 1}</span>
                </div>

                <p className="line-clamp-4 whitespace-pre-line text-[10.5px] leading-[1.45] text-bone-soft">
                  {slide.variant === 'title' ? hymn.title : slide.content.replace(/\*/g, '')}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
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
