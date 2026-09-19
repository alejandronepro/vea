import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  ChevronLeft,
  ChevronRight,
  CircleSlash,
  Pause,
  Play,
  Snowflake,
  Square,
} from 'lucide-react';
import type { Cue } from '../../shared/types';
import { useOutput } from '../state/outputStore';
import { usePlayback } from '../state/playbackStore';
import { cueTitle, type ResolvedCue } from '../domain/deck';
import { timecode } from '../lib/util';
import { t } from '../lib/i18n';
import { Chip, IconButton } from '../ui';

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

  const slides = current?.slides.length ?? 0;
  const hasDeck = !!current;
  const playable = deck.filter((cue) => !cue.skipped);

  const atStart = cueIndex <= firstPlayable(deck) && slideIndex === 0;
  const atEnd = cueIndex >= lastPlayable(deck) && slideIndex >= slides - 1;

  return (
    <footer className="rule-t flex h-transport shrink-0 items-center gap-2.5 bg-ink-850 px-3">
      {/* Navigation. The two controls used more than everything else combined,
          so they are the largest targets on the bar and always in the same place. */}
      <div className="flex shrink-0 items-center gap-1">
        <IconButton
          label={t('transport.previous')}
          tone="outline"
          disabled={!hasDeck || atStart}
          onClick={() => void playback.previous()}
          className="h-9 w-10"
        >
          <ChevronLeft size={17} />
        </IconButton>
        <IconButton
          label={t('transport.next')}
          tone="outline"
          disabled={!hasDeck || atEnd}
          onClick={() => void playback.next()}
          className="h-9 w-10"
        >
          <ChevronRight size={17} />
        </IconButton>
      </div>

      {/* Identity */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {hasDeck && current ? (
          <>
            {current.hymn && (
              <span className="num shrink-0 text-head font-medium leading-none text-signal">
                {current.hymn.number}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-mid font-medium leading-tight text-bone">
                {cueTitle(current.cue)}
              </p>
              <p className="num mt-0.5 truncate text-small leading-tight text-bone-dim">
                {[
                  slideDescription(current, slideIndex),
                  slides > 1 ? `${slideIndex + 1}/${slides}` : '',
                  live && playable.length > 1
                    ? `${positionInDeck(deck, cueIndex)}/${playable.length}`
                    : '',
                ]
                  .filter(Boolean)
                  .join('  ·  ')}
              </p>
            </div>
          </>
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
          <span className="num w-[74px] shrink-0 text-small text-bone-dim">
            {timecode(audio.position / 1000)}
            <span className="text-bone-faint"> / {timecode(audio.duration / 1000)}</span>
          </span>
        </div>
      )}

      {live && startedAt && <Elapsed since={startedAt} />}

      {/* Kill switches, held apart from navigation so they are never hit by
          accident while stepping through slides. */}
      <div className="ml-auto flex shrink-0 items-center gap-1 border-l border-ink-600 pl-2.5">
        <IconButton
          label={t('transport.black')}
          active={black}
          onClick={() => setBlack(!black)}
          className={clsx(black && 'bg-onair-soft text-onair')}
        >
          <CircleSlash size={15} />
        </IconButton>
        <IconButton
          label={t('transport.freeze')}
          active={freeze}
          onClick={() => setFreeze(!freeze)}
        >
          <Snowflake size={15} />
        </IconButton>
        <IconButton
          label={t('transport.stop')}
          tone="danger"
          disabled={!hasDeck}
          onClick={playback.stop}
        >
          <Square size={14} />
        </IconButton>
      </div>
    </footer>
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
    <div className="hidden shrink-0 items-center gap-1.5 lg:flex">
      <Chip tone="live">{t('transport.elapsed')}</Chip>
      <span className="num text-mid text-bone-soft">{timecode((now - since) / 1000)}</span>
    </div>
  );
}

/** Which part of a hymn is showing. Other cue kinds say nothing extra. */
function slideDescription(current: ResolvedCue, slideIndex: number): string {
  const slide = current.slides[slideIndex];
  if (!slide || slide.kind !== 'hymn') return '';
  if (slide.data.variant === 'title') return t('hymnal.titleSlide');
  if (slide.data.variant === 'chorus') return t('hymnal.chorus');
  return `${t('hymnal.stanza')} ${slide.data.marker}`;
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
