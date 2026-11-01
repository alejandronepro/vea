import { useState } from 'react';
import { clsx } from 'clsx';
import { Play, X } from 'lucide-react';
import type { TickerPosition, TickerSpeed } from '../../../shared/types';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { tickerLines } from '../../output/OutputCanvas';
import { Button, Segmented, Textarea } from '../../ui';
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

  return (
    <section className="rule-t flex shrink-0 flex-col gap-2 p-3">
      <header className="flex items-center gap-2">
        <h2 className="label">{t('ticker.title')}</h2>
        {ticker.show && (
          <span className="ml-auto flex items-center gap-1 text-micro font-bold uppercase tracking-[0.06em] text-onair">
            <span className="h-1.5 w-1.5 rounded-full bg-onair" />
            {t('ticker.onAir')}
          </span>
        )}
      </header>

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
        className={clsx(ticker.show && 'border-onair-edge')}
      />

      <div className="flex flex-wrap items-center gap-1.5">
        <Segmented<TickerPosition>
          size="sm"
          value={ticker.position}
          onChange={(position) => setTicker({ position })}
          options={[
            { value: 'top', label: t('ticker.top') },
            { value: 'bottom', label: t('ticker.bottom') },
          ]}
        />
        <Segmented<TickerSpeed>
          size="sm"
          value={ticker.speed}
          onChange={(speed) => setTicker({ speed })}
          options={[
            { value: 'slow', label: t('ticker.slow') },
            { value: 'normal', label: t('ticker.normal') },
            { value: 'fast', label: t('ticker.fast') },
          ]}
        />
      </div>

      <p className="text-small text-bone-faint">{t('ticker.hint')}</p>

      {ticker.show ? (
        <div className="flex gap-1.5">
          <Button
            tone="outline"
            size="sm"
            icon={<X size={12} />}
            onClick={() => setTicker({ show: false })}
          >
            {t('ticker.hide')}
          </Button>
          <Button
            tone="live"
            size="sm"
            disabled={!ready || !changed}
            onClick={() => setTicker({ text: draft })}
          >
            {t('ticker.update')}
          </Button>
        </div>
      ) : (
        <Button
          tone="live"
          size="sm"
          icon={<Play size={11} />}
          disabled={!ready}
          onClick={() => setTicker({ text: draft, show: true })}
        >
          {t('ticker.show')}
        </Button>
      )}
    </section>
  );
}
