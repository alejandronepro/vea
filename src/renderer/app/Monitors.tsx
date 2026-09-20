import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { clsx } from 'clsx';
import {
  CornerUpRight,
  Image as ImageIcon,
  MonitorOff,
  MonitorPlay,
  Pause,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { OutputState, SlidePayload } from '../../shared/types';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../output/OutputCanvas';
import { isOnAir, useOutput } from '../state/outputStore';
import { usePlayback } from '../state/playbackStore';
import { clearScreen, takeToAir } from '../state/actions';
import { useSettings } from '../state/settingsStore';
import { Chip, IconButton, Kbd } from '../ui';
import { timecode } from '../lib/util';
import { t } from '../lib/i18n';

/**
 * Preview and Program, side by side.
 *
 * Left to right is the path content takes: staged on the left, live on the
 * right, and the Take control sits between them pointing the way. Frame colour
 * is the whole status display — amber means staged, red means on air — so the
 * operator can read the state from across a desk without finding a badge.
 */
export function Monitors() {
  const staged = useOutput((s) => s.staged);
  const live = useOutput((s) => s.live);
  const liveLabel = useOutput((s) => s.liveLabel);
  const takeSignal = useOutput((s) => s.takeSignal);
  const discard = useOutput((s) => s.discard);
  const setBackdrop = useOutput((s) => s.setBackdrop);

  const upNext = usePlayback((s) => s.upNext);
  const outputWindow = useSettings((s) => s.outputWindow);
  const openOutput = useSettings((s) => s.openOutput);
  const closeOutput = useSettings((s) => s.closeOutput);

  const previewSlide = staged?.slide ?? upNext?.slide ?? null;
  const previewLabel = staged?.label ?? upNext?.label ?? '';
  const onAir = isOnAir(live);

  // Preview only earns its half of the bar when it has something to show. With
  // nothing staged and nothing up next it was a black rectangle taking room
  // from the one picture that matters, so Program takes the width back.
  const showPreview = previewSlide !== null;

  /*
   * Staging takes the whole bar.
   *
   * Two half-width monitors are two small monitors, and the moment an operator
   * is staging something is the moment they are looking at it closely — so
   * Program stands down and Preview gets the full width. What is on the screen
   * is still stated here, by the lamp in Preview's own header, because a hymn
   * advances itself with the music and the operator must still be able to tell
   * that something is live. Discarding or taking brings Program straight back.
   */
  const soloPreview = !!staged;
  const split = soloPreview || !showPreview ? 'grid-cols-1' : 'grid-cols-[2fr_3fr]';

  return (
    <div className={clsx('rule-b grid shrink-0', split)}>
      {showPreview && (
      <Monitor
        kind="preview"
        heading={t('monitor.preview')}
        slide={previewSlide}
        base={live}
        label={previewLabel}
        armed={!!staged}
        className={clsx(!soloPreview && 'rule-r')}
        badge={
          <>
            {staged ? (
              <Chip tone="stage">{t('common.staged')}</Chip>
            ) : upNext ? (
              <Chip>{t('transport.next')}</Chip>
            ) : null}
            {/* Program is not on the bar while this one has it, so the one
                thing it was carrying that cannot wait is carried here. */}
            {soloPreview && onAir && (
              <span className="ml-auto inline-flex items-center gap-1.5 text-micro font-bold tracking-[0.08em] text-onair">
                <span className="lamp h-1.5 w-1.5 rounded-full bg-onair" />
                {t('monitor.onair')}
              </span>
            )}
          </>
        }
        actions={
          staged && (
            <IconButton label={t('monitor.discard')} size="sm" tone="danger" onClick={discard}>
              <Trash2 size={13} />
            </IconButton>
          )
        }
        footer={
          staged && (
            <button
              type="button"
              onClick={() => void takeToAir()}
              className="flex h-[26px] w-full items-center justify-center gap-1.5 rounded-control bg-stage text-small font-semibold text-ink-900 transition-[filter] hover:brightness-110"
            >
              <CornerUpRight size={13} />
              {t('monitor.take')}
              <Kbd>espacio</Kbd>
            </button>
          )
        }
        empty={t('monitor.nothingStaged')}
      />
      )}

      {!soloPreview && (
      <Monitor
        kind="program"
        heading={t('monitor.program')}
        slide={live.slide}
        base={live}
        label={liveLabel}
        armed={onAir}
        flashKey={takeSignal}
        badge={
          onAir ? (
            <span className="inline-flex items-center gap-1.5 text-micro font-bold tracking-[0.08em] text-onair">
              <span className="lamp h-1.5 w-1.5 rounded-full bg-onair" />
              {t('monitor.onair')}
            </span>
          ) : null
        }
        actions={
          <>
            {live.backdrop && (
              <IconButton
                label={t('assets.clearBackdrop')}
                size="sm"
                active
                onClick={() => setBackdrop(null, null)}
              >
                <ImageIcon size={13} />
              </IconButton>
            )}
            <IconButton
              label={outputWindow.open ? t('monitor.closeOutput') : t('monitor.openOutput')}
              size="sm"
              active={outputWindow.open}
              onClick={() => void (outputWindow.open ? closeOutput() : openOutput())}
            >
              {outputWindow.open ? <MonitorPlay size={13} /> : <MonitorOff size={13} />}
            </IconButton>
            <IconButton
              label={t('monitor.clear')}
              size="sm"
              tone="danger"
              disabled={!onAir}
              onClick={clearScreen}
            >
              <Trash2 size={13} />
            </IconButton>
          </>
        }
        empty={outputWindow.open ? t('monitor.empty') : t('monitor.noOutput')}
      />
      )}
    </div>
  );
}

interface MonitorProps {
  kind: 'preview' | 'program';
  heading: string;
  slide: SlidePayload | null;
  /** Theme, backdrop and clock come from live state, so preview matches exactly. */
  base: OutputState;
  label: string;
  armed: boolean;
  badge?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  empty: string;
  className?: string;
  flashKey?: number;
}

function Monitor({
  kind,
  heading,
  slide,
  base,
  label,
  armed,
  badge,
  actions,
  footer,
  empty,
  className,
  flashKey,
}: MonitorProps) {
  const { ref, scale } = useCanvasScale();
  const flash = useTakeFlash(flashKey);

  // Preview drives its own media: a staged clip is there to be watched through
  // and cued up, which means a scrubber and a pause the screen never sees.
  const [element, setElement] = useState<HTMLMediaElement | null>(null);
  const previewingMedia = kind === 'preview' && slide?.kind === 'media';

  // Preview borrows the live theme and backdrop but never its black-out: the
  // operator needs to see what is staged even while the screen is blacked.
  const state: OutputState | null = slide
    ? { ...base, slide, black: kind === 'preview' ? false : base.black }
    : null;

  const edge =
    kind === 'program'
      ? armed
        ? 'shadow-[inset_0_0_0_2px_var(--onair-edge)]'
        : 'shadow-[inset_0_0_0_1px_var(--ink-600)]'
      : armed
        ? 'shadow-[inset_0_0_0_2px_var(--stage-edge)]'
        : 'shadow-[inset_0_0_0_1px_var(--ink-600)]';

  return (
    <div className={clsx('flex min-w-0 flex-col', className)}>
      <header className="flex h-8 shrink-0 items-center gap-2 px-2.5">
        <h2 className="label">{heading}</h2>
        {badge}
        {actions && <div className="ml-auto flex items-center gap-0.5">{actions}</div>}
      </header>

      <div className="px-2.5 pb-2.5">
        <div
          ref={ref}
          className={clsx(
            'relative mx-auto w-full overflow-hidden rounded-none bg-black',
            edge,
            flash && 'take-flash',
          )}
          // A monitor is a picture of a screen, so it keeps 16:9 — but it is
          // capped by height as well, or a full-width Program on a wide window
          // would push the library off the bottom.
          style={{ aspectRatio: '16 / 9', maxHeight: '34vh', maxWidth: 'calc(34vh * 16 / 9)' }}
        >
          {state ? (
            <div
              style={{
                width: CANVAS_WIDTH,
                height: CANVAS_HEIGHT,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                pointerEvents: 'none',
              }}
            >
              <OutputCanvas
                state={state}
                media={previewingMedia ? { onElement: setElement } : undefined}
              />
            </div>
          ) : (
            <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-small text-white/20">
              {empty}
            </p>
          )}
        </div>

        <div className="mt-1.5 flex h-[18px] items-center gap-1.5">
          <p className="min-w-0 flex-1 truncate text-small text-bone-soft">{label}</p>
        </div>

        {previewingMedia && <MediaBar element={element} />}

        {footer}
      </div>
    </div>
  );
}

/**
 * Transport for whatever is staged in Preview.
 *
 * A clip is nearly always previewed before it is sent — to find where it
 * starts, or to check it is the right one — and none of that should be audible
 * in the room. The sound is routed through a silenced gain node instead of
 * being muted at the element, so the meter beside the scrubber shows the real
 * signal: an operator can see a clip has audio, and that it is not silence,
 * without the congregation hearing a note of it.
 */
function MediaBar({ element }: { element: HTMLMediaElement | null }) {
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const level = useAudioLevel(element);

  useEffect(() => {
    if (!element) {
      setPlaying(false);
      setPosition(0);
      setDuration(0);
      return;
    }

    const sync = () => {
      setPlaying(!element.paused);
      setPosition(element.currentTime);
      setDuration(Number.isFinite(element.duration) ? element.duration : 0);
    };
    sync();

    element.addEventListener('timeupdate', sync);
    element.addEventListener('durationchange', sync);
    element.addEventListener('play', sync);
    element.addEventListener('pause', sync);
    element.addEventListener('ended', sync);
    return () => {
      element.removeEventListener('timeupdate', sync);
      element.removeEventListener('durationchange', sync);
      element.removeEventListener('play', sync);
      element.removeEventListener('pause', sync);
      element.removeEventListener('ended', sync);
    };
  }, [element]);

  const fraction = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;

  return (
    <div className="mt-1 flex items-center gap-1.5">
      <IconButton
        label={playing ? t('transport.pause') : t('transport.play')}
        size="sm"
        disabled={!element}
        onClick={() => {
          if (!element) return;
          if (element.paused) void element.play().catch(() => undefined);
          else element.pause();
        }}
      >
        {playing ? <Pause size={12} /> : <Play size={12} />}
      </IconButton>
      <IconButton
        label={t('transport.restart')}
        size="sm"
        disabled={!element}
        onClick={() => {
          if (element) element.currentTime = 0;
        }}
      >
        <RotateCcw size={11} />
      </IconButton>

      <Meter level={level} playing={playing} />

      <input
        type="range"
        min={0}
        max={1000}
        value={Math.round(fraction * 1000)}
        disabled={!element || duration === 0}
        aria-label={t('transport.slide')}
        onChange={(event) => {
          if (!element || duration === 0) return;
          element.currentTime = (Number(event.target.value) / 1000) * duration;
        }}
        className="h-1 min-w-0 flex-1 accent-[var(--signal)]"
      />

      <span className="num shrink-0 text-micro text-bone-faint">
        {timecode(position)}
        {duration > 0 && ` / ${timecode(duration)}`}
      </span>
    </div>
  );
}

/** Two bars that move with the signal. Grey when there is nothing to hear. */
function Meter({ level, playing }: { level: number; playing: boolean }) {
  const silent = !playing || level < 0.01;

  return (
    <span
      className="flex h-3 shrink-0 items-end gap-[2px]"
      title={t('monitor.previewMuted')}
      aria-label={t('monitor.previewMuted')}
    >
      {[0.72, 1, 0.86].map((weight, index) => (
        <span
          key={index}
          className="w-[3px] rounded-[1px] transition-[height,background-color] duration-75"
          style={{
            height: `${Math.max(12, Math.min(100, Math.sqrt(level) * weight * 100))}%`,
            background: silent ? 'var(--ink-500)' : 'var(--signal)',
          }}
        />
      ))}
    </span>
  );
}

/**
 * Peak level of an element's audio, with the audible output silenced.
 *
 * Routing through Web Audio is what lets the level be read at all: muting the
 * element itself would hand the graph silence and draw a flat meter.
 */
function useAudioLevel(element: HTMLMediaElement | null): number {
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (!element) {
      setLevel(0);
      return;
    }

    let context: AudioContext | null = null;
    let frame = 0;
    // If the graph cannot be built the element stays muted, so a preview can
    // never be heard in the room even when its level cannot be drawn.
    element.muted = true;

    try {
      context = new AudioContext();
      const source = context.createMediaElementSource(element);
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      const silence = context.createGain();
      silence.gain.value = 0;

      source.connect(analyser);
      analyser.connect(silence);
      silence.connect(context.destination);
      element.muted = false;
      void context.resume();

      const samples = new Uint8Array(analyser.fftSize);
      const read = () => {
        analyser.getByteTimeDomainData(samples);
        let peak = 0;
        for (let i = 0; i < samples.length; i++) {
          const amplitude = Math.abs(samples[i] - 128) / 128;
          if (amplitude > peak) peak = amplitude;
        }
        // Decay, so the bars fall rather than flicker between frames.
        setLevel((previous) => (peak > previous ? peak : previous * 0.82));
        frame = requestAnimationFrame(read);
      };
      read();
    } catch {
      setLevel(0);
    }

    // Start it here rather than leaving it to the element's own autoplay: the
    // element is unmuted a moment after it mounts, and an unmuted element that
    // has not started yet is refused permission to.
    void element.play().catch(() => {
      element.muted = true;
      void element.play().catch(() => undefined);
    });

    return () => {
      cancelAnimationFrame(frame);
      element.muted = true;
      void context?.close();
    };
  }, [element]);

  return level;
}

/** Scale the 1280x720 canvas to the monitor's measured width. */
function useCanvasScale() {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.2);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      setScale(entry.contentRect.width / CANVAS_WIDTH);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return { ref, scale };
}

/** One 420ms frame flash when content is taken to air. */
function useTakeFlash(signal?: number): boolean {
  const [flash, setFlash] = useState(false);
  const first = useRef(true);

  useEffect(() => {
    if (signal === undefined) return;
    if (first.current) {
      first.current = false;
      return;
    }
    setFlash(true);
    const id = setTimeout(() => setFlash(false), 440);
    return () => clearTimeout(id);
  }, [signal]);

  return flash;
}
