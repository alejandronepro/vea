import { MonitorUp, Play } from 'lucide-react';
import { clsx } from 'clsx';
import { t } from '../lib/i18n';
import { useSettings } from '../state/settingsStore';

/**
 * Enviar (and Preparar, for churches that stage first) on a list row, in
 * words. They were two bare icons that appeared on hover, and a volunteer had
 * to guess which one put the verse on the screen.
 */
export function RowActions({
  onStage,
  onSend,
  className,
}: {
  onStage(): void;
  onSend(): void;
  className?: string;
}) {
  const previewFirst = useSettings((s) => s.settings.previewFirst);
  const base =
    'reveal flex h-6 shrink-0 items-center gap-1 rounded-control border px-1.5 text-small transition-colors duration-100';
  return (
    <div className={clsx('flex shrink-0 items-center gap-1', className)}>
      {previewFirst && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onStage();
          }}
          className={clsx(base, 'border-ink-600 text-bone-soft hover:border-stage-edge hover:text-stage')}
        >
          <MonitorUp size={11} />
          {t('common.stage')}
        </button>
      )}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onSend();
        }}
        className={clsx(base, 'border-signal-edge text-signal hover:bg-signal hover:text-ink-900')}
      >
        <Play size={10} />
        {t('common.send')}
      </button>
    </div>
  );
}
