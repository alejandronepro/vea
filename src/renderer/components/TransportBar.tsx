import { useState, useEffect, useMemo } from 'react';
import { useViews } from '../context/ViewsContext';
import { useSettings } from '../context/SettingsContext';
import { tr } from '../utils/i18n';
import { hymnal, buildSlideSequence } from '../data/hymnal';
import { onPresentationEvent, sendToScreen } from '../utils/presentationBus';
import {
  FaChevronLeft, FaChevronRight, FaPlay, FaPause, FaStop, FaRotateLeft, FaCircle,
} from 'react-icons/fa6';

type HymnState = {
  hymnNumber: number;
  hymnTitle: string;
  slideIndex: number;
  slideTotal: number;
  slideName: string;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  hasAudio: boolean;
  sectionMarkers?: { label: string; slideIndex: number; type: 'stanza' | 'chorus' }[];
};

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const hymnCtl = (detail: string) => window.dispatchEvent(new CustomEvent('vea:hymn-control', { detail }));
const bibleCtl = (detail: string) => window.dispatchEvent(new CustomEvent('vea:bible-control', { detail }));

/**
 * Full-width transport / live-control bar anchored to the bottom of the app.
 * Adapts to what's on screen: rundown playback, an on-demand hymn (with audio +
 * section jumps), an on-demand Bible passage, other ad-hoc content, or an idle
 * "ready to go live" state.
 */
export default function TransportBar() {
  const {
    views, activeViewId, isLive, isPaused,
    currentItemIndex, subIndex,
    goNext, goPrevious, goToSubSlide, pauseLive, resumeLive, stopLive, getSubSlideCount,
    hymnAudio, toggleHymnAudio, seekHymnAudioMs,
  } = useViews();
  const { settings } = useSettings();
  const lang = settings.appLanguage;

  const [onDemandType, setOnDemandType] = useState<string | null>(null);
  const [onDemandActive, setOnDemandActive] = useState(false);
  const [hymnState, setHymnState] = useState<HymnState | null>(null);

  const view = views.find((v) => v.id === activeViewId) ?? null;
  const visibleItems = view ? view.items.filter((i) => !i.hidden && !i.deleted) : [];
  const totalSub = (currentItemIndex >= 0 && visibleItems[currentItemIndex])
    ? getSubSlideCount(visibleItems[currentItemIndex])
    : 1;
  const isFirstSlide = currentItemIndex <= 0 && subIndex <= 0;
  const isLastSlide  = currentItemIndex >= visibleItems.length - 1 && subIndex >= totalSub - 1;

  // ── Live hymn details (full transport when a program hymn is on air) ──
  const liveItem = (isLive && currentItemIndex >= 0) ? visibleItems[currentItemIndex] : null;
  const liveHymn = liveItem?.type === 'hymn'
    ? hymnal.find((h) => h.number === parseInt(liveItem.ref, 10)) ?? null
    : null;
  const liveSeq = useMemo(() => (liveHymn ? buildSlideSequence(liveHymn) : []), [liveHymn]);
  const liveSlide = liveSeq[subIndex];
  const liveSlideName = liveSlide
    ? liveSlide.type === 'title' ? tr('transport.title', lang)
      : liveSlide.type === 'chorus' ? tr('transport.chorus', lang)
      : `${tr('transport.stanza', lang)} ${(liveSlide.stanzaIndex ?? 0) + 1}`
    : '';
  const liveSectionMarkers = useMemo(() => {
    const marks: { label: string; slideIndex: number; type: 'stanza' | 'chorus' }[] = [];
    let lastKey = '';
    liveSeq.forEach((sl, idx) => {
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
  }, [liveSeq]);

  // Track ad-hoc presentations (from panels, outside of a service)
  useEffect(() => {
    return onPresentationEvent((event) => {
      if (event.type === 'bible-browse' || event.type === 'settings') return;
      if (event.type === 'clear') { setOnDemandActive(false); setOnDemandType(null); return; }
      setOnDemandActive(true);
      setOnDemandType(event.type);
    });
  }, []);

  // Subscribe to hymn playback state broadcast by HymnalPanel
  useEffect(() => {
    const handler = (e: Event) => {
      const d = (e as CustomEvent).detail;
      setHymnState(d.hymnNumber === null ? null : {
        hymnNumber: d.hymnNumber, hymnTitle: d.hymnTitle, slideIndex: d.slideIndex,
        slideTotal: d.slideTotal, slideName: d.slideName, isPlaying: d.isPlaying,
        currentTime: d.currentTime, duration: d.duration, hasAudio: d.hasAudio,
        sectionMarkers: d.sectionMarkers,
      });
    };
    window.addEventListener('vea:hymn-state', handler);
    return () => window.removeEventListener('vea:hymn-state', handler);
  }, []);

  const navBtn = 'flex h-8 w-8 items-center justify-center rounded-lg border border-vea-border text-vea-muted transition-colors hover:bg-vea-border/30 hover:text-vea-text disabled:opacity-30';

  // ── Content states ──────────────────────────────────────────────────────────
  const showHymn  = !isLive && onDemandType === 'hymn' && hymnState;
  const showBible = !isLive && onDemandType === 'bible' && onDemandActive;
  const showOther = !isLive && onDemandActive && onDemandType !== 'hymn' && onDemandType !== 'bible';

  // The transport bar only exists while something is live or staged on screen.
  // "Go Live" itself lives at the bottom of the schedule panel.
  if (!isLive && !onDemandActive) return null;

  return (
    <div className="flex h-14 flex-shrink-0 items-center border-t border-vea-border bg-vea-surface/60 px-4">

      {/* ── On-demand: Hymn ── */}
      {showHymn && hymnState && (
        <div className="flex w-full items-center gap-4">
          {/* Identity (left, flexible) */}
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-vea-accent/20 text-sm font-bold text-vea-accent">
              {hymnState.hymnNumber}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-vea-text">{hymnState.hymnTitle}</p>
              <p className="truncate text-[11px] text-vea-muted/60">{hymnState.slideName} · {hymnState.slideIndex + 1}/{hymnState.slideTotal}</p>
            </div>
          </div>

          {/* Center transport cluster */}
          <div className="flex flex-shrink-0 items-center gap-3">
            {/* Audio scrubber (fixed width) */}
            {hymnState.hasAudio && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => hymnCtl('hymn:play-pause')}
                  className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-vea-accent/20 text-vea-accent hover:bg-vea-accent/30"
                >
                  {hymnState.isPlaying ? <FaPause size={11} /> : <FaPlay size={11} />}
                </button>
                <div
                  className="group w-48 cursor-pointer py-2 xl:w-64"
                  title={tr('transport.seek', lang)}
                  onClick={(e) => {
                    if (!(hymnState.duration > 0)) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    hymnCtl(`hymn:seek:${Math.round(frac * hymnState.duration * 1000)}`);
                  }}
                >
                  <div className="relative h-1.5 overflow-hidden rounded-full bg-vea-border">
                    <div className="absolute inset-y-0 left-0 rounded-full bg-vea-accent transition-[width] duration-100"
                      style={{ width: `${hymnState.duration > 0 ? Math.max(0, Math.min(100, (hymnState.currentTime / hymnState.duration) * 100)) : 0}%` }} />
                  </div>
                </div>
                <span className="flex-shrink-0 text-[11px] tabular-nums text-vea-muted/60">
                  {fmtTime(hymnState.currentTime)} / {fmtTime(hymnState.duration)}
                </span>
              </div>
            )}

            <div className="mx-1 h-6 w-px bg-vea-border" />

            {/* Section jumps */}
            {hymnState.sectionMarkers && hymnState.sectionMarkers.length > 1 && (
              <div className="hidden items-center gap-1 lg:flex">
                {hymnState.sectionMarkers.map((m, mi) => {
                  const next = hymnState.sectionMarkers![mi + 1];
                  const active = hymnState.slideIndex >= m.slideIndex && (!next || hymnState.slideIndex < next.slideIndex);
                  return (
                    <button
                      key={`${m.type}-${m.slideIndex}`}
                      onClick={() => hymnCtl(`hymn:goto:${m.slideIndex}`)}
                      title={m.type === 'chorus' ? tr('transport.chorus', lang) : `${tr('transport.stanza', lang)} ${m.label}`}
                      className={`min-w-[1.7rem] rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                        active ? 'border-vea-accent bg-vea-accent text-white'
                          : m.type === 'chorus' ? 'border-vea-accent/30 text-vea-accent hover:bg-vea-accent/10'
                          : 'border-vea-border text-vea-muted hover:border-vea-accent/40 hover:text-vea-text'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
                <div className="mx-1 h-6 w-px bg-vea-border" />
              </div>
            )}

            {/* Slide nav */}
            <div className="flex items-center gap-1">
              <button onClick={() => hymnCtl('hymn:start-over')} className={navBtn} title={tr('transport.startOver', lang)}><FaRotateLeft size={11} /></button>
              <button onClick={() => hymnCtl('hymn:prev')} disabled={hymnState.slideIndex === 0} className={navBtn}><FaChevronLeft size={11} /></button>
              <span className="min-w-[44px] text-center text-[11px] tabular-nums text-vea-muted/70">{hymnState.slideIndex + 1}/{hymnState.slideTotal}</span>
              <button onClick={() => hymnCtl('hymn:next')} disabled={hymnState.slideIndex >= hymnState.slideTotal - 1} className={navBtn}><FaChevronRight size={11} /></button>
            </div>
          </div>

          {/* Right action */}
          <div className="flex flex-1 justify-end">
            <button
              onClick={() => { sendToScreen({ type: 'clear', data: null }); hymnCtl('hymn:end'); }}
              className="flex flex-shrink-0 items-center gap-1.5 rounded-lg bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-400 transition-colors hover:bg-red-500/25"
            >
              <FaStop size={9} /> {tr('control.end', lang)}
            </button>
          </div>
        </div>
      )}

      {/* ── On-demand: Bible ── */}
      {showBible && (
        <div className="flex w-full items-center gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-vea-accent">
            <FaCircle size={7} className="animate-pulse" /> {onDemandType === 'bible' ? tr('transport.bible', lang) : tr('transport.onScreen', lang)}
          </span>
          <div className="flex-1" />
          <button onClick={() => bibleCtl('bible:prev-chapter')} className="flex items-center gap-1 rounded-lg border border-vea-border px-2.5 py-1.5 text-xs text-vea-muted hover:text-vea-text"><FaChevronLeft size={9} /> {tr('transport.chapterShort', lang)}</button>
          <button onClick={() => bibleCtl('bible:prev')} className="rounded-lg border border-vea-border px-3 py-1.5 text-xs text-vea-muted hover:text-vea-text">← {tr('transport.verseShort', lang)}</button>
          <button onClick={() => bibleCtl('bible:next')} className="rounded-lg border border-vea-border px-3 py-1.5 text-xs text-vea-muted hover:text-vea-text">{tr('transport.verseShort', lang)} →</button>
          <button onClick={() => bibleCtl('bible:next-chapter')} className="flex items-center gap-1 rounded-lg border border-vea-border px-2.5 py-1.5 text-xs text-vea-muted hover:text-vea-text">{tr('transport.chapterShort', lang)} <FaChevronRight size={9} /></button>
          <div className="flex-1" />
          <button
            onClick={() => { sendToScreen({ type: 'clear', data: null }); setOnDemandActive(false); setOnDemandType(null); }}
            className="flex items-center gap-1.5 rounded-lg bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-400 hover:bg-red-500/25"
          >
            <FaStop size={9} /> {tr('control.end', lang)}
          </button>
        </div>
      )}

      {/* ── On-demand: other content ── */}
      {showOther && (
        <div className="flex w-full items-center gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold capitalize text-vea-accent">
            <FaCircle size={7} className="animate-pulse" /> {onDemandType ? tr(`type.${onDemandType}`, lang) : tr('transport.onScreen', lang)}
          </span>
          <div className="flex-1" />
          <button
            onClick={() => { sendToScreen({ type: 'clear', data: null }); setOnDemandActive(false); setOnDemandType(null); }}
            className="flex items-center gap-1.5 rounded-lg bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-400 hover:bg-red-500/25"
          >
            <FaStop size={9} /> {tr('control.clearScreen', lang)}
          </button>
        </div>
      )}

      {/* ── Live rundown ── */}
      {isLive && (
        <div className="flex w-full items-center gap-3">
          <span className="flex flex-shrink-0 items-center gap-1.5 text-xs font-bold text-red-400">
            <FaCircle size={7} className="animate-pulse" /> {isPaused ? tr('transport.paused', lang) : tr('transport.live', lang)}
          </span>

          {/* Identity — hymn gets a richer label, anything else just the program name */}
          {liveHymn ? (
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-vea-accent/20 text-xs font-bold text-vea-accent">{liveHymn.number}</div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold leading-tight text-vea-text">{liveHymn.title}</p>
                <p className="truncate text-[11px] text-vea-muted/60">{liveSlideName} · {subIndex + 1}/{liveSeq.length}</p>
              </div>
            </div>
          ) : (
            view && <span className="min-w-0 max-w-[14rem] truncate text-sm font-medium text-vea-text">{view.name}</span>
          )}

          <div className="flex-1" />

          {/* Hymn audio scrubber */}
          {liveHymn && hymnAudio.hasAudio && (
            <div className="flex flex-shrink-0 items-center gap-2">
              <button
                onClick={toggleHymnAudio}
                disabled={isPaused}
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-vea-accent/20 text-vea-accent hover:bg-vea-accent/30 disabled:opacity-30"
              >
                {hymnAudio.playing ? <FaPause size={11} /> : <FaPlay size={11} />}
              </button>
              <div
                className="group hidden w-40 cursor-pointer py-2 lg:block xl:w-56"
                title={tr('transport.seek', lang)}
                onClick={(e) => {
                  if (!(hymnAudio.duration > 0)) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  seekHymnAudioMs(Math.round(frac * hymnAudio.duration * 1000));
                }}
              >
                <div className="relative h-1.5 overflow-hidden rounded-full bg-vea-border">
                  <div className="absolute inset-y-0 left-0 rounded-full bg-vea-accent transition-[width] duration-100"
                    style={{ width: `${hymnAudio.duration > 0 ? Math.max(0, Math.min(100, (hymnAudio.currentTime / hymnAudio.duration) * 100)) : 0}%` }} />
                </div>
              </div>
              <span className="hidden flex-shrink-0 text-[11px] tabular-nums text-vea-muted/60 lg:inline">
                {fmtTime(hymnAudio.currentTime)} / {fmtTime(hymnAudio.duration)}
              </span>
              <div className="mx-1 h-6 w-px bg-vea-border" />
            </div>
          )}

          {/* Section jumps */}
          {liveHymn && liveSectionMarkers.length > 1 && (
            <div className="hidden flex-shrink-0 items-center gap-1 xl:flex">
              {liveSectionMarkers.map((m, mi) => {
                const next = liveSectionMarkers[mi + 1];
                const active = subIndex >= m.slideIndex && (!next || subIndex < next.slideIndex);
                return (
                  <button
                    key={`${m.type}-${m.slideIndex}`}
                    onClick={() => goToSubSlide(m.slideIndex)}
                    disabled={isPaused}
                    title={m.type === 'chorus' ? tr('transport.chorus', lang) : `${tr('transport.stanza', lang)} ${m.label}`}
                    className={`min-w-[1.7rem] rounded-md border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-30 ${
                      active ? 'border-vea-accent bg-vea-accent text-white'
                        : m.type === 'chorus' ? 'border-vea-accent/30 text-vea-accent hover:bg-vea-accent/10'
                        : 'border-vea-border text-vea-muted hover:border-vea-accent/40 hover:text-vea-text'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
              <div className="mx-1 h-6 w-px bg-vea-border" />
            </div>
          )}

          {/* Slide / item nav */}
          <button onClick={goPrevious} disabled={isFirstSlide || isPaused} className={`${navBtn} flex-shrink-0`} title={tr('control.prev', lang)}><FaChevronLeft size={12} /></button>
          <span className="min-w-[78px] flex-shrink-0 text-center text-xs tabular-nums text-vea-muted">
            {currentItemIndex + 1}/{visibleItems.length}
            {totalSub > 1 && <span className="ml-1 text-vea-accent">· {subIndex + 1}/{totalSub}</span>}
          </span>
          <button onClick={goNext} disabled={isLastSlide || isPaused} className={`${navBtn} flex-shrink-0`} title={tr('control.next', lang)}><FaChevronRight size={12} /></button>
          <div className="mx-1 h-6 w-px bg-vea-border" />
          {isPaused ? (
            <button onClick={resumeLive} className="flex flex-shrink-0 items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"><FaPlay size={9} /> {tr('control.resume', lang)}</button>
          ) : (
            <button onClick={pauseLive} className="flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-amber-500/50 px-3.5 py-1.5 text-xs font-semibold text-amber-400 hover:bg-amber-500/10"><FaPause size={9} /> {tr('control.pause', lang)}</button>
          )}
          <button onClick={stopLive} className="flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-red-500/50 px-3.5 py-1.5 text-xs font-semibold text-red-400 hover:bg-red-500/10"><FaStop size={9} /> {tr('control.stop', lang)}</button>
        </div>
      )}

    </div>
  );
}
