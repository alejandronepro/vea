import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { clsx } from 'clsx';
import { CornerUpRight, Image as ImageIcon, MonitorOff, MonitorPlay, Trash2 } from 'lucide-react';
import type { OutputState, SlidePayload } from '../../shared/types';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../output/OutputCanvas';
import { isOnAir, useOutput } from '../state/outputStore';
import { usePlayback } from '../state/playbackStore';
import { useSettings } from '../state/settingsStore';
import { Chip, IconButton, Kbd } from '../ui';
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
  const take = useOutput((s) => s.take);
  const discard = useOutput((s) => s.discard);
  const clear = useOutput((s) => s.clear);
  const setBackdrop = useOutput((s) => s.setBackdrop);

  const upNext = usePlayback((s) => s.upNext);
  const playback = usePlayback();
  const outputWindow = useSettings((s) => s.outputWindow);
  const openOutput = useSettings((s) => s.openOutput);
  const closeOutput = useSettings((s) => s.closeOutput);

  const previewSlide = staged?.slide ?? upNext?.slide ?? null;
  const previewLabel = staged?.label ?? upNext?.label ?? '';
  const onAir = isOnAir(live);

  const handleTake = () => {
    const taken = take();
    if (taken?.cueId) void playback.goToSlide(taken.slideIndex ?? 0);
  };

  return (
    <div className="rule-b grid shrink-0 grid-cols-2">
      <Monitor
        kind="preview"
        heading={staged ? t('common.staged') : t('monitor.preview')}
        slide={previewSlide}
        base={live}
        label={previewLabel}
        armed={!!staged}
        className="rule-r"
        badge={
          staged ? (
            <Chip tone="stage">{t('common.staged')}</Chip>
          ) : upNext ? (
            <Chip>{t('transport.next')}</Chip>
          ) : null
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
              onClick={handleTake}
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
              onClick={clear}
            >
              <Trash2 size={13} />
            </IconButton>
          </>
        }
        empty={outputWindow.open ? t('monitor.empty') : t('monitor.noOutput')}
      />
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
            'relative w-full overflow-hidden bg-black rounded-none',
            edge,
            flash && 'take-flash',
          )}
          style={{ aspectRatio: '16 / 9' }}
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
              <OutputCanvas state={state} />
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

        {footer}
      </div>
    </div>
  );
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
