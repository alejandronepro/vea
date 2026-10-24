import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Minus, Pause, Play, Plus, RotateCcw, Undo2 } from 'lucide-react';
import { generatedTimingOf, hymnSlides, type Hymn } from '../../domain/hymnal';
import { pauseTrack, playHymn, resumeTrack, seekTrack, stopTrack } from '../../state/hymnAudio';
import { usePlayback } from '../../state/playbackStore';
import { useTiming } from '../../state/timingStore';
import { Button, IconButton, Kbd, PanelBar } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * How far before a tap the slide appears. The operator taps as the line starts
 * being sung; the generated data shows each line at least 1.5 s before that,
 * and a tap lands a fraction of a second late, so both are taken off.
 */
const TAP_LEAD_MS = 1700;

/** Clicking a line plays from this far before its mark, to hear the run-in. */
const RUN_IN_MS = 4000;

const NUDGE_MS = 500;

/** Smallest gap kept between two marks, so slides never fire together. */
const MIN_GAP_MS = 250;

function clock(ms: number): string {
  const total = Math.max(0, ms) / 1000;
  const minutes = Math.floor(total / 60);
  const seconds = (total % 60).toFixed(1).padStart(4, '0');
  return `${minutes}:${seconds}`;
}

/** Push later marks forward so the sequence stays in order after a change at `from`. */
function keepOrder(marks: number[], from: number): number[] {
  const out = marks.slice();
  for (let i = from + 1; i < out.length; i++) {
    if (out[i] < out[i - 1] + MIN_GAP_MS) out[i] = out[i - 1] + MIN_GAP_MS;
  }
  return out;
}

/**
 * Re-time a hymn by ear.
 *
 * The sung recording plays here, off air, and the operator presses Space as
 * each line starts. Every change is saved as it is made, and the generated
 * marks are always one click away, so there is nothing to lose by trying.
 */
export function TimingEditor({ hymn, onClose }: { hymn: Hymn; onClose(): void }) {
  const lines = useMemo(() => hymnSlides(hymn).slice(1), [hymn]);
  const save = useTiming((s) => s.save);
  const reset = useTiming((s) => s.reset);
  const edited = useTiming((s) => !!s.overrides[hymn.number]);
  const audio = usePlayback((s) => s.audio);

  const generated = generatedTimingOf(hymn.number) ?? [];
  const [marks, setMarks] = useState<number[]>(() => hymn.timing?.slice() ?? []);
  const [cursor, setCursor] = useState(0);
  const history = useRef<{ marks: number[]; cursor: number }[]>([]);

  const loaded = audio.hasTrack && audio.hymnNumber === hymn.number;
  const position = loaded ? audio.position : 0;
  const playing = loaded && audio.playing;

  let heard = -1;
  if (loaded) for (let i = 0; i < marks.length && position >= marks[i]; i++) heard = i;

  // The latest values, for the key handler, which is bound once.
  const live = useRef({ marks, cursor, playing, loaded, position });
  live.current = { marks, cursor, playing, loaded, position };

  function commit(next: number[], nextCursor: number): void {
    history.current.push({ marks: live.current.marks, cursor: live.current.cursor });
    setMarks(next);
    setCursor(nextCursor);
    save(hymn.number, next);
  }

  async function playFrom(ms: number): Promise<void> {
    if (!live.current.loaded) {
      const started = await playHymn(hymn.number, 'sung');
      if (!started) return;
    } else {
      resumeTrack();
    }
    seekTrack(ms);
  }

  function togglePlay(): void {
    if (live.current.playing) pauseTrack();
    else if (live.current.loaded) resumeTrack();
    else void playFrom(0);
  }

  function tap(): void {
    const { marks: current, cursor: at, playing: isPlaying, position: now } = live.current;
    if (!isPlaying || at >= current.length) return;
    const next = current.slice();
    next[at] = Math.max(at > 0 ? next[at - 1] + MIN_GAP_MS : 0, Math.round(now - TAP_LEAD_MS));
    commit(keepOrder(next, at), at + 1);
  }

  function undo(): void {
    const previous = history.current.pop();
    if (!previous) return;
    setMarks(previous.marks);
    setCursor(previous.cursor);
    save(hymn.number, previous.marks);
  }

  function nudge(index: number, delta: number): void {
    const next = marks.slice();
    const floor = index > 0 ? next[index - 1] + MIN_GAP_MS : 0;
    next[index] = Math.max(floor, next[index] + delta);
    commit(keepOrder(next, index), cursor);
  }

  function pick(index: number): void {
    setCursor(index);
    void playFrom(Math.max(0, marks[index] - RUN_IN_MS));
  }

  function restore(): void {
    history.current = [];
    reset(hymn.number);
    setMarks(generated.slice());
    setCursor(0);
  }

  // Captured before the global hotkeys, where Space would pause the track and
  // Backspace would mean nothing at all.
  const handlers = useRef({ tap, undo, togglePlay, onClose });
  handlers.current = { tap, undo, togglePlay, onClose };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const node = event.target as HTMLElement | null;
      if (node && (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA')) return;
      if (event.metaKey || event.ctrlKey) return;
      const action =
        event.key === ' '
          ? handlers.current.tap
          : event.key === 'Backspace'
            ? handlers.current.undo
            : event.key === 'Enter'
              ? handlers.current.togglePlay
              : event.key === 'Escape'
                ? handlers.current.onClose
                : null;
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      action();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // Leaving the editor leaves the room quiet.
  useEffect(() => () => stopTrack(), []);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = cursorRef.current;
    const scroller = scrollerRef.current;
    if (!node || !scroller) return;
    const line = node.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    if (line.top < box.top || line.bottom > box.bottom) {
      const top = scroller.scrollTop + (line.top - box.top) - scroller.clientHeight / 3;
      scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  }, [cursor]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="rule-b flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-small text-bone-dim">
        <span className="font-semibold text-bone">{t('timing.title')}</span>
        <span>{t('timing.help')}</span>
        <span className="flex items-center gap-1">
          <Kbd>{t('timing.space')}</Kbd> {t('timing.keyTap')}
        </span>
        <span className="flex items-center gap-1">
          <Kbd>⌫</Kbd> {t('timing.keyUndo')}
        </span>
        <span className="flex items-center gap-1">
          <Kbd>↵</Kbd> {t('timing.keyPlay')}
        </span>
      </div>

      <div ref={scrollerRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[760px] flex-col px-5 py-3">
          {lines.map((slide, index) => {
            const changed = marks[index] !== generated[index];
            const isCursor = index === cursor;
            return (
              <div
                key={index}
                ref={isCursor ? cursorRef : undefined}
                className={clsx(
                  'group flex items-center gap-2 border-l-2 py-[2px] pl-2',
                  isCursor ? 'border-signal bg-signal-soft' : 'border-transparent',
                )}
              >
                <span
                  className={clsx(
                    'num w-[64px] shrink-0 text-right text-small',
                    changed ? 'text-signal' : 'text-bone-faint',
                  )}
                  title={changed ? t('timing.changed') : undefined}
                >
                  {clock(marks[index] ?? 0)}
                </span>
                <IconButton
                  label={t('timing.earlier')}
                  size="sm"
                  onClick={() => nudge(index, -NUDGE_MS)}
                >
                  <Minus size={11} />
                </IconButton>
                <IconButton
                  label={t('timing.later')}
                  size="sm"
                  onClick={() => nudge(index, NUDGE_MS)}
                >
                  <Plus size={11} />
                </IconButton>
                <button
                  type="button"
                  title={t('timing.playFromLine')}
                  onClick={() => pick(index)}
                  className={clsx(
                    'min-w-0 flex-1 truncate text-left text-mid leading-[1.3]',
                    index === heard ? 'font-semibold text-bone' : 'text-bone-soft hover:text-bone',
                  )}
                >
                  {slide.content.replace(/\*/g, '').replace(/\n/g, ' / ')}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <PanelBar
        actions={
          <>
            <Button tone="outline" icon={<Undo2 size={12} />} onClick={undo}>
              {t('timing.undo')}
            </Button>
            <Button
              tone="outline"
              icon={<RotateCcw size={12} />}
              disabled={!edited}
              onClick={restore}
            >
              {t('timing.restore')}
            </Button>
            <Button tone="solid" onClick={onClose}>
              {t('timing.done')}
            </Button>
          </>
        }
      >
        <IconButton
          label={playing ? t('timing.pause') : t('timing.play')}
          tone="outline"
          onClick={togglePlay}
        >
          {playing ? <Pause size={14} /> : <Play size={14} />}
        </IconButton>
        <span className="num text-small text-bone-dim">
          {clock(position)}
          {loaded && audio.duration > 0 && ` / ${clock(audio.duration)}`}
        </span>
        <Button tone="outline" disabled={!playing || cursor >= marks.length} onClick={tap}>
          {t('timing.tap')}
        </Button>
      </PanelBar>
    </div>
  );
}
