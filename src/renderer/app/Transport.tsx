import { useCallback, useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleSlash,
  LayoutGrid,
  Image as ImageIcon,
  Pause,
  Play,
  Rss,
  Snowflake,
  Sparkles,
  Square,
  Timer,
  Undo2,
} from 'lucide-react';
import type { Cue, DeckSlideData } from '../../shared/types';
import { goBackFromJump, useDeckJump } from '../state/deckJump';
import { useOutput } from '../state/outputStore';
import { useSettings } from '../state/settingsStore';
import { tickerLines } from '../output/OutputCanvas';
import { usePlayback } from '../state/playbackStore';
import { slideMediaOf, useSlideMedia } from '../state/slideMedia';
import { useLibrary } from '../state/libraryStore';
import { sendCue, startService } from '../state/actions';
import { useUi } from '../state/uiStore';
import { cueTitle, isRundownOnly, type ResolvedCue } from '../domain/deck';
import { sectionFirstLine } from '../domain/hymnal';
import { timecode } from '../lib/util';
import { t } from '../lib/i18n';
import { IconButton, refusePointerFocus } from '../ui';
import { BackgroundPopover } from '../features/screen/BackgroundPopover';
import { SlideGrid } from './SlideGrid';

/**
 * The live controls, under the monitor that shows what they change.
 *
 * Always present, even with nothing on screen, because a control an operator
 * has to wait for is a control they cannot find under pressure. What changes is
 * what it offers: stanza chips appear with a hymn, the track scrubber with a
 * recording.
 */
export function Transport() {
  const { current, slideIndex, audio } = usePlayback();
  const playback = usePlayback();
  const black = useOutput((s) => s.live.black);
  const freeze = useOutput((s) => s.live.freeze);
  const setBlack = useOutput((s) => s.setBlack);
  const setFreeze = useOutput((s) => s.setFreeze);
  const ticker = useSettings((s) => s.settings.ticker);
  const effect = useSettings((s) => s.settings.effect);
  const setTicker = useOutput((s) => s.setTicker);
  // A countdown, message or picture sent from its panel is on screen without a
  // deck behind it. End must still reach it, and the bar must still name it.
  const screenSlide = useOutput((s) => s.live.slide.kind !== 'blank');
  const liveSlide = useOutput((s) => s.live.slide);
  const [fondoOpen, setFondoOpen] = useState(false);
  const slideMedia = slideMediaOf(liveSlide);
  const mediaStatus = useSlideMedia();
  const jumpBack = useDeckJump((s) => s.back);

  const slides = current?.slides.length ?? 0;
  const hasDeck = !!current;

  // A countdown started from its panel mid-service covers the deck without
  // moving it. The bar names what the room sees, not the hymn waiting under it.
  const offDeck = screenSlide && !!current && liveSlide !== current.slides[slideIndex];

  const sections = current?.sections && current.sections.length > 1 ? current.sections : null;
  // Whole words while they fit; a hymn with many stanzas and a chorus after
  // each falls back to P and C (the hover text still says Portada and Coro).
  const shortChips = !!sections && sections.length > 6;
  const titleSlide = !!sections && current?.slides[0]?.kind === 'hymn' && current.slides[0].data.variant === 'title';
  // A passage or a slide deck gets numbered chips in the same row the hymn's
  // stanzas use, so the row is never an empty gap and any slide is one press
  // away. Long decks keep only the count.
  const pages = !sections && current && slides >= 1 && slides <= MAX_PAGE_CHIPS ? slides : 0;

  const hymnMissing = audio.missing && !!current?.hymn && audio.hymnNumber === current.hymn.number;
  // The recording of the hymn on screen, not one still fading out under the
  // next item: that used to hold the scrubber up for half a second into the
  // passage after it, and then drop it.
  const track = audio.hasTrack && !!current?.hymn && audio.hymnNumber === current.hymn.number;
  const media = slideMedia.length > 0 && !track;
  // While anything is running, the row of stanzas and the recording keeps its
  // place even when the item has neither. It used to appear and vanish with
  // the hymn, so every change between a hymn and a passage moved Fondo,
  // Terminar, the next slide and the program under the operator's hand.
  const mediaRow = hasDeck || !!sections || track || hymnMissing || media;

  /*
   * Every live control, in one block under the monitor that shows their
   * result. They were spread along a bar at the bottom of the window, the far
   * side from the picture of the screen, so each press meant looking away from
   * what it changed. Top to bottom: where you are, moving through it, the
   * recording, and what sits around the words. Terminar stays at the far right
   * of the last row, away from Siguiente.
   */
  return (
    <footer data-live-controls className="mt-2 flex flex-col gap-2">
      <SlideNav />

      {mediaRow && (
        // Wraps rather than spills: a long hymn's chips with a recording's
        // scrubber beside them did not fit one line on a laptop.
        <div data-media-row className="flex min-h-[28px] min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {sections && current && (
            <div className="flex min-w-0 flex-wrap items-center gap-0.5">
              {/* The title slide gets a chip too: going back to it between
                  stanzas used to mean pressing Anterior until it came round. */}
              {titleSlide && (
                <button
                  type="button"
                  data-title-chip
                  title={`${t('hymnal.titleSlide')} — ${current.hymn?.title ?? cueTitle(current.cue)}`}
                  onMouseDown={refusePointerFocus}
                  onClick={() => void playback.goToSlide(0)}
                  className={clsx(
                    'h-7 min-w-[28px] rounded-control border px-1.5 text-small transition-colors',
                    slideIndex === 0
                      ? 'border-signal bg-signal-soft font-semibold text-signal'
                      : 'border-ink-600 text-bone-dim hover:text-bone',
                  )}
                >
                  {shortChips ? t('hymnal.titleShort') : t('hymnal.titleSlide')}
                </button>
              )}
              {sections.map((section, index) => {
                const next = sections[index + 1];
                const active = slideIndex >= section.slideIndex && (!next || slideIndex < next.slideIndex);
                return (
                  <button
                    key={`${section.variant}-${section.slideIndex}`}
                    type="button"
                    // The first line, so the operator can find the stanza
                    // the pastor asked for without counting.
                    title={`${
                      section.variant === 'chorus'
                        ? t('hymnal.chorus')
                        : `${t('hymnal.stanza')} ${section.label}`
                    } — ${sectionFirstLine(current.slides, section)}`}
                    onMouseDown={refusePointerFocus}
                    onClick={() => void playback.goToSlide(section.slideIndex)}
                    className={clsx(
                      'h-7 min-w-[28px] rounded-control border px-1.5 text-small transition-colors',
                      active
                        ? 'border-signal bg-signal-soft font-semibold text-signal'
                        : section.variant === 'chorus'
                          ? 'border-ink-600 text-bone-dim hover:border-signal-edge hover:text-signal'
                          : 'border-ink-600 text-bone-dim hover:text-bone',
                    )}
                  >
                    {section.variant === 'chorus' ? (shortChips ? t('hymnal.chorusShort') : t('hymnal.chorus')) : section.label}
                  </button>
                );
              })}
            </div>
          )}

          {track && (
            <div className="fade-in ml-auto flex min-w-0 items-center gap-2">
              <IconButton
                label={audio.playing ? t('transport.pause') : t('transport.play')}
                onClick={playback.toggleTrack}
                className="h-7 w-7 shrink-0 rounded-full bg-signal-soft text-signal hover:bg-signal hover:text-ink-900"
              >
                {audio.playing ? <Pause size={12} /> : <Play size={12} />}
              </IconButton>
              <Scrubber position={audio.position} duration={audio.duration} onSeek={playback.seekTrackMs} />
              <span className="num shrink-0 whitespace-nowrap text-small text-bone-dim">
                {timecode(audio.position / 1000)}
                <span className="text-bone-faint"> / {timecode(audio.duration / 1000)}</span>
              </span>
            </div>
          )}

          {pages > 0 && (
            <div className="flex min-w-0 shrink items-center gap-0.5 overflow-hidden">
              {Array.from({ length: pages }, (_, index) => (
                <button
                  key={index}
                  type="button"
                  title={t('transport.slideOf').replace('{n}', String(index + 1)).replace('{total}', String(pages))}
                  onMouseDown={refusePointerFocus}
                  onClick={() => void playback.goToSlide(index)}
                  className={clsx(
                    'relative h-7 min-w-[28px] shrink-0 rounded-control border px-1.5 text-small transition-colors',
                    index === slideIndex && !offDeck
                      ? 'border-signal bg-signal-soft font-semibold text-signal'
                      : 'border-ink-600 text-bone-dim hover:text-bone',
                  )}
                >
                  {index + 1}
                  {/* A slide with PowerPoint buttons on it. */}
                  {current?.slides[index]?.kind === 'deck' &&
                    (current.slides[index] as { data: DeckSlideData }).data.links?.length ? (
                    <span
                      data-has-links
                      title={t('slides.hasLinks')}
                      className="absolute right-[3px] top-[3px] h-[5px] w-[5px] rounded-full bg-signal"
                    />
                  ) : null}
                </button>
              ))}
            </div>
          )}

          {jumpBack && current?.cue.id === jumpBack.cueId && (
            <button
              type="button"
              data-jump-back
              onMouseDown={refusePointerFocus}
              onClick={goBackFromJump}
              className="fade-in flex h-7 shrink-0 items-center gap-1.5 rounded-control bg-signal-soft px-2 text-small font-medium text-signal hover:bg-signal hover:text-ink-900"
            >
              <Undo2 size={13} />
              {t('slides.backTo').replace('{n}', String(jumpBack.slideIndex + 1))}
            </button>
          )}

          {hymnMissing && (
            <span className="ml-auto shrink-0 whitespace-nowrap text-small text-bone-dim" title={t('hymnal.noRecording')}>
              {t('hymnal.noRecordingShort')}
            </span>
          )}

          {media && (
            <div className="ml-auto flex min-w-0 items-center gap-2" title={t('slides.video')}>
              <IconButton
                label={mediaStatus.playing ? t('transport.pause') : t('transport.play')}
                onClick={playback.toggleSlideMedia}
                className="h-7 w-7 shrink-0 rounded-full bg-signal-soft text-signal hover:bg-signal hover:text-ink-900"
              >
                {mediaStatus.playing ? <Pause size={12} /> : <Play size={12} />}
              </IconButton>
              <Scrubber
                position={mediaStatus.position * 1000}
                duration={mediaStatus.duration * 1000}
                onSeek={(ms) => playback.slideMedia('seek', ms / 1000)}
              />
              <span className="num shrink-0 whitespace-nowrap text-small text-bone-dim">
                {timecode(mediaStatus.position)}
                <span className="text-bone-faint"> / {timecode(mediaStatus.duration)}</span>
              </span>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          data-fondo-toggle
          title={t('fondo.buttonHint')}
          aria-expanded={fondoOpen}
          onMouseDown={refusePointerFocus}
          onClick={() => setFondoOpen(!fondoOpen)}
          className={clsx(
            'flex h-9 items-center gap-1.5 rounded-control border px-2.5 text-small transition-colors duration-100',
            fondoOpen
              ? 'border-signal-edge bg-signal-soft font-semibold text-signal'
              : 'border-ink-600 text-bone-dim hover:border-ink-500 hover:text-bone',
          )}
        >
          <ImageIcon size={14} />
          {t('fondo.button')}
          {effect.show && (
            <span className="flex items-center gap-1 text-onair" title={t('transport.effectOn')}>
              <Sparkles size={12} />
            </span>
          )}
          <ChevronUp size={12} className={clsx('transition-transform', !fondoOpen && 'rotate-180')} />
        </button>
        {(ticker.show || tickerLines(ticker.text).length > 0) && (
          <Hold
            label={t('transport.ticker')}
            title={t('transport.tickerHint')}
            on={ticker.show}
            tone="onair"
            onClick={() => setTicker({ show: !ticker.show })}
            icon={<Rss size={14} />}
          />
        )}
        <Hold
          label={t('transport.black')}
          title={t('transport.blackHint')}
          on={black}
          tone="onair"
          onClick={() => setBlack(!black)}
          icon={<CircleSlash size={14} />}
        />
        {freeze && (
          <Hold
            label={t('transport.freeze')}
            title={t('transport.freezeHint')}
            on={freeze}
            tone="stage"
            onClick={() => setFreeze(false)}
            icon={<Snowflake size={14} />}
          />
        )}
        {/* Stop says Stop, wears the on-air red, and sits at the far end of the
            row, away from Siguiente. */}
        <button
          type="button"
          disabled={!hasDeck && !screenSlide}
          title={t('transport.stopHint')}
          onMouseDown={refusePointerFocus}
          onClick={playback.stop}
          className="ml-auto flex h-9 items-center gap-1.5 rounded-control border border-onair-edge bg-onair-soft px-2.5 text-small font-semibold text-onair transition-colors duration-100 hover:bg-onair hover:text-white disabled:pointer-events-none disabled:border-ink-600 disabled:bg-transparent disabled:text-bone-faint"
        >
          <Square size={13} fill="currentColor" />
          {t('transport.stop')}
        </button>
      </div>

      {fondoOpen && <BackgroundPopover onClose={() => setFondoOpen(false)} />}
    </footer>
  );
}

/**
 * Anterior and Siguiente, as one joined control under the live monitor.
 *
 * It sat at the far left of the bottom bar, the opposite side of the window
 * from the monitor the operator watches while pressing it. Under the monitor,
 * the button and the result of pressing it are in the same glance, and it is
 * well away from Terminar. Named and full width, because it is the one button
 * pressed all service long.
 */
export function SlideNav() {
  const playback = usePlayback();
  const { current, slideIndex, deck, cueIndex } = playback;
  const slides = current?.slides.length ?? 0;
  const hasDeck = !!current;
  const atStart = cueIndex <= firstPlayable(deck) && slideIndex === 0;
  const atEnd = cueIndex >= lastPlayable(deck) && slideIndex >= slides - 1;
  const service = useLibrary((s) => s.services.find((item) => item.id === s.activeServiceId) ?? null);
  // What the panel in front would send: the same pick the monitor previews.
  const pick = useUi((s) => s.previews[s.tab] ?? null);
  const upNext = playback.upNext;
  const currentTitle = current ? cueTitle(current.cue) : '';
  const nextSub = !upNext
    ? playback.live && hasDeck
      ? t('monitor.lastItem')
      : ''
    : currentTitle && upNext.label.startsWith(`${currentTitle} — `)
      ? upNext.label.slice(currentTitle.length + 3)
      : upNext.label;
  const [gridOpen, setGridOpen] = useState(false);
  const closeGrid = useCallback(() => setGridOpen(false), []);

  /*
   * With nothing running, a greyed Siguiente did nothing and said nothing.
   * The big button does the obvious next thing instead: start the programa
   * that is ready, or say how to put something on screen.
   */
  if (!hasDeck) {
    const first = service?.cues.find((cue) => !cue.skipped && !isRundownOnly(cue));
    if (service && first) {
      return (
        <button
          type="button"
          data-start-service
          title={t('transport.goLive')}
          onMouseDown={refusePointerFocus}
          onClick={() => void startService(service.id)}
          className="flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-control border border-signal-edge bg-signal-soft px-3 text-signal transition-colors duration-100 hover:bg-signal hover:text-ink-900"
        >
          <Play size={14} className="shrink-0" />
          <span className="shrink-0 text-base font-semibold">{t('service.start')}:</span>
          <span className="min-w-0 truncate text-base">{cueTitle(first)}</span>
        </button>
      );
    }
    if (pick) {
      return (
        <button
          type="button"
          data-send-pick
          onMouseDown={refusePointerFocus}
          onClick={() => void sendCue(pick.cue, pick.slideIndex ?? 0)}
          className="flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-control border border-signal-edge bg-signal-soft px-3 text-signal transition-colors duration-100 hover:bg-signal hover:text-ink-900"
        >
          <Play size={14} className="shrink-0" />
          <span className="shrink-0 text-base font-semibold">{t('common.send')}:</span>
          <span className="min-w-0 truncate text-base">{cueTitle(pick.cue)}</span>
        </button>
      );
    }
    return (
      // The monitor above says what to do; this keeps Enviar's place, greyed
      // until there is something to send.
      <div
        data-idle-hint
        aria-disabled
        title={t('transport.idleHint')}
        className="flex h-11 items-center justify-center gap-1.5 rounded-control border border-ink-600 px-3 text-bone-faint"
      >
        <Play size={14} className="shrink-0" />
        <span className="text-base font-semibold">{t('common.send')}</span>
      </div>
    );
  }

  return (
    // In Culto the whole column is the screen and this button: it grows to
    // a target that is hit without looking.
    <div className="flex h-11 items-stretch overflow-hidden rounded-control border border-ink-600 [.mode-live_&]:h-[calc(64px*var(--ui-scale))]">
      <NavButton
        label={t('transport.previous')}
        disabled={!hasDeck || atStart}
        onClick={() => void playback.previous()}
      >
        <ChevronLeft size={18} />
      </NavButton>
      <span className="w-px shrink-0 bg-ink-600" />
      {/* Every slide at once, beside the buttons that step through them. */}
      {slides > 1 && (
        <>
          <button
            type="button"
            data-slide-grid-open
            title={t('grid.openHint')}
            onMouseDown={refusePointerFocus}
            onClick={() => setGridOpen(true)}
            className="flex shrink-0 items-center justify-center gap-1.5 px-3 text-bone-soft transition-colors duration-100 hover:bg-ink-700 hover:text-bone"
          >
            <LayoutGrid size={15} />
            <span className="text-small font-semibold">{t('grid.open')}</span>
          </button>
          <span className="w-px shrink-0 bg-ink-600" />
        </>
      )}
      <NavButton
        label={t('transport.next')}
        disabled={!hasDeck || atEnd}
        onClick={() => void playback.next()}
        wide
      >
        {/* What Siguiente will put up, inside the button that does it. It was a
            separate "SIGUIENTE …" line under the controls, read apart from the
            press. The hymn's name is dropped while the next slide is the same
            hymn: "Estrofa 2" is the part that changes. */}
        <span className="flex min-w-0 flex-col items-center leading-tight">
          <span className="flex items-center gap-1">
            <span className="text-base font-semibold [.mode-live_&]:text-lead">{t('transport.next')}</span>
            <ChevronRight size={18} className="shrink-0" />
          </span>
          {nextSub && (
            <span data-next-sub className="max-w-full truncate text-micro font-medium opacity-80 [.mode-live_&]:text-small">
              {nextSub}
            </span>
          )}
        </span>
      </NavButton>
      {gridOpen && <SlideGrid onClose={closeGrid} />}
    </div>
  );
}

/** One half of the joined previous/next control. */
function NavButton({
  label,
  disabled,
  onClick,
  wide,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick(): void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onMouseDown={refusePointerFocus}
      onClick={onClick}
      className={clsx(
        'flex shrink-0 items-center justify-center transition-colors duration-100 disabled:pointer-events-none disabled:opacity-30',
        wide
          ? 'min-w-0 flex-1 gap-1.5 bg-signal-soft px-3 text-signal hover:bg-signal hover:text-ink-900 [.mode-live_&]:bg-signal [.mode-live_&]:text-ink-900 [.mode-live_&]:hover:brightness-110'
          : 'w-11 text-bone-soft hover:bg-ink-700 hover:text-bone [.mode-live_&]:w-16',
      )}
    >
      {children}
    </button>
  );
}

/** A latch that holds the screen: named, and lit in its own state colour. */
function Hold({
  label,
  title,
  on,
  tone,
  icon,
  disabled,
  onClick,
}: {
  label: string;
  title: string;
  on: boolean;
  disabled?: boolean;
  tone: 'onair' | 'stage';
  icon: React.ReactNode;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={on}
      disabled={disabled}
      onMouseDown={refusePointerFocus}
      onClick={onClick}
      className={clsx(
        'flex h-9 items-center gap-1.5 rounded-control border px-2.5 text-small transition-colors duration-100 disabled:pointer-events-none disabled:opacity-35',
        on
          ? tone === 'onair'
            ? 'border-onair-edge bg-onair-soft font-semibold text-onair'
            : 'border-stage-edge bg-stage-soft font-semibold text-stage'
          : 'border-ink-600 text-bone-dim hover:border-ink-500 hover:text-bone',
      )}
    >
      {icon}
      {label}
    </button>
  );
}

/** A draggable progress bar. Dragging scrubs continuously, not only on release. */
function Scrubber({
  position,
  duration,
  onSeek,
}: {
  position: number;
  duration: number;
  onSeek(ms: number): void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const fraction = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;

  const seekFromEvent = (clientX: number) => {
    const node = trackRef.current;
    if (!node || duration <= 0) return;
    const rect = node.getBoundingClientRect();
    onSeek(Math.round(((clientX - rect.left) / rect.width) * duration));
  };

  useEffect(() => {
    if (!dragging) return;
    const move = (event: PointerEvent) => seekFromEvent(event.clientX);
    const up = () => setDragging(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging, duration]);

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={t('transport.slide')}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration / 1000)}
      aria-valuenow={Math.round(position / 1000)}
      onPointerDown={(event) => {
        setDragging(true);
        seekFromEvent(event.clientX);
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') onSeek(Math.max(0, position - 5000));
        if (event.key === 'ArrowRight') onSeek(Math.min(duration, position + 5000));
      }}
      className="group flex h-4 min-w-0 flex-1 cursor-pointer items-center"
    >
      <div className="relative h-[3px] w-full rounded-full bg-ink-600">
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-signal"
          style={{ width: `${fraction * 100}%` }}
        />
        <div
          className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-signal opacity-0 transition-opacity group-hover:opacity-100"
          style={{ left: `${fraction * 100}%` }}
        />
      </div>
    </div>
  );
}

/**
 * Where you are, on the monitor's caption line: "Programa 2 de 5 · 0:12".
 *
 * It had a row of its own between the monitor and Siguiente, one of six rows
 * stacked under the picture. Beside the caption it costs no height, and the
 * name of what is on screen keeps the room it needs: it is the caption that
 * truncates, never the count or the clock.
 */
export function LiveStatus({ projectorOpen, picking = false }: { projectorOpen: boolean; picking?: boolean }) {
  const { current, slideIndex, deck, cueIndex, live, startedAt } = usePlayback();
  const black = useOutput((s) => s.live.black);
  const screenSlide = useOutput((s) => s.live.slide.kind !== 'blank');
  const liveSlide = useOutput((s) => s.live.slide);
  const backdrop = useOutput((s) => s.live.backdrop !== null);
  const setBackdrop = useOutput((s) => s.setBackdrop);

  const slides = current?.slides.length ?? 0;
  const hasDeck = !!current;
  const playable = deck.filter((cue) => !cue.skipped);
  const offDeck = screenSlide && !!current && liveSlide !== current.slides[slideIndex];
  const sections = current?.sections && current.sections.length > 1 ? current.sections : null;
  const pages = !sections && current && slides >= 1 && slides <= MAX_PAGE_CHIPS ? slides : 0;

  // After Terminar the picture behind the words stays up. "Nada en pantalla"
  // over a projector showing a cross was the one caption that lied. With the
  // projector closed nobody sees it yet, so it says when they will.
  // While a pick is previewed, the caption names the pick; the backdrop note
  // would only crowd it off the line.
  const backdropOnly = !hasDeck && !screenSlide && backdrop && !black && !picking;
  const status = !hasDeck && !screenSlide
    ? backdropOnly
      ? projectorOpen
        ? t('transport.backdropOnly')
        : t('transport.backdropClosed')
      : ''
    : [
        offDeck && current ? `${t('transport.waiting')}: ${cueTitle(current.cue)}` : '',
        // A hymn says its stanza in the caption and the chips count them.
        current && slides > 1 && !offDeck && !pages && current.slides[slideIndex]?.kind !== 'hymn'
          ? t('transport.slideOf').replace('{n}', String(slideIndex + 1)).replace('{total}', String(slides))
          : '',
        live && playable.length > 1
          ? t('transport.itemOf')
              .replace('{n}', String(positionInDeck(deck, cueIndex)))
              .replace('{total}', String(playable.length))
          : '',
      ]
        .filter(Boolean)
        .join(' · ');

  const clock = live && !!startedAt;
  if (!status && !clock && !backdropOnly) return null;
  return (
    <div
      data-live-status
      className={clsx(
        'flex min-w-0 shrink-0 items-center gap-2 text-small text-bone-dim',
        // With only the backdrop up the caption has nothing else to say.
        backdropOnly ? 'max-w-full' : 'max-w-[62%]',
      )}
    >
      {status && <span className="min-w-0 truncate tabular-nums">{status}</span>}
      {clock && <Elapsed since={startedAt} />}
      {backdropOnly && (
        <button
          type="button"
          data-clear-backdrop
          onMouseDown={refusePointerFocus}
          onClick={() => setBackdrop(null, null)}
          className="shrink-0 text-bone-dim underline-offset-2 hover:text-bone hover:underline"
        >
          {t('assets.clearBackdrop')}
        </button>
      )}
    </div>
  );
}

/** Time since the service started — the number a worship leader asks for. */
function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    // A clock is not on air, so it stays grey; red is for what the room sees.
    <span data-elapsed className="flex shrink-0 items-center gap-1" title={t('transport.elapsed')}>
      <Timer size={12} className="text-bone-faint" />
      <span className="num text-bone-soft">{timecode((now - since) / 1000)}</span>
    </span>
  );
}

/** Which part of a hymn is showing. Other cue kinds say nothing extra. */
export function slideDescription(current: ResolvedCue, slideIndex: number): string {
  const slide = current.slides[slideIndex];
  if (!slide || slide.kind !== 'hymn') return '';
  if (slide.data.variant === 'title') return t('hymnal.titleSlide');
  if (slide.data.variant === 'chorus') return t('hymnal.chorus');
  // Counted in stanzas, the way the hymnal and the chips beside this line
  // count them. "3 de 5" counted slides, title included, so it never agreed.
  const stanzas = new Set(
    current.slides.flatMap((s) => (s.kind === 'hymn' && s.data.variant !== 'title' && s.data.variant !== 'chorus' ? [s.data.marker] : [])),
  ).size;
  return stanzas > 1
    ? `${t('hymnal.stanza')} ${slide.data.marker} ${t('common.of')} ${stanzas}`
    : `${t('hymnal.stanza')} ${slide.data.marker}`;
}

/** More slides than this and the row of numbered chips would not fit beside the controls. */
const MAX_PAGE_CHIPS = 12;

function firstPlayable(deck: Cue[]): number {
  return deck.findIndex((cue) => !cue.skipped);
}

function lastPlayable(deck: Cue[]): number {
  for (let i = deck.length - 1; i >= 0; i--) if (!deck[i].skipped) return i;
  return -1;
}

function positionInDeck(deck: Cue[], cueIndex: number): number {
  let count = 0;
  for (let i = 0; i <= cueIndex && i < deck.length; i++) if (!deck[i].skipped) count++;
  return count;
}
