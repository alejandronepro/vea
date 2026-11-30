import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleSlash,
  Image as ImageIcon,
  Pause,
  Play,
  Rss,
  Snowflake,
  Sparkles,
  Square,
} from 'lucide-react';
import type { Cue } from '../../shared/types';
import { useOutput } from '../state/outputStore';
import { useSettings } from '../state/settingsStore';
import { tickerLines } from '../output/OutputCanvas';
import { usePlayback } from '../state/playbackStore';
import { slideMediaOf, useSlideMedia } from '../state/slideMedia';
import { cueTitle, type ResolvedCue } from '../domain/deck';
import { timecode } from '../lib/util';
import { t } from '../lib/i18n';
import { IconButton, refusePointerFocus } from '../ui';
import { BackgroundPopover } from '../features/screen/BackgroundPopover';

/**
 * The live control bar.
 *
 * It is always present, even with nothing on screen, because a control an
 * operator has to wait for is a control they cannot find under pressure. What
 * changes is what it offers: navigation appears with a deck, the track scrubber
 * appears with a hymn that has a recording.
 */
export function Transport() {
  const { current, slideIndex, deck, cueIndex, live, startedAt, audio } = usePlayback();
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
  const liveLabel = useOutput((s) => s.liveLabel);
  const liveSlide = useOutput((s) => s.live.slide);
  const [fondoOpen, setFondoOpen] = useState(false);
  const slideMedia = slideMediaOf(liveSlide);
  const mediaStatus = useSlideMedia();

  const slides = current?.slides.length ?? 0;
  const hasDeck = !!current;
  const playable = deck.filter((cue) => !cue.skipped);

  const atStart = cueIndex <= firstPlayable(deck) && slideIndex === 0;
  const atEnd = cueIndex >= lastPlayable(deck) && slideIndex >= slides - 1;

  const onAir = (hasDeck || screenSlide) && !black;
  // A countdown started from its panel mid-service covers the deck without
  // moving it. The bar names what the room sees, not the hymn waiting under it.
  const offDeck = screenSlide && !!current && liveSlide !== current.slides[slideIndex];

  return (
    <footer className="rule-t flex h-transport shrink-0 items-center gap-3 bg-ink-850 px-3">
      {/*
       * Navigation, as one joined control rather than two buttons with a gap.
       * These two are pressed more than everything else on the bar combined, so
       * they are the largest target on it and the pair reads as a single object
       * the thumb can find without looking.
       */}
      {/*
       * These are plain buttons rather than the shared IconButton: that one
       * carries its own `h-row` and the override here was `h-full`, two height
       * utilities whose winner is decided by the order Tailwind happens to emit
       * them in — so the chevrons were sitting in a 32px box inside a 40px
       * frame, pinned to its top edge and reading as badly-set type.
       */}
      <div className="flex h-10 shrink-0 items-stretch overflow-hidden rounded-control border border-ink-600">
        <NavButton
          label={t('transport.previous')}
          disabled={!hasDeck || atStart}
          onClick={() => void playback.previous()}
        >
          <ChevronLeft size={18} />
        </NavButton>
        <span className="w-px shrink-0 bg-ink-600" />
        {/* Named, and the widest thing on the bar: it is the one button a
            volunteer presses all service long, and an unlabelled arrow had to
            be learned. */}
        <NavButton
          label={t('transport.next')}
          disabled={!hasDeck || atEnd}
          onClick={() => void playback.next()}
          wide
        >
          <span className="text-base font-semibold">{t('transport.next')}</span>
          <ChevronRight size={18} />
        </NavButton>
      </div>

      {/*
       * What is on the screen, stated once.
       *
       * The stripe down its left edge is the bar's own status lamp — red while
       * something is live, grey while the screen is black or empty — so the
       * operator reads the state of the room from the same place they read its
       * name, rather than from a badge somewhere else on the bar.
       */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span
          className={clsx(
            'h-9 w-[3px] shrink-0 rounded-full transition-colors',
            onAir ? 'bg-onair' : 'bg-ink-600',
          )}
        />
        {hasDeck && current ? (
          <>
            {/* The hymn number is not repeated here: a hymn cue is labelled
                "246 · Cuán grande es Él", so printing the number beside that
                title said the same thing twice in the same breath. */}
            <div className="min-w-0">
              <p className="truncate text-mid font-medium leading-tight text-bone">
                {offDeck && liveLabel ? liveLabel : cueTitle(current.cue)}
              </p>
              <p className="num mt-0.5 truncate text-small leading-tight text-bone-dim">
                {[
                  offDeck ? `${t('transport.waiting')}: ${cueTitle(current.cue)}` : '',
                  offDeck ? '' : slideDescription(current, slideIndex),
                  // A hymn already says which stanza; a slide count beside it
                  // was a second numbering for the same moment.
                  slides > 1 && !offDeck && current.slides[slideIndex]?.kind !== 'hymn'
                    ? t('transport.slideOf')
                        .replace('{n}', String(slideIndex + 1))
                        .replace('{total}', String(slides))
                    : '',
                  live && playable.length > 1
                    ? t('transport.itemOf')
                        .replace('{n}', String(positionInDeck(deck, cueIndex)))
                        .replace('{total}', String(playable.length))
                    : '',
                ]
                  .filter(Boolean)
                  .join('  ·  ')}
              </p>
            </div>
          </>
        ) : screenSlide && liveLabel ? (
          <p className="truncate text-mid font-medium leading-tight text-bone">{liveLabel}</p>
        ) : (
          <p className="text-base text-bone-faint">{t('transport.idle')}</p>
        )}
      </div>

      {/* Section jumps — only for a hymn with more than one section. */}
      {current?.sections && current.sections.length > 1 && (
        <div className="hidden shrink-0 items-center gap-0.5 xl:flex">
          {current.sections.map((section, index) => {
            const next = current.sections![index + 1];
            const active = slideIndex >= section.slideIndex && (!next || slideIndex < next.slideIndex);
            return (
              <button
                key={`${section.variant}-${section.slideIndex}`}
                type="button"
                title={
                  section.variant === 'chorus'
                    ? t('hymnal.chorus')
                    : `${t('hymnal.stanza')} ${section.label}`
                }
                onClick={() => void playback.goToSlide(section.slideIndex)}
                className={clsx(
                  'h-6 min-w-[24px] rounded-control border px-1.5 text-small transition-colors',
                  active
                    ? 'border-signal bg-signal-soft font-semibold text-signal'
                    : section.variant === 'chorus'
                      ? 'border-ink-600 text-bone-dim hover:border-signal-edge hover:text-signal'
                      : 'border-ink-600 text-bone-dim hover:text-bone',
                )}
              >
                {section.variant === 'chorus' ? 'C' : section.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Backing track */}
      {audio.hasTrack && (
        <div className="flex shrink-0 items-center gap-2">
          <IconButton
            label={audio.playing ? t('transport.pause') : t('transport.play')}
            onClick={playback.toggleTrack}
            className="h-7 w-7 rounded-full bg-signal-soft text-signal hover:bg-signal hover:text-ink-900"
          >
            {audio.playing ? <Pause size={12} /> : <Play size={12} />}
          </IconButton>
          <Scrubber
            position={audio.position}
            duration={audio.duration}
            onSeek={playback.seekTrackMs}
          />
          {/* One line. In a 74px box "3:41 / 4:58" wrapped onto two, which put
              a two-storey block in a bar where everything else is one. */}
          <span className="num shrink-0 whitespace-nowrap text-small text-bone-dim">
            {timecode(audio.position / 1000)}
            <span className="text-bone-faint"> / {timecode(audio.duration / 1000)}</span>
          </span>
        </div>
      )}

      {/* A hymn that should have played but has no recording: said once, in
          the bar, instead of a toast over the program. */}
      {audio.missing && current?.hymn && audio.hymnNumber === current.hymn.number && (
        <span className="shrink-0 whitespace-nowrap text-small text-bone-dim" title={t('hymnal.noRecording')}>
          {t('hymnal.noRecordingShort')}
        </span>
      )}

      {/* The video on a PowerPoint slide. */}
      {slideMedia.length > 0 && !audio.hasTrack && (
        <div className="flex shrink-0 items-center gap-2" title={t('slides.video')}>
          <IconButton
            label={mediaStatus.playing ? t('transport.pause') : t('transport.play')}
            onClick={playback.toggleSlideMedia}
            className="h-7 w-7 rounded-full bg-signal-soft text-signal hover:bg-signal hover:text-ink-900"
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

      {live && startedAt && <Elapsed since={startedAt} />}

      {/*
       * Three groups, kept away from the navigation so they are never caught
       * while stepping through slides:
       *
       * - Layers: what sits around the words (background, effect, ticker).
       *   Fondo opens the one panel where both background and effect are
       *   chosen (and shows a lamp while an effect runs); Cinta switches the
       *   ticker on and off.
       * - Holds: Black and Freeze, which change what the room sees without
       *   changing anything the operator can see. Named as well as drawn,
       *   because an unlabelled snowflake left on reads as "the app stopped
       *   working". Lit in their state colour while on.
       * - Stop, on its own at the end.
       */}
      <div className="ml-auto flex shrink-0 items-center gap-1.5 border-l border-ink-600 pl-3">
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
          {/* The effect is chosen and switched off in the Fondo panel, so the
              button carries its lamp instead of a second switch beside it. */}
          {effect.show && (
            <span className="flex items-center gap-1 text-onair" title={t('transport.effectOn')}>
              <Sparkles size={12} />
            </span>
          )}
          <ChevronUp size={12} className={clsx('transition-transform', !fondoOpen && 'rotate-180')} />
        </button>
        {/* Greyed out every week for a church that never wrote a ticker,
            so it waits until there is one to show. */}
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
      </div>

      <div className="flex shrink-0 items-center gap-1.5 border-l border-ink-600 pl-3">
        <Hold
          label={t('transport.black')}
          title={t('transport.blackHint')}
          on={black}
          tone="onair"
          onClick={() => setBlack(!black)}
          icon={<CircleSlash size={14} />}
        />
        {/* Freezing is a video-desk idea few volunteers need, and a third
            "make it stop" button beside Negro and Terminar asked them to
            guess. It lives on the F key now; the button shows only while a
            freeze is on, so it can always be undone from here. */}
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
      </div>

      <div className="flex shrink-0 items-center border-l border-ink-600 pl-3">
        {/*
         * Stop says Stop.
         *
         * It was a bare square in the same grey as its neighbours — the one
         * control on the bar that ends what the room is watching, drawn as the
         * quietest thing on it. Now it is named like the two holds beside it
         * and wears the on-air red outright, so the control that takes the
         * screen away is the one the eye lands on first.
         */}
        <button
          type="button"
          disabled={!hasDeck && !screenSlide}
          title={t('transport.stopHint')}
          onMouseDown={refusePointerFocus}
          onClick={playback.stop}
          className="flex h-9 items-center gap-1.5 rounded-control border border-onair-edge bg-onair-soft px-2.5 text-small font-semibold text-onair transition-colors duration-100 hover:bg-onair hover:text-white disabled:pointer-events-none disabled:border-ink-600 disabled:bg-transparent disabled:text-bone-faint"
        >
          <Square size={13} fill="currentColor" />
          {t('transport.stop')}
        </button>
      </div>

      {fondoOpen && <BackgroundPopover onClose={() => setFondoOpen(false)} />}
    </footer>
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
          ? 'gap-1.5 bg-signal-soft pl-4 pr-3 text-signal hover:bg-signal hover:text-ink-900'
          : 'w-11 text-bone-soft hover:bg-ink-700 hover:text-bone',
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
      className="group hidden h-4 w-36 cursor-pointer items-center lg:flex xl:w-52"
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

/** Time since the service started — the number a worship leader asks for. */
function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    // A clock is not on air, so it stays grey; red is for what the room sees.
    <div className="hidden shrink-0 items-center gap-1.5 lg:flex" title={t('transport.elapsed')}>
      <span className="text-small text-bone-dim">{t('transport.elapsed')}</span>
      <span className="num text-mid text-bone-soft">{timecode((now - since) / 1000)}</span>
    </div>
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
