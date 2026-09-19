import { useState } from 'react';
import { ListPlus, Pause, Play, RotateCcw } from 'lucide-react';
import type { CountdownSlideData } from '../../../shared/types';
import { countdownCue } from '../../domain/deck';
import { addCueToService } from '../../state/actions';
import { useOutput } from '../../state/outputStore';
import { Button, Field, IconButton, Input } from '../../ui';
import { t } from '../../lib/i18n';
import { countdownDigits } from '../../lib/util';

const PRESETS = [1, 3, 5, 10, 15, 30];

/**
 * The pre-service countdown.
 *
 * It is driven straight from this panel rather than through a cue, because the
 * operator needs to pause and extend it while people are still arriving — the
 * one piece of content whose timing changes after it is already on screen.
 */
export function TimerPanel() {
  const live = useOutput((s) => s.live);
  const send = useOutput((s) => s.send);

  const [minutes, setMinutes] = useState(5);
  const [message, setMessage] = useState(t('timer.labelDefault'));
  const [doneMessage, setDoneMessage] = useState(t('timer.doneDefault'));

  const running = live.slide.kind === 'countdown' ? live.slide.data : null;
  const paused = running?.frozenMs !== null && running !== null;

  const start = (mins: number) => {
    setMinutes(mins);
    send(
      {
        kind: 'countdown',
        data: {
          endsAt: Date.now() + mins * 60_000,
          frozenMs: null,
          message: message.trim(),
          doneMessage: doneMessage.trim(),
        },
      },
      `${t('nav.timer')} ${mins} min`,
    );
  };

  const update = (patch: Partial<CountdownSlideData>) => {
    if (!running) return;
    send({ kind: 'countdown', data: { ...running, ...patch } }, `${t('nav.timer')}`);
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

  return (
    <div className="flex h-full min-h-0 flex-col items-center justify-center gap-6 p-6">
      {/* The clock itself is the focal point — the same numerals as the screen,
          so what the operator reads here is what the congregation reads there. */}
      <div className="text-center">
        <p
          className="num text-[76px] font-medium leading-none tracking-tight"
          style={{ color: running ? 'var(--onair)' : 'var(--bone-faint)' }}
        >
          {running
            ? countdownDigits(running.frozenMs ?? running.endsAt - Date.now())
            : countdownDigits(minutes * 60_000)}
        </p>
        {running && (
          <p className="mt-2 text-small text-bone-dim">
            {paused ? t('transport.pause') : t('timer.running')}
          </p>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        {PRESETS.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => start(value)}
            className="num h-9 w-12 rounded-control border border-ink-600 text-mid text-bone-soft transition-colors hover:border-signal-edge hover:text-signal"
          >
            {value}
          </button>
        ))}

        <div className="mx-1.5 h-7 w-px bg-ink-600" />

        {running ? (
          <>
            <IconButton
              label={paused ? t('transport.play') : t('transport.pause')}
              tone="outline"
              className="h-9 w-9"
              onClick={togglePause}
            >
              {paused ? <Play size={14} /> : <Pause size={14} />}
            </IconButton>
            <IconButton
              label={t('transport.restart')}
              tone="outline"
              className="h-9 w-9"
              onClick={() => start(minutes)}
            >
              <RotateCcw size={14} />
            </IconButton>
          </>
        ) : (
          <Button tone="solid" icon={<Play size={12} />} onClick={() => start(minutes)}>
            {t('timer.start')}
          </Button>
        )}

        <IconButton
          label={t('service.addTo')}
          tone="outline"
          className="h-9 w-9"
          onClick={() => addCueToService(countdownCue(minutes * 60))}
        >
          <ListPlus size={14} />
        </IconButton>
      </div>

      <div className="grid w-full max-w-[520px] grid-cols-2 gap-3">
        <Field label={t('timer.label')}>
          <Input
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              if (running) update({ message: event.target.value });
            }}
            aria-label={t('timer.label')}
          />
        </Field>
        <Field label={t('timer.done')}>
          <Input
            value={doneMessage}
            onChange={(event) => {
              setDoneMessage(event.target.value);
              if (running) update({ doneMessage: event.target.value });
            }}
            aria-label={t('timer.done')}
          />
        </Field>
      </div>
    </div>
  );
}
