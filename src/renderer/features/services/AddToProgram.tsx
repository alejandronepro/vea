import { ListPlus } from 'lucide-react';
import { t } from '../../lib/i18n';
import { useLibrary } from '../../state/libraryStore';
import { Button } from '../../ui';

/**
 * "+ Al programa", in words, beside every panel's Enviar.
 *
 * It used to be an unlabelled ≡+ icon between a stopwatch and a monitor, so the
 * main prep task of the week — building the Sabbath programa — had a button
 * that could only be found by hovering. With no programa open there is nothing
 * to add to, and the programa column already offers "Nuevo programa", so the
 * button steps aside rather than answering a click with a warning.
 */
export function AddToProgram({ disabled, onAdd }: { disabled?: boolean; onAdd(): void }) {
  const open = useLibrary((s) => s.activeServiceId !== null);
  if (!open) return null;
  return (
    <Button
      tone="outline"
      icon={<ListPlus size={14} />}
      disabled={disabled}
      title={t('service.addTo')}
      onClick={onAdd}
      className="add-to-program"
    >
      {t('service.addShort')}
    </Button>
  );
}
