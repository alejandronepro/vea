import { useState } from 'react';
import { clsx } from 'clsx';
import { Check, Play, X } from 'lucide-react';
import type { TickerPosition, TickerSpeed } from '../../../shared/types';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { tickerLines } from '../../output/OutputCanvas';
import { Button, Input, Segmented, Textarea } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * The announcements ticker.
 *
 * It is not a slide: it crawls over whatever is on screen, so the operator can
 * keep a hymn or a sermon deck up and still tell the room about Wednesday's
 * prayer meeting. While it is on air the words are a draft until Update is
 * pressed, so half-typed notices never reach the screen.
 */
export function TickerControl() {
  const ticker = useSettings((s) => s.settings.ticker);
  const setTicker = useOutput((s) => s.setTicker);
  const [draft, setDraft] = useState(ticker.text);

  const ready = tickerLines(draft).length > 0;
  const changed = draft !== ticker.text;
  const count = tickerLines(draft).length;

  return (
    <section className="rule-t shrink-0 p-2.5">
      <div
        className={clsx(
          'flex flex-col gap-2.5 rounded-panel border p-2.5 transition-colors duration-150',
          ticker.show ? 'border-onair-edge bg-onair-soft' : 'border-ink-600 bg-ink-800',
        )}
      >
        <header className="flex h-5 items-center gap-2">
          <h2 className="label truncate">{t('ticker.title')}</h2>
          {ticker.show && (
            <span className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap text-micro font-bold uppercase tracking-[0.06em] text-onair">
              <span className="lamp h-1.5 w-1.5 rounded-full bg-onair" />
              {t('ticker.onAir')}
            </span>
          )}
        </header>

        <Input
          value={ticker.label ?? ''}
          onChange={(event) => setTicker({ label: event.target.value })}
          placeholder={t('ticker.labelPlaceholder')}
          aria-label={t('ticker.label')}
          title={t('ticker.label')}
          maxLength={24}
          className="!h-7 font-semibold uppercase tracking-[0.06em]"
        />

        <div className="relative">
          <Textarea
            rows={3}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              // Off air, the words are saved as they are typed.
              if (!ticker.show) setTicker({ text: event.target.value });
            }}
            placeholder={t('ticker.placeholder')}
            aria-label={t('ticker.title')}
            className="w-full leading-[1.5]"
          />
          {count > 0 && (
            <span className="pointer-events-none absolute bottom-1.5 right-2 text-micro text-bone-faint">
              {count === 1 ? t('ticker.one') : `${count} ${t('ticker.many')}`}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-micro text-bone-faint">{t('ticker.position')}</span>
          <Segmented<TickerPosition>
            size="sm"
            className="w-full [&>button]:flex-1"
            value={ticker.position}
            onChange={(position) => setTicker({ position })}
            options={[
              { value: 'top', label: t('ticker.top') },
              { value: 'bottom', label: t('ticker.bottom') },
            ]}
          />
          <span className="mt-1 text-micro text-bone-faint">{t('ticker.speed')}</span>
          <Segmented<TickerSpeed>
            size="sm"
            className="w-full [&>button]:flex-1"
            value={ticker.speed}
            onChange={(speed) => setTicker({ speed })}
            options={[
              { value: 'slow', label: t('ticker.slow') },
              { value: 'normal', label: t('ticker.normal') },
              { value: 'fast', label: t('ticker.fast') },
            ]}
          />
        </div>

        {ticker.show ? (
          <div className="flex flex-col gap-1.5">
            {changed && (
              <Button
                tone="live"
                block
                icon={<Check size={12} />}
                disabled={!ready}
                onClick={() => setTicker({ text: draft })}
              >
                {t('ticker.update')}
              </Button>
            )}
            <Button tone="outline" block icon={<X size={12} />} onClick={() => setTicker({ show: false })}>
              {t('ticker.hide')}
            </Button>
          </div>
        ) : (
          <Button
            tone="live"
            block
            icon={<Play size={11} />}
            disabled={!ready}
            onClick={() => setTicker({ text: draft, show: true })}
          >
            {t('ticker.show')}
          </Button>
        )}

        <p className="text-small leading-snug text-bone-faint">
          {ticker.show && changed ? t('ticker.pending') : t('ticker.hint')}
        </p>
      </div>
    </section>
  );
}
