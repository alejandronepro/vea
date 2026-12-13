import { useEffect, useMemo, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { bibleCue } from '../../domain/deck';
import { cleanVerse, encodeRef, findReferences, formatRef, loadChapter, type FoundReference } from '../../domain/bible';
import { useSettings } from '../../state/settingsStore';
import { Button, Dialog, Field, Textarea } from '../../ui';
import { t } from '../../lib/i18n';
import type { Cue } from '../../../shared/types';

/**
 * Paste the sermon notes, get the readings.
 *
 * The pastor sends an outline on WhatsApp the night before; the operator used
 * to type each "Juan 3:16" into the Bible tab and add it, one by one. Here the
 * whole outline goes in at once, every reference in it is listed in order with
 * its first words so the operator can see it is the right text, and the ticked
 * ones join the program as Bible items.
 */
export function SermonVersesDialog({ onClose, onDone }: { onClose(): void; onDone(cues: Cue[]): void }) {
  const language = useSettings((s) => s.settings.language);
  const versions = useSettings((s) => s.settings.bibleVersions);
  const [text, setText] = useState('');
  const [off, setOff] = useState<Set<string>>(new Set());

  const found = useMemo(() => findReferences(text), [text]);
  const chosen = found.filter((item) => !off.has(encodeRef(item.ref)));

  const toggle = (key: string) =>
    setOff((now) => {
      const next = new Set(now);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <Dialog open onClose={onClose} title={t('sermon.title')} width={560}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (chosen.length) onDone(chosen.map((item) => bibleCue(item.ref, language)));
        }}
      >
        <Field label={t('sermon.paste')} hint={t('sermon.pasteHint')}>
          <Textarea
            data-autofocus
            data-sermon-text
            rows={6}
            value={text}
            placeholder={t('sermon.example')}
            onChange={(event) => setText(event.target.value)}
          />
        </Field>

        {text.trim() && (
          <div className="flex flex-col gap-1.5">
            <p className="text-small font-medium text-bone-dim">
              {found.length === 0
                ? t('sermon.none')
                : `${found.length} ${found.length === 1 ? t('sermon.foundOne') : t('sermon.found')}`}
            </p>
            {found.length > 0 && (
              <ul data-sermon-list className="flex max-h-[260px] flex-col gap-1 overflow-y-auto pr-1">
                {found.map((item) => {
                  const key = encodeRef(item.ref);
                  return (
                    <FoundRow
                      key={key}
                      item={item}
                      language={language}
                      versionId={versions[0] ?? 'rvr1960'}
                      checked={!off.has(key)}
                      onToggle={() => toggle(key)}
                    />
                  );
                })}
              </ul>
            )}
          </div>
        )}

        <div className="flex justify-end gap-1.5">
          <Button tone="outline" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button tone="solid" type="submit" disabled={chosen.length === 0} data-sermon-add>
            {chosen.length === 0
              ? t('sermon.add')
              : `${t('sermon.add')} (${chosen.length})`}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function FoundRow({
  item,
  language,
  versionId,
  checked,
  onToggle,
}: {
  item: FoundReference;
  language: 'es' | 'en';
  versionId: string;
  checked: boolean;
  onToggle(): void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const { book, chapter, verses } = item.ref;
  const first = verses[0] ?? 1;

  useEffect(() => {
    let gone = false;
    void loadChapter(versionId, book, chapter).then((lines) => {
      if (!gone) setPreview(lines[first - 1] ? cleanVerse(lines[first - 1]) : '');
    });
    return () => {
      gone = true;
    };
  }, [versionId, book, chapter, first]);

  return (
    <li>
      <label
        data-sermon-ref={formatRef(item.ref, language)}
        className="flex cursor-pointer items-start gap-2.5 rounded-control border border-ink-600 bg-ink-850 px-2.5 py-1.5 hover:border-ink-500"
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          className="mt-[3px] h-4 w-4 shrink-0 accent-[var(--signal)]"
        />
        <BookOpen size={13} className="mt-[3px] shrink-0 text-bone-faint" />
        <span className="flex min-w-0 flex-col">
          <span className={checked ? 'text-base font-medium text-bone' : 'text-base text-bone-faint line-through'}>
            {formatRef(item.ref, language)}
          </span>
          <span className="truncate text-small text-bone-dim">
            {preview === null ? '…' : preview || t('sermon.noText')}
          </span>
        </span>
      </label>
    </li>
  );
}
