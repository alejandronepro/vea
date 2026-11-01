import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { clsx } from 'clsx';
import {
  CornerUpRight,
  ExternalLink,
  Presentation,
  Image as ImageIcon,
  Radio,
  Pause,
  Play,
  RotateCcw,
  Snowflake,
  Trash2,
} from 'lucide-react';
import type { OutputState, SlidePayload } from '../../shared/types';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../output/OutputCanvas';
import { StillMedia } from '../output/slides/deckMedia';
import { isOnAir, useOutput } from '../state/outputStore';
import { usePlayback } from '../state/playbackStore';
import { clearScreen, takeToAir } from '../state/actions';
import { useSettings } from '../state/settingsStore';
import { useUi } from '../state/uiStore';
import { Button, IconButton, Kbd, refusePointerFocus } from '../ui';
import { useObs, useObsShot } from '../state/obs';
import { AudioRow, SceneButtons, StreamButton, StreamState, isLive } from '../features/stream/ObsControl';
import type { ObsStatus } from '../../shared/ipc';
import { timecode } from '../lib/util';
import { t } from '../lib/i18n';

type View = 'preview' | 'program';

/**
 * Preview and Program, as two tabs over one picture.
 *
 * They used to sit side by side, which meant two half-width monitors — and the
 * rail is 440px, so neither was big enough to read a stanza in. Since only one
 * of them is ever being *looked at* (you are either checking what is staged or
 * watching what is live), they share the full width and take turns. Nothing is
 * hidden by that: the tab that is not showing carries its own lamp, so "there
 * is something staged" and "we are on air" are both readable at a glance from
 * the header alone.
 *
 * The tab follows the work rather than waiting to be clicked: staging something
 * brings Preview forward, taking or discarding it hands the picture back to
 * Program.
 */
export function Monitors() {
  const staged = useOutput((s) => s.staged);
  const live = useOutput((s) => s.live);
  const liveLabel = useOutput((s) => s.liveLabel);
  const takeSignal = useOutput((s) => s.takeSignal);
  const discard = useOutput((s) => s.discard);
  const setBackdrop = useOutput((s) => s.setBackdrop);
  const setFreeze = useOutput((s) => s.setFreeze);

  const upNext = usePlayback((s) => s.upNext);
  const outputWindow = useSettings((s) => s.outputWindow);
  const openOutput = useSettings((s) => s.openOutput);
  const closeOutput = useSettings((s) => s.closeOutput);

  const [view, setView] = useState<View>('program');
  const setPresenterOpen = useUi((s) => s.setPresenterOpen);
  const slidesUp = usePlayback((s) => s.current?.cue.kind === 'slides');

  const previewSlide = staged?.slide ?? upNext?.slide ?? null;
  const onAir = isOnAir(live);
  const frozen = live.freeze;

  // Staging pulls the picture over to Preview; clearing the stage — by taking
  // it or by dropping it — hands the picture straight back.
  useEffect(() => {
    setView(staged ? 'preview' : 'program');
  }, [staged]);

  const showingPreview = view === 'preview';
  const slide = showingPreview ? previewSlide : live.slide;
  const label = showingPreview ? (staged?.label ?? upNext?.label ?? '') : liveLabel;

  return (
    <div className="rule-b flex shrink-0 flex-col">
      <header className="flex h-9 shrink-0 items-center gap-1 px-2 pt-1">
        <Tab
          active={showingPreview}
          onSelect={() => setView('preview')}
          label={t('monitor.preview')}
          lamp={staged ? 'stage' : null}
        />
        <Tab
          active={!showingPreview}
          onSelect={() => setView('program')}
          label={t('monitor.program')}
          lamp={onAir ? 'onair' : null}
          // Only while Program is the tab you are *not* looking at: when it is
          // showing, the badge on the picture itself already says so, and two
          // labels for one state read as two states.
          note={frozen && showingPreview ? t('monitor.frozen') : null}
        />

        <div className="ml-auto flex items-center gap-0.5">
          {showingPreview
            ? staged && (
                <IconButton label={t('monitor.discard')} size="sm" tone="danger" onClick={discard}>
                  <Trash2 size={13} />
                </IconButton>
              )
            : (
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
                  label={t('monitor.clear')}
                  size="sm"
                  tone="danger"
                  disabled={!onAir}
                  onClick={clearScreen}
                >
                  <Trash2 size={13} />
                </IconButton>
              </>
            )}
          {/* The presenter view opens a window; it changes nothing on the
              screen, so it sits with the monitors rather than on the bar of
              screen controls. Lit while a slide deck is up, when it helps. */}
          <IconButton
            label={t('presenter.openHint')}
            size="sm"
            active={slidesUp}
            onClick={() => setPresenterOpen(true)}
          >
            <Presentation size={13} />
          </IconButton>
          {/* Outside the tabs: whether the projector is open matters on both. */}
          <LiveButton
            open={outputWindow.open}
            onToggle={() => void (outputWindow.open ? closeOutput() : openOutput())}
          />
        </div>
      </header>

      <ObsBar />

      <Monitor
        kind={view}
        slide={slide}
        base={live}
        label={label}
        armed={showingPreview ? !!staged : onAir}
        frozen={!showingPreview && frozen}
        flashKey={showingPreview ? undefined : takeSignal}
        onThaw={() => setFreeze(false)}
        empty={
          showingPreview
            ? t('monitor.nothingStaged')
            : outputWindow.open
              ? t('monitor.empty')
              : t('monitor.noOutput')
        }
        footer={
          showingPreview &&
          staged && (
            <button
              type="button"
              onClick={() => void takeToAir()}
              className="mt-1.5 flex h-[30px] w-full items-center justify-center gap-1.5 rounded-control bg-stage text-small font-semibold text-ink-900 transition-[filter] hover:brightness-110"
            >
              <CornerUpRight size={13} />
              {t('monitor.take')}
              <Kbd>espacio</Kbd>
            </button>
          )
        }
      />
    </div>
  );
}

/**
 * The livestream, beside the projector's own EN VIVO.
 *
 * Shown once OBS has been set up in Ajustes › Transmisión. The stream and the room
 * are separate outputs, so this strip reads as its own: lamp, timer and Stop;
 * what the people at home see and hear; and the scenes. That is what one
 * person running both needs mid-service, so they never have to leave the
 * hymn to check the stream. Which scene goes with what, and the lower thirds,
 * are on the Transmisión tab, which can also be opened in its own window.
 */
function ObsBar() {
  const enabled = useSettings((s) => s.settings.obs?.enabled ?? false);
  const auto = useSettings((s) => s.settings.obs?.auto ?? false);
  const status = useObs((s) => s.status);
  const openSettings = useUi((s) => s.openSettings);
  const setTab = useUi((s) => s.setTab);
  const poppedOut = useUi((s) => s.streamWindowOpen);
  const setStreamWindow = useUi((s) => s.setStreamWindowOpen);
  if (!enabled) return null;

  const connected = status.state === 'connected';

  return (
    <div className="flex shrink-0 flex-col gap-1.5 px-2 pb-1.5 pt-0.5">
      <div className="flex h-7 items-center gap-2 rounded-control border border-ink-600 bg-ink-850 pl-2 pr-0.5">
        <span className="text-micro font-bold uppercase tracking-[0.06em] text-bone-faint">OBS</span>
        <StreamState status={status} />
        {connected && auto && (
          <span className="text-micro font-medium text-signal" title={t('obs.auto')}>
            {t('obs.autoChip')}
          </span>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          {!connected && (
            <Button tone="quiet" size="sm" onClick={() => openSettings('stream')}>
              {t('obs.setup')}
            </Button>
          )}
          {connected && (
            <IconButton
              label={poppedOut ? t('obs.window.focus') : t('obs.window.open')}
              size="sm"
              active={poppedOut}
              onClick={() => setStreamWindow(true)}
            >
              <ExternalLink size={12} />
            </IconButton>
          )}
          {connected && <StreamButton status={status} size="sm" />}
        </div>
      </div>
      {connected && <ObsGlance status={status} onOpen={() => setTab('stream')} />}
      {connected && status.scenes.length > 0 && <SceneButtons status={status} size="sm" />}
    </div>
  );
}

/** The stream's picture and its sound, small: enough to see it is right without leaving the slides. */
function ObsGlance({ status, onOpen }: { status: ObsStatus; onOpen(): void }) {
  const src = useObsShot();
  const audio = useObs((s) => s.audio);
  const live = isLive(status);
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onOpen}
        title={t('obs.preview')}
        aria-label={t('obs.preview')}
        className={clsx(
          'relative aspect-video w-[calc(128px*var(--ui-scale))] shrink-0 overflow-hidden border bg-black',
          live ? 'border-onair-edge' : 'border-ink-600 hover:border-ink-500',
        )}
      >
        {src && <img src={src} alt="" className="absolute inset-0 h-full w-full object-contain" />}
      </button>
      <div className="flex min-w-0 flex-1 flex-col">
        {audio.length === 0 ? (
          <p className="text-small leading-snug text-stage">{t('obs.audioEmpty')}</p>
        ) : (
          audio.slice(0, 3).map((input) => <AudioRow key={input.name} input={input} compact />)
        )}
        {audio.length > 3 && (
          <button type="button" onClick={onOpen} className="self-start text-micro text-bone-faint hover:text-bone">
            {t('obs.moreAudio').replace('{n}', String(audio.length - 3))}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Whether the projector screen is open, said in words.
 *
 * It was a small monitor icon in the same grey as the buttons around it, so
 * "is the projector on?" took a hover to answer. Now it is the one control in
 * the header with a name: grey "Ir en vivo" while the projector is closed, red
 * "En vivo" with a lamp while it is open, because red is on air.
 */
function LiveButton({ open, onToggle }: { open: boolean; onToggle(): void }) {
  return (
    <button
      type="button"
      title={open ? t('live.onHint') : t('live.goHint')}
      aria-pressed={open}
      onMouseDown={refusePointerFocus}
      onClick={onToggle}
      className={clsx(
        'ml-1 flex h-7 items-center gap-1.5 rounded-control border px-2.5 text-small font-semibold transition-colors duration-100',
        open
          ? 'border-onair bg-onair uppercase tracking-[0.06em] text-white hover:brightness-110'
          : 'border-ink-500 text-bone-soft hover:border-onair-edge hover:text-onair',
      )}
    >
      {open ? <span className="lamp h-1.5 w-1.5 rounded-full bg-white" /> : <Radio size={13} />}
      {open ? t('live.on') : t('live.go')}
    </button>
  );
}

/**
 * One of the two tabs.
 *
 * The lamp is the point of it: the tab that is not showing still has to be able
 * to say "there is something waiting here" or "this is what the congregation is
 * looking at", or the operator would have to click to find out.
 */
function Tab({
  active,
  onSelect,
  label,
  lamp,
  note,
}: {
  active: boolean;
  onSelect(): void;
  label: string;
  lamp: 'stage' | 'onair' | null;
  note?: string | null;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onMouseDown={refusePointerFocus}
      onClick={onSelect}
      className={clsx(
        'flex h-7 items-center gap-1.5 rounded-control px-2.5 text-small transition-colors duration-100',
        active ? 'bg-ink-750 font-semibold text-bone' : 'text-bone-dim hover:bg-ink-800',
      )}
    >
      {lamp && (
        <span
          className={clsx(
            'h-1.5 w-1.5 shrink-0 rounded-full',
            lamp === 'onair' ? 'lamp bg-onair' : 'bg-stage',
          )}
        />
      )}
      {label}
      {note && (
        <span className="text-micro font-bold uppercase tracking-[0.06em] text-stage">{note}</span>
      )}
    </button>
  );
}

interface MonitorProps {
  kind: View;
  slide: SlidePayload | null;
  /** Theme, backdrop and clock come from live state, so preview matches exactly. */
  base: OutputState;
  label: string;
  armed: boolean;
  frozen: boolean;
  onThaw(): void;
  footer?: ReactNode;
  empty: string;
  flashKey?: number;
}

function Monitor({
  kind,
  slide,
  base,
  label,
  armed,
  frozen,
  onThaw,
  footer,
  empty,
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

  // Frozen outranks on-air in the frame, because it is the state an operator
  // forgets they left on: what they are looking at here is not what the room is
  // looking at, and the amber says so before they wonder why nothing changed.
  const edge = frozen
    ? 'shadow-[inset_0_0_0_2px_var(--stage)]'
    : kind === 'program'
      ? armed
        ? 'shadow-[inset_0_0_0_2px_var(--onair-edge)]'
        : 'shadow-[inset_0_0_0_1px_var(--ink-600)]'
      : armed
        ? 'shadow-[inset_0_0_0_2px_var(--stage-edge)]'
        : 'shadow-[inset_0_0_0_1px_var(--ink-600)]';

  return (
    <div className="flex min-w-0 flex-col px-2.5 pb-2.5">
      <div
        ref={ref}
        className={clsx(
          'relative mx-auto w-full overflow-hidden rounded-none bg-black',
          edge,
          flash && 'take-flash',
        )}
        // A monitor is a picture of a screen, so it keeps 16:9 — but it is
        // capped by height as well, or a full-width monitor on a wide window
        // would push the rundown off the bottom.
        style={{ aspectRatio: '16 / 9', maxHeight: '38vh', maxWidth: 'calc(38vh * 16 / 9)' }}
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
            {/* A PowerPoint video waits for the screen: only Program plays it. */}
            <StillMedia.Provider value={kind === 'preview'}>
              <OutputCanvas
                state={state}
                media={previewingMedia ? { onElement: setElement } : undefined}
              />
            </StillMedia.Provider>
          </div>
        ) : (
          <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-small text-white/20">
            {empty}
          </p>
        )}

        {/* Clicking the badge lifts the hold, so getting out of it never means
            hunting for the button that put you in it. */}
        {frozen && (
          <button
            type="button"
            onClick={onThaw}
            title={t('monitor.frozenHint')}
            className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded-control bg-stage px-1.5 py-0.5 text-micro font-bold tracking-[0.06em] text-ink-900"
          >
            <Snowflake size={10} />
            {t('monitor.frozen')}
          </button>
        )}
      </div>

      <div className="mt-1.5 flex h-[18px] items-center gap-1.5">
        <p className="min-w-0 flex-1 truncate text-small text-bone-soft">{label}</p>
      </div>

      {previewingMedia && <MediaBar element={element} />}

      {footer}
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
