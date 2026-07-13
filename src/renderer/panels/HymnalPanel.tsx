import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { hymnal, buildSlideSequence, HYMN_CATEGORIES } from '../data/hymnal';
import type { Hymn, HymnSlide } from '../data/hymnal';
import { useViews } from '../context/ViewsContext';
import { useSettings } from '../context/SettingsContext';
import { sendToScreen } from '../utils/presentationBus';
import { fadeOutAudio } from '../utils/audio';
import { flyTo } from '../utils/flyTo';
import PanelHeader from '../components/PanelHeader';
import { tr } from '../utils/i18n';
import { FaXmark } from 'react-icons/fa6';
import {
  FaMusic,
  FaFileLines,
  FaCompactDisc,
  FaMicrophone,
  FaPlus,
  FaLayerGroup,
  FaFilter,
  FaMagnifyingGlass,
  FaArrowRight,
  FaClock,
  FaDeleteLeft,
} from 'react-icons/fa6';

type MusicMode = 'lyrics' | 'track' | 'sung';

// Recently-presented hymn numbers, kept module-level so they survive panel switches.
let _recentHymns: number[] = [];

export default function HymnalPanel() {
  const { activeViewId, addItem, createView } = useViews();
  const { settings } = useSettings();
  const lang = settings.appLanguage;
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [showCategories, setShowCategories] = useState(false);
  const [selectedHymn, setSelectedHymn] = useState<number | null>(null);
  const [addedHymn, setAddedHymn] = useState<number | null>(null);
  // Retained copy of the selected hymn so the detail pane can animate *out* (fade +
  // column collapse) before its content unmounts. Tracks `detailHymn` with a delay.
  const [displayHymn, setDisplayHymn] = useState<Hymn | null>(null);
  // Single-pane quick-jump rail: numeric keypad input + recently-presented hymns.
  const [padInput, setPadInput] = useState('');
  const [recentHymns, setRecentHymns] = useState<number[]>(_recentHymns);

  // Active presentation state
  const [presentingHymn, setPresentingHymn] = useState<number | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [musicMode, setMusicMode] = useState<MusicMode>('lyrics');
  // In preview mode a presented hymn is "staged" until taken to Output (Space / Take).
  const [isStaged, setIsStaged] = useState(false);

  // Audio state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioSrc, setAudioSrc] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const autoAdvanceRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // In preview-first mode, audio playback is deferred until the slide is "taken" to Output.
  const pendingAudioRef = useRef<{ hymnNumber: number; mode: 'track' | 'sung' } | null>(null);

  // Computed values
  const activeHymn = presentingHymn !== null ? hymnal.find((h) => h.number === presentingHymn) ?? null : null;
  const slideSequence = activeHymn ? buildSlideSequence(activeHymn) : [];

  // Listen for panel reset (double-click nav icon) — go back to search
  useEffect(() => {
    const handler = (e: Event) => {
      if ((e as CustomEvent).detail === 'hymnal') {
        stopEverything();
      }
    };
    window.addEventListener('vea:panel-reset', handler);
    return () => window.removeEventListener('vea:panel-reset', handler);
  }, []);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (autoAdvanceRef.current) {
        clearInterval(autoAdvanceRef.current);
      }
    };
  }, []);

  // ── Filtering ──────────────────────────────────────────────────
  const q = query.toLowerCase().trim();
  const catOk = (h: (typeof hymnal)[0]) => !categoryFilter || h.category === categoryFilter;

  // Title/number matches appear first, lyrics-only matches second
  const titleMatches = q
    ? hymnal.filter((h) => catOk(h) && (
        h.number.toString().includes(q) ||
        h.title.toLowerCase().includes(q)
      ))
    : hymnal.filter(catOk);

  const lyricsMatches = q
    ? hymnal.filter((h) => catOk(h) &&
        !titleMatches.includes(h) &&
        h.stanzas.some((s) => s.toLowerCase().includes(q))
      )
    : [];

  const filtered = [...titleMatches, ...lyricsMatches];

  // ── Send slide to presentation ─────────────────────────────────
  const sendSlide = useCallback(
    (hymn: Hymn, slideIdx: number) => {
      const seq = buildSlideSequence(hymn);
      const slide = seq[slideIdx];
      if (!slide) return;

      sendToScreen({
        type: 'hymn',
        data: {
          number: hymn.number,
          title: hymn.title,
          bibleReference: hymn.bibleReference || null,
          content: slide.content,
          slideType: slide.type,
          slideLabel: slide.label,
          slideIndex: slideIdx,
          mode: musicMode,
        },
      });
    },
    [musicMode]
  );

  // ── Auto-advance engine ────────────────────────────────────────
  const startAutoAdvance = useCallback(
    (hymn: Hymn) => {
      if (!hymn.timing || hymn.timing.length === 0) return;
      if (autoAdvanceRef.current) clearInterval(autoAdvanceRef.current);

      const timing = hymn.timing;
      const seq = buildSlideSequence(hymn);

      autoAdvanceRef.current = setInterval(() => {
        if (!audioRef.current || audioRef.current.paused) return;
        const currentMs = audioRef.current.currentTime * 1000;

        // Find the slide we should be on based on timing
        // timing[0] = when to go from slide 0 (title) → slide 1
        // timing[1] = when to go from slide 1 → slide 2
        // etc.
        let targetSlide = 0;
        for (let i = 0; i < timing.length; i++) {
          if (currentMs >= timing[i]) {
            targetSlide = i + 1;
          }
        }

        // Clamp to valid range
        if (targetSlide >= seq.length) targetSlide = seq.length - 1;

        setSlideIndex((prev) => {
          if (prev !== targetSlide) {
            sendSlide(hymn, targetSlide);
            return targetSlide;
          }
          return prev;
        });
      }, 100);
    },
    [sendSlide]
  );

  const stopAutoAdvance = useCallback(() => {
    if (autoAdvanceRef.current) {
      clearInterval(autoAdvanceRef.current);
      autoAdvanceRef.current = null;
    }
  }, []);

  // ── Audio management ───────────────────────────────────────────
  const loadAudio = useCallback(
    async (hymnNumber: number, mode: 'track' | 'sung') => {
      const audioMode = mode === 'track' ? 'instrumental' : 'cantado';
      const padded = String(hymnNumber).padStart(3, '0');
      const src = `hymnal-audio://${audioMode}/${padded}.mp3`;
      setAudioSrc(src);

      // Create or reuse audio element
      if (audioRef.current) {
        audioRef.current.pause();
      }
      const audio = new Audio(src);
      audioRef.current = audio;

      audio.addEventListener('loadedmetadata', () => {
        setAudioDuration(audio.duration);
      });

      audio.addEventListener('timeupdate', () => {
        setAudioCurrentTime(audio.currentTime);
      });

      audio.addEventListener('ended', () => {
        setIsPlaying(false);
        stopAutoAdvance();
      });

      audio.addEventListener('error', (e) => {
        console.error('Audio load error:', e);
        setAudioSrc(null);
      });

      try {
        await audio.play();
        setIsPlaying(true);
      } catch (err) {
        console.error('Audio play error:', err);
      }
    },
    [stopAutoAdvance]
  );

  const togglePlayPause = useCallback(() => {
    if (!audioRef.current) return;
    if (audioRef.current.paused) {
      audioRef.current.play();
      setIsPlaying(true);
    } else {
      audioRef.current.pause();
      setIsPlaying(false);
    }
  }, []);

  const stopEverything = useCallback(() => {
    if (audioRef.current) {
      // Ease the track out rather than cutting it cold.
      fadeOutAudio(audioRef.current, 600);
      audioRef.current = null;
    }
    setAudioSrc(null);
    setIsPlaying(false);
    setAudioCurrentTime(0);
    setAudioDuration(0);
    stopAutoAdvance();
    pendingAudioRef.current = null;
    setPresentingHymn(null);
    setSlideIndex(0);
    setIsStaged(false);
    sendToScreen({ type: 'clear', data: null });
  }, [stopAutoAdvance]);

  // ── Presentation controls ──────────────────────────────────────
  const handleStartPresenting = useCallback(
    async (hymnNumber: number, mode: MusicMode) => {
      const hymn = hymnal.find((h) => h.number === hymnNumber);
      if (!hymn) return;

      setPresentingHymn(hymnNumber);
      setSlideIndex(0);
      setMusicMode(mode);
      setIsStaged(settings.presentMode === 'preview');
      setRecentHymns((prev) => {
        const next = [hymnNumber, ...prev.filter((n) => n !== hymnNumber)].slice(0, 12);
        _recentHymns = next;
        return next;
      });
      pendingAudioRef.current = null;
      sendSlide(hymn, 0); // Start on title slide (stages to Preview when in preview mode)

      if (mode === 'track' || mode === 'sung') {
        // Preview-first: hold the audio until the slide is taken to Output.
        if (settings.presentMode === 'preview') {
          pendingAudioRef.current = { hymnNumber, mode };
        } else {
          await loadAudio(hymnNumber, mode);
          startAutoAdvance(hymn);
        }
      }
    },
    [sendSlide, loadAudio, startAutoAdvance, settings.presentMode]
  );

  // When a staged hymn is taken to Output, start its (deferred) audio playback.
  useEffect(() => {
    const handler = (e: Event) => {
      const p = (e as CustomEvent).detail as { type?: string; data?: { number?: number } } | null;
      const pend = pendingAudioRef.current;
      if (!pend || !p || p.type !== 'hymn' || p.data?.number !== pend.hymnNumber) return;
      pendingAudioRef.current = null;
      const hymn = hymnal.find((h) => h.number === pend.hymnNumber);
      if (!hymn) return;
      loadAudio(pend.hymnNumber, pend.mode).then(() => startAutoAdvance(hymn));
    };
    window.addEventListener('vea:preview-taken', handler);
    return () => window.removeEventListener('vea:preview-taken', handler);
  }, [loadAudio, startAutoAdvance]);

  // Any staged hymn taken to Output is no longer "staged" — flip the badge to live.
  useEffect(() => {
    const handler = (e: Event) => {
      const p = (e as CustomEvent).detail as { type?: string } | null;
      if (p?.type === 'hymn') setIsStaged(false);
    };
    window.addEventListener('vea:preview-taken', handler);
    return () => window.removeEventListener('vea:preview-taken', handler);
  }, []);

  // Staged hymn discarded from the Up Next strip — drop our staged badge/state.
  useEffect(() => {
    const handler = () => {
      if (!isStaged) return;
      setIsStaged(false);
      setPresentingHymn(null);
      setSlideIndex(0);
      pendingAudioRef.current = null;
    };
    window.addEventListener('vea:preview-discarded', handler);
    return () => window.removeEventListener('vea:preview-discarded', handler);
  }, [isStaged]);

  // Move to a slide AND, when audio is playing, seek the music to that slide's start so the
  // track follows the navigation. seq slide s starts when audio reaches timing[s-1] (title=0).
  const seekToSlide = useCallback(
    (seqIdx: number) => {
      if (!activeHymn) return;
      const clamped = Math.max(0, Math.min(seqIdx, slideSequence.length - 1));
      setSlideIndex(clamped);
      sendSlide(activeHymn, clamped);
      const audio = audioRef.current;
      const timing = activeHymn.timing;
      if (audio && timing && timing.length) {
        const ms = clamped === 0 ? 0 : (timing[clamped - 1] ?? 0);
        audio.currentTime = ms / 1000;
        setAudioCurrentTime(ms / 1000);
      }
    },
    [activeHymn, slideSequence.length, sendSlide]
  );

  const handleNextSlide = useCallback(() => {
    if (!activeHymn) return;
    seekToSlide(slideIndex + 1);
  }, [activeHymn, slideIndex, seekToSlide]);

  const handlePrevSlide = useCallback(() => {
    if (!activeHymn) return;
    seekToSlide(slideIndex - 1);
  }, [activeHymn, slideIndex, seekToSlide]);

  const handleStartOver = useCallback(() => {
    if (!activeHymn) return;
    setSlideIndex(0);
    sendSlide(activeHymn, 0);
    if (audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play();
      setIsPlaying(true);
      startAutoAdvance(activeHymn);
    }
  }, [activeHymn, sendSlide, startAutoAdvance]);

  const handleGoToSlide = useCallback((idx: number) => seekToSlide(idx), [seekToSlide]);

  // Seek the audio to an absolute time (ms); the auto-advance maps it back to the right slide.
  const handleSeekMs = useCallback((ms: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const dur = audio.duration || 0;
    const t = Math.max(0, Math.min(ms / 1000, dur > 0 ? dur : ms / 1000));
    audio.currentTime = t;
    setAudioCurrentTime(t);
  }, []);

  // ── External event handlers ────────────────────────────────────
  useEffect(() => {
    const handler = (e: Event) => {
      const action = (e as CustomEvent).detail as string;
      if (action === 'hymn:prev') handlePrevSlide();
      else if (action === 'hymn:next') handleNextSlide();
      else if (action === 'hymn:start-over') handleStartOver();
      else if (action === 'hymn:end') stopEverything();
      else if (action === 'hymn:play-pause') togglePlayPause();
      else if (action.startsWith('hymn:goto:')) handleGoToSlide(parseInt(action.slice('hymn:goto:'.length), 10));
      else if (action.startsWith('hymn:seek:')) handleSeekMs(parseInt(action.slice('hymn:seek:'.length), 10));
    };
    window.addEventListener('vea:hymn-control', handler);
    return () => window.removeEventListener('vea:hymn-control', handler);
  }, [handlePrevSlide, handleNextSlide, handleStartOver, stopEverything, togglePlayPause, handleGoToSlide, handleSeekMs]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!presentingHymn) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); handlePrevSlide(); }
      if (e.key === 'ArrowRight') { e.preventDefault(); handleNextSlide(); }
      if (e.key === 'Escape') { e.preventDefault(); stopEverything(); }
      if (e.key === ' ' && audioRef.current) { e.preventDefault(); togglePlayPause(); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [presentingHymn, handlePrevSlide, handleNextSlide, stopEverything, togglePlayPause]);

  // ── Format helpers ─────────────────────────────────────────────
  const fmtTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const currentSlide = slideSequence[slideIndex];
  const isAtEnd = slideIndex >= slideSequence.length - 1;

  // Section markers (stanza/chorus starts) so the control bar can jump to the start of each section.
  const sectionMarkers = useMemo(() => {
    const marks: { label: string; slideIndex: number; type: 'stanza' | 'chorus' }[] = [];
    let lastKey = '';
    slideSequence.forEach((sl, idx) => {
      if (sl.type === 'title') return;
      const key = sl.type === 'chorus' ? 'C' : `S${sl.stanzaIndex}`;
      if (key !== lastKey) {
        marks.push({
          label: sl.type === 'chorus' ? 'Coro' : String((sl.stanzaIndex ?? 0) + 1),
          slideIndex: idx,
          type: sl.type as 'stanza' | 'chorus',
        });
        lastKey = key;
      }
    });
    return marks;
  }, [slideSequence]);

  // Broadcast hymn playback state to SchedulePanel via DOM event
  useEffect(() => {
    const slideName = currentSlide
      ? currentSlide.type === 'title' ? 'Title'
        : currentSlide.type === 'chorus' ? 'Chorus'
        : `Stanza ${(currentSlide.stanzaIndex ?? 0) + 1}`
      : '';
    window.dispatchEvent(new CustomEvent('vea:hymn-state', {
      detail: {
        hymnNumber: presentingHymn,
        hymnTitle: activeHymn?.title ?? '',
        slideIndex,
        slideTotal: slideSequence.length,
        slideName,
        isPlaying,
        currentTime: audioCurrentTime,
        duration: audioDuration,
        hasAudio: !!audioSrc,
        sectionMarkers,
      },
    }));
  }, [presentingHymn, slideIndex, slideSequence.length, currentSlide, isPlaying, audioCurrentTime, audioDuration, audioSrc, sectionMarkers]);

  // No auto-selection: the detail pane stays empty until the user picks a hymn.
  const detailHymn = selectedHymn != null ? (hymnal.find((h) => h.number === selectedHymn) ?? null) : null;
  const expanded = detailHymn != null;

  // Keep the detail content mounted through the collapse animation: adopt the new hymn
  // immediately on select, but defer clearing until the exit transition (~360ms) finishes.
  useEffect(() => {
    if (detailHymn) {
      setDisplayHymn(detailHymn);
      return;
    }
    const t = setTimeout(() => setDisplayHymn(null), 360);
    return () => clearTimeout(t);
  }, [detailHymn]);
  // For ad-hoc present (Enter / button): use the selected hymn, else the top search result.
  const presentTarget = detailHymn ?? filtered[0] ?? null;
  const modeLabel = musicMode === 'lyrics' ? tr('hymnal.lyrics', lang) : musicMode === 'track' ? tr('hymnal.instrumental', lang) : tr('hymnal.sung', lang);
  const hymnItem = (hymn: Hymn) =>
    ({ type: 'hymn', label: hymn.title, ref: String(hymn.number), displayName: hymn.title } as const);

  // Quick-jump keypad (single-pane rail)
  const padHymn = padInput ? (hymnal.find((h) => h.number === parseInt(padInput, 10)) ?? null) : null;
  const pushPad = (d: string) => setPadInput((p) => (p.length >= 3 ? p : p + d));
  const goPad = () => { if (padHymn) { setSelectedHymn(padHymn.number); setPadInput(''); } };

  const flashAdded = (hymn: Hymn, src?: HTMLElement | null) => {
    flyTo(src ?? null, document.querySelector('[data-fly-target="programs"]'));
    setAddedHymn(hymn.number);
    setTimeout(() => setAddedHymn(null), 1500);
  };

  const addToSchedule = (hymn: Hymn, src?: HTMLElement | null) => {
    if (!activeViewId) return;
    addItem(activeViewId, hymnItem(hymn));
    flashAdded(hymn, src);
  };

  const addToNewProgram = (hymn: Hymn, src?: HTMLElement | null) => {
    const viewId = createView(`${tr('schedule.program', lang)} ${new Date().toLocaleDateString()}`);
    addItem(viewId, hymnItem(hymn));
    flashAdded(hymn, src);
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col">
      {/* Title */}
      <PanelHeader
        icon={FaMusic}
        title={tr('hymnal.title', lang)}
        subtitle={lang === 'es' ? 'Himnario Adventista del Séptimo Día' : 'Seventh-day Adventist Hymnal'}
        accent="text-purple-400"
        iconBg="bg-purple-500/15"
        right={
          <span className="rounded-full bg-vea-surface px-2.5 py-1 text-xs font-medium text-vea-muted/70">
            {hymnal.length} {lang === 'es' ? 'himnos' : 'hymns'}
          </span>
        }
      />

      {/* ── Toolbar: search + category filter (run mode now lives in the detail pane) ── */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {/* Search */}
        <div className="relative min-w-[12rem] flex-1">
          <FaMagnifyingGlass size={13} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-vea-muted/50" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && presentTarget) handleStartPresenting(presentTarget.number, musicMode); }}
            placeholder={tr('hymnal.search', lang)}
            className="h-10 w-full rounded-xl border border-vea-border bg-vea-surface pl-10 pr-9 text-sm text-vea-text placeholder-vea-muted/60 outline-none transition-colors focus:border-vea-accent focus:ring-2 focus:ring-vea-accent/20"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-vea-muted/60 hover:bg-vea-border/40 hover:text-vea-text"
              title="Clear search"
            >
              <FaXmark size={12} />
            </button>
          )}
        </div>

        {/* Category filter — icon only (keeps the search field wide) */}
        <button
          onClick={() => setShowCategories(!showCategories)}
          title={categoryFilter ? `Categoría: ${categoryFilter}` : 'Categoría'}
          className={`relative flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border transition-colors ${
            categoryFilter ? 'border-vea-accent/40 bg-vea-accent/10 text-vea-accent' : 'border-vea-border text-vea-muted hover:border-vea-accent/40 hover:text-vea-text'
          }`}
        >
          <FaFilter size={12} />
          {categoryFilter && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-vea-bg bg-vea-accent" />}
        </button>
      </div>

      {/* Category chips */}
      {showCategories && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          <button
            onClick={() => { setCategoryFilter(null); setShowCategories(false); }}
            className={`rounded-full px-3 py-1 text-xs ${!categoryFilter ? 'bg-vea-accent text-white' : 'bg-vea-surface text-vea-muted hover:bg-vea-accent/10'}`}
          >
            Todos
          </button>
          {HYMN_CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => { setCategoryFilter(cat); setShowCategories(false); }}
              className={`rounded-full px-3 py-1 text-xs ${categoryFilter === cat ? 'bg-vea-accent text-white' : 'bg-vea-surface text-vea-muted hover:bg-vea-accent/10'}`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* ── Master/detail: a single list pane that animates open into two panes ──
          The columns are driven by an animated CSS grid (fr tracks interpolate on the
          compositor far more smoothly than animating flex widths, which would reflow the
          wrapped lyrics every frame). The detail *content* is staged to fade/slide in only
          after the column has finished expanding, so text never reflows mid-resize. */}
      <div
        className="grid min-h-0 flex-1 transition-[grid-template-columns,column-gap] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{
          gridTemplateColumns: expanded ? 'minmax(15rem, 2fr) minmax(0, 3fr)' : 'minmax(0, 1fr) minmax(0, 0fr)',
          columnGap: expanded ? '0.75rem' : '0rem',
        }}
      >
        {/* LEFT AREA — hymn list, plus a quick-jump rail that fills the width while single-pane.
             An inner grid collapses the rail to 0fr in sync with the main reveal, so the list
             stays single-column throughout and nothing reflows against the outer animation. */}
        <div
          className="grid min-h-0 min-w-0 transition-[grid-template-columns,column-gap] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{
            gridTemplateColumns: expanded ? 'minmax(0, 1fr) minmax(0, 0fr)' : 'minmax(0, 1fr) 18rem',
            columnGap: expanded ? '0rem' : '0.75rem',
          }}
        >
        {/* LEFT — hymn list */}
        <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-vea-border bg-vea-surface/30">
          <div className="border-b border-vea-border/60 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-vea-muted/50">
            {filtered.length} {filtered.length === 1 ? tr('hymnal.result', lang) : tr('hymnal.results', lang)}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {filtered.length === 0 && (
              <p className="px-3 py-8 text-center text-sm text-vea-muted">{tr('hymnal.noMatch', lang)}</p>
            )}
            {filtered.map((hymn, listIdx) => {
              const isSel = detailHymn?.number === hymn.number;
              const isLiveHymn = presentingHymn === hymn.number;
              const showLyricsDivider = q && lyricsMatches.length > 0 && listIdx === titleMatches.length;
              return (
                <div key={hymn.number}>
                  {showLyricsDivider && (
                    <div className="flex items-center gap-2 px-3 py-1.5">
                      <div className="flex-1 border-t border-vea-border" />
                      <span className="text-[9px] font-medium uppercase tracking-wider text-vea-muted/50">
                        {lang === 'es' ? 'En letra' : 'In lyrics'}
                      </span>
                      <div className="flex-1 border-t border-vea-border" />
                    </div>
                  )}
                  <button
                    onClick={() => setSelectedHymn((prev) => (prev === hymn.number ? null : hymn.number))}
                    onDoubleClick={() => handleStartPresenting(hymn.number, musicMode)}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'copy';
                      e.dataTransfer.setData('application/vea-item', JSON.stringify({
                        type: 'hymn', label: hymn.title, ref: String(hymn.number), displayName: hymn.title,
                      }));
                    }}
                    title="Doble clic para presentar · arrastra a la lista"
                    className={`flex w-full cursor-grab items-center gap-2.5 px-3 py-2 text-left transition-colors active:cursor-grabbing ${
                      isSel
                        ? 'bg-vea-accent/15 shadow-[inset_2px_0_0_0] shadow-vea-accent'
                        : 'hover:bg-vea-border/25'
                    }`}
                  >
                    <span className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                      isSel ? 'bg-vea-accent text-white' : 'bg-vea-accent/10 text-vea-accent'
                    }`}>
                      {hymn.number}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-vea-text">{hymn.title}</span>
                      <span className="block truncate text-[11px] text-vea-muted/70">
                        {hymn.stanzas.length}e{hymn.chorus ? '+coro' : ''} · {hymn.category}
                      </span>
                    </span>
                    {isLiveHymn && (
                      <span
                        className={`h-1.5 w-1.5 flex-shrink-0 animate-pulse rounded-full ${isStaged ? 'bg-amber-400' : 'bg-red-400'}`}
                        title={isStaged ? tr('common.staged', lang) : tr('common.live', lang)}
                      />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>{/* end LEFT list card */}

        {/* RAIL — quick-jump keypad + recents. Visible only single-pane; fades out on select. */}
        <div className="min-w-0 overflow-hidden">
          <div className={`flex h-full min-h-0 flex-col gap-3 transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
            expanded ? 'pointer-events-none translate-x-4 opacity-0' : 'translate-x-0 opacity-100 delay-150'
          }`}>
            {/* Quick jump */}
            <div className="flex-shrink-0 rounded-xl border border-vea-border bg-vea-surface/30 p-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-vea-muted/50">
                {lang === 'es' ? 'Ir al himno' : 'Go to hymn'}
              </p>
              <div className="mb-2 flex h-11 items-center gap-2 rounded-lg border border-vea-border bg-vea-bg px-3">
                <span className="text-xl font-bold tabular-nums text-vea-text">{padInput || '—'}</span>
                {padHymn && <span className="min-w-0 flex-1 truncate text-xs text-vea-muted">{padHymn.title}</span>}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                  <button
                    key={d}
                    onClick={() => pushPad(d)}
                    className="rounded-lg border border-vea-border bg-vea-surface py-2 text-base font-semibold text-vea-text transition-colors hover:border-vea-accent/40 hover:text-vea-accent"
                  >
                    {d}
                  </button>
                ))}
                <button
                  onClick={() => setPadInput((p) => p.slice(0, -1))}
                  disabled={!padInput}
                  className="flex items-center justify-center rounded-lg border border-vea-border bg-vea-surface py-2 text-vea-muted transition-colors hover:border-vea-accent/40 hover:text-vea-text disabled:opacity-30"
                  title={lang === 'es' ? 'Borrar' : 'Delete'}
                >
                  <FaDeleteLeft size={14} />
                </button>
                <button
                  onClick={() => pushPad('0')}
                  className="rounded-lg border border-vea-border bg-vea-surface py-2 text-base font-semibold text-vea-text transition-colors hover:border-vea-accent/40 hover:text-vea-accent"
                >
                  0
                </button>
                <button
                  onClick={goPad}
                  disabled={!padHymn}
                  className="rounded-lg bg-vea-accent py-2 text-sm font-semibold text-white transition-colors hover:bg-vea-accent-hover disabled:opacity-30"
                >
                  {lang === 'es' ? 'Ir' : 'Go'}
                </button>
              </div>
            </div>

            {/* Recently presented */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-vea-border bg-vea-surface/30">
              <div className="flex flex-shrink-0 items-center gap-2 border-b border-vea-border/60 px-3 py-2">
                <FaClock size={10} className="text-vea-muted/60" />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-vea-muted/50">
                  {lang === 'es' ? 'Recientes' : 'Recent'}
                </span>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
                {recentHymns.length === 0 ? (
                  <p className="px-2 py-6 text-center text-xs text-vea-muted/50">
                    {lang === 'es' ? 'Sin himnos recientes' : 'No recent hymns'}
                  </p>
                ) : (
                  recentHymns.map((n) => {
                    const h = hymnal.find((x) => x.number === n);
                    if (!h) return null;
                    return (
                      <button
                        key={n}
                        onClick={() => setSelectedHymn(n)}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-vea-border/25"
                      >
                        <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md bg-vea-accent/10 text-[11px] font-bold text-vea-accent">
                          {n}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-xs text-vea-text">{h.title}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
        </div>{/* end LEFT area inner grid */}

        {/* RIGHT — detail of selected hymn. The column itself is animated by the grid; the
            inner content fades + slides, delayed on the way in so it lands at its final width. */}
        <div className="min-w-0 overflow-hidden rounded-xl border border-vea-border bg-vea-surface/30 motion-reduce:transition-none"
          style={{ borderWidth: expanded ? undefined : 0 }}
        >
          {displayHymn && (
            <div
              className={`flex h-full min-w-0 flex-col transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
                expanded ? 'translate-x-0 opacity-100 delay-150' : 'translate-x-4 opacity-0'
              }`}
            >
              {/* Detail header */}
              <div className="flex items-start gap-3 border-b border-vea-border/60 p-4">
                <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-vea-accent/10 text-lg font-bold text-vea-accent">
                  {displayHymn.number}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate text-lg font-semibold text-vea-text">{displayHymn.title}</h3>
                    {presentingHymn === displayHymn.number && (
                      <span className={`flex flex-shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isStaged ? 'bg-amber-400/15 text-amber-400' : 'bg-red-500/15 text-red-400'
                      }`}>
                        <span className={`h-1.5 w-1.5 animate-pulse rounded-full ${isStaged ? 'bg-amber-400' : 'bg-red-400'}`} />
                        {isStaged ? tr('common.staged', lang) : tr('common.live', lang)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-vea-muted">
                    {displayHymn.category} · {displayHymn.stanzas.length} {displayHymn.stanzas.length === 1 ? tr('hymnal.stanza', lang).toLowerCase() : tr('hymnal.stanzas', lang)}{displayHymn.chorus ? ` + ${tr('hymnal.chorus', lang).toLowerCase()}` : ''}
                    {displayHymn.bibleReference ? <span className="text-vea-muted/60"> · {displayHymn.bibleReference}</span> : null}
                  </p>
                </div>
              </div>

              {/* Actions — options (left) · program buttons · Go-live (right, ejects to the rail) */}
              <div className="flex items-center gap-2 border-b border-vea-border/60 px-4 py-3">
                {/* Run-mode selector */}
                <div className="flex h-9 flex-shrink-0 items-center gap-0.5 rounded-lg border border-vea-border bg-vea-surface p-0.5">
                  {(
                    [
                      { id: 'lyrics' as MusicMode, Icon: FaFileLines,   label: tr('hymnal.lyrics', lang) },
                      { id: 'track'  as MusicMode, Icon: FaCompactDisc, label: tr('hymnal.instrumental', lang) },
                      { id: 'sung'   as MusicMode, Icon: FaMicrophone,  label: tr('hymnal.sung', lang) },
                    ] as const
                  ).map(({ id, Icon, label }) => (
                    <button
                      key={id}
                      onClick={() => setMusicMode(id)}
                      title={label}
                      className={`flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                        musicMode === id ? 'bg-vea-accent text-white shadow-sm' : 'text-vea-muted hover:bg-vea-border/30 hover:text-vea-text'
                      }`}
                    >
                      <Icon size={12} />
                      <span className="hidden xl:inline">{label}</span>
                    </button>
                  ))}
                </div>

                {/* Divider — separates "how to present" from "add to a program" */}
                <div className="h-6 w-px flex-shrink-0 bg-vea-border" />

                {/* Program buttons — add to the open program, or start a new one */}
                <button
                  onClick={(e) => addToSchedule(displayHymn, e.currentTarget)}
                  disabled={!activeViewId}
                  title={activeViewId ? tr('hymnal.addToCurrent', lang) : tr('hymnal.newView', lang)}
                  className={`flex h-9 flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-sm transition-colors ${
                    addedHymn === displayHymn.number
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                      : activeViewId
                      ? 'border-vea-border text-vea-muted hover:border-vea-accent/40 hover:text-vea-accent'
                      : 'cursor-not-allowed border-vea-border/30 text-vea-muted/30'
                  }`}
                >
                  <FaPlus size={10} />
                  {addedHymn === displayHymn.number ? tr('hymnal.added', lang) : tr('hymnal.addToCurrent', lang)}
                </button>
                <button
                  onClick={(e) => addToNewProgram(displayHymn, e.currentTarget)}
                  title={tr('hymnal.addToNew', lang)}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-vea-border text-vea-muted transition-colors hover:border-vea-accent/40 hover:text-vea-accent"
                >
                  <FaLayerGroup size={12} />
                </button>

                <div className="flex-1" />

                {/* Go-live / Present — right-aligned, shaped to read as ejecting toward the rail */}
                <button
                  onClick={(e) => {
                    const target = settings.presentMode === 'preview'
                      ? '[data-fly-target="preview"]'
                      : '[data-fly-target="output"]';
                    flyTo(e.currentTarget, document.querySelector(target));
                    handleStartPresenting(displayHymn.number, musicMode);
                  }}
                  title={settings.presentMode === 'preview'
                    ? (lang === 'es' ? 'Enviar a vista previa' : 'Send to preview')
                    : (lang === 'es' ? 'Enviar a pantalla' : 'Send to output')}
                  className="group flex h-9 flex-shrink-0 items-center gap-2 rounded-lg bg-vea-accent pl-4 pr-3 text-sm font-semibold text-white shadow-sm shadow-vea-accent/30 transition-colors hover:bg-vea-accent-hover"
                >
                  {settings.presentMode === 'preview' ? tr('hymnal.present', lang) : tr('preview.goLive', lang)}
                  <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-medium">{modeLabel}</span>
                  <FaArrowRight size={12} className="transition-transform group-hover:translate-x-0.5" />
                </button>
              </div>

              {/* Lyrics preview */}
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                {displayHymn.stanzas.map((s, i) => (
                  <div key={i}>
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-vea-muted/50">{tr('hymnal.stanza', lang)} {i + 1}</p>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-vea-text/90">{s}</p>
                  </div>
                ))}
                {displayHymn.chorus && (
                  <div className="rounded-lg border-l-2 border-vea-accent/50 bg-vea-accent/5 px-3 py-2">
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-vea-accent/80">{tr('hymnal.chorus', lang)}</p>
                    <p className="whitespace-pre-line text-sm italic leading-relaxed text-vea-text/90">{displayHymn.chorus}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
