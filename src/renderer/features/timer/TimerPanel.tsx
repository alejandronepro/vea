import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Minus, Pause, Play, Plus, RotateCcw, Sunset, X } from 'lucide-react';
import type {
  CountdownSlideData,
  CountdownStyle,
  MessageAlign,
  MessageScrim,
  MessageVAlign,
  OutputState,
} from '../../../shared/types';
import { DEFAULT_COUNTDOWN_STYLE } from '../../../shared/schema';
import { countdownCue, countdownUntilCue } from '../../domain/deck';
import { addCueToService } from '../../state/actions';
import { stopTrack } from '../../state/hymnAudio';
import { useOutput } from '../../state/outputStore';
import { usePlayback } from '../../state/playbackStore';
import { useUi } from '../../state/uiStore';
import { useSettings } from '../../state/settingsStore';
import { clockOf, sabbathSunsets } from '../../domain/sunset';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../../output/OutputCanvas';
import { Button, IconButton, Input, PanelBar, refusePointerFocus, Segmented, Select } from '../../ui';
import { AddToProgram } from '../services/AddToProgram';
import { t, type MessageKey } from '../../lib/i18n';
import { clockTarget, countdownDigits } from '../../lib/util';

const PRESETS = [1, 3, 5, 10, 15, 30];

/**
 * Ready-made lines.
 *
 * Almost every countdown a church runs is one of these, and typing "El culto
 * comienza en" on a Saturday morning with the room filling up is work nobody
 * should have to do twice. Both fields get a set: what stands under the clock
 * while it runs, and what replaces it when it reaches zero.
 */
const SUGGESTIONS = [
  'timer.suggestStart',
  'timer.suggestReturn',
  'timer.suggestEnds',
  'timer.suggestOffering',
  'timer.suggestPrayer',
  'timer.suggestClass',
  'timer.suggestMusic',
] as const;

const DONE_SUGGESTIONS = [
  'timer.doneSuggestBegin',
  'timer.doneSuggestWelcome',
  'timer.doneSuggestReturn',
  'timer.doneSuggestSilence',
] as const;

/** Colours worth one click. `null` follows the slide theme. */
const COLOURS: { value: string | null; label: string; swatch: string }[] = [
  { value: null, label: 'Del tema', swatch: 'var(--bone)' },
  { value: '#FFFFFF', label: 'Blanco', swatch: '#FFFFFF' },
  { value: '#F5A623', label: 'Ámbar', swatch: '#F5A623' },
  { value: '#35C6C0', label: 'Turquesa', swatch: '#35C6C0' },
  { value: '#FF4A35', label: 'Rojo', swatch: '#FF4A35' },
  { value: '#111111', label: 'Negro', swatch: '#111111' },
];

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
  const style = { ...DEFAULT_COUNTDOWN_STYLE, ...(stored.style ?? {}) };
  const setMode = (value: Mode) => setPanel('timer', { mode: value });
  const setMessage = (value: string) => setPanel('timer', { message: value });
  const setDoneMessage = (value: string) => setPanel('timer', { doneMessage: value });

  // The four digits of the clock, as one string: "MMSS". Holding it this way is
  // what lets the caret sit on any one of them.
  const digits = (stored.minutes.padStart(2, '0') + stored.seconds.padStart(2, '0')).slice(0, 4);
  const setDigits = (next: string) =>
    setPanel('timer', { minutes: next.slice(0, 2), seconds: next.slice(2, 4) });

  const [caret, setCaret] = useState(0);
  // The start of the service is the same hour every week, so it is kept.
  const [fallbackUntil] = useState(() => clockValue(Date.now() + 15 * 60_000));
  const until = stored.until || fallbackUntil;
  const setUntil = (value: string) => setPanel('timer', { until: value });

  const running = live.slide.kind === 'countdown' ? live.slide.data : null;
  const paused = running !== null && running.frozenMs !== null;

  // An "until" clock counts down on its own, so the panel has to repaint while
  // it waits to be started.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (mode !== 'until' || running) return;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [mode, running]);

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
    // A hymn left playing would keep singing under the clock, and its slides
    // would follow the music straight back over it. A one-off pick ends; a
    // running service keeps its place and only loses the recording.
    const playback = usePlayback.getState();
    if (!playback.live) playback.stop();
    else stopTrack();
    send(
      {
        kind: 'countdown',
        data: {
          ...style,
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

  /** A look change lands on the clock already running, not just on the next one. */
  const setStyle = <K extends keyof CountdownStyle>(key: K, value: CountdownStyle[K]) => {
    setPanel('timer', { style: { ...style, [key]: value } });
    update({ [key]: value } as Partial<CountdownSlideData>);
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

  const pickMessage = (value: string) => {
    setMessage(value);
    if (running) update({ message: value });
  };
  const pickDone = (value: string) => {
    setDoneMessage(value);
    if (running) update({ doneMessage: value });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/*
       * Two columns, so the whole countdown fits without scrolling: on the
       * left what is set (the clock and its two lines of text), on the right
       * what the room will see and how it looks. The scroll stays only as a
       * fallback for a very small window.
       */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-4 p-4 min-[900px]:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]" data-countdown-layout>
          <div className="flex min-w-0 flex-col gap-3">
            <SunsetRow
              onPick={(time) => {
                setMode('until');
                setUntil(time);
              }}
            />
            <section className="rounded-panel border border-ink-600 bg-ink-850 px-4 py-3">
              <div className="flex flex-wrap items-center justify-center gap-2">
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

              <div className="mt-1 flex justify-center">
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

              <p className="text-center text-small text-bone-faint">
                {running
                  ? paused
                    ? t('transport.pause')
                    : t('timer.running')
                  : mode === 'until'
                    ? t('timer.untilHint')
                    : t('timer.hint')}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1">
                <IconButton label={t('timer.shorten')} tone="outline" size="sm" onClick={() => nudge(-1)}>
                  <Minus size={13} />
                </IconButton>
                <IconButton label={t('timer.extend')} tone="outline" size="sm" onClick={() => nudge(1)}>
                  <Plus size={13} />
                </IconButton>
                <span className="mx-1 h-4 w-px bg-ink-600" />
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
                    className="num h-6 min-w-[40px] whitespace-nowrap rounded-control border border-ink-600 px-1.5 text-small text-bone-soft transition-colors hover:border-signal-edge hover:text-signal"
                  >
                    {value} min
                  </button>
                ))}
              </div>
            </section>

            {/* The two lines. Ready-made wordings are one menu beside each
                field instead of two rows of chips under it. */}
            <section className="flex flex-col gap-2.5">
              <TextRow label={t('timer.label')}>
                <ClearableInput value={message} label={t('timer.label')} onChange={pickMessage} />
                <Templates keys={SUGGESTIONS} value={message} onPick={pickMessage} />
              </TextRow>
              <TextRow label={t('timer.done')}>
                <ClearableInput value={doneMessage} label={t('timer.done')} onChange={pickDone} />
                <Templates keys={DONE_SUGGESTIONS} value={doneMessage} onPick={pickDone} />
              </TextRow>
            </section>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <CountdownPreview
              seconds={seconds}
              message={message}
              doneMessage={doneMessage}
              style={style}
            />

            {/* How the clock looks, in short rows under the picture it changes. */}
            <section className="flex flex-col gap-1.5" data-countdown-look>
              <div className="flex items-center gap-2.5">
                <h2 className="label">{t('timer.look')}</h2>
                <div className="h-px flex-1 bg-ink-600" />
                <IconButton
                  label={t('timer.resetLook')}
                  size="sm"
                  onClick={() => {
                    setPanel('timer', { style: DEFAULT_COUNTDOWN_STYLE });
                    update(DEFAULT_COUNTDOWN_STYLE);
                  }}
                >
                  <RotateCcw size={12} />
                </IconButton>
              </div>

              <Row label={t('timer.position')}>
                <Segmented
                  size="sm"
                  value={style.vAlign}
                  onChange={(value: MessageVAlign) => setStyle('vAlign', value)}
                  options={[
                    { value: 'top', label: t('messages.top') },
                    { value: 'middle', label: t('messages.middle') },
                    { value: 'bottom', label: t('messages.bottom') },
                  ]}
                />
                <Segmented
                  size="sm"
                  value={style.align}
                  onChange={(value: MessageAlign) => setStyle('align', value)}
                  options={[
                    { value: 'left', label: t('messages.alignLeft') },
                    { value: 'center', label: t('messages.alignCenter') },
                    { value: 'right', label: t('messages.alignRight') },
                  ]}
                />
              </Row>

              <Row label={t('timer.colour')}>
                <Swatches value={style.color ?? null} onPick={(value) => setStyle('color', value)} />
              </Row>

              <Row label={t('timer.warnColour')}>
                <Swatches
                  value={style.warnColor ?? null}
                  onPick={(value) => setStyle('warnColor', value)}
                />
              </Row>

              <Row label={t('timer.size')}>
                <input
                  type="range"
                  min={0.5}
                  max={1.5}
                  step={0.05}
                  value={style.scale}
                  aria-label={t('timer.size')}
                  onChange={(event) => setStyle('scale', Number(event.target.value))}
                  className="h-1 w-[110px] cursor-pointer accent-[var(--signal)]"
                />
                <span className="num w-[38px] text-small text-bone-dim">
                  {Math.round(style.scale * 100)}%
                </span>
                <Segmented
                  size="sm"
                  value={style.messagePlacement}
                  onChange={(value: 'above' | 'below') => setStyle('messagePlacement', value)}
                  options={[
                    { value: 'above', label: t('timer.captionAbove') },
                    { value: 'below', label: t('timer.captionBelow') },
                  ]}
                />
              </Row>

              <Row label={t('timer.scrim')}>
                <Segmented
                  size="sm"
                  value={style.scrim}
                  onChange={(value: MessageScrim) => setStyle('scrim', value)}
                  options={[
                    { value: 'none', label: t('messages.scrimNone') },
                    { value: 'shade', label: t('messages.scrimShade') },
                    { value: 'solid', label: t('messages.scrimSolid') },
                    { value: 'accent', label: t('messages.scrimAccent') },
                  ]}
                />
              </Row>
            </section>
          </div>
        </div>
      </div>

      <PanelBar
        actions={
          <>
            <AddToProgram
              disabled={mode === 'until' ? clockTarget(until) === null : seconds <= 0}
              onAdd={() =>
                {
                  const options = {
                    countdownMessage: message.trim() || undefined,
                    countdownDone: doneMessage.trim() || undefined,
                    countdownStyle: style,
                  };
                  // An "until" countdown keeps its hour in the service, not
                  // the minutes left at the moment it was added.
                  addCueToService(
                    mode === 'until'
                      ? countdownUntilCue(until, options)
                      : countdownCue(seconds, undefined, options),
                  );
                }
              }
            />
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

/** A text field with the way out built into it. */
function ClearableInput({
  value,
  label,
  onChange,
}: {
  value: string;
  label: string;
  onChange(value: string): void;
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t('timer.optional')}
        aria-label={label}
        className={value ? 'pr-8' : undefined}
      />
      {value && (
        <IconButton
          label={t('timer.removeText')}
          size="sm"
          className="absolute right-1 top-1/2 -translate-y-1/2"
          onClick={() => onChange('')}
        >
          <X size={12} />
        </IconButton>
      )}
    </div>
  );
}

/** Ready-made wordings, as one small menu beside the field. */
function Templates({
  keys,
  value,
  onPick,
}: {
  keys: readonly MessageKey[];
  value: string;
  onPick(value: string): void;
}) {
  const texts = keys.map((key) => t(key));
  return (
    <Select
      aria-label={t('timer.templates')}
      title={t('timer.templates')}
      value={texts.includes(value) ? value : ''}
      onChange={(event) => event.target.value && onPick(event.target.value)}
      className="!h-[var(--row)] !w-[calc(124px*var(--ui-scale))] shrink-0 text-small"
    >
      <option value="">{t('timer.templates')}</option>
      {texts.map((text) => (
        <option key={text} value={text}>
          {text}
        </option>
      ))}
    </Select>
  );
}

/** A row of colours. The first one means "whatever the theme says". */
function Swatches({
  value,
  onPick,
}: {
  value: string | null;
  onPick(value: string | null): void;
}) {
  return (
    <>
      {COLOURS.map((colour) => (
        <button
          key={colour.label}
          type="button"
          title={colour.label}
          aria-label={colour.label}
          aria-pressed={value === colour.value}
          onMouseDown={refusePointerFocus}
          onClick={() => onPick(colour.value)}
          className={clsx(
            'flex h-7 w-6 items-center justify-center rounded-control border-2 transition-colors',
            value === colour.value ? 'border-signal' : 'border-transparent',
          )}
        >
          <span
            className="block h-3.5 w-3.5 rounded-full border border-ink-500"
            style={{ background: colour.swatch }}
          />
        </button>
      ))}
    </>
  );
}

/** A text field with its label above it and its ready-made lines beside it. */
function TextRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="label">{label}</span>
      <div className="flex min-w-0 items-center gap-1.5">{children}</div>
    </div>
  );
}

/** A label and whatever controls belong to it, on one line. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="label w-[calc(112px*var(--ui-scale))] shrink-0 leading-tight">{label}</span>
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
      <div className="num px-4 py-1 text-[60px] font-medium leading-none tracking-tight text-bone-faint">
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
      className="num flex cursor-text select-none items-baseline py-1 text-[60px] font-medium leading-none tracking-tight focus:outline-none"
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
      className="num py-1 text-[60px] font-medium leading-none tracking-tight"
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
  style,
}: {
  seconds: number;
  message: string;
  doneMessage: string;
  style: CountdownStyle;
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
        ...style,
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

/** Seconds from now until "HH:MM" next falls; zero once it has just gone. */
function secondsUntil(value: string): number {
  const target = clockTarget(value);
  return target === null ? 0 : Math.max(0, Math.round((target - Date.now()) / 1000));
}

/**
 * Friday's and Saturday's sunset, for the church set in Ajustes. A tap sets a
 * countdown to it: the Sabbath opens and closes at sunset, and "Faltan 12
 * minutos para la puesta del sol" is a countdown churches already run by hand.
 */
function SunsetRow({ onPick }: { onPick(time: string): void }) {
  const location = useSettings((s) => s.settings.churchLocation ?? null);
  const language = useSettings((s) => (s.settings.language === 'en' ? 'en' : 'es'));
  const setTab = useUi((s) => s.setTab);
  if (!location) {
    return (
      <p data-sunset="unset" className="flex items-center gap-2 rounded-panel border border-dashed border-ink-600 px-3 py-2 text-small text-bone-dim">
        <Sunset size={14} className="shrink-0 text-bone-faint" />
        <span className="min-w-0 flex-1">{t('sunset.unset')}</span>
        <button type="button" className="shrink-0 text-signal underline-offset-2 hover:underline" onClick={() => setTab('settings')}>
          {t('sunset.set')}
        </button>
      </p>
    );
  }
  const { friday, saturday, fridayDay, saturdayDay } = sabbathSunsets(location.lat, location.lon);
  const now = Date.now();
  const time = (d: Date) => d.toLocaleTimeString(language, { hour: 'numeric', minute: '2-digit', hour12: true });
  const day = (d: Date) => d.toLocaleDateString(language, { weekday: 'long' });
  const rows = [
    { day: fridayDay, at: friday },
    { day: saturdayDay, at: saturday },
  ].filter((row): row is { day: Date; at: Date } => !!row.at);
  return (
    <section data-sunset="set" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-panel border border-ink-600 bg-ink-850 px-4 py-2.5">
      <span className="flex items-center gap-2 text-small font-semibold text-bone">
        <Sunset size={14} className="text-stage" />
        {t('sunset.title')}
      </span>
      {rows.map((row) => {
        const soon = row.at.getTime() > now && row.at.getTime() - now < 24 * 3_600_000;
        return (
          <button
            key={row.day.toISOString()}
            type="button"
            title={t('sunset.pickHint')}
            disabled={row.at.getTime() <= now}
            onClick={() => onPick(clockOf(row.at))}
            className={clsx(
              'flex items-baseline gap-1.5 rounded-control border px-2.5 py-1 text-small transition-colors disabled:opacity-50',
              soon ? 'border-signal-edge text-bone hover:bg-signal-soft' : 'border-ink-600 text-bone-dim hover:text-bone',
            )}
          >
            <span className="first-letter:uppercase">{day(row.day)}</span>
            <span className="num font-semibold">{time(row.at)}</span>
          </button>
        );
      })}
    </section>
  );
}
