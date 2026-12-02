import { useEffect, useMemo, useState } from 'react';
import { clsx } from 'clsx';
import { Check, Play, Square, Timer } from 'lucide-react';
import type { Cue, MessageSlideData } from '../../../shared/types';
import { countdownUntilCue, messageCue, presetStyle } from '../../domain/deck';
import { MESSAGE_TEMPLATES, pick } from '../../domain/messageTemplates';
import { msUntil, useAnnouncementLoop } from '../../state/announcementLoop';
import { useLibrary } from '../../state/libraryStore';
import { useUi } from '../../state/uiStore';
import { Button, Input, Toggle } from '../../ui';
import { t } from '../../lib/i18n';
import { MiniSlide } from './PickList';

type Style = Omit<MessageSlideData, 'text'>;
interface Item {
  id: string;
  name: string;
  text: string;
  style: Style;
}

const DEFAULT_IDS = ['t:welcome', 't:phones'];
const SECONDS = [6, 8, 12, 20];

/**
 * Avisos en bucle: the notices that run on the screen while people come in.
 *
 * Tick the notices, say how long each stays and until when, and press Empezar.
 * Saved notices come first, then the templates, so a church that has saved
 * nothing can still run "Bienvenidos" and "Silencie su teléfono" in a minute.
 */
export function AnnouncementLoop() {
  const presets = useLibrary((s) => s.presets);
  const services = useLibrary((s) => s.services);
  const activeServiceId = useLibrary((s) => s.activeServiceId);
  const stored = useUi((s) => s.panels.messages);
  const setPanel = useUi((s) => s.setPanel);
  const loop = useAnnouncementLoop();

  const serviceTime = services.find((s) => s.id === activeServiceId)?.time ?? '';
  const ids = stored.loopIds ?? DEFAULT_IDS;
  const seconds = stored.loopSeconds ?? 8;
  const until = stored.loopUntil ?? serviceTime;
  const withCountdown = stored.loopCountdown ?? true;

  const items: Item[] = useMemo(
    () => [
      ...presets.map((preset) => ({ id: `p:${preset.id}`, name: preset.name, text: preset.text, style: presetStyle(preset) })),
      ...MESSAGE_TEMPLATES.map((template) => ({
        id: `t:${template.id}`,
        name: pick(template.name),
        text: pick(template.text),
        style: template.style,
      })),
    ],
    [presets],
  );
  const chosen = ids.map((id) => items.find((item) => item.id === id)).filter((item): item is Item => !!item);

  const toggle = (id: string) =>
    setPanel('messages', { loopIds: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] });

  // The time left repaints every second while there is a start time.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [until]);
  const left = until ? msUntil(until) : null;

  const start = () => {
    const cues: Cue[] = chosen.map((item) => messageCue(item.text, item.style));
    // The countdown takes a turn between rounds, so people see how long is left.
    if (withCountdown && left !== null) cues.push(countdownUntilCue(until));
    loop.start(cues, seconds, left !== null ? until : '');
  };

  return (
    <div className="flex min-h-0 flex-1" data-loop-panel>
      <div className="rule-r flex w-[min(420px,48%)] min-h-0 flex-col">
        <p className="px-3 pb-1.5 pt-3 text-small text-bone-dim">{t('loop.pick')}</p>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" data-loop-items>
          {items.map((item) => {
            const on = ids.includes(item.id);
            const order = ids.indexOf(item.id) + 1;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => toggle(item.id)}
                  aria-pressed={on}
                  className={clsx(
                    'flex w-full items-center gap-3 rounded-control px-2 py-1.5 text-left transition-colors',
                    on ? 'bg-signal-soft' : 'hover:bg-ink-800',
                  )}
                >
                  <span
                    className={clsx(
                      'num flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-micro',
                      on ? 'bg-signal text-ink-900' : 'border border-ink-500 text-transparent',
                    )}
                  >
                    {on ? order : <Check size={10} />}
                  </span>
                  <MiniSlide width={64} patch={{ slide: { kind: 'message', data: { ...item.style, text: item.text } } }} />
                  <span className="min-w-0 flex-1">
                    <span className={clsx('block truncate text-base', on ? 'text-bone' : 'text-bone-dim')}>{item.name}</span>
                    <span className="block truncate text-small text-bone-faint">{item.text}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <section className="flex flex-col gap-3 rounded-panel border border-ink-600 bg-ink-850 px-4 py-3.5">
          <div className="flex flex-col gap-1.5">
            <span className="label">{t('loop.each')}</span>
            <div className="flex flex-wrap gap-1.5">
              {SECONDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setPanel('messages', { loopSeconds: value })}
                  className={clsx(
                    'num h-7 rounded-control border px-2.5 text-small',
                    value === seconds ? 'border-signal-edge bg-signal-soft text-signal' : 'border-ink-600 text-bone-dim hover:text-bone',
                  )}
                >
                  {value} s
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="label">{t('loop.until')}</span>
            <div className="flex items-center gap-3">
              <Input
                type="time"
                value={until}
                onChange={(event) => setPanel('messages', { loopUntil: event.target.value })}
                className="w-32"
                aria-label={t('loop.until')}
              />
              <span className="text-small text-bone-dim" data-loop-left>
                {!until ? t('loop.noEnd') : left === null ? t('loop.passed') : `${t('loop.startsIn')} ${minutes(left)}`}
              </span>
            </div>
          </div>
          <Toggle
            checked={withCountdown}
            onChange={(value) => setPanel('messages', { loopCountdown: value })}
            label={t('loop.countdown')}
            hint={t('loop.countdownHint')}
            disabled={left === null}
          />
        </section>

        <div className="flex items-center gap-3">
          {loop.running ? (
            <Button tone="outline" icon={<Square size={12} />} onClick={() => loop.stop()} data-loop-stop>
              {t('loop.stop')}
            </Button>
          ) : (
            <Button tone="solid" icon={<Play size={13} />} onClick={start} disabled={chosen.length === 0} data-loop-start>
              {t('loop.start')}
            </Button>
          )}
          <p className="min-w-0 flex-1 text-small text-bone-dim">
            {loop.running
              ? `${t('loop.showing')} ${Math.min(loop.index + 1, loop.cues.length)} ${t('settings.hymnOf')} ${loop.cues.length}`
              : chosen.length === 0
                ? t('loop.none')
                : `${chosen.length} ${chosen.length === 1 ? t('loop.notice') : t('loop.notices')}${withCountdown && left !== null ? ` + ${t('loop.clock')}` : ''}`}
          </p>
        </div>
        <p className="flex items-start gap-2 text-small leading-snug text-bone-faint">
          <Timer size={13} className="mt-0.5 shrink-0" />
          {t('loop.hint')}
        </p>
      </div>
    </div>
  );
}

function minutes(ms: number): string {
  const total = Math.ceil(ms / 60000);
  if (total < 60) return `${total} min`;
  return `${Math.floor(total / 60)} h ${total % 60} min`;
}
