import { useRef } from 'react';
import { FileUp } from 'lucide-react';
import { useHymnImport } from '../../state/hymnImportStore';
import { useUi } from '../../state/uiStore';
import { Button } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * Load English hymns from the church's own copy of the SDA Hymnal.
 *
 * Vea ships the hymns whose words are public domain; this is how the rest get
 * in. The file is read in the renderer, so nothing new crosses the bridge.
 */
export function HymnImportButton({ tone = 'outline' }: { tone?: 'outline' | 'quiet' }) {
  const importText = useHymnImport((s) => s.importText);
  const toast = useUi((s) => s.toast);
  const inputRef = useRef<HTMLInputElement>(null);

  const read = async (file: File) => {
    const result = importText(await file.text());
    if (result.hymns.length) {
      toast(t('hymnImport.done').replace('{n}', String(result.hymns.length)), { tone: 'good' });
    } else {
      toast(t(result.error === 'empty' ? 'hymnImport.empty' : 'hymnImport.unreadable'), { tone: 'warn' });
    }
  };

  return (
    <>
      <Button tone={tone} icon={<FileUp size={13} />} onClick={() => inputRef.current?.click()}>
        {t('hymnImport.button')}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept=".txt,.json,text/plain,application/json"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void read(file);
        }}
      />
    </>
  );
}

/** The import, what it accepts, and a way to take imported hymns out again. */
export function HymnImportSettings() {
  const count = useHymnImport((s) => s.hymns.length);
  const clear = useHymnImport((s) => s.clear);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-small text-bone-dim">{t('hymnImport.why')}</p>
      <div className="flex items-center gap-2">
        <HymnImportButton />
        {count > 0 && (
          <>
            <span className="text-small text-bone-faint">
              {t('hymnImport.count').replace('{n}', String(count))}
            </span>
            <Button tone="quiet" size="sm" onClick={clear}>
              {t('hymnImport.clear')}
            </Button>
          </>
        )}
      </div>
      <p className="text-small text-bone-faint">{t('hymnImport.format')}</p>
    </div>
  );
}
