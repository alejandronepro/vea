import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Columns2,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Rows2,
  Search,
  X,
} from 'lucide-react';
import {
  BOOKS_EN,
  BOOKS_ES,
  CHAPTER_COUNTS,
  OLD_TESTAMENT_END,
  VERSIONS,
  compactVerses,
  decodeRef,
  findBook,
  formatRef,
  loadChapter,
  parseQuery,
  parseVerses,
  searchText,
  type BibleRef,
  type VerseHit,
} from '../../domain/bible';
import { bibleCue } from '../../domain/deck';
import { addCueToService, sendCue, stageCue } from '../../state/actions';
import { cueDragProps } from '../../state/cueDrag';
import { useOutput } from '../../state/outputStore';
import { usePlayback } from '../../state/playbackStore';
import { useSettings } from '../../state/settingsStore';
import { usePreviewPick, useUi } from '../../state/uiStore';
import { Button, Chip, Empty, IconButton, PanelBar, Segmented } from '../../ui';
import { AddToProgram } from '../services/AddToProgram';
import { RowActions } from '../../app/RowActions';
import { t } from '../../lib/i18n';

/** What the pending chapter load should leave selected once it arrives. */
type Pending = 'none' | 'first' | 'last' | number[];

/** The three fields of the reference bar, in the order a passage is spoken. */
type RefField = 'book' | 'chapter' | 'verse';

export interface ReferenceBarHandle {
  focus(field: RefField): void;
}

/**
 * Scripture.
 *
 * The reference bar is the panel: book, then chapter, then verse, in the order
 * a passage is spoken. Tab walks forward through the three, Escape walks back,
 * and Enter puts the passage on the screen — so a reading called from the
 * platform can be found without the hand ever leaving the keyboard. The book
 * and chapter panes are there for the times nobody knows what they are looking
 * for, and fold away when they are not needed.
 */
export function BibleBrowser() {
  const settings = useSettings((s) => s.settings);
  const language = settings.language;
  const books = language === 'en' ? BOOKS_EN : BOOKS_ES;

  // Where the reading was left — book, chapter, the verses picked out of it,
  // and how the panel was arranged — is remembered rather than snapping back to
  // Psalm 23 every time the operator looks something up in the hymnal.
  const { book, chapter, selected, combine, panes } = useUi((s) => s.panels.bible);
  const setPanel = useUi((s) => s.setPanel);
  const setBook = (value: number) => setPanel('bible', { book: value });
  const setChapter = (value: number) => setPanel('bible', { chapter: value });
  const setCombine = (value: boolean) => setPanel('bible', { combine: value });
  const setPanes = (value: boolean) => setPanel('bible', { panes: value });
  const setSelected = (value: number[] | ((previous: number[]) => number[])) =>
    setPanel('bible', {
      selected:
        typeof value === 'function'
          ? value(useUi.getState().panels.bible.selected)
          : value,
    });

  const [verses, setVerses] = useState<string[]>([]);

  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<VerseHit[] | null>(null);
  const [searching, setSearching] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  // Seeded with the restored selection: the chapter load below decides what
  // ends up selected once the text arrives, and without this it would clear the
  // very selection that was just restored from disk.
  const pending = useRef<Pending>(selected.length > 0 ? selected : 'none');
  /**
   * Where a range starts and where it currently ends. Shift-click and
   * Shift+arrow grow the range from the anchor, the verse picked first, so a
   * second shift-click redraws the range instead of starting over from its far
   * end.
   */
  const anchor = useRef<number | null>(null);
  const head = useRef<number | null>(null);
  /**
   * True when the pick came from the pointer. A click never scrolls the list:
   * moving the verses under the mouse is what made a second click, or the
   * second half of a double-click, land on a different verse.
   */
  const pointerPick = useRef(false);
  const refBar = useRef<ReferenceBarHandle | null>(null);

  const primaryVersion = settings.bibleVersions[0] ?? 'rvr1960';
  const ref = useMemo<BibleRef>(() => ({ book, chapter, verses: selected }), [book, chapter, selected]);
  const canSend = selected.length > 0;
  const previewCue = canSend
    ? bibleCue(ref, language, { versions: settings.bibleVersions, combineVerses: combine })
    : null;
  usePreviewPick('bible', previewCue ? { cue: previewCue } : null, previewCue ? JSON.stringify(previewCue) : '');

  // The passage on the screen, if it is scripture. A service puts a passage up
  // without this panel knowing; the panel follows it rather than claiming the
  // chapter it was last left on is the one being read.
  const liveKey = usePlayback((s) => (s.current?.cue.kind === 'bible' ? s.current.cue.ref : null));
  const liveCombined = usePlayback((s) => Boolean(s.current?.cue.options?.combineVerses));
  const liveSlide = usePlayback((s) => s.slideIndex);
  /** True while a service is running, as opposed to a passage sent from here. */
  const inService = usePlayback((s) => s.live);
  const liveRef = useMemo(() => (liveKey ? decodeRef(liveKey) : null), [liveKey]);

  /** The verses on the screen right now, in this panel's numbering. */
  const liveVerses = useMemo<number[]>(() => {
    if (!liveRef) return [];
    const all = liveRef.verses.length
      ? liveRef.verses
      : Array.from({ length: verses.length }, (_, i) => i + 1);
    if (liveCombined) return all;
    const one = all[liveSlide];
    return one ? [one] : [];
  }, [liveRef, liveCombined, liveSlide, verses.length]);

  /** True when the chapter open here is the one on the screen. */
  const onAir = liveRef !== null && liveRef.book === book && liveRef.chapter === chapter;

  /**
   * Set by a step that should carry the screen along with it once the next
   * chapter's text arrives. Only a passage sent from this panel is carried; a
   * service's passage is never replaced by browsing.
   */
  const follow = useRef(false);

  const send = useCallback(
    (target: BibleRef) =>
      void sendCue(
        bibleCue(target, language, {
          versions: settings.bibleVersions,
          combineVerses: combine,
        }),
      ),
    [language, settings.bibleVersions, combine],
  );

  // Loading a chapter and choosing what to select are one step: an arrow that
  // walks backwards into the previous chapter cannot know its last verse until
  // the text is here.
  useEffect(() => {
    let cancelled = false;
    void loadChapter(primaryVersion, book, chapter).then((loaded) => {
      if (cancelled) return;
      setVerses(loaded);

      const request = pending.current;
      pending.current = 'none';
      const next =
        request === 'first'
          ? [1]
          : request === 'last'
            ? [Math.max(1, loaded.length)]
            : Array.isArray(request)
              ? request.filter((v) => v >= 1 && v <= loaded.length)
              : [];
      pointerPick.current = false;
      anchor.current = head.current = next[0] ?? null;
      setSelected(next);
      if (next.length && follow.current) send({ book, chapter, verses: next });
      follow.current = false;
    });
    return () => {
      cancelled = true;
    };
    // `send` is deliberately out: re-sending on a settings change would put a
    // passage back on the screen the operator had moved on from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryVersion, book, chapter]);

  /** Open a chapter, saying what should be selected when its text arrives. */
  const openChapter = useCallback((nextBook: number, nextChapter: number, select: Pending) => {
    pending.current = select;
    setBook(nextBook);
    setChapter(nextChapter);
  }, []);

  /**
   * Step a chapter, rolling over into the neighbouring book at either end.
   * Forward lands on the first verse, back on the last, so holding an arrow
   * reads the Bible in the direction it is pointing.
   */
  const stepChapter = useCallback(
    (delta: 1 | -1) => {
      let nextBook = book;
      let nextChapter = chapter + delta;

      if (nextChapter < 1) {
        nextBook = book - 1;
        if (nextBook < 0) return;
        nextChapter = CHAPTER_COUNTS[nextBook] ?? 1;
      } else if (nextChapter > (CHAPTER_COUNTS[book] ?? 1)) {
        nextBook = book + 1;
        if (nextBook > 65) return;
        nextChapter = 1;
      }

      follow.current = onAir && !inService;
      openChapter(nextBook, nextChapter, delta > 0 ? 'first' : 'last');
    },
    [book, chapter, openChapter, onAir, inService],
  );

  /**
   * Put a verse up as the panel's selection moves. A passage this panel sent is
   * replaced with the new verse; inside a running service the arrows move
   * through the service's own passage, and stop at its edges instead of
   * swapping the service out for whatever chapter is open here.
   */
  const carry = useCallback(
    (target: number) => {
      if (!onAir) return;
      if (!inService) {
        send({ book, chapter, verses: [target] });
        return;
      }
      if (liveCombined || !liveRef) return;
      const all = liveRef.verses.length
        ? liveRef.verses
        : Array.from({ length: verses.length }, (_, i) => i + 1);
      const index = all.indexOf(target);
      if (index >= 0) void usePlayback.getState().goToSlide(index);
    },
    [onAir, inService, send, book, chapter, liveCombined, liveRef, verses.length],
  );

  // Coming to this tab, or a new passage going up, opens the passage on the
  // screen with its verse picked out. Later slides keep the pick in step while
  // the operator is still looking at that chapter.
  const shownKey = useRef<string | null>(null);
  useEffect(() => {
    if (!liveRef) {
      shownKey.current = null;
      return;
    }
    if (shownKey.current !== liveKey) {
      shownKey.current = liveKey;
      if (liveRef.book !== book || liveRef.chapter !== chapter) {
        follow.current = false;
        openChapter(liveRef.book, liveRef.chapter, liveRef.verses.length ? (liveCombined ? liveRef.verses : [liveRef.verses[Math.min(liveSlide, liveRef.verses.length - 1)]]) : 'first');
        return;
      }
    }
    if (onAir && liveVerses.length && compactVerses(liveVerses) !== compactVerses(selected)) {
      pointerPick.current = false;
      anchor.current = head.current = liveVerses[0];
      setSelected(liveVerses);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveKey, liveSlide, liveVerses.join(',')]);

  /** Step one verse, carrying on into the next chapter at the boundary. */
  const stepVerse = useCallback(
    (delta: 1 | -1, extend = false) => {
      pointerPick.current = false;

      // Shift+arrow grows or shrinks the range from its anchor. It only picks;
      // nothing goes to the screen until Enter.
      if (extend && selected.length > 0) {
        const from =
          anchor.current !== null && selected.includes(anchor.current)
            ? anchor.current
            : delta > 0
              ? Math.min(...selected)
              : Math.max(...selected);
        const end =
          head.current !== null && selected.includes(head.current)
            ? head.current
            : delta > 0
              ? Math.max(...selected)
              : Math.min(...selected);
        const next = end + delta;
        if (next < 1 || next > verses.length) return;
        anchor.current = from;
        head.current = next;
        setSelected(span(from, next));
        return;
      }

      if (selected.length === 0) {
        if (verses.length) {
          const next = [delta > 0 ? 1 : verses.length];
          anchor.current = head.current = next[0];
          setSelected(next);
          carry(next[0]);
        }
        return;
      }

      const edge = delta > 0 ? Math.max(...selected) : Math.min(...selected);
      const target = edge + delta;
      if (target < 1 || target > verses.length) {
        stepChapter(delta);
        return;
      }
      if (onAir && inService && !liveCombined && liveRef) {
        // Inside a service the passage's edges are the end of the road: the
        // next reading is the next item, reached with the bar's arrows.
        const all = liveRef.verses.length ? liveRef.verses : null;
        if (all && !all.includes(target)) return;
      }
      anchor.current = head.current = target;
      setSelected([target]);
      carry(target);
    },
    [selected, verses.length, stepChapter, carry, onAir, inService, liveCombined, liveRef],
  );

  // A reference resolves instantly; free text becomes a scan, abandoned as soon
  // as the operator types another character.
  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setHits(null);
      setSearching(false);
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

  /**
   * Click picks one verse, and clicking it again keeps it picked: a pick that
   * vanished on the second click left the arrows nowhere to start from, so the
   * next one jumped to the top of the chapter. Shift-click spans from the
   * anchor; cmd/ctrl-click adds or drops one verse.
   */
  function toggle(number: number, event: React.MouseEvent) {
    pointerPick.current = true;
    const previous = useUi.getState().panels.bible.selected;
    if (event.shiftKey && previous.length > 0) {
      const from =
        anchor.current !== null && previous.includes(anchor.current) ? anchor.current : previous[0];
      anchor.current = from;
      head.current = number;
      setSelected(span(from, number));
      return;
    }
    anchor.current = head.current = number;
    if (event.metaKey || event.ctrlKey) {
      setSelected(
        previous.includes(number)
          ? previous.filter((v) => v !== number)
          : [...previous, number].sort((a, b) => a - b),
      );
      return;
    }
    setSelected([number]);
  }

  /**
   * Picking from the panes is the same action as typing into the bar, so it
   * leaves the caret one field further along: choose a book and the chapter is
   * ready to type, choose a chapter and the verse is.
   */
  const pickBook = useCallback(
    (index: number) => {
      openChapter(index, 1, 'none');
      refBar.current?.focus('chapter');
    },
    [openChapter],
  );

  const pickChapter = useCallback(
    (n: number) => {
      openChapter(book, n, 'none');
      refBar.current?.focus('verse');
    },
    [book, openChapter],
  );

  /**
   * The panel's own keyboard. Up and down walk the verses, left and right walk
   * the chapters, and while a passage is live every one of those moves the
   * screen with it. These stop here rather than reaching the global transport,
   * which would otherwise read the same arrows as "next slide".
   */
  function onPanelKey(event: React.KeyboardEvent) {
    const node = event.target as HTMLElement;
    if (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA') return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        event.stopPropagation();
        stepVerse(1, event.shiftKey);
        break;
      case 'ArrowUp':
        event.preventDefault();
        event.stopPropagation();
        stepVerse(-1, event.shiftKey);
        break;
      case 'ArrowRight':
        event.preventDefault();
        event.stopPropagation();
        stepChapter(1);
        break;
      case 'ArrowLeft':
        event.preventDefault();
        event.stopPropagation();
        stepChapter(-1);
        break;
      case 'Enter':
        if (!canSend) break;
        event.preventDefault();
        event.stopPropagation();
        send(ref);
        break;

      /*
       * Escape walks back out the way the operator came in: it puts the caret
       * back in the verse field, and from there the bar's own Escape steps to
       * the chapter and then to the book. It never takes the passage off the
       * screen; Escape is the key people press to close things.
       */
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        refBar.current?.focus('verse');
        break;

      default:
        break;
    }
  }

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      onKeyDown={onPanelKey}
      className="flex h-full min-h-0 flex-col focus:outline-none"
    >
      {/* Reference bar */}
      {/* Wraps on a narrow laptop: the versions drop to a second line
          instead of running off the edge. */}
      <div className="rule-b flex shrink-0 flex-wrap items-center gap-2 p-2">
        <IconButton
          label={panes ? t('bible.hidePanes') : t('bible.showPanes')}
          tone="outline"
          active={panes}
          onClick={() => setPanes(!panes)}
        >
          {panes ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
        </IconButton>

        <ReferenceBar
          books={books}
          book={book}
          chapter={chapter}
          verses={selected}
          handle={refBar}
          onBook={(index) => openChapter(index, 1, 'none')}
          onChapter={(n) => openChapter(book, n, 'none')}
          onVerses={(list) => {
            pointerPick.current = false;
            anchor.current = head.current = list[0] ?? null;
            setSelected(list);
          }}
          onSend={() => {
            if (selected.length) send({ book, chapter, verses: selected });
            rootRef.current?.focus();
          }}
          onTextSearch={(text) => setQuery(text)}
        />

        <div className="searchbar tall min-w-[180px] flex-1">
          <Search size={13} className="shrink-0 text-bone-faint" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('bible.searchText')}
            aria-label={t('bible.searchText')}
          />
          {query && (
            <IconButton label={t('common.close')} size="sm" onClick={() => setQuery('')}>
              <X size={12} />
            </IconButton>
          )}
        </div>

        <VersionPicker />
      </div>

      {hits || searching ? (
        <SearchResults
          hits={hits ?? []}
          searching={searching}
          language={language}
          onPick={(hit) => {
            setQuery('');
            openChapter(hit.book, hit.chapter, [hit.verse]);
          }}
        />
      ) : (
        <>
        <div className="flex min-h-0 flex-1">
          {panes && (
            <>
              {/* Books — full names, wide enough that "1 Tesalonicenses" is not
                  a guess at a truncation. */}
              <nav
                className="rule-r w-[calc(212px*var(--ui-scale))] shrink-0 overflow-y-auto pb-1.5"
                aria-label={t('bible.book')}
              >
                <Section label={t('bible.oldTestament')} />
                {books.slice(0, OLD_TESTAMENT_END).map((name, index) => (
                  <BookRow
                    key={index}
                    name={name}
                    active={book === index}
                    onSelect={() => pickBook(index)}
                  />
                ))}
                <Section label={t('bible.newTestament')} />
                {books.slice(OLD_TESTAMENT_END).map((name, offset) => {
                  const index = offset + OLD_TESTAMENT_END;
                  return (
                    <BookRow
                      key={index}
                      name={name}
                      active={book === index}
                      onSelect={() => pickBook(index)}
                    />
                  );
                })}
              </nav>

              {/* Chapters */}
              <div className="rule-r w-[calc(158px*var(--ui-scale))] shrink-0 overflow-y-auto p-2">
                <div className="grid grid-cols-4 gap-1">
                  {Array.from({ length: CHAPTER_COUNTS[book] ?? 1 }, (_, index) => index + 1).map(
                    (n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => pickChapter(n)}
                        className={clsx(
                          'num flex h-[30px] items-center justify-center rounded-control text-small transition-colors',
                          chapter === n
                            ? 'bg-signal font-semibold text-ink-900'
                            : 'text-bone-dim hover:bg-ink-700 hover:text-bone',
                        )}
                      >
                        {n}
                      </button>
                    ),
                  )}
                </div>
              </div>
            </>
          )}

          {/* Verses */}
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="rule-b flex h-row shrink-0 items-center gap-2.5 px-3">
              <h2 className="truncate text-mid font-semibold text-bone">
                {books[book]} {chapter}
              </h2>
              {selected.length > 0 && <Chip tone="signal">{compactVerses(selected)}</Chip>}
              {onAir && <Chip tone="live">{t('monitor.onair')}</Chip>}
              <span className="ml-auto hidden shrink-0 text-small text-bone-faint xl:block">
                {t('bible.liveHint')}
              </span>
            </header>

            <div data-verse-list className="min-h-0 flex-1 overflow-y-auto">
              {verses.length === 0 ? (
                <Empty icon={<BookOpen size={22} />}>{t('bible.empty')}</Empty>
              ) : (
                <ol>
                  {verses.map((text, index) => {
                    const number = index + 1;
                    const active = selected.includes(number);
                    return (
                      <li key={number}>
                        <VerseRow
                          number={number}
                          text={text}
                          active={active}
                          follow={!pointerPick.current}
                          onClick={(event) => toggle(number, event)}
                          // Picking up a selected verse carries the whole
                          // selection; any other verse goes on its own.
                          drag={cueDragProps(
                            () => [
                              bibleCue(
                                { book, chapter, verses: active ? selected : [number] },
                                language,
                                { versions: settings.bibleVersions, combineVerses: combine },
                              ),
                            ],
                            `${books[book]} ${chapter}:${active ? compactVerses(selected) : number}`,
                          )}
                          onSend={() => {
                            pointerPick.current = true;
                            anchor.current = head.current = number;
                            setSelected([number]);
                            send({ book, chapter, verses: [number] });
                          }}
                          onStage={() => {
                            pointerPick.current = true;
                            anchor.current = head.current = number;
                            setSelected([number]);
                            void stageCue(
                              bibleCue({ book, chapter, verses: [number] }, language, {
                                versions: settings.bibleVersions,
                                combineVerses: combine,
                              }),
                            );
                          }}
                        />
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>

          </div>
        </div>

        {/* The same bar every panel ends in: what acts on the selection
            on the left, what commits it hard right. */}
        <PanelBar
          actions={
            <>
              {/* Until a verse is picked there is nothing to send. Say so,
                  rather than leaving two greyed buttons that look broken. */}
              {!canSend && (
                <span className="truncate text-small text-bone-dim">{t('bible.pickHint')}</span>
              )}
              {canSend && <AddToProgram
                onAdd={() =>
                  addCueToService(
                    bibleCue(ref, language, {
                      versions: settings.bibleVersions,
                      combineVerses: combine,
                    }),
                  )
                }
              />}
              <Button
                tone="solid"
                icon={<Play size={12} />}
                disabled={!canSend}
                onClick={() => send(ref)}
              >
                {t('common.send')}
              </Button>
            </>
          }
        >
          {/* The left side gives way first, so Enviar is always whole. */}
          <div className="flex min-w-0 items-center gap-2 overflow-hidden">
          {/* The four arrows were bare; each pair now says what it steps. */}
          <div className="flex shrink-0 items-center gap-2">
            <Stepper
              label={t('bible.stepChapter')}
              back={{ label: t('bible.previousChapter'), icon: <ChevronLeft size={15} />, run: () => stepChapter(-1) }}
              forward={{ label: t('bible.nextChapter'), icon: <ChevronRight size={15} />, run: () => stepChapter(1) }}
            />
            <Stepper
              label={t('bible.stepVerse')}
              back={{ label: t('bible.previousVerse'), icon: <ChevronUp size={15} />, run: () => stepVerse(-1) }}
              forward={{ label: t('bible.nextVerse'), icon: <ChevronDown size={15} />, run: () => stepVerse(1) }}
            />
          </div>

          <Button
            size="sm"
            tone="outline"
            onClick={() =>
              selected.length === verses.length
                ? setSelected([])
                : setSelected(Array.from({ length: verses.length }, (_, index) => index + 1))
            }
          >
            {selected.length === verses.length && verses.length > 0
              ? t('bible.clearSelection')
              : t('bible.selectAll')}
          </Button>

          {/* How a multi-verse selection reaches the screen: as a reading
              the operator steps through, or whole, on one slide. It only
              means something once more than one verse is picked. */}
          {selected.length > 1 && (
            <Segmented
              size="sm"
              value={combine ? 'together' : 'each'}
              onChange={(value) => setCombine(value === 'together')}
              options={[
                { value: 'each', label: t('bible.perSlide') },
                { value: 'together', label: t('bible.together') },
              ]}
            />
          )}
          </div>
        </PanelBar>
      </>
      )}
    </div>
  );
}

// ── Reference bar ───────────────────────────────────────────────────────────

/**
 * Book › chapter › verse, as three fields in one well.
 *
 * Tab and Enter walk forward, Escape and a Backspace on an empty field walk
 * back. Typing a book narrows a list under the field and the first match is
 * always the one Tab commits, so "sal" + Tab + "23" + Tab + "1-6" + Enter is
 * the whole interaction.
 */
function ReferenceBar({
  books,
  book,
  chapter,
  verses,
  handle,
  onBook,
  onChapter,
  onVerses,
  onSend,
  onTextSearch,
}: {
  books: string[];
  book: number;
  chapter: number;
  verses: number[];
  /** Filled in with a way for the panel to put the caret in one of the fields. */
  handle: React.MutableRefObject<ReferenceBarHandle | null>;
  onBook(index: number): void;
  onChapter(chapter: number): void;
  onVerses(verses: number[]): void;
  onSend(): void;
  onTextSearch(text: string): void;
}) {
  const [bookDraft, setBookDraft] = useState<string | null>(null);
  const [chapterDraft, setChapterDraft] = useState<string | null>(null);
  const [verseDraft, setVerseDraft] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);

  const bookRef = useRef<HTMLInputElement>(null);
  const chapterRef = useRef<HTMLInputElement>(null);
  const verseRef = useRef<HTMLInputElement>(null);

  /**
   * Set when Tab hands focus on to the next field, which has already been
   * emptied ready to type. Without it the field's own select-on-focus ran a
   * frame later and swallowed the first character typed into it.
   */
  const handedOver = useRef(false);

  /** Select what is in a field on focus, unless Tab just cleared it. */
  function selectOnFocus(node: HTMLInputElement | null) {
    if (handedOver.current) {
      handedOver.current = false;
      return;
    }
    requestAnimationFrame(() => node?.select());
  }

  /**
   * Clicking a book or a chapter in the panes types it into this bar and moves
   * on to the next field, so the mouse and the keyboard end up in the same
   * place: pick "Salmos" in the list and the caret is already in Capítulo,
   * ready for Tab to carry on to the verse.
   */
  useEffect(() => {
    handle.current = {
      focus(field) {
        if (field === 'book') {
          setBookDraft('');
          bookRef.current?.focus();
          return;
        }
        handedOver.current = true;
        if (field === 'chapter') {
          setChapterDraft('');
          chapterRef.current?.focus();
        } else {
          setVerseDraft('');
          verseRef.current?.focus();
        }
      },
    };
    return () => {
      handle.current = null;
    };
  }, [handle]);

  const maxChapter = CHAPTER_COUNTS[book] ?? 1;

  /** Books matching what has been typed so far, best first. */
  const matches = useMemo(() => {
    const text = (bookDraft ?? '').trim();
    if (!text) return [];
    const exact = findBook(text);
    const normalised = text
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
    const prefix: number[] = [];
    const inside: number[] = [];
    books.forEach((name, index) => {
      const candidate = name
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase();
      if (candidate.startsWith(normalised)) prefix.push(index);
      else if (candidate.includes(normalised)) inside.push(index);
    });
    const ordered = [...(exact !== null ? [exact] : []), ...prefix, ...inside];
    return [...new Set(ordered)].slice(0, 8);
  }, [bookDraft, books]);

  useEffect(() => setHighlight(0), [bookDraft]);

  function commitBook(index: number | undefined) {
    if (index === undefined) return false;
    onBook(index);
    setBookDraft(null);
    setChapterDraft('');
    handedOver.current = true;
    chapterRef.current?.focus();
    return true;
  }

  function onBookKey(event: React.KeyboardEvent<HTMLInputElement>) {
    const text = (bookDraft ?? '').trim();

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((h) => {
        const next = event.key === 'ArrowDown' ? h + 1 : h - 1;
        return Math.max(0, Math.min(next, matches.length - 1));
      });
      return;
    }

    // A whole reference pasted or typed in one go — "juan 3:16" — is taken as
    // one thing rather than being walked through field by field.
    if (event.key === 'Enter' || event.key === 'Tab') {
      const whole = parseQuery(text);
      if (whole) {
        event.preventDefault();
        onBook(whole.book);
        if (whole.chapter) onChapter(whole.chapter);
        if (whole.verses.length) onVerses(whole.verses);
        setBookDraft(null);
        setChapterDraft(null);
        setVerseDraft(null);
        if (event.key === 'Enter' && whole.verses.length) onSend();
        else verseRef.current?.focus();
        return;
      }
      if (matches.length) {
        event.preventDefault();
        commitBook(matches[highlight] ?? matches[0]);
        return;
      }
      if (text.length >= 3) {
        event.preventDefault();
        onTextSearch(text);
        setBookDraft(null);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.stopPropagation();
      setBookDraft(null);
      bookRef.current?.blur();
    }
  }

  function onChapterKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      setChapterDraft(null);
      setVerseDraft('');
      handedOver.current = true;
      verseRef.current?.focus();
      return;
    }
    if (event.key === 'Escape' || (event.key === 'Backspace' && !chapterDraft)) {
      event.preventDefault();
      event.stopPropagation();
      setChapterDraft(null);
      setBookDraft(books[book]);
      bookRef.current?.focus();
      bookRef.current?.select();
      return;
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const next = chapter + (event.key === 'ArrowUp' ? -1 : 1);
      if (next >= 1 && next <= maxChapter) {
        onChapter(next);
        setChapterDraft(null);
      }
    }
  }

  function onVerseKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      setVerseDraft(null);
      onSend();
      return;
    }
    if (event.key === 'Escape' || (event.key === 'Backspace' && !verseDraft)) {
      event.preventDefault();
      event.stopPropagation();
      setVerseDraft(null);
      setChapterDraft(String(chapter));
      chapterRef.current?.focus();
      chapterRef.current?.select();
    }
  }

  const showMatches = bookDraft !== null && bookDraft.trim().length > 0;

  return (
    <div className="relative w-[calc(352px*var(--ui-scale))] shrink-0">
      {/*
       * Three fields in one well, each with its own name above it and a hairline
       * between them. The single wide box it replaced gave no clue that the
       * chapter and the verse were separate places to type — an operator who
       * had never been shown the Tab sequence could not discover it.
       */}
      <div className="refbar">
        <label className="refbar-cell flex-1">
          <span className="refbar-label">{t('bible.book')}</span>
          <input
            ref={bookRef}
            value={bookDraft ?? books[book]}
            onChange={(event) => setBookDraft(event.target.value)}
            onFocus={() => setBookDraft('')}
            onBlur={() => setTimeout(() => setBookDraft(null), 120)}
            onKeyDown={onBookKey}
            placeholder={t('bible.book')}
            aria-label={t('bible.book')}
          />
        </label>

        <span className="refbar-rule" />

        <label className="refbar-cell w-[calc(58px*var(--ui-scale))]">
          <span className="refbar-label">{t('bible.chapterShort')}</span>
          <input
            ref={chapterRef}
            value={chapterDraft ?? String(chapter)}
            inputMode="numeric"
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, '').slice(0, 3);
              setChapterDraft(digits);
              const n = parseInt(digits, 10);
              if (Number.isInteger(n) && n >= 1 && n <= maxChapter) onChapter(n);
            }}
            onFocus={() => selectOnFocus(chapterRef.current)}
            onBlur={() => setChapterDraft(null)}
            onKeyDown={onChapterKey}
            placeholder="1"
            aria-label={t('bible.chapter')}
            className="num"
          />
        </label>

        <span className="refbar-rule" />

        <label className="refbar-cell w-[calc(104px*var(--ui-scale))]">
          <span className="refbar-label">{t('bible.versesShort')}</span>
          <input
            ref={verseRef}
            value={verseDraft ?? compactVerses(verses)}
            onChange={(event) => {
              const text = event.target.value.replace(/[^\d,;\-\s]/g, '');
              setVerseDraft(text);
              onVerses(parseVerses(text));
            }}
            onFocus={() => selectOnFocus(verseRef.current)}
            onBlur={() => setVerseDraft(null)}
            onKeyDown={onVerseKey}
            placeholder="1-6"
            title={t('bible.wholeChapter')}
            aria-label={t('bible.verses')}
            className="num"
          />
        </label>
      </div>

      {showMatches && (
        <ul className="rise absolute left-0 top-full z-30 mt-1 w-[280px] overflow-hidden rounded-float border border-ink-600 bg-ink-800 py-1 shadow-lift">
          {matches.map((index, position) => (
            <li key={index}>
              <button
                type="button"
                onMouseDown={(event) => {
                  event.preventDefault();
                  commitBook(index);
                }}
                className={clsx(
                  'flex w-full items-center gap-2 px-3 py-1.5 text-left text-base transition-colors',
                  position === highlight ? 'bg-signal-soft text-signal' : 'text-bone-soft hover:bg-ink-700',
                )}
              >
                <span className="truncate">{books[index]}</span>
                <span className="num ml-auto text-micro text-bone-faint">
                  {CHAPTER_COUNTS[index]}
                </span>
              </button>
            </li>
          ))}
          {matches.length === 0 && (
            <li>
              <button
                type="button"
                onMouseDown={(event) => {
                  event.preventDefault();
                  onTextSearch((bookDraft ?? '').trim());
                  setBookDraft(null);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-base text-bone-soft transition-colors hover:bg-ink-700"
              >
                <Search size={12} className="shrink-0 text-bone-faint" />
                <span className="truncate">{t('bible.searchText')}</span>
              </button>
            </li>
          )}
          <li className="px-3 pb-0.5 pt-1.5 text-micro text-bone-faint">{t('bible.refHint')}</li>
        </ul>
      )}
    </div>
  );
}

// ── Pieces ──────────────────────────────────────────────────────────────────

function VerseRow({
  number,
  text,
  active,
  follow,
  onClick,
  onSend,
  onStage,
  drag,
}: {
  number: number;
  text: string;
  active: boolean;
  /** False when the pointer picked this verse: then the list stays put. */
  follow: boolean;
  drag: ReturnType<typeof cueDragProps>;
  onClick(event: React.MouseEvent): void;
  onSend(): void;
  onStage(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  /*
   * Keep a couple of verses either side of the selected one in view.
   * Scrolling only as far as "just visible" put the verse being read hard
   * against the top or bottom edge, which is exactly when an operator wants to
   * see what is coming: they are following a reading, not looking one up.
   */
  useEffect(() => {
    const node = ref.current;
    if (!active || !node) return;

    const list = node.closest('[data-verse-list]') as HTMLElement | null;
    if (!list) {
      node.scrollIntoView({ block: 'nearest' });
      return;
    }

    const listBox = list.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const above = box.top - listBox.top;
    const below = listBox.bottom - box.bottom;

    // Out of sight altogether (a passage opened from a service, a chapter
    // stepped into): bring it to the middle.
    if (above < 0 || below < 0) {
      if (!follow) {
        node.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (box.bottom < listBox.top || box.top > listBox.bottom || box.height > listBox.height) {
        list.scrollTop += above - (listBox.height - box.height) / 2;
        return;
      }
    }
    if (!follow) return;

    // Walking with the arrows: scroll only as far as keeps a couple of verses
    // in sight ahead, so the list glides a verse at a time instead of jumping
    // half a screen every few steps.
    const margin = Math.min(box.height * 2.5, (listBox.height - box.height) / 2);
    if (above < margin) list.scrollTop -= margin - above;
    else if (below < margin) list.scrollTop += margin - below;
    // Only a verse becoming picked scrolls; `follow` is read as of that render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  return (
    <div
      ref={ref}
      {...drag}
      className={clsx(
        // Verses are picked, not copied: a drag across two of them was
        // selecting their text instead of extending the selection.
        'group flex select-none items-start gap-2.5 px-3 py-1.5 transition-colors',
        active ? 'bg-signal-soft' : 'hover:bg-ink-800',
      )}
    >
      <button
        type="button"
        onClick={onClick}
        onDoubleClick={onSend}
        // Shift-clicking to extend a selection left a ring around the last
        // verse touched, on top of the tint that already says it is selected.
        className="flex min-w-0 flex-1 gap-2.5 text-left focus:outline-none"
      >
        <span
          className={clsx(
            'num w-7 shrink-0 pt-px text-right text-small',
            active ? 'font-semibold text-signal' : 'text-bone-faint',
          )}
        >
          {number}
        </span>
        <span className={clsx('text-base leading-relaxed', active ? 'text-bone' : 'text-bone-soft')}>
          {text}
        </span>
      </button>
      <RowActions onStage={onStage} onSend={onSend} className="mt-px" />
    </div>
  );
}

/**
 * A testament heading. It is a band rather than a faint caption, and it sticks
 * while its books scroll under it, so the list always says which half of the
 * Bible it is in. It stays grey: colour in this app means state.
 */
function Section({ label }: { label: string }) {
  return (
    <p className="rule-b sticky top-0 z-10 bg-ink-800 px-2.5 py-1.5 text-small font-semibold text-bone">
      {label}
    </p>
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
  // The open book is always in sight: opening Salmos from search or a program
  // used to leave the list sitting at Génesis.
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'center' });
  }, [active]);
  return (
    <button
      ref={ref}
      type="button"
      onClick={onSelect}
      className={clsx(
        'block w-full truncate px-2.5 py-1 text-left text-base transition-colors',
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
  const updateTheme = useSettings((s) => s.updateTheme);
  const layout = settings.theme.bibleLayout ?? 'stacked';
  // The layout is part of the theme, so a verse already on the screen re-sets
  // at once rather than on the next verse.
  const setLayout = (bibleLayout: 'stacked' | 'columns') => {
    updateTheme({ bibleLayout });
    useOutput.getState().refreshTheme();
  };

  return (
    <div className="ml-auto flex shrink-0 items-center gap-1">
      {/* Only meaningful once two versions share a slide. */}
      {settings.bibleVersions.length > 1 && (
        <div className="mr-1 flex items-center gap-0.5">
          <IconButton
            label={t('bible.layoutStacked')}
            tone="outline"
            active={layout === 'stacked'}
            onClick={() => setLayout('stacked')}
          >
            <Rows2 size={14} />
          </IconButton>
          <IconButton
            label={t('bible.layoutColumns')}
            tone="outline"
            active={layout === 'columns'}
            onClick={() => setLayout('columns')}
          >
            <Columns2 size={14} />
          </IconButton>
        </div>
      )}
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
              'num h-row rounded-control border px-2 text-small font-medium transition-colors',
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
  searching,
  language,
  onPick,
}: {
  hits: VerseHit[];
  searching: boolean;
  language: 'es' | 'en';
  onPick(hit: VerseHit): void;
}) {
  if (searching && hits.length === 0) {
    return (
      <div className="flex-1">
        <Empty icon={<Search size={22} />}>{t('bible.searching')}</Empty>
      </div>
    );
  }

  if (hits.length === 0) {
    return (
      <div className="flex-1">
        <Empty icon={<Search size={22} />}>{t('bible.searchEmpty')}</Empty>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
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
              <span className="line-clamp-2 text-base leading-relaxed text-bone-soft">
                {hit.text}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A pair of arrows with the thing they step named between them. */
function Stepper({
  label,
  back,
  forward,
}: {
  label: string;
  back: { label: string; icon: React.ReactNode; run(): void };
  forward: { label: string; icon: React.ReactNode; run(): void };
}) {
  return (
    <div className="flex h-row items-stretch overflow-hidden rounded-control border border-ink-600">
      <IconButton label={back.label} className="rounded-none" onClick={back.run}>
        {back.icon}
      </IconButton>
      <span className="flex items-center px-1 text-small text-bone-dim">{label}</span>
      <IconButton label={forward.label} className="rounded-none" onClick={forward.run}>
        {forward.icon}
      </IconButton>
    </div>
  );
}

/** Every verse from one number to another, in reading order. */
function span(a: number, b: number): number[] {
  const out: number[] = [];
  for (let v = Math.min(a, b); v <= Math.max(a, b); v++) out.push(v);
  return out;
}
