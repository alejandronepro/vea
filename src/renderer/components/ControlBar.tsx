import { useState, useEffect, useCallback } from 'react';
import { useViews } from '../context/ViewsContext';
import { useSettings } from '../context/SettingsContext';
import { tr } from '../utils/i18n';
import { onPresentationEvent, sendToScreen, type BusEvent, type BibleBrowseData } from '../utils/presentationBus';
import {
  FaDisplay,
  FaChevronLeft,
  FaChevronRight,
  FaPlay,
  FaPause,
  FaStop,
  FaImage,
  FaXmark,
  FaRotateLeft,
  FaPlus,
  FaBookBible,
} from 'react-icons/fa6';

/**
 * Central Control Bar — sits at the bottom of the app.
 * ALWAYS visible. Shows dynamic controls based on what's happening:
 * - Default: minimal status bar with "Ready"
 * - When presentation is active: clear/background buttons
 * - When a view is open: GO LIVE button
 * - When a live view is running: full navigation controls
 */
export default function ControlBar() {
  const {
    isLive,
    isPaused,
    currentItemIndex,
    subIndex,
    views,
    activeViewId,
    goNext,
    goPrevious,
    goLive,
    pauseLive,
    resumeLive,
    stopLive,
    getSubSlideCount,
  } = useViews();
  const { settings } = useSettings();
  const lang = settings.appLanguage;

  const [isGoingLive, setIsGoingLive] = useState(false);

  const handleGoLive = () => {
    setIsGoingLive(true);
    goLive();
    setTimeout(() => setIsGoingLive(false), 400);
  };

  // Track if something is currently being displayed on the presentation screen
  const [presentationActive, setPresentationActive] = useState(false);
  const [presentationLabel, setPresentationLabel] = useState('');
  const [presentationType, setPresentationType] = useState<string | null>(null);
  const [presentationData, setPresentationData] = useState<Record<string, unknown> | null>(null);

  // Retain last bible data so nav controls persist after ending presentation
  const [lastBibleData, setLastBibleData] = useState<BibleBrowseData | null>(null);

  // Subscribe to presentation events
  const handleEvent = useCallback((payload: BusEvent) => {
    if (payload.type === 'clear') {
      setPresentationActive(false);
      setPresentationLabel('');
      setPresentationType(null);
      setPresentationData(null);
      // Keep lastBibleData so controls remain
    } else if (payload.type === 'bible-browse') {
      // Bible browsing (not presenting) — update lastBibleData for nav controls
      setLastBibleData(payload.data);
      if (payload.data?.presenting) {
        setPresentationActive(true);
        setPresentationType('bible');
      }
    } else {
      setPresentationActive(true);
      setPresentationType(payload.type);
      const d = payload.data as Record<string, unknown> | null;
      setPresentationData(d);
      setLastBibleData(null);
      if (payload.type === 'hymn') {
        setPresentationLabel(payload.data.title ? `♫ ${payload.data.title}` : 'Hymn');
      } else if (payload.type === 'bible') {
        setPresentationLabel(payload.data.reference || payload.data.label || 'Bible');
      } else if (payload.type === 'message') {
        setPresentationLabel(payload.data.text.substring(0, 50) || 'Message');
      } else if (payload.type === 'countdown') {
        setPresentationLabel('Countdown');
      } else if (payload.type === 'background') {
        setPresentationLabel('');
      } else {
        setPresentationLabel(d ? String(d.name || d.label || payload.type) : payload.type);
      }
    }
  }, []);

  useEffect(() => {
    return onPresentationEvent(handleEvent);
  }, [handleEvent]);

  const handleClearScreen = () => {
    sendToScreen({ type: 'clear', data: null });
    setPresentationActive(false);
    setPresentationLabel('');
  };

  const handleShowBackground = () => {
    sendToScreen({ type: 'background', data: { name: 'default' } });
  };

  const sendHymnAction = (action: 'hymn:prev' | 'hymn:next' | 'hymn:start-over' | 'hymn:end' | 'hymn:chorus') => {
    window.dispatchEvent(new CustomEvent('vea:hymn-control', { detail: action }));
  };

  const sendBibleAction = (action: 'bible:prev' | 'bible:next' | 'bible:prev-chapter' | 'bible:next-chapter' | 'bible:present' | 'bible:add-to-view' | 'bible:navigate-to') => {
    window.dispatchEvent(new CustomEvent('vea:bible-control', { detail: action }));
  };

  const navigateToBiblePanel = () => {
    // Switch to bible panel and navigate to the current verse
    sendBibleAction('bible:navigate-to');
    // Dispatch panel switch event
    const sidebar = document.querySelector('[data-panel="bible"]') as HTMLElement;
    sidebar?.click();
  };

  // Determine live view info
  const activeView = views.find((v) => v.id === activeViewId);
  const visibleItems = activeView
    ? activeView.items.filter((i) => !i.hidden)
    : [];
  const currentItem =
    isLive && currentItemIndex >= 0 ? visibleItems[currentItemIndex] : null;
  const totalSub = currentItem ? getSubSlideCount(currentItem) : 1;
  const isLastSlide =
    currentItemIndex >= visibleItems.length - 1 && subIndex >= totalSub - 1;
  const isFirstSlide = currentItemIndex <= 0 && subIndex <= 0;

  return (
    <div className="flex items-center border-t border-vea-border bg-vea-surface px-4 py-2.5">

      {/* ── Left zone (fixed width) — status indicator ── */}
      <div className="flex w-[200px] shrink-0 items-center gap-2.5 overflow-hidden">
        <FaDisplay
          size={13}
          className={presentationActive || isLive ? 'text-vea-accent' : 'text-vea-muted/40'}
        />
        <div className="min-w-0 flex-1">
          {isLive && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-red-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
              {isPaused ? tr('common.paused', lang) : tr('common.live', lang)}
            </span>
          )}
          {!isLive && presentationActive && presentationType === 'bible' && presentationData && (
            <span className="flex items-center gap-1.5 truncate text-sm text-vea-muted">
              <FaBookBible size={10} className="shrink-0" />
              <span className="truncate">{String(presentationData.localizedReference || presentationData.reference || '')}</span>
            </span>
          )}
          {!isLive && presentationActive && presentationLabel && presentationType !== 'bible' && (
            <span className="truncate text-sm text-vea-text">{presentationLabel}</span>
          )}
          {!presentationActive && !isLive && (
            <span className="text-xs text-vea-muted/40">{tr('control.ready', lang)}</span>
          )}
        </div>
      </div>

      {/* ── Center zone (flex-1) — contextual controls, always truly centered ── */}
      <div className="flex flex-1 items-center justify-center gap-2">

        {/* Live view navigation */}
        {isLive && (
          <>
            <button onClick={goPrevious} disabled={isFirstSlide || isPaused}
              className="rounded-lg border border-vea-border p-2.5 text-vea-text hover:bg-vea-accent/10 disabled:opacity-30" title="Previous">
              <FaChevronLeft size={12} />
            </button>
            <span className="min-w-[88px] text-center text-sm text-vea-muted">
              {currentItemIndex + 1}/{visibleItems.length}
              {totalSub > 1 && <span className="ml-1 text-vea-accent">· {subIndex + 1}/{totalSub}</span>}
            </span>
            <button onClick={goNext} disabled={isLastSlide || isPaused}
              className="rounded-lg border border-vea-border p-2.5 text-vea-text hover:bg-vea-accent/10 disabled:opacity-30" title="Next">
              <FaChevronRight size={12} />
            </button>
            <div className="mx-1 h-5 w-px bg-vea-border" />
            {isPaused ? (
              <button onClick={resumeLive}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-600">
                <FaPlay size={10} /> {tr('control.resume', lang)}
              </button>
            ) : (
              <button onClick={pauseLive}
                className="flex items-center gap-1.5 rounded-lg border border-amber-500/50 px-3.5 py-2 text-sm font-semibold text-amber-400 hover:bg-amber-500/20">
                <FaPause size={10} /> {tr('control.pause', lang)}
              </button>
            )}
            <button onClick={stopLive}
              className="flex items-center gap-1.5 rounded-lg border border-red-500/50 px-3.5 py-2 text-sm font-semibold text-red-400 hover:bg-red-500/20">
              <FaStop size={10} /> {tr('control.end', lang)}
            </button>
          </>
        )}

        {/* Hymn navigation (standalone, not in a view) */}
        {!isLive && presentationType === 'hymn' && presentationData && (
          <>
            <button onClick={() => sendHymnAction('hymn:prev')}
              className="rounded-lg border border-vea-border p-2.5 text-vea-text hover:bg-vea-accent/10" title="Previous">
              <FaChevronLeft size={12} />
            </button>
            <button onClick={() => sendHymnAction('hymn:next')}
              className="rounded-lg border border-vea-border p-2.5 text-vea-text hover:bg-vea-accent/10" title="Next">
              <FaChevronRight size={12} />
            </button>
            <button onClick={() => sendHymnAction('hymn:start-over')}
              className="flex items-center gap-1.5 rounded-lg border border-vea-border px-3 py-2 text-sm text-vea-muted hover:text-vea-text">
              <FaRotateLeft size={10} /> {tr('control.startOver', lang)}
            </button>
            <button onClick={() => sendHymnAction('hymn:end')}
              className="flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3 py-2 text-sm text-red-400 hover:bg-red-500/10">
              <FaStop size={10} /> {tr('control.end', lang)}
            </button>
          </>
        )}

        {/* Bible verse navigation (standalone, not in a view) */}
        {!isLive && !activeViewId && lastBibleData != null && lastBibleData.totalVerses > 0 && (
          <>
            <button onClick={() => sendBibleAction('bible:prev-chapter')}
              className="flex items-center gap-1 rounded-lg border border-vea-border px-2.5 py-2 text-sm text-vea-muted hover:bg-vea-accent/10 hover:text-vea-text" title={tr('bible.prevChapter', lang)}>
              <FaChevronLeft size={10} /><span className="text-xs">{tr('bible.chapterShort', lang)}</span>
            </button>
            <button onClick={() => sendBibleAction('bible:prev')} disabled={lastBibleData.verseIndex === 0}
              className="flex items-center gap-1 rounded-lg border border-vea-border px-2.5 py-2 text-sm text-vea-text hover:bg-vea-accent/10 disabled:opacity-30" title={tr('bible.prevVerse', lang)}>
              <FaChevronLeft size={10} /><span className="text-xs">{tr('bible.verseShort', lang)}</span>
            </button>
            <span className="min-w-[64px] text-center text-sm font-medium text-vea-muted">
              {lastBibleData.verseIndex + 1}/{lastBibleData.totalVerses}
            </span>
            <button onClick={() => sendBibleAction('bible:next')} disabled={lastBibleData.verseIndex >= lastBibleData.totalVerses - 1}
              className="flex items-center gap-1 rounded-lg border border-vea-border px-2.5 py-2 text-sm text-vea-text hover:bg-vea-accent/10 disabled:opacity-30" title={tr('bible.nextVerse', lang)}>
              <span className="text-xs">{tr('bible.verseShort', lang)}</span><FaChevronRight size={10} />
            </button>
            <button onClick={() => sendBibleAction('bible:next-chapter')}
              className="flex items-center gap-1 rounded-lg border border-vea-border px-2.5 py-2 text-sm text-vea-muted hover:bg-vea-accent/10 hover:text-vea-text" title={tr('bible.nextChapter', lang)}>
              <span className="text-xs">{tr('bible.chapterShort', lang)}</span><FaChevronRight size={10} />
            </button>
            <div className="mx-1 h-5 w-px bg-vea-border" />
            {presentationActive && presentationType === 'bible' ? (
              <button onClick={() => sendToScreen({ type: 'clear', data: null })}
                className="flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3 py-2 text-sm text-red-400 hover:bg-red-500/10">
                <FaStop size={10} /> {tr('control.end', lang)}
              </button>
            ) : (
              <button onClick={() => sendBibleAction('bible:present')}
                className="flex items-center gap-2 rounded-lg bg-red-500 px-4 py-2 text-sm font-semibold text-white hover:bg-red-600">
                <FaPlay size={10} /> {tr('control.goLive', lang)}
              </button>
            )}
          </>
        )}

        {/* Go Live — view is ready but screen is dark (nothing presenting from another panel) */}
        {!isLive && activeViewId && visibleItems.length > 0 && !presentationActive && (
          <button onClick={handleGoLive} disabled={isGoingLive}
            className="flex items-center gap-2 rounded-lg bg-red-500 px-5 py-2 text-sm font-semibold text-white hover:bg-red-600 disabled:opacity-70">
            <FaPlay size={10} />
            {isGoingLive ? 'Starting…' : tr('control.goLive', lang)}
          </button>
        )}
      </div>

      {/* ── Right zone (fixed width) — utility buttons ── */}
      <div className="flex w-[200px] shrink-0 items-center justify-end gap-1.5">
        {!isLive && !activeViewId && presentationType === 'bible' && presentationData && (
          <button onClick={() => sendBibleAction('bible:add-to-view')}
            className="flex items-center gap-1.5 rounded-lg border border-vea-border px-3 py-2 text-sm text-vea-muted hover:text-vea-text">
            <FaPlus size={10} /> {tr('bible.addToView', lang)}
          </button>
        )}
        <button onClick={handleShowBackground}
          className="rounded-lg border border-vea-border p-2.5 text-vea-muted hover:bg-vea-accent/10 hover:text-vea-text" title="Show background">
          <FaImage size={12} />
        </button>
        {presentationActive && (
          <button onClick={handleClearScreen}
            className="rounded-lg border border-red-500/40 p-2.5 text-red-400/70 hover:bg-red-500/20 hover:text-red-400" title="Clear screen">
            <FaXmark size={11} />
          </button>
        )}
      </div>
    </div>
  );
}
