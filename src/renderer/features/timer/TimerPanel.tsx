import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { ListPlus, Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import type { CountdownSlideData, OutputState } from '../../../shared/types';
import { countdownCue } from '../../domain/deck';
import { addCueToService } from '../../state/actions';
import { useOutput } from '../../state/outputStore';
import { useUi } from '../../state/uiStore';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../../output/OutputCanvas';
import { Button, IconButton, Input, PanelBar, refusePointerFocus, Segmented } from '../../ui';
import { t } from '../../lib/i18n';
import { countdownDigits } from '../../lib/util';

const PRESETS = [1, 3, 5, 10, 15, 30];

/** Ready-made lines, because the same three notices cover almost every week. */
const SUGGESTIONS = ['timer.suggestStart', 'timer.suggestReturn', 'timer.suggestEnds'] as const;

type Mode = 'duration' | 'until';

/**
 * The countdown.
 *
 * It is driven straight from this panel rather than through a cue, because the
 * operator needs to pause and extend it while people are still arriving — the
 * one piece of content whose timing changes after it is already on screen.
 *
 * The clock is typed, not chosen from a list: a countdown is as often "seven
 * and a half minutes until the offering" as it is a round five. Presets are
 * still there for when it is a round five. What is set here is drawn beside it
 * as the slide the congregation will actually be looking at, because a
 * countdown is mostly the words underneath the numbers, and those used to be
 * typed into two unlabelled boxes with nothing showing what they did.
 */
export function TimerPanel() {
  const live = useOutput((s) => s.live);
  const send = useOutput((s) => s.send);

  const stored = useUi((s) => s.panels.timer);
  const setPanel = useUi((s) => s.setPanel);

  const { mode, message, doneMessage } = stored;
  const setMode = (value: Mode) => setPanel('timer', { mode: value });
  const setMessage = (value: string) => setPanel('timer', { message: value });
  const setDoneMessage = (value: string) => setPanel('timer', { doneMessage: value });

  // The four digits of the clock, as one string: "MMSS". Holding it this way is
  // what lets the caret sit on any one of them.
  const digits = (stored.minutes.padStart(2, '0') + stored.seconds.padStart(2, '0')).slice(0, 4);
  const setDigits = (next: string) =>
    setPanel('timer', { minutes: next.slice(0, 2), seconds: next.slice(2, 4) });

  const [caret, setCaret] = useState(0);
  const [until, setUntil] = useState(() => clockValue(Date.now() + 15 * 60_000));

  const running = live.slide.kind === 'countdown' ? live.slide.data : null;
  const paused = running !== null && running.frozenMs !== null;

  const typed = parseInt(digits.slice(0, 2), 10) * 60 + parseInt(digits.slice(2), 10);
  const seconds = mode === 'until' ? secondsUntil(until) : typed;

  /** Write a whole duration back into the four digits. */
  const setClock = (total: number) => {
    const clamped = Math.max(0, Math.min(99 * 60 + 59, Math.round(total)));
    setDigits(
      String(Math.floor(clamped / 60)).padStart(2, '0') + String(clamped % 60).padStart(2, '0'),
    );
  };

  /**
   * Type one digit into wherever the caret is, then step right.
   *
   * The tens-of-seconds place is clamped to 5, so a stray 7 there gives 59
   * seconds rather than a clock reading 0:79 that means nothing.
   */
  const typeDigit = (digit: string) => {
    const value = caret === 2 && Number(digit) > 5 ? '5' : digit;
    setDigits(digits.slice(0, caret) + value + digits.slice(caret + 1));
    setCaret(Math.min(caret + 1, 3));
  };

  /** Clear the digit to the left and step back, as a text field would. */
  const backspace = () => {
    const at = Math.max(0, caret - 1);
    setDigits(digits.slice(0, at) + '0' + digits.slice(at + 1));
    setCaret(at);
  };

  const start = () => {
    if (seconds <= 0) return;
    send(
      {
        kind: 'countdown',
        data: {
          endsAt: Date.now() + seconds * 1000,
          frozenMs: null,
          message: message.trim(),
          doneMessage: doneMessage.trim(),
        },
      },
      `${t('nav.timer')} ${countdownDigits(seconds * 1000)}`,
    );
  };

  const update = (patch: Partial<CountdownSlideData>) => {
    if (!running) return;
    send({ kind: 'countdown', data: { ...running, ...patch } }, t('nav.timer'));
  };

  const togglePause = () => {
    if (!running) return;
    if (running.frozenMs !== null) {
      // Resume: push the end time out by however long it was held.
      update({ endsAt: Date.now() + running.frozenMs, frozenMs: null });
    } else {
      update({ frozenMs: Math.max(0, running.endsAt - Date.now()) });
    }
  };

  /** Add or take off a minute. Live, this moves the clock already on screen. */
  const nudge = (deltaMinutes: number) => {
    const ms = deltaMinutes * 60_000;
    if (running) {
      if (running.frozenMs !== null) update({ frozenMs: Math.max(0, running.frozenMs + ms) });
      else update({ endsAt: Math.max(Date.now(), running.endsAt + ms) });
      return;
    }
    setMode('duration');
    setClock(Math.max(0, typed + deltaMinutes * 60));
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[620px] flex-col gap-4 px-6 py-6">
          {/*
           * The clock and everything that sets it, in one panel. It used to be
           * a bare run of numerals floating over the page with its controls
           * scattered below; giving it an edge makes it the object the panel is
           * about rather than a heading.
           */}
          <section className="rounded-panel border border-ink-600 bg-ink-850 px-5 py-4">
            <div className="mb-3 flex items-center justify-center gap-2">
              <Segmented
                size="sm"
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'duration', label: t('timer.duration') },
                  { value: 'until', label: t('timer.untilTime') },
                ]}
              />
              {mode === 'until' && (
                <Input
                  type="time"
                  value={until}
                  onChange={(event) => setUntil(event.target.value)}
                  aria-label={t('timer.untilTime')}
                  className="num h-6 w-[110px] px-1.5 text-small"
                />
              )}
            </div>

            <div className="flex justify-center">
              {running ? (
                <RunningClock data={running} paused={paused} />
              ) : (
                <DigitField
                  digits={digits}
                  caret={caret}
                  onCaret={setCaret}
                  onDigit={typeDigit}
                  onBackspace={backspace}
                  disabled={mode === 'until'}
                  preview={mode === 'until' ? countdownDigits(seconds * 1000) : null}
                  onFocusMode={() => setMode('duration')}
                />
              )}
            </div>

            <p className="mt-2 text-center text-small text-bone-faint">
              {running ? (paused ? t('transport.pause') : t('timer.running')) : t('timer.hint')}
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
              <IconButton label={t('timer.shorten')} tone="outline" onClick={() => nudge(-1)}>
                <Minus size={14} />
              </IconButton>
              <IconButton label={t('timer.extend')} tone="outline" onClick={() => nudge(1)}>
                <Plus size={14} />
              </IconButton>
              <span className="mx-1 h-5 w-px bg-ink-600" />
              {PRESETS.map((value) => (
                <button
                  key={value}
                  type="button"
                  title={`${value} ${t('timer.minutesLabel')}`}
                  onMouseDown={refusePointerFocus}
                  onClick={() => {
                    setMode('duration');
                    setClock(value * 60);
                    setCaret(0);
                    if (running) update({ endsAt: Date.now() + value * 60_000, frozenMs: null });
                  }}
                  className="num h-row w-[44px] rounded-control border border-ink-600 text-base text-bone-soft transition-colors hover:border-signal-edge hover:text-signal"
                >
                  {value}
                </button>
              ))}
            </div>
          </section>

          {/* What the room will see. A countdown is mostly its caption, and the
              caption had no picture attached to it until now. */}
          <section>
            <h2 className="label mb-1.5">{t('timer.onScreen')}</h2>
            <CountdownPreview seconds={seconds} message={message} doneMessage={doneMessage} />
          </section>

          <section className="flex flex-col gap-3">
            {/* Nothing is written under the clock unless the operator puts it
                there: a countdown before the service and a countdown before the
                offering do not say the same thing. */}
            <Row label={t('timer.label')}>
              <Input
                value={message}
                onChange={(event) => {
                  setMessage(event.target.value);
                  if (running) update({ message: event.target.value });
                }}
                placeholder={t('timer.optional')}
                aria-label={t('timer.label')}
              />
            </Row>

            <Row label="">
              {SUGGESTIONS.map((key) => {
                const value = t(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onMouseDown={refusePointerFocus}
                    onClick={() => {
                      setMessage(value);
                      if (running) update({ message: value });
                    }}
                    className={clsx(
                      'h-6 rounded-control border px-2 text-small transition-colors',
                      message === value
                        ? 'border-signal-edge bg-signal-soft text-signal'
                        : 'border-ink-600 text-bone-dim hover:text-bone',
                    )}
                  >
                    {value}
                  </button>
                );
              })}
              {message && (
                <Button
                  size="sm"
                  onClick={() => {
                    setMessage('');
                    if (running) update({ message: '' });
                  }}
                >
                  {t('timer.clearText')}
                </Button>
              )}
            </Row>

            <Row label={t('timer.done')}>
              <Input
                value={doneMessage}
                onChange={(event) => {
                  setDoneMessage(event.target.value);
                  if (running) update({ doneMessage: event.target.value });
                }}
                placeholder={t('timer.optional')}
                aria-label={t('timer.done')}
              />
            </Row>
          </section>
        </div>
      </div>

      <PanelBar
        actions={
          <>
            <IconButton
              label={t('service.addTo')}
              tone="outline"
              disabled={seconds <= 0}
              onClick={() =>
                addCueToService(
                  countdownCue(seconds, undefined, {
                    countdownMessage: message.trim() || undefined,
                    countdownDone: doneMessage.trim() || undefined,
                  }),
                )
              }
            >
              <ListPlus size={14} />
            </IconButton>
            <Button tone="solid" icon={<Play size={12} />} disabled={seconds <= 0} onClick={start}>
              {running ? t('transport.restart') : t('timer.start')}
            </Button>
          </>
        }
      >
        {running && (
          <>
            <Button
              tone="outline"
              icon={paused ? <Play size={12} /> : <Pause size={12} />}
              onClick={togglePause}
            >
              {paused ? t('transport.play') : t('transport.pause')}
            </Button>
            <IconButton
              label={t('transport.restart')}
              tone="outline"
              onClick={() => update({ endsAt: Date.now() + seconds * 1000, frozenMs: null })}
            >
              <RotateCcw size={14} />
            </IconButton>
          </>
        )}
      </PanelBar>
    </div>
  );
}

/** A label and whatever controls belong to it, on one line. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="label w-[calc(124px*var(--ui-scale))] shrink-0">{label}</span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

/**
 * The clock, typed — four digits, each one its own place.
 *
 * It used to be two halves: clicking put you in "the minutes" or "the seconds"
 * and a digit was appended to whichever half you were in, so correcting the
 * first digit of 15:00 meant retyping all of it. Now the caret sits on one of
 * the four digits, exactly where it was clicked, and typing overwrites that
 * digit and steps right — so 7 · 3 · 0 still types straight through, arrows
 * walk along, and a single wrong digit is a single keystroke to fix. There is
 * still no box drawn around any of it: the caret says where you are, and the
 * clock stays a clock.
 */
function DigitField({
  digits,
  caret,
  onCaret,
  onDigit,
  onBackspace,
  disabled,
  preview,
  onFocusMode,
}: {
  digits: string;
  caret: number;
  onCaret(next: number): void;
  onDigit(digit: string): void;
  onBackspace(): void;
  disabled: boolean;
  preview: string | null;
  onFocusMode(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);

  if (preview !== null) {
    return (
      <div className="num px-4 py-1 text-[84px] font-medium leading-none tracking-tight text-bone-faint">
        {preview}
      </div>
    );
  }

  const showCaret = focused && !disabled;

  const pick = (index: number) => {
    if (disabled) onFocusMode();
    onCaret(index);
    ref.current?.focus();
  };

  return (
    <div
      ref={ref}
      role="textbox"
      tabIndex={0}
      aria-label={t('timer.setTime')}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onKeyDown={(event) => {
        if (/^\d$/.test(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          onDigit(event.key);
          return;
        }
        if (event.key === 'Backspace') {
          event.preventDefault();
          event.stopPropagation();
          onBackspace();
          return;
        }
        if (event.key === 'ArrowRight' || event.key === ':') {
          event.preventDefault();
          event.stopPropagation();
          onCaret(Math.min(caret + 1, 3));
          return;
        }
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          event.stopPropagation();
          onCaret(Math.max(caret - 1, 0));
          return;
        }
        // Tab out of the last digit rather than trapping the operator in the
        // clock; anywhere else it steps to the next place.
        if (event.key === 'Tab' && !event.shiftKey && caret < 3) {
          event.preventDefault();
          onCaret(caret + 1);
        }
      }}
      className="num flex cursor-text select-none items-baseline py-1 text-[84px] font-medium leading-none tracking-tight focus:outline-none"
    >
      <Digit value={digits[0]} active={caret === 0} caret={showCaret && caret === 0} onPick={() => pick(0)} />
      <Digit value={digits[1]} active={caret === 1} caret={showCaret && caret === 1} onPick={() => pick(1)} />
      <span className="px-1 text-bone-faint">:</span>
      <Digit value={digits[2]} active={caret === 2} caret={showCaret && caret === 2} onPick={() => pick(2)} />
      <Digit value={digits[3]} active={caret === 3} caret={showCaret && caret === 3} onPick={() => pick(3)} />
    </div>
  );
}

/**
 * One place of the clock.
 *
 * The place being typed into is underlined rather than being the only bright
 * one: dimming the other three broke the clock into pieces — "05:00" with a lit
 * 0 and a dull 5 does not read as five minutes at a glance, which is the one
 * thing this display has to do.
 */
function Digit({
  value,
  active,
  caret,
  onPick,
}: {
  value: string;
  active: boolean;
  caret: boolean;
  onPick(): void;
}) {
  return (
    <span
      role="presentation"
      onMouseDown={(event) => {
        refusePointerFocus(event);
        onPick();
      }}
      className={clsx(
        'cursor-text border-b-[3px] px-[1px] text-bone transition-colors',
        caret ? 'border-signal' : active ? 'border-ink-600' : 'border-transparent',
      )}
    >
      {value ?? '0'}
    </span>
  );
}

function RunningClock({ data, paused }: { data: CountdownSlideData; paused: boolean }) {
  const [, tick] = useState(0);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [paused]);

  const remaining = data.frozenMs ?? data.endsAt - Date.now();

  return (
    <p
      className="num py-1 text-[84px] font-medium leading-none tracking-tight"
      style={{ color: 'var(--onair)', opacity: paused ? 0.5 : 1 }}
    >
      {countdownDigits(remaining)}
    </p>
  );
}

/** The countdown slide itself, at the size it will be read. */
function CountdownPreview({
  seconds,
  message,
  doneMessage,
}: {
  seconds: number;
  message: string;
  doneMessage: string;
}) {
  const live = useOutput((s) => s.live);
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setScale(entry.contentRect.width / CANVAS_WIDTH),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // A still of what the slide would look like: the clock drawn at the duration
  // being set, rather than a second one counting down beside the real one.
  const state: OutputState = {
    ...live,
    black: false,
    freeze: false,
    slide: {
      kind: 'countdown',
      data: {
        // Frozen, so the preview is a still: `endsAt` is never read while
        // `frozenMs` is set, and leaving it at zero keeps this object stable
        // across renders instead of moving with the clock.
        endsAt: 0,
        frozenMs: Math.max(0, seconds) * 1000,
        message: message.trim(),
        doneMessage: doneMessage.trim(),
      },
    },
  };

  return (
    <div
      ref={ref}
      className="relative w-full overflow-hidden bg-black shadow-[inset_0_0_0_1px_var(--ink-600)]"
      style={{ aspectRatio: '16 / 9' }}
    >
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
    </div>
  );
}

// ── Time helpers ────────────────────────────────────────────────────────────

/** "HH:MM" for an `<input type="time">`. */
function clockValue(epochMs: number): string {
  const date = new Date(epochMs);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Seconds from now until "HH:MM" today, rolling into tomorrow if it has passed. */
function secondsUntil(value: string): number {
  const [hours, minutes] = value.split(':').map((part) => parseInt(part, 10));
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return 0;

  const target = new Date();
  target.setHours(hours, minutes, 0, 0);
  if (target.getTime() <= Date.now()) target.setDate(target.getDate() + 1);
  return Math.round((target.getTime() - Date.now()) / 1000);
}
