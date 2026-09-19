import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { BookOpen, ListPlus, Play, Search } from 'lucide-react';
import {
  BOOKS_EN,
  BOOKS_ES,
  CHAPTER_COUNTS,
  OLD_TESTAMENT_END,
  VERSIONS,
  compactVerses,
  formatRef,
  loadChapter,
  parseQuery,
  searchText,
  type VerseHit,
} from '../../domain/bible';
import { bibleCue } from '../../domain/deck';
import { addCueToService, sendCue } from '../../state/actions';
import { useSettings } from '../../state/settingsStore';
import { Button, Chip, Empty, IconButton } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * Scripture.
 *
 * Three columns in the order a passage is actually found: book, chapter, verse.
 * The search field above them takes what a person would say out loud — "juan
 * 3:16", "sal 23" — and jumps straight there; anything it cannot read as a
 * reference it searches for as text instead.
 */
export function BibleBrowser() {
  const settings = useSettings((s) => s.settings);
  const language = settings.language;
  const books = language === 'en' ? BOOKS_EN : BOOKS_ES;

  const [book, setBook] = useState(18); // Psalms — where most readings start
  const [chapter, setChapter] = useState(23);
  const [selected, setSelected] = useState<number[]>([]);
  const [verses, setVerses] = useState<string[]>([]);
  const [combine, setCombine] = useState(false);

  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<VerseHit[] | null>(null);
  const [searching, setSearching] = useState(false);

  const primaryVersion = settings.bibleVersions[0] ?? 'rvr';

  useEffect(() => {
    let cancelled = false;
    void loadChapter(primaryVersion, book, chapter).then((loaded) => {
      if (!cancelled) setVerses(loaded);
    });
    setSelected([]);
    return () => {
      cancelled = true;
    };
  }, [primaryVersion, book, chapter]);

  // A reference resolves instantly; free text becomes a scan, abandoned as soon
  // as the operator types another character.
  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setHits(null);
      setSearching(false);
      return;
    }

    const ref = parseQuery(text);
    if (ref) {
      setHits(null);
      setSearching(false);
      setBook(ref.book);
      setChapter(ref.chapter);
      if (ref.verses.length) setSelected(ref.verses);
      return;
    }

    if (text.length < 3) {
      setHits(null);
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      void searchText(primaryVersion, text, 60, controller.signal).then((found) => {
        if (controller.signal.aborted) return;
        setHits(found);
        setSearching(false);
      });
    }, 260);

    return () => {
      controller.abort();
      clearTimeout(timer);
      setSearching(false);
    };
  }, [query, primaryVersion]);

  const ref = useMemo(
    () => ({ book, chapter, verses: selected }),
    [book, chapter, selected],
  );
  const canSend = selected.length > 0;

  const send = () =>
    void sendCue(
      bibleCue(ref, language, { versions: settings.bibleVersions, combineVerses: combine }),
    );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Search */}
      <div className="rule-b flex h-10 shrink-0 items-center gap-2 px-2.5">
        <Search size={13} className="shrink-0 text-bone-faint" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('bible.search')}
          aria-label={t('bible.search')}
          className="h-full flex-1 bg-transparent text-mid text-bone placeholder:text-bone-faint focus:outline-none"
        />
        {searching && <span className="text-small text-bone-faint">{t('bible.searching')}</span>}
        <VersionPicker />
      </div>

      {hits ? (
        <SearchResults
          hits={hits}
          language={language}
          onPick={(hit) => {
            setQuery('');
            setBook(hit.book);
            setChapter(hit.chapter);
            setSelected([hit.verse]);
          }}
        />
      ) : (
        <div className="flex min-h-0 flex-1">
          {/* Books */}
          <nav className="rule-r w-[168px] shrink-0 overflow-y-auto py-1.5" aria-label={t('nav.bible')}>
            <Section label={t('bible.oldTestament')} />
            {books.slice(0, OLD_TESTAMENT_END).map((name, index) => (
              <BookRow key={index} name={name} active={book === index} onSelect={() => pick(index)} />
            ))}
            <Section label={t('bible.newTestament')} />
            {books.slice(OLD_TESTAMENT_END).map((name, offset) => {
              const index = offset + OLD_TESTAMENT_END;
              return (
                <BookRow key={index} name={name} active={book === index} onSelect={() => pick(index)} />
              );
            })}
          </nav>

          {/* Chapters */}
          <div className="rule-r w-[104px] shrink-0 overflow-y-auto p-1.5">
            <div className="grid grid-cols-3 gap-1">
              {Array.from({ length: CHAPTER_COUNTS[book] ?? 1 }, (_, index) => index + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setChapter(n)}
                  className={clsx(
                    'num flex h-[26px] items-center justify-center rounded-control text-small transition-colors',
                    chapter === n
                      ? 'bg-signal font-semibold text-ink-900'
                      : 'text-bone-dim hover:bg-ink-700 hover:text-bone',
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          {/* Verses */}
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="rule-b flex h-10 shrink-0 items-center gap-2.5 px-3">
              <h2 className="truncate text-mid font-semibold text-bone">
                {books[book]} {chapter}
              </h2>
              {selected.length > 0 && (
                <Chip tone="signal">
                  {compactVerses(selected)}
                </Chip>
              )}
              <div className="ml-auto flex shrink-0 items-center gap-1.5">
                {selected.length > 1 && (
                  <label className="flex cursor-pointer items-center gap-1.5 text-small text-bone-dim">
                    <input
                      type="checkbox"
                      checked={!combine}
                      onChange={(event) => setCombine(!event.target.checked)}
                      className="accent-[var(--signal)]"
                    />
                    {t('bible.oneVersePerSlide')}
                  </label>
                )}
                {selected.length > 0 && (
                  <Button size="sm" onClick={() => setSelected([])}>
                    {t('bible.clearSelection')}
                  </Button>
                )}
                <IconButton
                  label={t('service.addTo')}
                  tone="outline"
                  disabled={!canSend}
                  onClick={() =>
                    addCueToService(
                      bibleCue(ref, language, {
                        versions: settings.bibleVersions,
                        combineVerses: combine,
                      }),
                    )
                  }
                >
                  <ListPlus size={14} />
                </IconButton>
                <Button tone="solid" icon={<Play size={12} />} disabled={!canSend} onClick={send}>
                  {t('common.send')}
                </Button>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {verses.length === 0 ? (
                <Empty icon={<BookOpen size={22} />}>{t('bible.empty')}</Empty>
              ) : (
                <ol>
                  {verses.map((text, index) => {
                    const number = index + 1;
                    const active = selected.includes(number);
                    return (
                      <li key={number}>
                        <button
                          type="button"
                          onClick={(event) => toggle(number, event.shiftKey)}
                          onDoubleClick={() =>
                            void sendCue(
                              bibleCue({ book, chapter, verses: [number] }, language, {
                                versions: settings.bibleVersions,
                              }),
                            )
                          }
                          className={clsx(
                            'flex w-full gap-2.5 px-3 py-1.5 text-left transition-colors',
                            active ? 'bg-signal-soft' : 'hover:bg-ink-800',
                          )}
                        >
                          <span
                            className={clsx(
                              'num w-6 shrink-0 pt-px text-right text-small',
                              active ? 'font-semibold text-signal' : 'text-bone-faint',
                            )}
                          >
                            {number}
                          </span>
                          <span
                            className={clsx(
                              'text-base leading-relaxed',
                              active ? 'text-bone' : 'text-bone-soft',
                            )}
                          >
                            {text}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  function pick(index: number) {
    setBook(index);
    setChapter(1);
  }

  /** Click selects one verse; shift-click extends from the last selection. */
  function toggle(number: number, extend: boolean) {
    setSelected((previous) => {
      if (extend && previous.length > 0) {
        const anchor = previous[previous.length - 1];
        const from = Math.min(anchor, number);
        const to = Math.max(anchor, number);
        const range: number[] = [];
        for (let v = from; v <= to; v++) range.push(v);
        return range;
      }
      return previous.includes(number)
        ? previous.filter((v) => v !== number)
        : [...previous, number].sort((a, b) => a - b);
    });
  }
}

function Section({ label }: { label: string }) {
  return (
    <p className="px-2.5 pb-1 pt-2.5 text-micro font-semibold text-bone-faint">{label}</p>
  );
}

function BookRow({
  name,
  active,
  onSelect,
}: {
  name: string;
  active: boolean;
  onSelect(): void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={clsx(
        'block w-full truncate px-2.5 py-[3px] text-left text-base transition-colors',
        active ? 'bg-signal-soft font-medium text-signal' : 'text-bone-soft hover:bg-ink-800',
      )}
    >
      {name}
    </button>
  );
}

function VersionPicker() {
  const settings = useSettings((s) => s.settings);
  const update = useSettings((s) => s.update);

  return (
    <div className="flex shrink-0 items-center gap-1">
      {VERSIONS.map((version) => {
        const on = settings.bibleVersions.includes(version.id);
        return (
          <button
            key={version.id}
            type="button"
            title={version.name}
            onClick={() => {
              const next = on
                ? settings.bibleVersions.filter((id) => id !== version.id)
                : [...settings.bibleVersions, version.id];
              // At least one version must stay on, or there is nothing to show.
              update({ bibleVersions: next.length ? next : [version.id] });
            }}
            className={clsx(
              'num h-[22px] rounded-control border px-1.5 text-micro font-medium transition-colors',
              on
                ? 'border-signal-edge bg-signal-soft text-signal'
                : 'border-ink-600 text-bone-faint hover:text-bone-dim',
            )}
          >
            {version.label}
          </button>
        );
      })}
    </div>
  );
}

function SearchResults({
  hits,
  language,
  onPick,
}: {
  hits: VerseHit[];
  language: 'es' | 'en';
  onPick(hit: VerseHit): void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  if (hits.length === 0) {
    return (
      <div className="flex-1">
        <Empty icon={<Search size={22} />}>{t('bible.searchEmpty')}</Empty>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="min-h-0 flex-1 overflow-y-auto">
      <ul>
        {hits.map((hit) => (
          <li key={`${hit.book}-${hit.chapter}-${hit.verse}`}>
            <button
              type="button"
              onClick={() => onPick(hit)}
              className="flex w-full flex-col gap-0.5 px-3 py-2 text-left transition-colors hover:bg-ink-800"
            >
              <span className="text-small font-medium text-signal">
                {formatRef({ book: hit.book, chapter: hit.chapter, verses: [hit.verse] }, language)}
              </span>
              <span className="line-clamp-2 text-base leading-relaxed text-bone-soft">{hit.text}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
