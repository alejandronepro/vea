import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { BIBLE_VERSIONS, BIBLE_BOOKS_EN, BIBLE_LANGUAGES, CHAPTER_COUNTS, getBookNames } from '../data/bible';
import { getChapter } from '../data/bible-loader';
import { useViews } from '../context/ViewsContext';
import { useSettings } from '../context/SettingsContext';
import { sendToScreen, onPresentationEvent, notifyPresentation } from '../utils/presentationBus';
import { FaBookBible, FaMagnifyingGlass, FaPlus, FaChevronRight, FaCheck, FaClock, FaXmark, FaChevronDown } from 'react-icons/fa6';
import { tr } from '../utils/i18n';
import PanelHeader from '../components/PanelHeader';
import { parseVerseRange, indicesToRangeString, toSuperscript } from '../utils/bibleUtils';

/** A verse with multi-version text loaded from per-book files. */
interface LoadedVerse {
  reference: string;
  book: string;
  chapter: number;
  verse: number;
  /** Text keyed by version id */
  texts: Record<string, string>;
}

// ── Persistent state across panel switches ────────────
let _savedBookIdx: number | null = null;
let _savedChapter: number | null = null;
let _savedVerseIdx: number | null = null;
let _savedVersions: string[] | null = null;
let _savedPresenting = false;
let _savedShowBookBrowser = true;
let _savedChapterVerses: LoadedVerse[] = [];
let _savedSelectedVerses: number[] = [];

export default function BiblePanel() {
  const { activeViews, addItem, addItems, createView, activeViewId, isLive, stopLive } = useViews();
  const { settings } = useSettings();
  const lang = settings.appLanguage;

  // Localized book names based on app language
  const bookNames = useMemo(() => getBookNames(lang), [lang]);

  const normalizeVersionIds = useCallback((values: string[]) => {
    const normalized = values
      .map((value) => {
        if (value === 'en') return 'kjv';
        if (value === 'es') return 'rvr';
        return value;
      })
      .filter((id) => BIBLE_VERSIONS.some((version) => version.id === id));
    return normalized.length > 0 ? Array.from(new Set(normalized)) : [settings.defaultBibleVersion || 'rvr'];
  }, [settings.defaultBibleVersion]);

  // Version picker UI state
  const [showVersionPicker, setShowVersionPicker] = useState<'primary' | 'secondary' | null>(null);
  // Verse font size user control
  const [verseFontSize, setVerseFontSize] = useState<0 | 1 | 2 | 3>(1);
  const verseFontClass = ['text-sm', 'text-base', 'text-lg', 'text-xl'][verseFontSize];

  const [selectedVersions, setSelectedVersions] = useState<string[]>(
    _savedVersions ?? normalizeVersionIds(settings.defaultBibleLanguages)
  );

  // Only sync from settings on first mount (when no saved state)
  useEffect(() => {
    if (_savedVersions === null) {
      setSelectedVersions(normalizeVersionIds(settings.defaultBibleLanguages));
    }
  }, [settings.defaultBibleLanguages, normalizeVersionIds]);

  // Browse state — restore from saved
  const [bookQuery, setBookQuery] = useState('');
  const [selectedBookIdx, setSelectedBookIdx] = useState<number | null>(_savedBookIdx);
  const [selectedChapter, setSelectedChapter] = useState<number | null>(_savedChapter);
  const [activeVerseIdx, setActiveVerseIdx] = useState<number | null>(_savedVerseIdx);
  const [presenting, setPresenting] = useState(_savedPresenting);
  const [showBookBrowser, setShowBookBrowser] = useState(_savedShowBookBrowser);
  const [showAddToView, setShowAddToView] = useState(false);
  const [addToViewStep, setAddToViewStep] = useState<'type' | 'view'>('type');
  const [addToViewMode, setAddToViewMode] = useState<'passage' | 'individual' | 'chapter'>('passage');
  const [newViewName, setNewViewName] = useState('');
  const [loadingChapter, setLoadingChapter] = useState(false);
  const [addToViewSuccess, setAddToViewSuccess] = useState(false);
  const [lastAddedVerses, setLastAddedVerses] = useState<Set<number>>(new Set());

  // Multi-verse selection
  const [selectedVerseIndices, setSelectedVerseIndices] = useState<Set<number>>(new Set(_savedSelectedVerses));

  // Loaded chapter verses
  const [chapterVerses, setChapterVerses] = useState<LoadedVerse[]>(_savedChapterVerses);

  // Chapter / verse quick-input refs + state
  const chapterInputRef = useRef<HTMLInputElement>(null);
  const verseInputRef = useRef<HTMLInputElement>(null);
  const bookSearchRef = useRef<HTMLInputElement>(null);
  const [chapterInput, setChapterInput] = useState('');
  const [verseInput, setVerseInput] = useState('');
  const [verseInputFocused, setVerseInputFocused] = useState(false);
  const [showRecentDropdown, setShowRecentDropdown] = useState(false);
  const [recentVerses, setRecentVerses] = useState<{ reference: string; bookIdx: number; chapter: number; range: string }[]>([]);
  const [justMovedFromChapter, setJustMovedFromChapter] = useState(false);
  const recentDropdownRef = useRef<HTMLDivElement>(null);

  // Keep book search focused whenever the book browser is visible
  const bookBrowserVisible = showBookBrowser || selectedBookIdx === null;
  useEffect(() => {
    if (bookBrowserVisible) {
      // Focus on mount and after any interaction
      const timer = setTimeout(() => bookSearchRef.current?.focus(), 50);
      return () => clearTimeout(timer);
    }
  }, [bookBrowserVisible]);

  // Refs for verse auto-scroll
  const verseListRef = useRef<HTMLDivElement>(null);
  const verseRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  // Book grid auto-fit — scales pills so all books fill the height without scrolling
  const bookGridRef = useRef<HTMLDivElement>(null);

  // Close recent dropdown when clicking outside.
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (!showRecentDropdown) return;
      const target = event.target as Node;
      if (recentDropdownRef.current && !recentDropdownRef.current.contains(target)) {
        setShowRecentDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [showRecentDropdown]);

  // When changing chapters, remember which verse to auto-select once loaded
  const pendingVerseAfterLoad = useRef<'first' | 'last' | null>(null);
  const wasPresenting = useRef(false);

  // Derived display names
  const selectedBookName = selectedBookIdx !== null ? bookNames[selectedBookIdx] : '';

  // ── Persist state on every change ───────────────────
  useEffect(() => { _savedBookIdx = selectedBookIdx; }, [selectedBookIdx]);
  useEffect(() => { _savedChapter = selectedChapter; }, [selectedChapter]);
  useEffect(() => { _savedVerseIdx = activeVerseIdx; }, [activeVerseIdx]);
  useEffect(() => { _savedVersions = selectedVersions; }, [selectedVersions]);
  useEffect(() => { _savedPresenting = presenting; }, [presenting]);
  useEffect(() => { _savedShowBookBrowser = showBookBrowser; }, [showBookBrowser]);
  useEffect(() => { _savedChapterVerses = chapterVerses; }, [chapterVerses]);
  useEffect(() => { _savedSelectedVerses = [...selectedVerseIndices]; }, [selectedVerseIndices]);

  // Listen for panel reset (double-click nav icon)
  useEffect(() => {
    const handler = (e: Event) => {
      if ((e as CustomEvent).detail === 'bible') {
        setSelectedBookIdx(null);
        setBookQuery('');
        setSelectedChapter(null);
        setActiveVerseIdx(null);
        setSelectedVerseIndices(new Set());
        setPresenting(false);
        setChapterVerses([]);
        setShowBookBrowser(true);
      }
    };
    window.addEventListener('vea:panel-reset', handler);
    return () => window.removeEventListener('vea:panel-reset', handler);
  }, []);

  // Listen for presentation clear (e.g. ControlBar "End" button) to sync presenting state
  useEffect(() => {
    return onPresentationEvent((payload) => {
      if (payload.type === 'clear') {
        setPresenting(false);
      }
    });
  }, []);

  // Filtered book indices for search (matches both languages)
  const filteredBookIndices = useMemo(() => {
    const indices = bookNames.map((_: string, i: number) => i);
    if (!bookQuery) return indices;
    const q = bookQuery.toLowerCase();
    return indices.filter((i: number) =>
      bookNames[i].toLowerCase().includes(q) || BIBLE_BOOKS_EN[i].toLowerCase().includes(q)
    );
  }, [bookQuery, bookNames]);

  const otIndices = useMemo(() => filteredBookIndices.filter((i: number) => i < 39), [filteredBookIndices]);
  const ntIndices = useMemo(() => filteredBookIndices.filter((i: number) => i >= 39), [filteredBookIndices]);

  // Auto-highlight the first matching book while searching
  const highlightedBookIdx = useMemo(() => {
    if (!bookQuery) return null;
    return filteredBookIndices.length > 0 ? filteredBookIndices[0] : null;
  }, [bookQuery, filteredBookIndices]);

  // Scroll highlighted book into view
  useEffect(() => {
    if (highlightedBookIdx === null) return;
    const el = document.querySelector(`[data-book-idx="${highlightedBookIdx}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [highlightedBookIdx]);

  // Auto-fit the book grid: binary-search the largest pill scale that still fits the height.
  useEffect(() => {
    const el = bookGridRef.current;
    if (!el) return;
    const fit = () => {
      const node = bookGridRef.current;
      if (!node || node.clientHeight === 0) return;
      let lo = 0.5, hi = 1.5;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        node.style.setProperty('--bs', mid.toFixed(3));
        if (node.scrollHeight <= node.clientHeight) lo = mid;
        else hi = mid;
      }
      node.style.setProperty('--bs', lo.toFixed(3));
    };
    fit();
    // Re-fit on every animation frame the container resizes (rAF-throttled to one fit per
    // frame) so the pills track the pane's width *continuously* during the collapse/expand
    // reveal instead of snapping once the animation settles. One fit per frame keeps the
    // binary-search cost bounded (no synchronous reflow storm).
    let raf = 0;
    const ro = new ResizeObserver(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; fit(); });
    });
    ro.observe(el);
    return () => { ro.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [bookBrowserVisible, otIndices.length, ntIndices.length, lang]);

  // Available chapters for selected book
  const availableChapters = useMemo(() => {
    if (selectedBookIdx === null) return [];
    const count = CHAPTER_COUNTS[selectedBookIdx] ?? 0;
    return Array.from({ length: count }, (_, i) => i + 1);
  }, [selectedBookIdx]);

  // Load chapter data from all selected versions
  const loadChapterData = useCallback(async (bookIdx: number, chapter: number, versions: string[]) => {
    if (bookIdx < 0 || versions.length === 0) {
      setChapterVerses([]);
      return;
    }

    setLoadingChapter(true);
    try {
      const chapterIdx = chapter - 1;
      const results = await Promise.all(
        versions.map(async (vid) => {
          try {
            const verses = await getChapter(vid, bookIdx, chapterIdx);
            return { vid, verses };
          } catch {
            return { vid, verses: [] as string[] };
          }
        })
      );

      const maxVerses = Math.max(...results.map((r) => r.verses.length), 0);
      const bookName = BIBLE_BOOKS_EN[bookIdx];

      const loaded: LoadedVerse[] = [];
      for (let v = 0; v < maxVerses; v++) {
        const texts: Record<string, string> = {};
        for (const { vid, verses } of results) {
          if (verses[v]) texts[vid] = verses[v];
        }
        loaded.push({
          reference: `${bookName} ${chapter}:${v + 1}`,
          book: bookName,
          chapter,
          verse: v + 1,
          texts,
        });
      }

      setChapterVerses(loaded);

      // Auto-select first or last verse after chapter change
      if (pendingVerseAfterLoad.current && loaded.length > 0) {
        const idx = pendingVerseAfterLoad.current === 'last' ? loaded.length - 1 : 0;
        setActiveVerseIdx(idx);
        if (wasPresenting.current) {
          // Continue presenting in new chapter
          const verse = loaded[idx];
          if (verse) {
            // Defer presentation send to next tick so state is settled
            setTimeout(() => {
              sendVerseToPresentation_ref.current?.(idx);
            }, 0);
          }
        }
        pendingVerseAfterLoad.current = null;
        wasPresenting.current = false;
      }
    } catch (err) {
      console.error('Failed to load chapter:', err);
      setChapterVerses([]);
    } finally {
      setLoadingChapter(false);
    }
  }, []);

  // Trigger load when book, chapter, or versions change
  useEffect(() => {
    if (selectedBookIdx !== null && selectedChapter && selectedVersions.length > 0) {
      loadChapterData(selectedBookIdx, selectedChapter, selectedVersions);
    } else {
      setChapterVerses([]);
    }
  }, [selectedBookIdx, selectedChapter, selectedVersions, loadChapterData]);

  // Add verse to recent history (max 10)
  const addToRecentVerses = useCallback((bookIdx: number, chapter: number, range: string) => {
    const reference = `${getBookNames(lang)[bookIdx]} ${chapter}:${range}`;
    setRecentVerses((prev) => {
      const filtered = prev.filter((v) => v.reference !== reference);
      return [{ reference, bookIdx, chapter, range }, ...filtered].slice(0, 10);
    });
  }, [lang]);

  // Load a recent verse
  const loadRecentVerse = useCallback((bookIdx: number, chapter: number, range: string) => {
    setSelectedBookIdx(bookIdx);
    setSelectedChapter(chapter);
    setShowBookBrowser(false);
    const indices = parseVerseRange(range, 999);
    setSelectedVerseIndices(new Set(indices));
    if (indices.length > 0) {
      setActiveVerseIdx(indices[0]);
    }
    setShowRecentDropdown(false);
  }, []);

  const notifyBibleBrowse = useCallback((override?: { verseIndex?: number; selectedCount?: number; presenting?: boolean }) => {
    if (selectedBookIdx !== null && selectedChapter && chapterVerses.length > 0) {
      notifyPresentation({
        type: 'bible-browse',
        data: {
          bookIdx: selectedBookIdx,
          chapter: selectedChapter,
          verseIndex: override?.verseIndex ?? activeVerseIdx ?? 0,
          totalVerses: chapterVerses.length,
          selectedCount: override?.selectedCount ?? selectedVerseIndices.size,
          presenting: override?.presenting ?? presenting,
        },
      });
    } else {
      // Clear ControlBar nav when not viewing verses
      notifyPresentation({ type: 'bible-browse', data: null });
    }
  }, [activeVerseIdx, chapterVerses.length, presenting, selectedBookIdx, selectedChapter, selectedVerseIndices.size]);

  // Notify ControlBar of bible browsing state when chapter verses load or selection changes
  useEffect(() => {
    notifyBibleBrowse();
  }, [notifyBibleBrowse]);


  // Send verse to presentation screen
  const sendVerseToPresentation = useCallback((verseIdx: number) => {
    const verse = chapterVerses[verseIdx];
    if (!verse) return;
    // Stop any running service so controls update correctly
    if (isLive) stopLive();
    const localizedRef = `${selectedBookName} ${verse.chapter}:${verse.verse}`;
    const data = {
      reference: verse.reference,
      localizedReference: localizedRef,
      bookIdx: selectedBookIdx,
      chapter: verse.chapter,
      verseIndex: verseIdx,
      totalVerses: chapterVerses.length,
      versions: selectedVersions.map((vid) => ({
        versionName: BIBLE_VERSIONS.find((v) => v.id === vid)?.abbreviation || vid,
        text: verse.texts[vid] || '',
      })),
    };
    setPresenting(true);
    setActiveVerseIdx(verseIdx);
    setSelectedVerseIndices(new Set([verseIdx]));
    // Send presentation event first
    sendToScreen({ type: 'bible', data });
    // Then immediately notify with presenting state to ensure control bar updates
    notifyBibleBrowse({ verseIndex: verseIdx, selectedCount: 1, presenting: true });
    // Add to recent verses
    addToRecentVerses(selectedBookIdx!, verse.chapter, String(verse.verse));
  }, [chapterVerses, notifyBibleBrowse, selectedVersions, selectedBookName, selectedBookIdx, addToRecentVerses]);

  // Send multiple verses as a combined passage to presentation screen
  const sendVersesToPresentation = useCallback((indices: number[]) => {
    const sorted = [...indices].sort((a, b) => a - b);
    const verses = sorted.map((i) => chapterVerses[i]).filter(Boolean);
    if (verses.length === 0) return;
    if (verses.length === 1) {
      sendVerseToPresentation(sorted[0]);
      return;
    }
    const rangeStr = indicesToRangeString(sorted);
    const localizedRef = `${selectedBookName} ${verses[0].chapter}:${rangeStr}`;
    const bookName = BIBLE_BOOKS_EN[selectedBookIdx!];
    const reference = `${bookName} ${verses[0].chapter}:${rangeStr}`;
    const data = {
      reference,
      localizedReference: localizedRef,
      bookIdx: selectedBookIdx,
      chapter: verses[0].chapter,
      verseIndex: sorted[0],
      totalVerses: chapterVerses.length,
      selectedCount: sorted.length,
      versions: selectedVersions.map((vid) => ({
        versionName: BIBLE_VERSIONS.find((v) => v.id === vid)?.abbreviation || vid,
        text: verses
          .map((v) => `${toSuperscript(v.verse)} ${v.texts[vid] || ''}`)
          .join(' '),
      })),
    };
    setPresenting(true);
    setActiveVerseIdx(sorted[0]);
    // Send presentation event first
    sendToScreen({ type: 'bible', data });
    // Then immediately notify with presenting state to ensure control bar updates
    notifyBibleBrowse({ verseIndex: sorted[0], selectedCount: sorted.length, presenting: true });
    // Add to recent verses
    addToRecentVerses(selectedBookIdx!, verses[0].chapter, indicesToRangeString(sorted));
  }, [chapterVerses, notifyBibleBrowse, selectedVersions, selectedBookName, selectedBookIdx, sendVerseToPresentation, addToRecentVerses]);

  // Keep a ref to the latest sendVerseToPresentation for deferred calls
  const sendVerseToPresentation_ref = useRef(sendVerseToPresentation);
  useEffect(() => { sendVerseToPresentation_ref.current = sendVerseToPresentation; }, [sendVerseToPresentation]);

  const handlePrev = useCallback(() => {
    if (activeVerseIdx !== null && activeVerseIdx > 0) {
      sendVerseToPresentation(activeVerseIdx - 1);
    }
  }, [activeVerseIdx, sendVerseToPresentation]);

  const handleNext = useCallback(() => {
    if (activeVerseIdx !== null && activeVerseIdx < chapterVerses.length - 1) {
      sendVerseToPresentation(activeVerseIdx + 1);
    }
  }, [activeVerseIdx, chapterVerses.length, sendVerseToPresentation]);

  // Chapter boundary confirmation state
  const [chapterBoundaryPrompt, setChapterBoundaryPrompt] = useState<'prev' | 'next' | null>(null);

  // Smooth-scroll active verse to ~1/3 from top so context is visible above and below
  useEffect(() => {
    if (activeVerseIdx === null) return;
    const el = verseRefs.current.get(activeVerseIdx);
    const container = verseListRef.current;
    if (el && container) {
      const containerH = container.clientHeight;
      const targetTop = el.offsetTop - Math.floor(containerH / 3);
      container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
    }
  }, [activeVerseIdx, chapterVerses.length]);

  // Navigate to previous chapter
  const handlePrevChapter = useCallback(() => {
    if (selectedBookIdx === null || !selectedChapter) return;
    wasPresenting.current = presenting;
    pendingVerseAfterLoad.current = 'last';
    if (selectedChapter > 1) {
      setSelectedChapter(selectedChapter - 1);
      setActiveVerseIdx(null);
      setSelectedVerseIndices(new Set());
    } else if (selectedBookIdx > 0) {
      const prevBookIdx = selectedBookIdx - 1;
      const prevBookChapters = CHAPTER_COUNTS[prevBookIdx] ?? 1;
      setSelectedBookIdx(prevBookIdx);
      setSelectedChapter(prevBookChapters);
      setActiveVerseIdx(null);
      setSelectedVerseIndices(new Set());
    }
  }, [selectedBookIdx, selectedChapter, presenting]);

  // Navigate to next chapter
  const handleNextChapter = useCallback(() => {
    if (selectedBookIdx === null || !selectedChapter) return;
    wasPresenting.current = presenting;
    pendingVerseAfterLoad.current = 'first';
    const maxCh = CHAPTER_COUNTS[selectedBookIdx] ?? 1;
    if (selectedChapter < maxCh) {
      setSelectedChapter(selectedChapter + 1);
      setActiveVerseIdx(null);
      setSelectedVerseIndices(new Set());
    } else if (selectedBookIdx < 65) {
      setSelectedBookIdx(selectedBookIdx + 1);
      setSelectedChapter(1);
      setActiveVerseIdx(null);
      setSelectedVerseIndices(new Set());
    }
  }, [selectedBookIdx, selectedChapter, presenting]);

  // Keyboard shortcuts: Arrow keys for prev/next verse, ESC for progressive back
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;

      // Enter confirms chapter boundary prompt
      if (e.key === 'Enter' && chapterBoundaryPrompt) {
        e.preventDefault();
        if (chapterBoundaryPrompt === 'prev') handlePrevChapter();
        if (chapterBoundaryPrompt === 'next') handleNextChapter();
        setChapterBoundaryPrompt(null);
        return;
      }

      // ESC dismisses boundary prompt first
      if (e.key === 'Escape' && chapterBoundaryPrompt) {
        e.preventDefault();
        setChapterBoundaryPrompt(null);
        return;
      }

      // Enter presents the currently highlighted verse
      if (e.key === 'Enter' && activeVerseIdx !== null) {
        e.preventDefault();
        if (selectedVerseIndices.size > 1) {
          sendVersesToPresentation([...selectedVerseIndices]);
        } else {
          sendVerseToPresentation(activeVerseIdx);
        }
        return;
      }

      // Up/Down arrows: navigate verses
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        // Auto-start at verse 1 when no verse is selected
        if (activeVerseIdx === null && chapterVerses.length > 0 && selectedChapter) {
          setActiveVerseIdx(0);
          setSelectedVerseIndices(new Set([0]));
          if (presenting) sendVerseToPresentation(0);
          return;
        }
        if (activeVerseIdx !== null && activeVerseIdx > 0) {
          setChapterBoundaryPrompt(null);
          const newIdx = activeVerseIdx - 1;
          setActiveVerseIdx(newIdx);
          setSelectedVerseIndices(new Set([newIdx]));
          if (presenting) sendVerseToPresentation(newIdx);
        } else if (activeVerseIdx !== null) {
          // At first verse — show confirmation for previous chapter
          setChapterBoundaryPrompt('prev');
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        // Auto-start at verse 1 when no verse is selected
        if (activeVerseIdx === null && chapterVerses.length > 0 && selectedChapter) {
          setActiveVerseIdx(0);
          setSelectedVerseIndices(new Set([0]));
          if (presenting) sendVerseToPresentation(0);
          return;
        }
        // Jump past the last selected verse when multiple are selected
        const lastSelected = selectedVerseIndices.size > 1
          ? Math.max(...selectedVerseIndices)
          : activeVerseIdx;
        if (lastSelected !== null && lastSelected < chapterVerses.length - 1) {
          setChapterBoundaryPrompt(null);
          const newIdx = lastSelected + 1;
          setActiveVerseIdx(newIdx);
          setSelectedVerseIndices(new Set([newIdx]));
          if (presenting) sendVerseToPresentation(newIdx);
        } else if (lastSelected !== null) {
          // At last verse — show confirmation for next chapter
          setChapterBoundaryPrompt('next');
        }
        return;
      }

      // Left/Right arrows: navigate chapters
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrevChapter();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextChapter();
        return;
      }

      // Progressive ESC/Backspace: presenting → stop → focus verse input → focus chapter input + show chapters
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        if (presenting) {
          sendToScreen({ type: 'clear', data: null });
          setPresenting(false);
        } else if (activeVerseIdx !== null) {
          // Focus verse input and highlight the current verse number
          const display = selectedVerseIndices.size > 1
            ? indicesToRangeString([...selectedVerseIndices])
            : String(activeVerseIdx + 1);
          setVerseInput(display);
          setVerseInputFocused(true);
          setActiveVerseIdx(null);
          setSelectedVerseIndices(new Set());
          setTimeout(() => {
            verseInputRef.current?.focus();
            verseInputRef.current?.select();
          }, 50);
        } else if (selectedChapter !== null) {
          // Focus chapter input and show chapter grid
          setChapterInput(String(selectedChapter));
          setSelectedChapter(null);
          setChapterVerses([]);
          setTimeout(() => {
            chapterInputRef.current?.focus();
            chapterInputRef.current?.select();
          }, 50);
        } else if (selectedBookIdx !== null && !showBookBrowser) {
          setSelectedBookIdx(null);
          setShowBookBrowser(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeVerseIdx, presenting, selectedChapter, selectedBookIdx, showBookBrowser, chapterBoundaryPrompt, chapterVerses.length, handlePrevChapter, handleNextChapter, sendVerseToPresentation, sendVersesToPresentation, selectedVerseIndices]);

  // Listen for ControlBar commands
  useEffect(() => {
    const handler = (e: Event) => {
      const action = (e as CustomEvent).detail as string;
      if (action === 'bible:prev') handlePrev();
      if (action === 'bible:next') handleNext();
      if (action === 'bible:prev-chapter') handlePrevChapter();
      if (action === 'bible:next-chapter') handleNextChapter();
      if (action === 'bible:present') {
        if (chapterVerses.length > 0) {
          if (selectedVerseIndices.size > 1) {
            sendVersesToPresentation([...selectedVerseIndices]);
          } else if (selectedVerseIndices.size === 1) {
            sendVerseToPresentation([...selectedVerseIndices][0]);
          } else if (activeVerseIdx !== null) {
            sendVerseToPresentation(activeVerseIdx);
          } else {
            sendVerseToPresentation(0);
          }
        }
      }
      if (action === 'bible:add-to-view') {
        setShowAddToView((prev) => !prev);
        setAddToViewStep('type');
        setAddToViewMode('passage');
        setNewViewName('');
      }
      if (action === 'bible:navigate-to') {
        // Navigate to the current bible presentation (switch panel + ensure verse is visible)
        setShowBookBrowser(false);
      }
    };
    window.addEventListener('vea:bible-control', handler);
    return () => window.removeEventListener('vea:bible-control', handler);
  }, [handlePrev, handleNext, handlePrevChapter, handleNextChapter, chapterVerses.length, activeVerseIdx, sendVerseToPresentation]);

  const handleAddToView = (viewId: string) => {
    const indices = [...selectedVerseIndices].sort((a, b) => a - b);
    if (indices.length > 1) {
      // Add as passage
      const rangeStr = indicesToRangeString(indices);
      const bookName = BIBLE_BOOKS_EN[selectedBookIdx!];
      const chapter = chapterVerses[indices[0]]?.chapter;
      const ref = `${bookName} ${chapter}:${rangeStr}`;
      addItem(viewId, {
        type: 'bible',
        label: `${ref} (${selectedVersions.map((v) => v.toUpperCase()).join('/')})`,
        ref,
      });
    } else {
      const idx = indices.length === 1 ? indices[0] : activeVerseIdx;
      if (idx === null || idx === undefined) return;
      const verse = chapterVerses[idx];
      if (!verse) return;
      addItem(viewId, {
        type: 'bible',
        label: `${verse.reference} (${selectedVersions.map((v) => v.toUpperCase()).join('/')})`,
        ref: verse.reference,
      });
    }
    setShowAddToView(false);
    setAddToViewSuccess(true);
    setLastAddedVerses(new Set(selectedVerseIndices));
    setTimeout(() => setAddToViewSuccess(false), 3000);
  };

  const handleAddIndividualToView = (viewId: string) => {
    const indices = [...selectedVerseIndices].sort((a, b) => a - b);
    if (indices.length === 0 && activeVerseIdx !== null) {
      indices.push(activeVerseIdx);
    }
    const items = indices.map((i) => {
      const v = chapterVerses[i];
      return {
        type: 'bible' as const,
        label: `${v.reference} (${selectedVersions.map((vid) => vid.toUpperCase()).join('/')})`,
        ref: v.reference,
      };
    });
    addItems(viewId, items);
    setShowAddToView(false);
    setAddToViewSuccess(true);
    setLastAddedVerses(new Set(selectedVerseIndices));
    setTimeout(() => setAddToViewSuccess(false), 3000);
  };

  const handleAddChapterToView = (viewId: string) => {
    if (selectedBookIdx === null || !selectedChapter) return;
    addItems(
      viewId,
      chapterVerses.map((v) => ({
        type: 'bible' as const,
        label: `${v.reference} (${selectedVersions.map((vid) => vid.toUpperCase()).join('/')})`,
        ref: v.reference,
      }))
    );
    setShowAddToView(false);
    setAddToViewSuccess(true);
    setLastAddedVerses(new Set(selectedVerseIndices));
    setTimeout(() => setAddToViewSuccess(false), 3000);
  };

  /** Performs the add-to-view based on the selected mode */
  const performAddToView = (viewId: string) => {
    if (addToViewMode === 'passage') handleAddToView(viewId);
    else if (addToViewMode === 'individual') handleAddIndividualToView(viewId);
    else if (addToViewMode === 'chapter') handleAddChapterToView(viewId);
  };

  // Book / Chapter selection helpers
  const selectBook = (idx: number) => {
    setSelectedBookIdx(idx);
    setSelectedChapter(null);
    setActiveVerseIdx(null);
    setSelectedVerseIndices(new Set());
    setPresenting(false);
    setBookQuery('');
    setShowBookBrowser(false);
    setTimeout(() => chapterInputRef.current?.focus(), 80);
  };

  const selectChapter = (ch: number) => {
    setSelectedChapter(ch);
    setActiveVerseIdx(null);
    setSelectedVerseIndices(new Set());
    setPresenting(false);
    setTimeout(() => verseInputRef.current?.focus(), 80);
  };

  // Chapter input handlers
  const handleChapterInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '');
    setChapterInput(val);
    if (val) {
      const ch = parseInt(val);
      const maxCh = availableChapters.length;
      if (ch > 0 && ch <= maxCh) {
        // Immediately select the chapter as user types
        setSelectedChapter(ch);
        setActiveVerseIdx(null);
        setPresenting(false);
        // If unambiguous (can't form a larger valid number), clear input and move to verse
        if (ch * 10 > maxCh || val.length >= String(maxCh).length) {
          setChapterInput('');
          setTimeout(() => verseInputRef.current?.focus(), 80);
        }
      }
    }
  };

  // Derive highlighted chapter from chapter input for grid highlight
  const highlightedChapter = useMemo(() => {
    if (!chapterInput) return null;
    const ch = parseInt(chapterInput);
    if (ch > 0 && ch <= availableChapters.length) return ch;
    return null;
  }, [chapterInput, availableChapters.length]);

  // Scroll highlighted chapter into view
  useEffect(() => {
    if (highlightedChapter === null) return;
    const el = document.querySelector(`[data-chapter="${highlightedChapter}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [highlightedChapter]);

  const handleChapterKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const input = e.target as HTMLInputElement;
    const allSelected = input.value.length > 0 && input.selectionStart === 0 && input.selectionEnd === input.value.length;

    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      if (chapterInput) {
        const ch = parseInt(chapterInput);
        if (ch > 0 && ch <= availableChapters.length) {
          setSelectedChapter(ch);
          setChapterInput('');
          setActiveVerseIdx(null);
          setPresenting(false);
        }
      }
      setJustMovedFromChapter(true);
      setTimeout(() => {
        verseInputRef.current?.focus();
        verseInputRef.current?.select();
      }, 50);
    }
    if (e.key === 'Enter') {
      if (chapterInput) {
        const ch = parseInt(chapterInput);
        if (ch > 0 && ch <= availableChapters.length) {
          setSelectedChapter(ch);
          setChapterInput('');
          setActiveVerseIdx(null);
          setPresenting(false);
        }
      }
      setTimeout(() => verseInputRef.current?.focus(), 50);
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      // If there's a valid chapter selected, move to verse field and highlight first verse
      if (selectedChapter && chapterVerses.length > 0) {
        setActiveVerseIdx(0);
        setSelectedVerseIndices(new Set([0]));
        setVerseInput('1');
        setVerseInputFocused(true);
        setJustMovedFromChapter(true);
        setTimeout(() => {
          verseInputRef.current?.focus();
        }, 50);
      }
    }
    // ESC: select all first, second press → go back to book browser
    if (e.key === 'Escape') {
      e.preventDefault();
      if (chapterInput && !allSelected) {
        input.select();
      } else {
        setSelectedBookIdx(null);
        setSelectedChapter(null);
        setChapterVerses([]);
        setShowBookBrowser(true);
        setChapterInput('');
        input.blur();
      }
    }
    // BACKSPACE: select all first, second press (or empty) → go back to book browser
    if (e.key === 'Backspace') {
      if (chapterInput && !allSelected) {
        e.preventDefault();
        input.select();
      } else if (allSelected || !chapterInput) {
        e.preventDefault();
        setSelectedBookIdx(null);
        setSelectedChapter(null);
        setChapterVerses([]);
        setShowBookBrowser(true);
        setChapterInput('');
        input.blur();
      }
    }
  };

  // Verse input handlers — type verse number or range (e.g. "1-4", "1,3,5") to select
  const handleVerseInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/[^\d,\-]/g, '');
    setVerseInput(val);
    setJustMovedFromChapter(false);
    if (!val) {
      setSelectedVerseIndices(new Set());
      if (chapterVerses.length > 0) {
        setActiveVerseIdx(0);
      }
      return;
    }
    const isRange = val.includes('-') || val.includes(',');
    if (isRange) {
      const indices = parseVerseRange(val, chapterVerses.length);
      if (indices.length > 0) {
        setSelectedVerseIndices(new Set(indices));
        setActiveVerseIdx(indices[indices.length - 1]);
      }
    } else {
      const v = parseInt(val);
      const maxV = chapterVerses.length;
      if (v > 0 && v <= maxV) {
        setActiveVerseIdx(v - 1);
        setSelectedVerseIndices(new Set([v - 1]));
      }
      if (v > 0 && v <= maxV && (v * 10 > maxV || val.length >= String(maxV).length)) {
        setVerseInput(String(v));
      }
    }
  };

  const handleVerseKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const input = e.target as HTMLInputElement;
    const allSelected = input.value.length > 0 && input.selectionStart === 0 && input.selectionEnd === input.value.length;

    // Enter/ESC confirm or dismiss boundary prompt (global handler skips INPUT)
    if (chapterBoundaryPrompt) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (chapterBoundaryPrompt === 'prev') handlePrevChapter();
        if (chapterBoundaryPrompt === 'next') handleNextChapter();
        setChapterBoundaryPrompt(null);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setChapterBoundaryPrompt(null);
        return;
      }
    }

    // Up/Down arrows navigate verses while input is focused
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setChapterBoundaryPrompt(null);
      if (activeVerseIdx !== null && activeVerseIdx > 0) {
        const newIdx = activeVerseIdx - 1;
        setActiveVerseIdx(newIdx);
        setSelectedVerseIndices(new Set([newIdx]));
        setVerseInput(String(newIdx + 1));
        if (presenting) sendVerseToPresentation(newIdx);
      } else if (activeVerseIdx !== null && activeVerseIdx === 0) {
        setChapterBoundaryPrompt('prev');
      } else if (activeVerseIdx === null && chapterVerses.length > 0) {
        setActiveVerseIdx(0);
        setSelectedVerseIndices(new Set([0]));
        setVerseInput('1');
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setChapterBoundaryPrompt(null);
      if (activeVerseIdx !== null && activeVerseIdx < chapterVerses.length - 1) {
        const newIdx = activeVerseIdx + 1;
        setActiveVerseIdx(newIdx);
        setSelectedVerseIndices(new Set([newIdx]));
        setVerseInput(String(newIdx + 1));
        if (presenting) sendVerseToPresentation(newIdx);
      } else if (activeVerseIdx !== null && activeVerseIdx >= chapterVerses.length - 1) {
        setChapterBoundaryPrompt('next');
      } else if (activeVerseIdx === null && chapterVerses.length > 0) {
        setActiveVerseIdx(0);
        setSelectedVerseIndices(new Set([0]));
        setVerseInput('1');
      }
      return;
    }

    // ENTER: present verse(s) → select all (second Enter → jump to chapter input)
    if (e.key === 'Enter') {
      e.preventDefault();
      // If we just moved from chapter field, present the verse
      if (justMovedFromChapter) {
        setJustMovedFromChapter(false);
        if (selectedVerseIndices.size > 1) {
          sendVersesToPresentation([...selectedVerseIndices]);
        } else if (activeVerseIdx !== null) {
          sendVerseToPresentation(activeVerseIdx);
        }
        setTimeout(() => input.select(), 0);
        return;
      }
      // Normal flow: check if we should jump back to chapter or present
      if (allSelected || !verseInput) {
        setChapterInput(selectedChapter ? String(selectedChapter) : '');
        setSelectedChapter(null);
        setChapterVerses([]);
        setActiveVerseIdx(null);
        setSelectedVerseIndices(new Set());
        setVerseInput('');
        setVerseInputFocused(false);
        setTimeout(() => { chapterInputRef.current?.focus(); chapterInputRef.current?.select(); }, 50);
        return;
      }
      // Multi-verse: present all selected as passage
      if (selectedVerseIndices.size > 1) {
        sendVersesToPresentation([...selectedVerseIndices]);
        setTimeout(() => input.select(), 0);
        return;
      }
      // Single verse
      const v = parseInt(verseInput);
      if (v > 0 && v <= chapterVerses.length) {
        sendVerseToPresentation(v - 1);
        setVerseInput(String(v));
      } else if (activeVerseIdx !== null) {
        sendVerseToPresentation(activeVerseIdx);
        setVerseInput(String(activeVerseIdx + 1));
      }
      setTimeout(() => input.select(), 0);
      return;
    }

    // ESC: end presenting first, then select all, then jump to chapter input
    if (e.key === 'Escape') {
      e.preventDefault();
      if (presenting) {
        sendToScreen({ type: 'clear', data: null });
        setPresenting(false);
      } else if (verseInput && !allSelected) {
        input.select();
      } else {
        setChapterInput(selectedChapter ? String(selectedChapter) : '');
        setSelectedChapter(null);
        setChapterVerses([]);
        setActiveVerseIdx(null);
        setSelectedVerseIndices(new Set());
        setVerseInput('');
        setVerseInputFocused(false);
        setTimeout(() => { chapterInputRef.current?.focus(); chapterInputRef.current?.select(); }, 50);
      }
      return;
    }

    // BACKSPACE: end presenting first, then select all, then jump to chapter input
    if (e.key === 'Backspace') {
      if (presenting) {
        e.preventDefault();
        sendToScreen({ type: 'clear', data: null });
        setPresenting(false);
      } else if (verseInput && !allSelected) {
        e.preventDefault();
        input.select();
      } else if (allSelected || !verseInput) {
        e.preventDefault();
        setChapterInput(selectedChapter ? String(selectedChapter) : '');
        setSelectedChapter(null);
        setChapterVerses([]);
        setActiveVerseIdx(null);
        setSelectedVerseIndices(new Set());
        setVerseInput('');
        setVerseInputFocused(false);
        setTimeout(() => { chapterInputRef.current?.focus(); chapterInputRef.current?.select(); }, 50);
      }
      return;
    }

    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      // Cycle back to chapter input
      setTimeout(() => {
        chapterInputRef.current?.focus();
        chapterInputRef.current?.select();
      }, 50);
    }
  };

  // Close version picker on outside click
  useEffect(() => {
    if (!showVersionPicker) return;
    const h = () => setShowVersionPicker(null);
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, [showVersionPicker]);

  // Version selector — always visible at the top of the left navigation pane.
  const versionSelector = (
    <div className="flex flex-shrink-0 items-center gap-3 rounded-xl border border-vea-border bg-vea-surface px-3 py-2">
      {/* Primary version pill */}
      <div className="relative" onClick={(e) => e.stopPropagation()}>
        <button
          onClick={() => setShowVersionPicker(showVersionPicker === 'primary' ? null : 'primary')}
          className="flex items-center gap-2 rounded-lg border border-vea-border bg-vea-bg px-3 py-1.5 text-sm font-semibold text-vea-text hover:border-vea-accent/50 transition-colors"
        >
          <span>{BIBLE_VERSIONS.find((v) => v.id === selectedVersions[0])?.abbreviation || selectedVersions[0]}</span>
          <FaChevronDown size={10} className="text-vea-muted/60" />
        </button>
        {showVersionPicker === 'primary' && (
          <div className="absolute left-0 top-full z-40 mt-1 min-w-[220px] overflow-hidden rounded-xl border border-vea-border bg-vea-surface shadow-xl">
            {BIBLE_LANGUAGES.map((langDef) => {
              const versions = BIBLE_VERSIONS.filter((v) => v.language === langDef.code && v.id !== selectedVersions[1]);
              if (!versions.length) return null;
              return (
                <div key={langDef.code}>
                  <div className="border-b border-t border-vea-border bg-vea-border/20 px-4 py-1 text-[10px] font-bold uppercase tracking-widest text-vea-muted">{langDef.label}</div>
                  {versions.map((v) => (
                    <button key={v.id}
                      onClick={() => { setSelectedVersions((prev) => [v.id, ...prev.slice(1)]); setShowVersionPicker(null); }}
                      className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-vea-accent/10 ${selectedVersions[0] === v.id ? 'text-vea-accent font-semibold' : 'text-vea-text'}`}
                    >
                      <span className="w-10 font-bold text-vea-accent/80">{v.abbreviation}</span>
                      <span className="text-xs text-vea-muted">{v.name}</span>
                      {selectedVersions[0] === v.id && <FaCheck size={10} className="ml-auto text-vea-accent" />}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Secondary version — existing or add button */}
      {selectedVersions.length > 1 ? (
        <div className="flex items-center gap-2">
          <span className="text-xs text-vea-muted/40">/</span>
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setShowVersionPicker(showVersionPicker === 'secondary' ? null : 'secondary')}
              className="flex items-center gap-2 rounded-lg border border-vea-border bg-vea-bg px-3 py-1.5 text-sm font-semibold text-vea-text hover:border-vea-accent/50 transition-colors"
            >
              <span>{BIBLE_VERSIONS.find((v) => v.id === selectedVersions[1])?.abbreviation || selectedVersions[1]}</span>
              <FaChevronDown size={10} className="text-vea-muted/60" />
            </button>
            {showVersionPicker === 'secondary' && (
              <div className="absolute left-0 top-full z-40 mt-1 min-w-[220px] overflow-hidden rounded-xl border border-vea-border bg-vea-surface shadow-xl">
                {BIBLE_LANGUAGES.map((langDef) => {
                  const versions = BIBLE_VERSIONS.filter((v) => v.language === langDef.code && v.id !== selectedVersions[0]);
                  if (!versions.length) return null;
                  return (
                    <div key={langDef.code}>
                      <div className="border-b border-t border-vea-border bg-vea-border/20 px-4 py-1 text-[10px] font-bold uppercase tracking-widest text-vea-muted">{langDef.label}</div>
                      {versions.map((v) => (
                        <button key={v.id}
                          onClick={() => { setSelectedVersions((prev) => [prev[0], v.id]); setShowVersionPicker(null); }}
                          className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-vea-accent/10 ${selectedVersions[1] === v.id ? 'text-vea-accent font-semibold' : 'text-vea-text'}`}
                        >
                          <span className="w-10 font-bold text-vea-accent/80">{v.abbreviation}</span>
                          <span className="text-xs text-vea-muted">{v.name}</span>
                          {selectedVersions[1] === v.id && <FaCheck size={10} className="ml-auto text-vea-accent" />}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <button
            onClick={() => setSelectedVersions([selectedVersions[0]])}
            className="rounded p-1 text-vea-muted/30 hover:text-red-400 transition-colors"
            title="Remove 2nd version"
          >
            <FaXmark size={10} />
          </button>
          <span className="text-[10px] font-medium text-vea-accent/60">Side by side</span>
        </div>
      ) : (
        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => setShowVersionPicker(showVersionPicker === 'secondary' ? null : 'secondary')}
            className="flex items-center gap-1.5 rounded-lg border border-dashed border-vea-border px-3 py-1.5 text-xs font-medium text-vea-muted hover:border-vea-accent/50 hover:text-vea-accent transition-colors"
          >
            <FaPlus size={9} /> {lang === 'es' ? 'Agregar 2da versión' : 'Add 2nd version'}
          </button>
          {showVersionPicker === 'secondary' && (
            <div className="absolute left-0 top-full z-40 mt-1 min-w-[220px] overflow-hidden rounded-xl border border-vea-border bg-vea-surface shadow-xl">
              {BIBLE_LANGUAGES.map((langDef) => {
                const versions = BIBLE_VERSIONS.filter((v) => v.language === langDef.code && v.id !== selectedVersions[0]);
                if (!versions.length) return null;
                return (
                  <div key={langDef.code}>
                    <div className="border-b border-t border-vea-border bg-vea-border/20 px-4 py-1 text-[10px] font-bold uppercase tracking-widest text-vea-muted">{langDef.label}</div>
                    {versions.map((v) => (
                      <button key={v.id}
                        onClick={() => { setSelectedVersions((prev) => [...prev, v.id]); setShowVersionPicker(null); }}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-vea-text hover:bg-vea-accent/10"
                      >
                        <span className="w-10 font-bold text-vea-accent/80">{v.abbreviation}</span>
                        <span className="text-xs text-vea-muted">{v.name}</span>
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );

  // The verse-list pane reveals once a chapter is loaded (or while it loads); browsing
  // books/chapters stays a single full-width pane. Going back collapses via the breadcrumb.
  const bibleExpanded = selectedChapter !== null && (loadingChapter || chapterVerses.length > 0);

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col animate-fade-in">
      {/* Header */}
      <PanelHeader
        icon={FaBookBible}
        title={tr('bible.title', lang)}
        subtitle={lang === 'es' ? 'Versículos y pasajes' : 'Verses & passages'}
        accent="text-amber-400"
        iconBg="bg-amber-500/15"
      />

      {/* ── Master/detail: nav pane animates open into nav + verse list (animated CSS grid —
           fr tracks interpolate on the compositor; the verse list is staged to fade in after
           the column settles). ── */}
      <div
        className="grid min-h-0 flex-1 transition-[grid-template-columns,column-gap] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{
          gridTemplateColumns: bibleExpanded ? 'minmax(15rem, 2fr) minmax(0, 3fr)' : 'minmax(0, 1fr) minmax(0, 0fr)',
          columnGap: bibleExpanded ? '0.75rem' : '0rem',
        }}
      >

      {/* ── LEFT: navigation ── */}
      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-vea-border bg-vea-surface/30">
      <div className="flex-1 flex flex-col gap-3 overflow-hidden p-3">

      {/* ── Version selector — revealed once a chapter's verses are loaded.
           While picking book/chapter the default version(s) drive loading silently. ── */}
      {chapterVerses.length > 0 && versionSelector}

      {selectedVersions.length === 0 ? (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-400">
          {tr('bible.selectVersion', lang)}
        </div>
      ) : (
      <>
      {/* Navigation breadcrumb + chapter/verse quick-inputs */}
      {selectedBookIdx !== null && !showBookBrowser && (
        <div className="flex-shrink-0 rounded-xl border border-vea-border bg-vea-surface p-3">
          {/* Breadcrumb row */}
          <div className="mb-2 flex min-w-0 items-center gap-1 overflow-hidden text-[10px]">
            <button
              onClick={() => { setSelectedBookIdx(null); setSelectedChapter(null); setActiveVerseIdx(null); setSelectedVerseIndices(new Set()); setChapterVerses([]); setShowBookBrowser(true); }}
              className="flex-shrink-0 text-vea-accent hover:underline"
            >
              {lang === 'es' ? 'Libros' : 'Books'}
            </button>
            <span className="flex-shrink-0 text-vea-muted/40">&rsaquo;</span>
            <button
              onClick={() => {
                if (selectedChapter !== null) {
                  setSelectedChapter(null);
                  setChapterVerses([]);
                  setActiveVerseIdx(null);
                  setSelectedVerseIndices(new Set());
                } else {
                  setShowBookBrowser(true);
                }
              }}
              className={`min-w-0 truncate font-medium hover:text-vea-accent ${selectedChapter ? 'text-vea-muted' : 'text-vea-text'}`}
            >
              {selectedBookName}
            </button>
            {selectedChapter && (
              <>
                <span className="flex-shrink-0 text-vea-muted/40">&rsaquo;</span>
                <span className="flex-shrink-0 font-medium text-vea-text">{lang === 'es' ? 'Cap.' : 'Ch.'} {selectedChapter}</span>
              </>
            )}
          </div>

          {/* Chapter : Verse type-ahead inputs */}
          <div className="flex items-end gap-2">
            <div className="flex flex-col items-center gap-1">
              <input
                ref={chapterInputRef}
                value={chapterInput || (selectedChapter ? String(selectedChapter) : '')}
                onChange={handleChapterInputChange}
                onKeyDown={handleChapterKeyDown}
                onFocus={(e) => { if (selectedChapter) { setChapterInput(''); e.target.select(); } }}
                placeholder=""
                className="h-12 w-16 rounded-xl border-2 border-vea-border bg-vea-bg px-2 py-2 text-center text-lg font-bold text-vea-text outline-none focus:border-vea-accent"
              />
              <span className="text-[10px] font-medium uppercase tracking-wider text-vea-muted/60">{tr('bible.chapter', lang)}</span>
            </div>
            <span className="mb-5 text-xl font-light text-vea-muted/40">:</span>
            <div className="flex flex-col items-center gap-1">
              <input
                ref={verseInputRef}
                value={verseInputFocused ? verseInput : (
                  selectedVerseIndices.size > 1
                    ? indicesToRangeString([...selectedVerseIndices])
                    : (activeVerseIdx !== null ? String(activeVerseIdx + 1) : '')
                )}
                onChange={handleVerseInputChange}
                onKeyDown={handleVerseKeyDown}
                onFocus={() => {
                  const display = selectedVerseIndices.size > 1
                    ? indicesToRangeString([...selectedVerseIndices])
                    : (activeVerseIdx !== null ? String(activeVerseIdx + 1) : '');
                  setVerseInput(display);
                  setVerseInputFocused(true);
                }}
                onBlur={() => setVerseInputFocused(false)}
                placeholder=""
                disabled={!selectedChapter || chapterVerses.length === 0}
                className="h-12 w-16 rounded-xl border-2 border-vea-border bg-vea-bg px-2 py-2 text-center text-lg font-bold text-vea-text placeholder-vea-muted/30 outline-none focus:border-vea-accent disabled:opacity-30"
              />
              <span className="text-[10px] font-medium uppercase tracking-wider text-vea-muted/60">{tr('bible.verse', lang)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Add to view panel */}
      {showAddToView && (activeVerseIdx !== null || selectedVerseIndices.size > 0) && (
        <div className="flex-shrink-0 animate-slide-up rounded-xl border border-vea-accent/30 bg-vea-accent/5 p-4">
          <div className="flex items-center justify-end mb-2">
            <button
              onClick={() => setShowAddToView(false)}
              className="text-xs text-vea-muted hover:text-vea-text"
            >
              ✕
            </button>
          </div>

          {addToViewStep === 'type' && (
            <div>
              <p className="mb-2 text-xs text-vea-muted">{lang === 'es' ? '¿Cómo desea agregar?' : 'How would you like to add?'}</p>
              <div className="flex flex-wrap gap-2">
                {/* Passage option */}
                <button
                  onClick={() => { setAddToViewMode('passage'); setAddToViewStep('view'); }}
                  className="flex flex-col items-start rounded-lg border border-vea-border bg-vea-surface px-4 py-2.5 text-left transition-colors hover:border-vea-accent/50 hover:bg-vea-accent/10"
                >
                  <span className="text-xs font-semibold text-vea-accent">
                    {selectedVerseIndices.size > 1 ? (lang === 'es' ? 'Como pasaje' : 'As passage') : (lang === 'es' ? 'Versículo único' : 'Single verse')}
                  </span>
                  <span className="mt-0.5 text-xs text-vea-muted">
                    {selectedVerseIndices.size > 1
                      ? `${selectedBookName} ${selectedChapter}:${indicesToRangeString([...selectedVerseIndices])}`
                      : activeVerseIdx !== null ? `${selectedBookName} ${selectedChapter}:${activeVerseIdx + 1}` : ''}
                  </span>
                </button>
                {/* Individual option (multi-select only) */}
                {selectedVerseIndices.size > 1 && (
                  <button
                    onClick={() => { setAddToViewMode('individual'); setAddToViewStep('view'); }}
                    className="flex flex-col items-start rounded-lg border border-vea-border bg-vea-surface px-4 py-2.5 text-left transition-colors hover:border-blue-400/50 hover:bg-blue-400/10"
                  >
                    <span className="text-xs font-semibold text-blue-400">{lang === 'es' ? 'Versículos individuales' : 'Individual verses'}</span>
                  <span className="mt-0.5 text-xs text-vea-muted">
                      {selectedVerseIndices.size} {lang === 'es' ? 'elementos separados' : 'separate items'}
                    </span>
                  </button>
                )}
                {/* Chapter option */}
                {selectedBookIdx !== null && selectedChapter && chapterVerses.length > 1 && (
                  <button
                    onClick={() => { setAddToViewMode('chapter'); setAddToViewStep('view'); }}
                    className="flex flex-col items-start rounded-lg border border-vea-border bg-vea-surface px-4 py-2.5 text-left transition-colors hover:border-amber-400/50 hover:bg-amber-400/10"
                  >
                    <span className="text-xs font-semibold text-amber-400">{lang === 'es' ? 'Capítulo completo' : 'Entire chapter'}</span>
                  <span className="mt-0.5 text-xs text-vea-muted">
                      {selectedBookName} {selectedChapter} ({chapterVerses.length} {lang === 'es' ? 'versículos' : 'verses'})
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {addToViewStep === 'view' && (
            <div>
              <button
                onClick={() => setAddToViewStep('type')}
                className="mb-2 flex items-center gap-1 text-sm text-vea-accent hover:underline"
              >
                ← {lang === 'es' ? 'Atrás' : 'Back'}
              </button>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-vea-muted">
                {addToViewMode === 'passage'
                  ? (selectedVerseIndices.size > 1 ? (lang === 'es' ? 'Agregar como pasaje a:' : 'Add as passage to:') : (lang === 'es' ? 'Agregar versículo a:' : 'Add verse to:'))
                  : addToViewMode === 'individual'
                  ? (lang === 'es' ? `Agregar ${selectedVerseIndices.size} versículos individualmente a:` : `Add ${selectedVerseIndices.size} verses individually to:`)
                  : (lang === 'es' ? 'Agregar capítulo completo a:' : 'Add entire chapter to:')}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {activeViews.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => performAddToView(v.id)}
                    className="rounded-lg border border-vea-border bg-vea-surface px-3 py-1.5 text-xs font-medium text-vea-text transition-colors hover:border-vea-accent/50 hover:bg-vea-accent/15"
                  >
                    {v.name}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex items-center gap-1.5 border-t border-vea-border/30 pt-2">
                <input
                  value={newViewName}
                  onChange={(e) => setNewViewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newViewName.trim()) {
                      const newViewId = createView(newViewName.trim());
                      performAddToView(newViewId);
                      setNewViewName('');
                    }
                  }}
                  placeholder={lang === 'es' ? 'Nombre de nueva vista…' : 'New view name…'}
                  className="flex-1 rounded-lg border border-vea-border bg-vea-bg px-2 py-1.5 text-xs text-vea-text placeholder-vea-muted/50 outline-none focus:border-vea-accent"
                />
                <button
                  onClick={() => {
                    const newViewId = createView(newViewName.trim() || (lang === 'es' ? 'Estudio Bíblico' : 'Bible Study'));
                    performAddToView(newViewId);
                    setNewViewName('');
                  }}
                  className="rounded-lg bg-vea-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-vea-accent-hover"
                >
                  {lang === 'es' ? 'Crear + Agregar' : 'Create + Add'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Chapter boundary confirmation prompt */}
      {chapterBoundaryPrompt && (
        <div className="flex-shrink-0 animate-slide-up rounded-lg border border-vea-accent/30 bg-vea-accent/5 px-4 py-2.5 text-center text-sm">
          <span className="text-vea-text">
            {chapterBoundaryPrompt === 'prev'
              ? tr('bible.goToPrevChapter', lang)
              : tr('bible.goToNextChapter', lang)}
          </span>
          <span className="ml-2 text-xs text-vea-muted">
            {tr('bible.pressEnterConfirm', lang)}
          </span>
        </div>
      )}

      {/* EXPANDING: Book browser — grid of all books grouped OT / NT */}
      {(showBookBrowser || selectedBookIdx === null) && (
        <div
          className="flex flex-1 min-h-0 flex-col animate-slide-up rounded-xl border border-vea-border bg-vea-surface overflow-hidden"
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).tagName !== 'INPUT') {
              e.preventDefault();
              bookSearchRef.current?.focus();
            }
          }}
        >
          {/* Search header */}
          <div className="flex-shrink-0 p-3 pb-1.5">
            <div className="relative">
              <FaMagnifyingGlass size={11} className="absolute left-3 top-1/2 -translate-y-1/2 text-vea-muted/50" />
              <input
                ref={bookSearchRef}
                value={bookQuery}
                onChange={(e) => setBookQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && highlightedBookIdx !== null) {
                    e.preventDefault();
                    selectBook(highlightedBookIdx);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    const input = bookSearchRef.current;
                    if (!input) return;
                    const allSelected = input.selectionStart === 0 && input.selectionEnd === input.value.length && input.value.length > 0;
                    if (allSelected || input.value.length === 0) {
                      setBookQuery('');
                    } else {
                      input.select();
                    }
                  }
                }}
                onBlur={() => {
                  if (showBookBrowser || selectedBookIdx === null) {
                    setTimeout(() => bookSearchRef.current?.focus(), 10);
                  }
                }}
                placeholder={tr('bible.bookPlaceholder', lang)}
                className="w-full rounded-lg border border-vea-border bg-vea-bg py-2 pl-8 pr-3 text-sm text-vea-text placeholder-vea-muted/50 outline-none focus:border-vea-accent"
                autoFocus
              />
            </div>
          </div>

          {/* Book grids — brick layout, pills scale to fill height, no scroll */}
          <div ref={bookGridRef} className="book-fit flex-1 min-h-0 overflow-hidden px-3 pb-1 flex flex-col">
            {/* Old Testament */}
            {otIndices.length > 0 && (
              <div className="book-sec">
                <p className="book-sec-label font-semibold uppercase tracking-wider text-vea-muted/60">
                  {tr('bible.oldTestament', lang)}
                </p>
                <div className="book-row flex flex-wrap">
                  {otIndices.map((i) => (
                    <button
                      key={i}
                      data-book-idx={i}
                      onClick={() => selectBook(i)}
                      className={`book-pill whitespace-nowrap rounded border font-medium transition-colors ${
                        selectedBookIdx === i
                          ? 'border-vea-accent bg-vea-accent/20 font-semibold text-vea-accent'
                          : i === highlightedBookIdx
                          ? 'border-vea-accent/60 bg-vea-accent/10 text-vea-accent'
                          : 'border-vea-border/50 text-vea-text hover:border-vea-accent/40 hover:bg-vea-accent/5'
                      }`}
                    >
                      {bookNames[i]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* New Testament */}
            {ntIndices.length > 0 && (
              <div className="book-sec">
                <p className="book-sec-label font-semibold uppercase tracking-wider text-vea-muted/60">
                  {tr('bible.newTestament', lang)}
                </p>
                <div className="book-row flex flex-wrap">
                  {ntIndices.map((i) => (
                    <button
                      key={i}
                      data-book-idx={i}
                      onClick={() => selectBook(i)}
                      className={`book-pill whitespace-nowrap rounded border font-medium transition-colors ${
                        selectedBookIdx === i
                          ? 'border-vea-accent bg-vea-accent/20 font-semibold text-vea-accent'
                          : i === highlightedBookIdx
                          ? 'border-vea-accent/60 bg-vea-accent/10 text-vea-accent'
                          : 'border-vea-border/50 text-vea-text hover:border-vea-accent/40 hover:bg-vea-accent/5'
                      }`}
                    >
                      {bookNames[i]}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* EXPANDING: Chapter grid — only show when no chapter selected */}
      {selectedBookIdx !== null && !showBookBrowser && availableChapters.length > 0 && !selectedChapter && (
        <div className="flex-1 min-h-0 overflow-y-auto animate-slide-up">
          <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-vea-muted">
            {tr('bible.chapters', lang)}
          </p>
          <div className="flex flex-wrap gap-1">
            {availableChapters.map((ch) => (
              <button
                key={ch}
                data-chapter={ch}
                onClick={() => selectChapter(ch)}
                className={`min-w-[2.8rem] rounded-md border px-2.5 py-2 text-base font-medium transition-colors ${
                  selectedChapter === ch
                    ? 'border-vea-accent bg-vea-accent/20 font-bold text-vea-accent'
                    : ch === highlightedChapter
                    ? 'border-vea-accent/60 bg-vea-accent/10 font-medium text-vea-accent'
                    : 'border-vea-border/50 text-vea-muted hover:border-vea-accent/40 hover:bg-vea-accent/5'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* EXPANDING: Verse quick-pick grid — fills remaining space when chapter is loaded */}
      {selectedChapter && !loadingChapter && chapterVerses.length > 0 && (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-vea-muted/50">
            {tr('bible.verses', lang)}
          </p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(2.4rem,1fr))] gap-0.5">
            {chapterVerses.map((verse, idx) => (
              <button
                key={idx}
                onClick={() => sendVerseToPresentation(idx)}
                className={`rounded border py-1.5 text-sm font-medium transition-colors ${
                  activeVerseIdx === idx
                    ? 'border-vea-accent bg-vea-accent/20 font-bold text-vea-accent'
                    : selectedVerseIndices.has(idx)
                    ? 'border-vea-accent/40 bg-vea-accent/10 text-vea-accent'
                    : 'border-vea-border/50 text-vea-muted hover:border-vea-accent/40 hover:bg-vea-accent/5'
                }`}
              >
                {verse.verse}
              </button>
            ))}
          </div>
        </div>
      )}

      </>
      )}
      </div>{/* end scroll wrapper */}

      {/* Recent verses — compact button pinned at bottom */}
      {recentVerses.length > 0 && (
        <div className="relative flex-shrink-0 border-t border-vea-border/40" ref={recentDropdownRef}>
          <button
            onClick={() => setShowRecentDropdown((prev) => !prev)}
            className={`flex w-full items-center justify-center gap-2 py-1.5 text-[10px] font-medium transition-colors ${showRecentDropdown ? 'bg-vea-accent/5 text-vea-accent' : 'text-vea-muted hover:bg-vea-accent/5 hover:text-vea-accent'}`}
          >
            <FaClock size={9} />
            {lang === 'es' ? 'Versículos Recientes' : 'Recent Verses'}
          </button>
          {showRecentDropdown && (
            <div className="absolute bottom-full left-0 right-0 z-40 max-h-52 overflow-y-auto rounded-t-lg border border-b-0 border-vea-border bg-vea-surface p-1 shadow-lg">
              {recentVerses.map((recent) => (
                <button
                  key={`recent-ver-${recent.reference}`}
                  onClick={() => { loadRecentVerse(recent.bookIdx, recent.chapter, recent.range); setShowRecentDropdown(false); }}
                  className="block w-full truncate rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-vea-text transition-colors hover:bg-vea-accent/10"
                  title={recent.reference}
                >
                  {recent.reference}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      </div>{/* end left pane */}

      {/* ── RIGHT: verse list — column animated by the grid, content staged in ── */}
      <div className="min-w-0 overflow-hidden rounded-xl border border-vea-border bg-vea-surface/30"
        style={{ borderWidth: bibleExpanded ? undefined : 0 }}
      >
      <div className={`flex h-full min-h-0 flex-col transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${bibleExpanded ? 'translate-x-0 opacity-100 delay-150' : 'translate-x-4 opacity-0'}`}>
        {!selectedChapter || chapterVerses.length === 0 && !loadingChapter ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-vea-muted/30">
            <FaBookBible size={48} className="animate-pulse-soft text-amber-400/40" />
            <p className="text-sm">
              {selectedVersions.length === 0
                ? (lang === 'es' ? 'Selecciona una versión' : 'Select a version')
                : selectedBookIdx === null
                ? (lang === 'es' ? 'Selecciona un libro' : 'Select a book')
                : !selectedChapter
                ? (lang === 'es' ? 'Selecciona un capítulo' : 'Select a chapter')
                : (lang === 'es' ? 'Cargando...' : 'Loading...')}
            </p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Loading indicator */}
            {loadingChapter && (
              <div className="flex flex-1 items-center justify-center gap-2 text-sm text-vea-muted">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-vea-accent border-t-transparent" />
                {tr('bible.loadingChapter', lang)}
              </div>
            )}

            {!loadingChapter && chapterVerses.length > 0 && (<>
            {/* Top bar: success + font size */}
            <div className="flex flex-shrink-0 items-center gap-2 border-b border-vea-border/60 px-3 py-1.5">
              {addToViewSuccess && (
                <span className="flex items-center gap-1.5 text-xs text-emerald-400">
                  <FaCheck size={9} /> {lang === 'es' ? 'Agregado' : 'Added'}
                </span>
              )}
              <div className="ml-auto flex items-center gap-1">
                <span className="mr-1 text-[10px] font-medium uppercase tracking-wider text-vea-muted/40">A</span>
                <button
                  onClick={() => setVerseFontSize((s) => (s > 0 ? (s - 1) as 0|1|2|3 : s))}
                  disabled={verseFontSize === 0}
                  className="flex h-6 w-6 items-center justify-center rounded border border-vea-border text-xs font-bold text-vea-muted hover:border-vea-accent/40 hover:text-vea-accent disabled:opacity-30"
                >−</button>
                <button
                  onClick={() => setVerseFontSize((s) => (s < 3 ? (s + 1) as 0|1|2|3 : s))}
                  disabled={verseFontSize === 3}
                  className="flex h-6 w-6 items-center justify-center rounded border border-vea-border text-sm font-bold text-vea-muted hover:border-vea-accent/40 hover:text-vea-accent disabled:opacity-30"
                >+</button>
              </div>
            </div>

            {/* Verse list */}
            <div
              ref={verseListRef}
              className="min-h-0 flex-1 overflow-y-auto"
            >
          {chapterVerses.map((verse, idx) => {
            const isActive = activeVerseIdx === idx;
            const isSelected = selectedVerseIndices.has(idx);
            return (
              <button
                key={verse.reference}
                draggable
                onDragStart={(e) => {
                  const ref = verse.reference;
                  const label = `${ref} (${selectedVersions.map((v) => v.toUpperCase()).join('/')})`;
                  e.dataTransfer.effectAllowed = 'copy';
                  e.dataTransfer.setData('application/vea-item', JSON.stringify({ type: 'bible', label, ref }));
                  // Minimal pill drag image — just the reference
                  const chip = document.createElement('div');
                  chip.style.cssText = 'position:fixed;top:-1000px;left:-1000px;padding:3px 10px;background:#6366f1;color:#fff;border-radius:20px;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.3)';
                  chip.textContent = ref;
                  document.body.appendChild(chip);
                  e.dataTransfer.setDragImage(chip, chip.offsetWidth / 2, chip.offsetHeight / 2);
                  setTimeout(() => document.body.removeChild(chip), 0);
                }}
                ref={(el) => { if (el) verseRefs.current.set(idx, el); else verseRefs.current.delete(idx); }}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey) {
                    // Toggle individual verse in selection
                    setSelectedVerseIndices((prev) => {
                      const next = new Set(prev);
                      if (next.has(idx)) next.delete(idx);
                      else next.add(idx);
                      return next;
                    });
                    setActiveVerseIdx(idx);
                  } else if (e.shiftKey && activeVerseIdx !== null) {
                    // Range select from active to clicked
                    const start = Math.min(activeVerseIdx, idx);
                    const end = Math.max(activeVerseIdx, idx);
                    const next = new Set<number>();
                    for (let i = start; i <= end; i++) next.add(i);
                    setSelectedVerseIndices(next);
                    setActiveVerseIdx(idx);
                  } else {
                    // Normal click — single select
                    setSelectedVerseIndices(new Set([idx]));
                    setActiveVerseIdx(idx);
                  }
                }}
                onDoubleClick={() => {
                  if (selectedVerseIndices.size > 1) {
                    sendVersesToPresentation([...selectedVerseIndices]);
                  } else {
                    sendVerseToPresentation(idx);
                  }
                }}
                className={`group block w-full border-b border-vea-border/30 px-5 py-3 text-left outline-none last:border-0 ${
                  isSelected || isActive
                    ? 'bg-vea-accent/15'
                    : 'hover:bg-vea-accent/5'
                }`}
                style={{ transition: 'background-color 0.35s ease' }}
              >
                <div className="relative flex items-start gap-3">
                  <span
                    className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold transition-all ${
                      isSelected || isActive
                        ? 'bg-vea-accent text-white'
                        : 'bg-vea-accent/10 text-vea-accent/70'
                    }`}
                  >
                    {verse.verse}
                  </span>

                  {/* Text fills full width — no right zone reserved */}
                  <div className="min-w-0 flex-1">
                    {selectedVersions.length > 1 ? (
                      /* Side-by-side two versions */
                      <div className="grid grid-cols-2 gap-4">
                        {selectedVersions.slice(0, 2).map((vid) => (
                          <p key={vid} className={`${verseFontClass} leading-relaxed text-vea-text`}>
                            {verse.texts[vid] || ''}
                          </p>
                        ))}
                      </div>
                    ) : (
                      <p className={`${verseFontClass} leading-relaxed text-vea-text`}>
                        {verse.texts[selectedVersions[0]] || Object.values(verse.texts)[0]}
                      </p>
                    )}
                  </div>

                  {/* Overlay buttons — appear on hover, float over text */}
                  <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    {(isActive || isSelected) && presenting ? (
                      <span className="rounded-full bg-vea-accent px-2.5 py-0.5 text-[10px] font-bold text-white shadow">
                        LIVE
                      </span>
                    ) : (
                      <div className="flex items-center gap-0.5 overflow-hidden rounded-lg border border-vea-border bg-vea-bg shadow-md">
                        {activeViewId && (
                          <button
                            onClick={(e) => { e.stopPropagation(); handleAddToView(activeViewId); }}
                            title="Add to schedule"
                            className="px-2 py-1.5 text-[10px] font-semibold text-vea-muted transition-colors hover:bg-vea-accent hover:text-white"
                          >
                            + Schedule
                          </button>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            sendVerseToPresentation(idx);
                          }}
                          title="Present this verse"
                          className="border-l border-vea-border p-1.5 text-vea-muted transition-colors hover:bg-vea-accent hover:text-white"
                        >
                          <FaChevronRight size={10} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })}

          {/* ── Sticky multi-select action bar ── */}
          {selectedVerseIndices.size > 1 && !presenting && (
            <div className="sticky bottom-0 left-0 right-0 flex items-center gap-2 border-t border-vea-border bg-vea-surface/95 px-4 py-2.5 backdrop-blur-sm">
              <span className="text-xs font-semibold text-vea-accent">
                {selectedVerseIndices.size} verses selected
              </span>
              <div className="flex-1" />
              {activeViewId && (
                <button
                  onClick={() => handleAddToView(activeViewId)}
                  className="flex items-center gap-1.5 rounded-lg bg-vea-accent/15 px-3 py-1.5 text-xs font-semibold text-vea-accent hover:bg-vea-accent hover:text-white"
                >
                  <FaPlus size={9} /> Add to schedule
                </button>
              )}
              <button
                onClick={() => sendVersesToPresentation([...selectedVerseIndices])}
                className="flex items-center gap-1.5 rounded-lg bg-vea-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-vea-accent-hover"
              >
                <FaChevronRight size={9} /> Present all
              </button>
            </div>
          )}
            </div>{/* end verse list */}

            {/* Multi-version detail for active verse (when 3+ versions selected) */}
            {activeVerseIdx !== null && chapterVerses[activeVerseIdx] && selectedVersions.length > 2 && (
              <div className="flex-shrink-0 overflow-y-auto border-t border-vea-border/60 p-3">
                <h3 className="mb-2 text-center text-xs font-semibold uppercase tracking-wider text-vea-accent">
                  {chapterVerses[activeVerseIdx].reference}
                </h3>
                <div className={`grid gap-2 ${selectedVersions.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {selectedVersions.map((vid) => {
                    const version = BIBLE_VERSIONS.find((v) => v.id === vid);
                    return (
                      <div key={vid} className="rounded-lg border border-vea-border bg-vea-bg p-2.5">
                        <h4 className="mb-1 text-[10px] font-semibold uppercase text-vea-muted">
                          {version?.abbreviation}
                        </h4>
                        <p className="text-xs leading-relaxed">{chapterVerses[activeVerseIdx].texts[vid] || '—'}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            </>)}
          </div>
        )}
      </div>{/* end staged content */}
      </div>{/* end right pane */}

      </div>{/* end two-pane */}
    </div>
  );
}
