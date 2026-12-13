import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  ChevronLeft,
  ChevronRight,
  CircleSlash,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Video,
  X,
} from 'lucide-react';
import type { OutputState, SlidePayload } from '../../../shared/types';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../../output/OutputCanvas';
import { useOutput } from '../../state/outputStore';
import { usePlayback } from '../../state/playbackStore';
import { useUi } from '../../state/uiStore';
import { cueTitle } from '../../domain/deck';
import { sectionFirstLine } from '../../domain/hymnal';
import { assetUrl } from '../../lib/assetUrl';
import { timecode } from '../../lib/util';
import { t } from '../../lib/i18n';
import { refusePointerFocus } from '../../ui';
import { slideDescription } from '../../app/Transport';
import { StillMedia } from '../../output/slides/deckMedia';
import { DeckLinks, type DeckLinkHandler } from '../../output/slides/deckLinks';
import { followDeckLink } from '../../state/deckJump';
import { slideMediaOf, useSlideMedia } from '../../state/slideMedia';

const PRESENTER_LINKS: DeckLinkHandler = { visible: true, follow: followDeckLink };

const NOTES_SIZE_KEY = 'vea.presenter.notesSize';

function readNotesSize(): number {
  try {
    const value = Number(localStorage.getItem(NOTES_SIZE_KEY));
    return value >= 14 && value <= 64 ? value : 24;
  } catch {
    return 24;
  }
}

/**
 * PowerPoint's presenter view, for whatever Vea is running.
 *
 * It fills the control window: the slide the room is seeing, the one the next
 * press brings up, the speaker notes, and a timer. The keyboard and the clicker
 * work exactly as they do everywhere else; Esc leaves.
 */
export function PresenterView() {
  const open = useUi((s) => s.presenterOpen);
  const setOpen = useUi((s) => s.setPresenterOpen);
  if (!open) return null;
  return <Presenter onClose={() => setOpen(false)} />;
}

function Presenter({ onClose }: { onClose(): void }) {
  const live = useOutput((s) => s.live);
  const setBlack = useOutput((s) => s.setBlack);
  const { current, slideIndex, upNext, deck, cueIndex, live: running } = usePlayback();
  const playback = usePlayback();

  const [notesSize, setNotesSize] = useState(readNotesSize);
  useEffect(() => {
    try {
      localStorage.setItem(NOTES_SIZE_KEY, String(notesSize));
    } catch {
      // a remembered size is a convenience
    }
  }, [notesSize]);

  const total = current?.slides.length ?? 0;
  const notes = current?.notes?.[slideIndex] ?? current?.cue.note ?? '';
  const deckSlides = current?.slides.every((slide) => slide.kind === 'deck') ? current.slides : null;
  // Within a cue the next slide is known without a running service; past its
  // end it is whatever the service has queued.
  const nextSlide = current && slideIndex + 1 < total ? current.slides[slideIndex + 1] : (upNext?.slide ?? null);
  // The same words as the bar under the control window: a hymn is counted in
  // stanzas there, so it is here too.
  const describe = (index: number) =>
    (current && slideDescription(current, index)) || `${t('slides.slide')} ${index + 1} ${t('common.of')} ${total}`;
  const nextLabel = current && slideIndex + 1 < total ? describe(slideIndex + 1) : (upNext?.label ?? '');
  const hasNotes = Boolean(notes.trim());
  // The column under Siguiente was empty unless the slide had notes. During a
  // programa it lists what is coming, so the operator sees the whole order.
  const program = running && deck.filter((cue) => !cue.skipped).length > 1 ? deck : null;
  const sections = !program && current?.sections && current.sections.length > 1 ? current.sections : null;
  const hasBelow = hasNotes || !!program || !!sections;
  const nextState: OutputState | null = nextSlide ? { ...live, slide: nextSlide, black: false, freeze: false } : null;

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-ink-900" role="dialog" aria-label={t('presenter.open')}>
      <header className="rule-b flex h-12 shrink-0 items-center gap-4 bg-ink-850 px-4">
        <p className="min-w-0 flex-1 truncate text-mid font-medium text-bone">
          {current ? cueTitle(current.cue) : t('transport.idle')}
        </p>
        {total > 0 && (
          <span className="num shrink-0 text-mid text-bone-soft">
            {describe(slideIndex)}
          </span>
        )}
        <button
          type="button"
          onMouseDown={refusePointerFocus}
          onClick={onClose}
          className="flex h-8 items-center gap-1.5 rounded-control border border-ink-600 px-2.5 text-small text-bone-dim transition-colors hover:border-ink-500 hover:text-bone"
        >
          <X size={14} />
          {t('presenter.close')}
        </button>
      </header>

      <div className="flex min-h-0 flex-1 gap-4 p-4">
        <section className="flex min-w-0 flex-[1.6] flex-col gap-2">
          <h2 className="label shrink-0">{t('presenter.current')}</h2>
          <FitCanvas
            state={live.slide.kind === 'blank' ? null : live}
            edge={live.black ? 'onair' : 'live'}
            fillWidth
            maxHeight="calc(100vh - 300px)"
            links
          />
          {/* The room under the slide was empty. The two times a preacher's
              helper actually glances at go there, big enough to read from
              the side of the platform. */}
          <div className="grid min-h-[104px] flex-1 grid-cols-2 gap-4 pt-2" data-presenter-times>
            <Stopwatch />
            <WallClock />
          </div>
        </section>

        <section className="flex min-w-0 flex-1 flex-col gap-4">
          <div className={clsx('flex min-h-0 flex-col gap-2', hasBelow ? 'shrink-0' : 'flex-1')}>
            {/* What comes next is named beside its heading, so it stays by
                the picture however tall this column is. */}
            <div className="flex shrink-0 items-baseline gap-2">
              <h2 className="label shrink-0">{t('presenter.next')}</h2>
              <p className="min-w-0 truncate text-small text-bone-dim">{nextLabel}</p>
            </div>
            <StillMedia.Provider value>
              <FitCanvas state={nextState} empty={t('presenter.end')} fillWidth={hasBelow} />
            </StillMedia.Provider>
          </div>

          {!hasNotes && program && (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <h2 className="label shrink-0">{t('presenter.program')}</h2>
              <ol data-presenter-program className="min-h-0 flex-1 overflow-y-auto rounded-panel border border-ink-600 bg-ink-850 py-1">
                {program.map((cue, index) =>
                  cue.skipped ? null : (

                    <li key={cue.id ?? index}>
                      <button
                        type="button"
                        onMouseDown={refusePointerFocus}
                        onClick={() => void playback.go(index)}
                        className={clsx(
                          'flex w-full items-center gap-3 px-3 py-2 text-left text-mid transition-colors',
                          index === cueIndex
                            ? 'bg-onair-soft font-semibold text-onair'
                            : index < cueIndex
                              ? 'text-bone-faint hover:bg-ink-700'
                              : 'text-bone-soft hover:bg-ink-700 hover:text-bone',
                        )}
                      >
                        <span className="num w-6 shrink-0 text-right text-small opacity-70">
                          {program.slice(0, index + 1).filter((c) => !c.skipped).length}
                        </span>
                        <span className="min-w-0 truncate">{cueTitle(cue)}</span>
                      </button>
                    </li>
                  ),
                )}
              </ol>
            </div>
          )}

          {!hasNotes && sections && current && (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <h2 className="label shrink-0">{t('presenter.stanzas')}</h2>
              {/* Each stanza with its first line, so the one to jump to is
                  found by its words, not by counting. */}
              <ol data-presenter-stanzas className="min-h-0 flex-1 overflow-y-auto rounded-panel border border-ink-600 bg-ink-850 py-1">
                {sections.map((section, index) => {
                  const after = sections[index + 1];
                  const active = slideIndex >= section.slideIndex && (!after || slideIndex < after.slideIndex);
                  const done = !active && slideIndex >= section.slideIndex;
                  return (
                    <li key={`${section.variant}-${section.slideIndex}`}>
                      <button
                        type="button"
                        onMouseDown={refusePointerFocus}
                        onClick={() => void playback.goToSlide(section.slideIndex)}
                        className={clsx(
                          'flex w-full items-baseline gap-3 px-3 py-2 text-left text-mid transition-colors',
                          active
                            ? 'bg-onair-soft font-semibold text-onair'
                            : done
                              ? 'text-bone-faint hover:bg-ink-700'
                              : 'text-bone-soft hover:bg-ink-700 hover:text-bone',
                        )}
                      >
                        <span
                          className={clsx(
                            'w-12 shrink-0 text-right text-small',
                            section.variant === 'chorus' && !active ? 'text-signal' : 'opacity-70',
                          )}
                        >
                          {section.variant === 'chorus' ? t('hymnal.chorus') : section.label}
                        </span>
                        <span className="min-w-0 truncate">{sectionFirstLine(current.slides, section)}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {hasNotes && <div className="flex min-h-0 flex-1 flex-col gap-2">
            <div className="flex shrink-0 items-center gap-1">
              <h2 className="label flex-1">{t('presenter.notes')}</h2>
              <SmallButton label={t('presenter.smaller')} onClick={() => setNotesSize((n) => Math.max(14, n - 4))}>
                <Minus size={13} />
              </SmallButton>
              <SmallButton label={t('presenter.larger')} onClick={() => setNotesSize((n) => Math.min(64, n + 4))}>
                <Plus size={13} />
              </SmallButton>
            </div>
            <div
              data-testid="presenter-notes"
              className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap rounded-panel border border-ink-600 bg-ink-850 p-4 leading-snug text-bone"
              style={{ fontSize: notesSize }}
            >
              {notes}
            </div>
          </div>}
        </section>
      </div>

      {deckSlides && deckSlides.length > 1 && (
        <Strip slides={deckSlides} active={slideIndex} onPick={(index) => void playback.goToSlide(index)} />
      )}

      <footer className="rule-t flex h-16 shrink-0 items-center justify-center gap-3 bg-ink-850 px-4">
        <BigButton label={t('transport.previous')} onClick={() => void playback.previous()}>
          <ChevronLeft size={22} />
        </BigButton>
        <BigButton label={t('transport.next')} onClick={() => void playback.next()} primary>
          <span className="text-mid font-semibold">{t('transport.next')}</span>
          <ChevronRight size={22} />
        </BigButton>
        <SlideVideo />
        <button
          type="button"
          aria-pressed={live.black}
          onMouseDown={refusePointerFocus}
          onClick={() => setBlack(!live.black)}
          className={clsx(
            'ml-4 flex h-11 items-center gap-1.5 rounded-control border px-3 text-base transition-colors',
            live.black
              ? 'border-onair-edge bg-onair-soft font-semibold text-onair'
              : 'border-ink-600 text-bone-dim hover:border-ink-500 hover:text-bone',
          )}
        >
          <CircleSlash size={15} />
          {t('transport.black')}
        </button>
      </footer>
    </div>
  );
}

/** A 1280x720 canvas scaled to the largest 16:9 box that fits its parent. */
function FitCanvas({
  state,
  empty,
  edge,
  fillWidth = false,
  maxHeight = '42vh',
  links = false,
}: {
  state: OutputState | null;
  empty?: string;
  edge?: 'live' | 'onair';
  /** Take the column's full width (16:9 tall) instead of the box it is given. */
  fillWidth?: boolean;
  maxHeight?: string;
  /** The current slide's PowerPoint buttons can be clicked. */
  links?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const w = Math.min(width, (height * 16) / 9);
      setBox({ width: w, height: (w * 9) / 16 });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const scale = box.width / CANVAS_WIDTH;

  return (
    <div
      ref={ref}
      className={clsx('flex min-h-0 items-start justify-center', fillWidth ? 'w-full flex-none' : 'flex-1')}
      style={fillWidth ? { aspectRatio: '16 / 9', maxHeight } : undefined}
    >
      <div
        className={clsx(
          'relative overflow-hidden bg-black',
          edge === 'onair'
            ? 'shadow-[inset_0_0_0_2px_var(--onair-edge)]'
            : 'shadow-[inset_0_0_0_1px_var(--ink-600)]',
        )}
        style={{ width: box.width, height: box.height }}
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
            <DeckLinks.Provider value={links && !state.black ? PRESENTER_LINKS : null}>
              <OutputCanvas state={state} />
            </DeckLinks.Provider>
          </div>
        ) : (
          <p className="absolute inset-0 flex items-center justify-center text-mid text-white/25">
            {empty ?? t('monitor.empty')}
          </p>
        )}
      </div>
    </div>
  );
}

/** Every slide of the deck, to jump to one with a click. */
function Strip({
  slides,
  active,
  onPick,
}: {
  slides: SlidePayload[];
  active: number;
  onPick(index: number): void;
}) {
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [active]);

  return (
    <div className="rule-t flex h-[104px] shrink-0 gap-2 overflow-x-auto bg-ink-900 px-4 py-2.5">
      {slides.map((slide, index) =>
        slide.kind === 'deck' ? (
          <button
            key={slide.data.src}
            ref={index === active ? activeRef : undefined}
            type="button"
            title={`${t('presenter.goTo')} ${index + 1}`}
            onMouseDown={refusePointerFocus}
            onClick={() => onPick(index)}
            className={clsx(
              'relative aspect-video h-full shrink-0 overflow-hidden rounded-control bg-black transition-shadow',
              index === active
                ? 'shadow-[0_0_0_2px_var(--onair)]'
                : 'opacity-70 shadow-[0_0_0_1px_var(--ink-600)] hover:opacity-100',
            )}
          >
            <img src={assetUrl(slide.data.src)} alt="" loading="lazy" className="h-full w-full object-contain" />
            {slide.data.media?.length ? (
              <span
                title={t('slides.hasVideo')}
                className="absolute right-1 top-1 flex items-center rounded bg-black/70 p-0.5 text-white"
              >
                <Video size={11} />
              </span>
            ) : null}
            <span className="num absolute bottom-0.5 left-1 rounded bg-black/70 px-1 text-micro text-white">
              {index + 1}
            </span>
          </button>
        ) : null,
      )}
    </div>
  );
}

/** Play/pause and the time of the live slide's video, when it has one. */
function SlideVideo() {
  const slide = useOutput((s) => s.live.slide);
  const status = useSlideMedia();
  const playback = usePlayback();
  const media = slideMediaOf(slide);
  if (media.length === 0) return null;
  const waiting = slide.kind === 'deck' && media.some((m) => !m.autoplay) && !slide.data.mediaControl;

  return (
    <div className="ml-4 flex items-center gap-2" title={waiting ? t('slides.videoWaiting') : t('slides.video')}>
      <BigButton
        label={status.playing ? t('transport.pause') : t('transport.play')}
        onClick={playback.toggleSlideMedia}
      >
        {status.playing ? <Pause size={20} /> : <Play size={20} />}
      </BigButton>
      <SmallButton label={t('transport.restart')} onClick={() => playback.slideMedia('restart')}>
        <RotateCcw size={13} />
      </SmallButton>
      <span data-testid="presenter-video" className="num min-w-[96px] text-mid text-bone-dim">
        {waiting ? <Video size={16} className="inline" /> : `${timecode(status.position)} / ${timecode(status.duration)}`}
      </span>
    </div>
  );
}

/** "1:05 PM": the clock on the church wall, not a 24-hour readout. */
function clock12(date: Date): { time: string; half: string } {
  const hours = date.getHours();
  return {
    time: `${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`,
    half: hours < 12 ? 'AM' : 'PM',
  };
}

/** Minutes and seconds, with hours once a service runs past one. */
function elapsedText(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/**
 * Time since the presenter view opened. The buttons say what they do in words
 * and the line under the time says what the timer is doing, because two bare
 * icons left the operator guessing whether it was running.
 */
function Stopwatch() {
  const [base, setBase] = useState(0);
  const [since, setSince] = useState<number | null>(() => Date.now());
  const [startedAt, setStartedAt] = useState(() => new Date());
  const [, tick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, []);

  const elapsed = base + (since ? Date.now() - since : 0);
  const running = since !== null;
  const started = clock12(startedAt);

  return (
    <TimeTile label={t('presenter.timer')}>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className={clsx('num text-[56px] font-semibold leading-none', running ? 'text-bone' : 'text-bone-faint')}>
          {elapsedText(elapsed)}
        </span>
        <span className="text-small text-bone-dim" data-timer-state>
          {running
            ? t(started.time.startsWith('1:') ? 'presenter.timerSinceOne' : 'presenter.timerSince')
                .replace('{time}', `${started.time} ${started.half}`)
            : t('presenter.timerPaused')}
        </span>
      </div>
      <div className="flex shrink-0 flex-col gap-1.5 self-center">
        <TimerButton
          onClick={() => {
            if (running) {
              setBase(elapsed);
              setSince(null);
            } else setSince(Date.now());
          }}
          primary={!running}
        >
          {running ? <Pause size={14} /> : <Play size={14} />}
          {running ? t('presenter.pause') : t('presenter.resume')}
        </TimerButton>
        <TimerButton
          onClick={() => {
            setBase(0);
            setStartedAt(new Date());
            setSince(Date.now());
          }}
        >
          <RotateCcw size={14} />
          {t('presenter.restart')}
        </TimerButton>
      </div>
    </TimeTile>
  );
}

function TimerButton({
  onClick,
  primary,
  children,
}: {
  onClick(): void;
  primary?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onMouseDown={refusePointerFocus}
      onClick={onClick}
      className={clsx(
        'flex h-8 items-center gap-1.5 rounded-control border px-3 text-small transition-colors',
        primary
          ? 'border-signal-edge bg-signal-soft text-signal hover:bg-signal hover:text-ink-900'
          : 'border-ink-600 text-bone-soft hover:border-ink-500 hover:text-bone',
      )}
    >
      {children}
    </button>
  );
}

function WallClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 5000);
    return () => clearInterval(id);
  }, []);
  const { time, half } = clock12(now);
  return (
    <TimeTile label={t('presenter.clock')}>
      <span className="num text-[56px] font-semibold leading-none text-bone" data-clock>
        {time}
      </span>
      <span className="pb-1 text-lead font-semibold text-bone-dim">{half}</span>
    </TimeTile>
  );
}

function TimeTile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col justify-center gap-2 rounded-panel border border-ink-600 bg-ink-850 px-5 py-3">
      <span className="label">{label}</span>
      <div className="flex items-end gap-3">{children}</div>
    </div>
  );
}

function SmallButton({ label, onClick, children }: { label: string; onClick(): void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onMouseDown={refusePointerFocus}
      onClick={onClick}
      className="flex h-7 w-7 items-center justify-center rounded-control text-bone-dim transition-colors hover:bg-ink-700 hover:text-bone"
    >
      {children}
    </button>
  );
}

function BigButton({
  label,
  onClick,
  primary,
  children,
}: {
  label: string;
  onClick(): void;
  primary?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onMouseDown={refusePointerFocus}
      onClick={onClick}
      className={clsx(
        'flex h-11 items-center justify-center gap-1.5 rounded-control border transition-colors',
        primary ? 'w-64' : 'w-24',
        primary
          ? 'border-signal-edge bg-signal-soft text-signal hover:bg-signal hover:text-ink-900'
          : 'border-ink-600 text-bone-soft hover:border-ink-500 hover:text-bone',
      )}
    >
      {children}
    </button>
  );
}
