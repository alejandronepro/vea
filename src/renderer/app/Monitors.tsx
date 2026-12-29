import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { clsx } from 'clsx';
import {
  CircleSlash,
  CornerUpRight,
  ExternalLink,
  Eye,
  Presentation,
  Monitor as MonitorIcon,
  Pause,
  Play,
  RotateCcw,
  Snowflake,
  X,
} from 'lucide-react';
import { obsWhere, type OutputState, type SlidePayload } from '../../shared/types';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../output/OutputCanvas';
import { StillMedia } from '../output/slides/deckMedia';
import { DeckLinks, type DeckLinkHandler } from '../output/slides/deckLinks';
import { followDeckLink } from '../state/deckJump';
import { isOnAir, useOutput } from '../state/outputStore';
import { usePlayback } from '../state/playbackStore';
import { takeToAir } from '../state/actions';
import { useSettings } from '../state/settingsStore';
import { useUi, type PreviewPick } from '../state/uiStore';
import { Button, IconButton, Kbd, refusePointerFocus } from '../ui';
import { useObs, useObsShot } from '../state/obs';
import { AudioRow, ObsCpu, SceneButtons, StreamButton, StreamState, isLive } from '../features/stream/ObsControl';
import type { ObsStatus } from '../../shared/ipc';
import { timecode } from '../lib/util';
import { t } from '../lib/i18n';
import { LiveStatus, Transport } from './Transport';
import { StreamVideoStrip } from '../features/stream/StreamVideo';
import { screenName } from '../features/hymnal/StartCards';

type View = 'preview' | 'program';

const MONITOR_LINKS: DeckLinkHandler = { visible: true, follow: followDeckLink };

/**
 * En pantalla, with what comes next beside it.
 *
 * Preview and Program used to be two tabs over one picture, so checking what
 * was on air while something was staged took a click, and with staging off
 * (the default) the Preparado tab sat empty. Now the screen is always the big
 * picture, and under it a small second monitor shows what is waiting: the
 * staged item in amber with its Enviar, or otherwise the next slide, so the
 * operator sees both at once without giving up a readable stanza.
 */
export function Monitors() {
  const staged = useOutput((s) => s.staged);
  const live = useOutput((s) => s.live);
  const liveLabel = useOutput((s) => s.liveLabel);
  const takeSignal = useOutput((s) => s.takeSignal);
  const discard = useOutput((s) => s.discard);
  const setFreeze = useOutput((s) => s.setFreeze);

  const upNext = usePlayback((s) => s.upNext);
  const programLive = usePlayback((s) => s.live && !!s.current);
  const outputWindow = useSettings((s) => s.outputWindow);

  const setPresenterOpen = useUi((s) => s.setPresenterOpen);
  const slidesUp = usePlayback((s) => s.current?.cue.kind === 'slides');

  const onAir = isOnAir(live);
  const roomSees = onAir && outputWindow.open;
  const frozen = live.freeze;
  // Only the background up counts as idle too: the picture stays behind and the
  // pick is previewed over it, as it will look once sent.
  const pick = useIdlePick(live.slide.kind === 'blank' && !live.black && !staged && !programLive);
  const nextSlide = staged?.slide ?? upNext?.slide ?? null;
  const nextLabel = staged?.label ?? upNext?.label ?? '';
  // During a program the small monitor keeps its place on the last item too,
  // saying the program ends there. It used to vanish, and the program list
  // under it jumped up by its height.
  const showNext = !!nextSlide || programLive;
  // On a laptop the words of what comes next now sit inside Siguiente, so
  // the line of its own is only for a staged item, which has its own Enviar.
  const nextLineOnly = !staged;

  return (
    <div className="rule-b flex shrink-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-2 px-3.5 pt-1">
        {/* Red means the room can see it. With the projector closed the
            monitor showed a red frame and "En pantalla" over a room that saw
            nothing; now it says the projector is closed, in grey. */}
        <span
          data-monitor-state={!outputWindow.open ? 'closed' : roomSees ? 'on' : 'idle'}
          className={clsx(
            'h-2 w-2 shrink-0 rounded-full',
            roomSees ? 'ping bg-onair text-onair' : 'bg-ink-500',
          )}
        />
        <span className={clsx('text-base font-semibold', roomSees ? 'text-onair' : outputWindow.open ? 'text-bone' : 'text-bone-dim')}>
          {outputWindow.open ? t('monitor.program') : t('monitor.closed')}
        </span>

        <div className="ml-auto flex items-center gap-0.5">
          {/* The presenter view opens a window; it changes nothing on the
              screen, so it sits with the monitors rather than on the bar of
              screen controls. Lit while a slide deck is up, when it helps. */}
          <Button
            size="sm"
            tone={slidesUp ? 'outline' : 'quiet'}
            title={t('presenter.openHint')}
            icon={<Presentation size={13} />}
            onClick={() => setPresenterOpen(true)}
          >
            {t('presenter.short')}
          </Button>
        </div>
      </header>

      <ObsBar />

      <Monitor
        kind="program"
        slide={pick ? pick.slide : live.slide}
        ghost={!!pick}
        base={live}
        label={pick ? pick.label : liveLabel}
        armed={roomSees && !pick}
        aside={<LiveStatus projectorOpen={outputWindow.open} picking={!!pick} />}
        frozen={frozen}
        flashKey={takeSignal}
        onThaw={() => setFreeze(false)}
        empty={outputWindow.open ? t('monitor.empty') : t('monitor.noOutput')}
        idle={!onAir && !pick && !live.black}
        footer={<Transport />}
      />

      {showNext && (
        <div data-next className={clsx('flex items-start gap-2.5 px-2.5 pb-2.5', nextLineOnly && '[@media(max-height:900px)]:hidden')}>
          {/* On a laptop screen the picture of the next slide cost the
              programa list three rows mid-service; the words say enough there.
              A staged slide always shows, since it is about to go on air. */}
          <div className={clsx('w-[30%] shrink-0', !staged && '[@media(max-height:900px)]:hidden')}>
            <Monitor
              kind="preview"
              compact
              slide={nextSlide}
              base={live}
              label=""
              armed={!!staged}
              frozen={false}
              onThaw={() => undefined}
              empty={t('monitor.lastItem')}
            />
          </div>
          <div
            className={clsx(
              'flex min-w-0 flex-1 flex-col gap-1.5 pt-0.5',
              !staged && '[@media(max-height:900px)]:flex-row [@media(max-height:900px)]:items-baseline [@media(max-height:900px)]:gap-2',
            )}
          >
            <span
              className={clsx(
                'flex items-center gap-1.5 text-micro font-bold uppercase tracking-[0.06em]',
                staged ? 'text-stage' : 'text-bone-faint',
              )}
            >
              {staged && <span className="h-1.5 w-1.5 rounded-full bg-stage" />}
              {staged ? t('monitor.preview') : t('monitor.next')}
            </span>
            <p
              className={clsx(
                'line-clamp-2 min-w-0 text-small leading-snug text-bone-soft',
                !staged && '[@media(max-height:900px)]:line-clamp-1',
              )}
            >
              {nextSlide ? nextLabel : t('monitor.lastItemHint')}
            </p>
            {staged && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void takeToAir()}
                  title={t('monitor.takeHint')}
                  className="btn-stage press flex h-[28px] flex-1 items-center justify-center gap-1.5 rounded-control text-small font-semibold"
                >
                  <CornerUpRight size={12} />
                  {t('monitor.take')}
                  <Kbd>espacio</Kbd>
                </button>
                <IconButton label={t('monitor.discard')} size="sm" tone="danger" onClick={discard}>
                  <X size={13} />
                </IconButton>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The livestream, beside the projector's own button.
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
  const here = useSettings((s) => (s.settings.obs ? obsWhere(s.settings.obs) === 'here' : false));
  const status = useObs((s) => s.status);
  const go = useUi((s) => s.go);
  const poppedOut = useUi((s) => s.streamWindowOpen);
  const setStreamWindow = useUi((s) => s.setStreamWindowOpen);
  const onStreamTab = useUi((s) => s.tab === 'stream');
  // The Transmisión tab already shows all of this, bigger: two previews, two
  // sets of meters and two Stop buttons on one screen helped nobody. While the
  // controls are popped out, that window has them, so only the status line
  // stays here.
  if (!enabled || onStreamTab) return null;

  const connected = status.state === 'connected';
  const detail = connected && !poppedOut;

  return (
    <div className="flex shrink-0 flex-col gap-1.5 px-2 pb-1.5 pt-0.5">
      <div className="flex h-10 items-center gap-2 card pl-3 pr-1.5">
        <span className="text-micro font-bold uppercase tracking-[0.06em] text-bone-faint">OBS</span>
        <StreamState status={status} />
        {connected && auto && (
          <span className="text-micro font-medium text-signal" title={t('obs.auto')}>
            {t('obs.autoChip')}
          </span>
        )}
        <ObsCpu status={status} short className="text-micro" />
        <div className="ml-auto flex items-center gap-0.5">
          {!connected && here && (
            <Button tone="quiet" size="sm" onClick={() => void window.vea.obsLaunch()}>
              {t('obs.open')}
            </Button>
          )}
          {!connected && (
            <Button tone="quiet" size="sm" onClick={() => go('stream')}>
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
          {/* The two buttons of a livestream, a size up from the rest of the strip. */}
          {connected && <StreamButton status={status} />}
        </div>
      </div>
      {connected && <StreamVideoStrip />}
      {detail && <ObsGlance status={status} onOpen={() => go('stream')} />}
      {detail && status.scenes.length > 0 && <SceneButtons status={status} />}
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
          'relative aspect-video w-[calc(128px*var(--ui-scale))] shrink-0 overflow-hidden rounded-[6px] border bg-black',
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
 * It is named after the projector, not "En vivo": in a church that streams,
 * "en vivo" reads as the livestream, and the button never touched the stream.
 * One click opens or closes it: the operator asked for it to be instant.
 */
/**
 * Open or close the projector. It sits in the top bar, the one place that is
 * the same in Preparar and in Culto.
 */
export function ProjectorButton() {
  const outputWindow = useSettings((s) => s.outputWindow);
  const displays = useSettings((s) => s.displays);
  const openOutput = useSettings((s) => s.openOutput);
  const closeOutput = useSettings((s) => s.closeOutput);
  return (
    <LiveButton
      open={outputWindow.open}
      fullscreen={outputWindow.fullscreen}
      screen={screenName(displays.find((d) => d.id === outputWindow.displayId))}
      onToggle={() => void (outputWindow.open ? closeOutput() : openOutput())}
    />
  );
}

function LiveButton({
  open,
  fullscreen,
  screen,
  onToggle,
}: {
  open: boolean;
  /** On a real second display, not floating as a window on this one. */
  fullscreen: boolean;
  screen: string;
  onToggle(): void;
}) {
  return (
    <button
      type="button"
      title={open ? (fullscreen ? t('live.onHint') : t('live.floatingHint')) : t('live.goHint')}
      aria-pressed={open}
      data-projector-state={!open ? 'closed' : fullscreen ? 'on' : 'floating'}
      onMouseDown={refusePointerFocus}
      onClick={onToggle}
      className={clsx(
        'press no-drag flex h-[calc(34px*var(--ui-scale))] items-center gap-1.5 rounded-full border px-3.5 text-small font-semibold',
        open && !fullscreen
          // Open, but as a window on this screen: no projector is plugged
          // in. Amber, because the room is not seeing it yet.
          ? 'border-stage-edge bg-stage-soft text-stage hover:bg-ink-700'
        : open
          // Open is not on air: the window can be open over a black screen.
          // Red is kept for content the room is actually watching.
          ? 'border-ink-500 bg-ink-700 text-bone hover:bg-ink-600'
          : 'border-ink-600 bg-ink-850 text-bone-soft hover:border-onair-edge hover:bg-onair-soft hover:text-onair',
      )}
    >
      <MonitorIcon size={13} />
      <span className="max-w-[22ch] truncate">
        {!open ? t('live.go') : fullscreen ? t('live.onScreen').replace('{name}', screen) : t('live.floating')}
      </span>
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
  /** The small second monitor: no gutter, no caption, its own media bar below. */
  compact?: boolean;
  /** Not on screen: the selected item, shown dimmed so it is never mistaken for air. */
  ghost?: boolean;
  /** Nothing is on the screen: said inside the picture, where the eye already is. */
  idle?: boolean;
  /** Beside the caption: where the service is, and its clock. */
  aside?: ReactNode;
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
  compact,
  ghost,
  idle,
  aside,
}: MonitorProps) {
  const { ref, scale } = useCanvasScale();
  const flash = useTakeFlash(flashKey);

  // Preview drives its own media: a staged clip is there to be watched through
  // and cued up, which means a scrubber and a pause the screen never sees.
  const [element, setElement] = useState<HTMLMediaElement | null>(null);
  const previewingMedia = kind === 'preview' && slide?.kind === 'media';

  // Preview borrows the live theme and backdrop but never its black-out: the
  // operator needs to see what is staged even while the screen is blacked.
  // Blacked out, the monitor shows the held slide faintly under a NEGRO badge
  // instead of plain black, which looked the same as a projector that had
  // died, under a caption still naming the hymn.
  const blacked = kind === 'program' && base.black && !!slide;
  const setBlack = useOutput((s) => s.setBlack);
  const state: OutputState | null = slide ? { ...base, slide, black: false } : null;

  // Frozen outranks on-air in the frame, because it is the state an operator
  // forgets they left on: what they are looking at here is not what the room is
  // looking at, and the amber says so before they wonder why nothing changed.
  //
  // The frame is drawn on a layer above the picture: an inset shadow on the
  // box itself is painted under its children, so the slide covered it and
  // the on-air red never showed. A full red tally is the broadcast cue for
  // "this is what the room sees", readable from across the desk.
  const edge = frozen
    ? 'shadow-[inset_0_0_0_3px_var(--stage)]'
    : kind === 'program'
      ? armed
        ? 'tally-glow'
        : 'shadow-[inset_0_0_0_1px_var(--ink-600)]'
      : armed
        ? 'shadow-[inset_0_0_0_2px_var(--stage-edge)]'
        : 'shadow-[inset_0_0_0_1px_var(--ink-600)]';

  return (
    <div className={clsx('flex min-w-0 flex-col', !compact && 'px-3 pb-3')}>
      <div
        ref={ref}
        data-screen
        className={clsx(
          'monitor-glass relative mx-auto w-full bg-black',
          compact ? 'rounded-[6px]' : 'rounded-[var(--r-screen)]',
          kind === 'program' && armed && !frozen && 'monitor-live',
          flash && 'take-flash',
        )}
        // A monitor is a picture of a screen, so it keeps 16:9 — but it is
        // capped by height as well, or a full-width monitor on a wide window
        // would push the rundown off the bottom. In Culto the screen is the
        // whole column, so it may take what the controls under it leave.
        style={{ aspectRatio: '16 / 9', maxHeight: 'var(--monitor-max)', maxWidth: 'calc(var(--monitor-max) * 16 / 9)' }}
      >
        {state ? (
          <div
            style={{
              width: CANVAS_WIDTH,
              height: CANVAS_HEIGHT,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              pointerEvents: 'none',
              opacity: blacked ? 0.18 : ghost ? 0.5 : 1,
            }}
          >
            {/* A PowerPoint video waits for the screen: only Program plays it. */}
            <StillMedia.Provider value={kind === 'preview'}>
              {/* PowerPoint buttons work on the screen's own monitor only. */}
              <DeckLinks.Provider value={kind === 'program' && !blacked && !frozen ? MONITOR_LINKS : null}>
                <OutputCanvas
                  state={state}
                  media={previewingMedia ? { onElement: setElement } : undefined}
                />
              </DeckLinks.Provider>
            </StillMedia.Provider>
          </div>
        ) : (
          <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-small text-white/35">
            {empty}
          </p>
        )}

        {idle && (
          <div
            data-idle-screen
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-6 text-center"
          >
            <p className="text-mid font-semibold text-bone-dim">{t('monitor.idleTitle')}</p>
            <p className="max-w-[36ch] text-small leading-snug text-bone-faint">{t('transport.idleHint')}</p>
          </div>
        )}

        <div data-tally={kind === 'program' && armed ? 'on' : undefined} className={clsx('pointer-events-none absolute inset-0 z-10 rounded-[inherit]', edge)} />

        {blacked && (
          <button
            type="button"
            onClick={() => setBlack(false)}
            title={t('monitor.blackHint')}
            className="absolute inset-0 flex items-center justify-center"
          >
            <span className="pop flex items-center gap-1.5 rounded-full border border-ink-500 bg-ink-900/90 px-3 py-1.5 text-micro font-bold tracking-[0.08em] text-bone backdrop-blur">
              <CircleSlash size={11} />
              {t('monitor.black')}
            </span>
          </button>
        )}

        {ghost && (
          <span
            data-ghost
            className="fade-in absolute left-2 top-2 flex items-center gap-1 rounded-full border border-signal-edge bg-ink-900/85 px-2 py-0.5 text-micro font-bold tracking-[0.06em] text-signal backdrop-blur"
          >
            <Eye size={10} />
            {t('monitor.ghost')}
          </span>
        )}

        {/* Clicking the badge lifts the hold, so getting out of it never means
            hunting for the button that put you in it. */}
        {frozen && (
          <button
            type="button"
            onClick={onThaw}
            title={t('monitor.frozenHint')}
            className="pop absolute left-2 top-2 flex items-center gap-1 rounded-full bg-stage px-2 py-0.5 text-micro font-bold tracking-[0.06em] text-ink-900"
          >
            <Snowflake size={10} />
            {t('monitor.frozen')}
          </button>
        )}
      </div>

      {!compact && (
        <div data-monitor-caption className="mt-2 flex h-[18px] items-center gap-3">
          <p className={clsx('min-w-0 flex-1 truncate text-small', ghost ? 'text-bone-faint' : 'text-bone-soft')} title={label}>
            {ghost ? `${t('monitor.ghostLabel')}: ${label}` : label}
          </p>
          {aside}
        </div>
      )}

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

/**
 * The tab in front's pick, as a slide, while nothing is on screen.
 *
 * With the screen empty the big monitor was a black box. It now shows what
 * Enviar would put up, dimmed and badged, so the look is checked before the
 * room sees it — without staging anything.
 */
function useIdlePick(idle: boolean): { slide: SlidePayload; label: string } | null {
  const tab = useUi((s) => s.tab);
  const pick = useUi((s) => s.previews[tab] ?? null);
  const [resolved, setResolved] = useState<{ pick: PreviewPick; slide: SlidePayload; label: string } | null>(null);

  useEffect(() => {
    if (!idle || !pick) return;
    let cancelled = false;
    void usePlayback
      .getState()
      .prepare(pick.cue, pick.slideIndex ?? 0)
      .then((done) => {
        if (!cancelled) setResolved(done ? { pick, ...done } : null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [idle, pick]);

  if (!idle || !pick || !resolved || resolved.pick !== pick) return null;
  // Only words and still pictures: a clip, a PowerPoint or a shared screen
  // would start playing (and sounding) on a monitor that is only a preview.
  const slide = resolved.slide;
  const still =
    slide.kind === 'hymn' ||
    slide.kind === 'bible' ||
    slide.kind === 'message' ||
    slide.kind === 'image' ||
    (slide.kind === 'custom' && slide.data.layout !== 'video');
  if (!still) return null;
  return { slide: resolved.slide, label: resolved.label };
}

/** Scale the 1280x720 canvas to the monitor's measured width. */
export function useCanvasScale() {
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
