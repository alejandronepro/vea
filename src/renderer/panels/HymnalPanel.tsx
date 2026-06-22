import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { hymnal, buildSlideSequence, HYMN_CATEGORIES } from '../data/hymnal';
import type { Hymn, HymnSlide } from '../data/hymnal';
import { useViews } from '../context/ViewsContext';
import { useSettings } from '../context/SettingsContext';
import { sendToScreen } from '../utils/presentationBus';
import { tr } from '../utils/i18n';
import { FaXmark } from 'react-icons/fa6';
import {
  FaMusic,
  FaFileLines,
  FaCompactDisc,
  FaMicrophone,
  FaPlus,
  FaChevronDown,
  FaChevronUp,
  FaPlay,
  FaPause,
  FaStop,
  FaRotateLeft,
  FaForwardStep,
  FaBackwardStep,
  FaVolumeHigh,
  FaFilter,
} from 'react-icons/fa6';

type MusicMode = 'lyrics' | 'track' | 'sung';

export default function HymnalPanel() {
  const { activeViewId, addItem } = useViews();
  const { settings, updateSettings } = useSettings();
  const lang = settings.appLanguage;
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [showCategories, setShowCategories] = useState(false);
  const [expandedHymn, setExpandedHymn] = useState<number | null>(null);
  const [addedHymn, setAddedHymn] = useState<number | null>(null);

  // Active presentation state
  const [presentingHymn, setPresentingHymn] = useState<number | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [musicMode, setMusicMode] = useState<MusicMode>('lyrics');

  // Audio state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioSrc, setAudioSrc] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const autoAdvanceRef = useRef<ReturnType<typeof setInterval> | null>(null);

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
      audioRef.current.pause();
      audioRef.current = null;
    }
    setAudioSrc(null);
    setIsPlaying(false);
    setAudioCurrentTime(0);
    setAudioDuration(0);
    stopAutoAdvance();
    setPresentingHymn(null);
    setSlideIndex(0);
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
      sendSlide(hymn, 0); // Start on title slide

      if (mode === 'track' || mode === 'sung') {
        await loadAudio(hymnNumber, mode);
        startAutoAdvance(hymn);
      }
    },
    [sendSlide, loadAudio, startAutoAdvance]
  );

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

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col">
      <div className="mb-4 flex items-center gap-3">
        <FaMusic className="text-xl text-vea-accent" />
        <h2 className="text-2xl font-semibold">{tr('hymnal.title', lang)}</h2>
        {!presentingHymn && (
          <span className="ml-auto text-sm text-vea-muted/60">{hymnal.length} himnos</span>
        )}
      </div>

      {/* ──── SEARCH (always visible) ──── */}
      {(
        <>
          {/* ── Mode selector — segmented control, single color ── */}
          <div className="mb-4 flex overflow-hidden rounded-xl border border-vea-border bg-vea-surface p-1">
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
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-medium transition-all ${
                  musicMode === id
                    ? 'bg-vea-accent text-white shadow-sm'
                    : 'text-vea-muted hover:text-vea-text'
                }`}
              >
                <Icon size={13} />
                {label}
              </button>
            ))}
          </div>

          {/* ── Search + category filter ── */}
          <div className="mb-4 flex gap-2">
            <div className="relative flex-1">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tr('hymnal.search', lang)}
                className="w-full rounded-xl border-2 border-vea-border bg-vea-surface px-5 py-3.5 text-base text-vea-text placeholder-vea-muted/60 outline-none transition-colors focus:border-vea-accent"
              />
              {query && (
                <button
                  onClick={() => setQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-vea-muted/60 hover:bg-vea-border/40 hover:text-vea-text"
                  title="Clear search"
                >
                  <FaXmark size={12} />
                </button>
              )}
            </div>
            <button
              onClick={() => setShowCategories(!showCategories)}
              className={`flex items-center gap-1.5 rounded-xl border-2 px-3 py-3.5 text-xs ${
                categoryFilter
                  ? 'border-vea-accent/40 bg-vea-accent/10 text-vea-accent'
                  : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
              }`}
            >
              <FaFilter size={10} />
              {categoryFilter || 'Categoría'}
            </button>
          </div>

          {/* Category chips */}
          {showCategories && (
            <div className="mb-4 flex flex-wrap gap-1.5">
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

          {/* Hymn list — scrolls within its own container so the header stays in place */}
          <div className="flex-1 min-h-0 space-y-2 overflow-y-auto pr-1">
            {filtered.length === 0 && (
              <p className="py-8 text-center text-vea-muted">{tr('hymnal.noMatch', lang)}</p>
            )}
            {filtered.map((hymn, listIdx) => {
              const isExpanded = expandedHymn === hymn.number;
              // Divider between title matches and lyrics-only matches
              const showLyricsDivider = q && lyricsMatches.length > 0 && listIdx === titleMatches.length;
              return (
                <div key={hymn.number}>
                {showLyricsDivider && (
                  <div className="mb-3 flex items-center gap-3">
                    <div className="flex-1 border-t border-vea-border" />
                    <span className="text-[10px] font-medium uppercase tracking-wider text-vea-muted/50">
                      {lang === 'es' ? 'Coincidencias en letra' : 'Lyrics matches'}
                    </span>
                    <div className="flex-1 border-t border-vea-border" />
                  </div>
                )}
                <div
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'copy';
                    e.dataTransfer.setData('application/vea-item', JSON.stringify({
                      type: 'hymn',
                      label: hymn.title,
                      ref: String(hymn.number),
                      displayName: hymn.title,
                    }));
                  }}
                  className="rounded-xl border border-vea-border bg-vea-surface transition-all hover:border-vea-accent/30 cursor-grab active:cursor-grabbing"
                >
                  {/* Header */}
                  <div
                    onClick={() => setExpandedHymn(isExpanded ? null : hymn.number)}
                    className="flex cursor-pointer items-center gap-3 p-4"
                  >
                    <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-purple-500/10 text-sm font-bold text-purple-400">
                      {hymn.number}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-medium">{hymn.title}</h3>
                      <p className="text-xs text-vea-muted">
                        {hymn.stanzas.length} estrofa{hymn.stanzas.length > 1 ? 's' : ''}
                        {hymn.chorus ? ' + coro' : ''}
                        <span className="ml-1.5 text-vea-muted/50">· {hymn.category}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      {/* Single ▶ Present button — uses the selected mode */}
                      <button
                        onClick={() => handleStartPresenting(hymn.number, musicMode)}
                        title={`Present (${musicMode})`}
                        className="flex items-center gap-1.5 rounded-lg bg-vea-accent/15 px-2.5 py-1.5 text-xs font-medium text-vea-accent transition-colors hover:bg-vea-accent/25"
                      >
                        <FaPlay size={9} />
                        Present
                      </button>
                      {/* + Schedule */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!activeViewId) return;
                          addItem(activeViewId, {
                            type: 'hymn',
                            label: hymn.title,
                            ref: String(hymn.number),
                            displayName: hymn.title,
                          });
                          setAddedHymn(hymn.number);
                          setTimeout(() => setAddedHymn(null), 1500);
                        }}
                        disabled={!activeViewId}
                        title={activeViewId ? 'Add to schedule' : 'Select a service first'}
                        className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
                          addedHymn === hymn.number
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                            : activeViewId
                            ? 'border-vea-border text-vea-muted hover:border-vea-accent/40 hover:text-vea-accent'
                            : 'cursor-not-allowed border-vea-border/30 text-vea-muted/30'
                        }`}
                      >
                        <FaPlus size={8} />
                        {addedHymn === hymn.number ? '✓ Added' : 'Schedule'}
                      </button>
                    </div>

                    {isExpanded ? <FaChevronUp className="text-xs text-vea-muted" /> : <FaChevronDown className="text-xs text-vea-muted" />}
                  </div>

                  {/* Expanded lyrics preview */}
                  {isExpanded && (
                    <div className="border-t border-vea-border px-4 py-3">
                      {hymn.stanzas.map((s, i) => (
                        <div key={i} className="mb-3 rounded-lg p-2">
                          <p className="mb-1 text-xs font-medium text-vea-muted">Estrofa {i + 1}</p>
                          <p className="whitespace-pre-line text-sm leading-relaxed">{s}</p>
                        </div>
                      ))}
                      {hymn.chorus && (
                        <div className="rounded-lg px-3 py-2 bg-vea-accent/5">
                          <p className="mb-1 text-xs font-medium text-vea-accent">Coro</p>
                          <p className="whitespace-pre-line text-sm italic leading-relaxed">{hymn.chorus}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
