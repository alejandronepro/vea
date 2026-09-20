import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { ListPlus, Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import type { CountdownSlideData } from '../../../shared/types';
import { countdownCue } from '../../domain/deck';
import { addCueToService } from '../../state/actions';
import { useOutput } from '../../state/outputStore';
import { Button, IconButton, Input, PanelBar, Segmented } from '../../ui';
import { t } from '../../lib/i18n';
import { countdownDigits } from '../../lib/util';

const PRESETS = [1, 3, 5, 10, 15, 30];

/** Ready-made lines, because the same three notices cover almost every week. */
const SUGGESTIONS = ['timer.suggestStart', 'timer.suggestReturn', 'timer.suggestEnds'] as const;

type Mode = 'duration' | 'until';
/** Which half of the clock the caret is in. */
type TimeField = 'minutes' | 'seconds';

/**
 * The countdown.
 *
 * It is driven straight from this panel rather than through a cue, because the
 * operator needs to pause and extend it while people are still arriving — the
 * one piece of content whose timing changes after it is already on screen.
 *
 * The clock is typed, not chosen from a list: a countdown is as often "seven
 * and a half minutes until the offering" as it is a round five. Presets are
 * still there for when it is a round five.
 */
export function TimerPanel() {
  const live = useOutput((s) => s.live);
  const send = useOutput((s) => s.send);

  const [mode, setMode] = useState<Mode>('duration');
  const [minutes, setMinutes] = useState('05');
  const [secs, setSecs] = useState('00');
  const [field, setField] = useState<TimeField>('minutes');
  const [until, setUntil] = useState(() => clockValue(Date.now() + 15 * 60_000));
  const [message, setMessage] = useState('');
  const [doneMessage, setDoneMessage] = useState('');

  /**
   * True until the first digit lands in a field the caret has just moved to,
   * so clicking the seconds and typing 4 gives four seconds rather than
   * appending a 4 to whatever was already there.
   */
  const fresh = useRef(true);

  const running = live.slide.kind === 'countdown' ? live.slide.data : null;
  const paused = running !== null && running.frozenMs !== null;

  const typed = (parseInt(minutes, 10) || 0) * 60 + (parseInt(secs, 10) || 0);
  const seconds = mode === 'until' ? secondsUntil(until) : typed;

  const goTo = (next: TimeField) => {
    fresh.current = true;
    setField(next);
  };

  /** Write a whole duration back into the two fields. */
  const setClock = (total: number) => {
    const clamped = Math.max(0, Math.min(99 * 60 + 59, Math.round(total)));
    setMinutes(String(Math.floor(clamped / 60)).padStart(2, '0'));
    setSecs(String(clamped % 60).padStart(2, '0'));
  };

  const typeDigit = (digit: string) => {
    if (field === 'minutes') {
      const next = fresh.current ? digit : (minutes + digit).slice(-2);
      fresh.current = false;
      setMinutes(next);
      // Two digits fill the field, so the caret moves on by itself and
      // "1 0 3 0" types ten minutes thirty without touching Tab.
      if (next.length >= 2) goTo('seconds');
      return;
    }
    const next = fresh.current ? digit : (secs + digit).slice(-2);
    fresh.current = false;
    setSecs(next);
  };

  const backspace = () => {
    fresh.current = false;
    if (field === 'minutes') setMinutes((value) => value.slice(0, -1) || '0');
    else setSecs((value) => value.slice(0, -1) || '0');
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
        <div className="mx-auto flex max-w-[560px] flex-col items-center gap-5 px-6 py-7">
          {/* The clock itself, in the same numerals as the screen — and, when
              nothing is running, typed straight into. */}
          {running ? (
            <RunningClock data={running} paused={paused} />
          ) : (
            <DigitField
              minutes={minutes}
              seconds={secs}
              field={field}
              onField={goTo}
              onDigit={typeDigit}
              onBackspace={backspace}
              disabled={mode === 'until'}
              preview={mode === 'until' ? countdownDigits(seconds * 1000) : null}
              onFocusMode={() => setMode('duration')}
            />
          )}

          <div className="flex items-center gap-1.5">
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
                onClick={() => {
                  setMode('duration');
                  setClock(value * 60);
                  goTo('minutes');
                  if (running) update({ endsAt: Date.now() + value * 60_000, frozenMs: null });
                }}
                className="num h-row w-[42px] rounded-control border border-ink-600 text-base text-bone-soft transition-colors hover:border-signal-edge hover:text-signal"
              >
                {value}
              </button>
            ))}
          </div>

          <div className="flex w-full flex-col gap-3">
            {/* A countdown is either "ten more minutes" or "until eleven
                o'clock", and an operator setting up before a service usually
                means the second one. */}
            <Row label={t('timer.counts')}>
              <Segmented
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
                  className="num w-[124px]"
                />
              )}
            </Row>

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
          </div>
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
        {running ? (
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
            <span className="text-small text-bone-dim">
              {paused ? t('transport.pause') : t('timer.running')}
            </span>
          </>
        ) : (
          <span className="text-small text-bone-faint">{t('timer.hint')}</span>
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
 * The clock, typed.
 *
 * Minutes and seconds are two fields, not one four-digit run: clicking the
 * seconds puts the caret in the seconds, which is what anyone who has set a
 * microwave or an alarm expects. Each field takes two digits and hands over to
 * the next, so 7 · 3 · 0 still reads as seven minutes thirty typed straight
 * through. There is no box drawn around any of it — the caret says where you
 * are, and the clock stays a clock.
 */
function DigitField({
  minutes,
  seconds,
  field,
  onField,
  onDigit,
  onBackspace,
  disabled,
  preview,
  onFocusMode,
}: {
  minutes: string;
  seconds: string;
  field: TimeField;
  onField(next: TimeField): void;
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
        if (event.key === ':' || event.key === 'ArrowRight' || event.key === 'Tab') {
          if (field === 'seconds' && event.key === 'Tab') return;
          event.preventDefault();
          event.stopPropagation();
          onField('seconds');
          return;
        }
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          event.stopPropagation();
          onField('minutes');
        }
      }}
      className="num flex cursor-text select-none items-baseline px-4 py-1 text-[84px] font-medium leading-none tracking-tight focus:outline-none"
    >
      <Digits
        value={minutes}
        active={field === 'minutes'}
        caret={showCaret && field === 'minutes'}
        onPick={() => {
          if (disabled) onFocusMode();
          onField('minutes');
          ref.current?.focus();
        }}
      />
      <span className="px-1 text-bone-faint">:</span>
      <Digits
        value={seconds}
        active={field === 'seconds'}
        caret={showCaret && field === 'seconds'}
        onPick={() => {
          if (disabled) onFocusMode();
          onField('seconds');
          ref.current?.focus();
        }}
      />
    </div>
  );
}

/** One half of the clock. The half being typed into is the brighter one. */
function Digits({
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
        event.preventDefault();
        onPick();
      }}
      className={clsx('transition-colors', active ? 'text-bone' : 'text-bone-dim')}
    >
      {value.padStart(2, '0')}
      {caret && <span className="caret" aria-hidden />}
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
    <div className="px-4 py-1 text-center">
      <p
        className="num text-[84px] font-medium leading-none tracking-tight"
        style={{ color: 'var(--onair)', opacity: paused ? 0.5 : 1 }}
      >
        {countdownDigits(remaining)}
      </p>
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
