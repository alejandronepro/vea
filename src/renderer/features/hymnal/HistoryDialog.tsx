import { getHymn } from '../../domain/hymnal';
import { useLibrary } from '../../state/libraryStore';
import { useSettings } from '../../state/settingsStore';
import { historyByDay } from '../../state/hymnHistory';
import { Dialog } from '../../ui';
import { t } from '../../lib/i18n';

/** Every day Vea was used, newest first, with the hymns that were on the screen. */
export function HistoryDialog({ onClose, onPick }: { onClose(): void; onPick(number: number): void }) {
  const dates = useLibrary((s) => s.recents.hymnDates);
  const language = useSettings((s) => (s.settings.language === 'en' ? 'en' : 'es'));
  const days = historyByDay(dates);

  return (
    <Dialog open onClose={onClose} title={t('history.title')} width={480}>
      <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto" data-history>
        {days.length === 0 ? (
          <p className="text-small text-bone-dim">{t('history.empty')}</p>
        ) : (
          days.map(({ day, hymns }) => {
            const [y, m, d] = day.split('-').map(Number);
            const label = new Date(y, m - 1, d).toLocaleDateString(language, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            });
            return (
              <section key={day}>
                <h3 className="label mb-1 first-letter:uppercase">{label}</h3>
                <ul>
                  {hymns.map((number) => (
                    <li key={number}>
                      <button
                        type="button"
                        onClick={() => onPick(number)}
                        className="flex h-row w-full items-center gap-3 rounded-control px-2 text-left hover:bg-ink-800"
                      >
                        <span className="num w-9 shrink-0 text-right text-signal">{number}</span>
                        <span className="truncate text-base text-bone">{getHymn(number)?.title ?? ''}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </div>
    </Dialog>
  );
}
