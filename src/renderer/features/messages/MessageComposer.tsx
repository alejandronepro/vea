import { useState } from 'react';
import { clsx } from 'clsx';
import { Bookmark, ListPlus, Megaphone, Play, Trash2 } from 'lucide-react';
import type { MessageLayout, MessageScale, MessageSlideData } from '../../../shared/types';
import { messageCue } from '../../domain/deck';
import { addCueToService, sendCue } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { Button, Empty, Field, IconButton, Input, Segmented, Textarea } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * Announcements.
 *
 * Composing on the left, saved notices on the right. The saved list exists
 * because the same four or five announcements — the offering, the fellowship
 * meal, the nursery — are retyped every week.
 */
export function MessageComposer() {
  const presets = useLibrary((s) => s.presets);
  const savePreset = useLibrary((s) => s.savePreset);
  const removePreset = useLibrary((s) => s.removePreset);

  const [text, setText] = useState('');
  const [layout, setLayout] = useState<MessageLayout>('full');
  const [scale, setScale] = useState<MessageScale>('md');
  const [bold, setBold] = useState(false);
  const [italic, setItalic] = useState(false);
  const [uppercase, setUppercase] = useState(false);
  const [name, setName] = useState('');

  const style: Partial<MessageSlideData> = { layout, scale, bold, italic, uppercase };
  const ready = text.trim().length > 0;

  return (
    <div className="flex h-full min-h-0">
      <div className="rule-r flex min-w-0 flex-1 flex-col gap-3.5 overflow-y-auto p-3.5">
        <Field label={t('messages.text')}>
          <Textarea
            rows={5}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={t('messages.placeholder')}
            aria-label={t('messages.text')}
          />
        </Field>

        <div className="flex flex-wrap items-end gap-4">
          <Field label={t('messages.layout')}>
            <Segmented
              value={layout}
              onChange={setLayout}
              options={[
                { value: 'full', label: t('messages.full') },
                { value: 'lower-third', label: t('messages.lowerThird') },
                { value: 'ticker', label: t('messages.ticker') },
              ]}
            />
          </Field>

          <Field label={t('messages.size')}>
            <Segmented
              value={scale}
              onChange={setScale}
              options={[
                { value: 'sm', label: 'Pequeño' },
                { value: 'md', label: 'Mediano' },
                { value: 'lg', label: 'Grande' },
              ]}
            />
          </Field>

          <Field label={t('messages.emphasis')}>
            <div className="flex gap-1">
              <EmphasisToggle active={bold} onClick={() => setBold(!bold)} label="Negrita">
                <span className="font-bold">B</span>
              </EmphasisToggle>
              <EmphasisToggle active={italic} onClick={() => setItalic(!italic)} label="Cursiva">
                <span className="italic">I</span>
              </EmphasisToggle>
              <EmphasisToggle
                active={uppercase}
                onClick={() => setUppercase(!uppercase)}
                label="Mayúsculas"
              >
                <span className="text-micro tracking-wider">AA</span>
              </EmphasisToggle>
            </div>
          </Field>
        </div>

        <div className="rule-t flex items-center gap-2 pt-3.5">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('messages.save')}
            aria-label={t('messages.save')}
            className="max-w-[220px]"
          />
          <Button
            tone="outline"
            icon={<Bookmark size={12} />}
            disabled={!ready}
            onClick={() => {
              savePreset({
                name: name.trim() || text.trim().slice(0, 40),
                text: text.trim(),
                layout,
                scale,
                bold,
                italic,
                uppercase,
              });
              setName('');
            }}
          >
            {t('common.save')}
          </Button>

          <div className="ml-auto flex items-center gap-1.5">
            <IconButton
              label={t('service.addTo')}
              tone="outline"
              disabled={!ready}
              onClick={() => addCueToService(messageCue(text.trim(), style))}
            >
              <ListPlus size={14} />
            </IconButton>
            <Button
              tone="solid"
              icon={<Play size={12} />}
              disabled={!ready}
              onClick={() => void sendCue(messageCue(text.trim(), style))}
            >
              {t('common.send')}
            </Button>
          </div>
        </div>
      </div>

      <aside className="flex w-[280px] shrink-0 flex-col">
        <header className="rule-b flex h-9 shrink-0 items-center px-3">
          <h2 className="label">{t('messages.presets')}</h2>
        </header>

        {presets.length === 0 ? (
          <Empty icon={<Megaphone size={20} />}>{t('messages.presetsEmpty')}</Empty>
        ) : (
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {presets.map((preset) => (
              <li key={preset.id} className="group flex items-start gap-1 px-2.5 py-2 hover:bg-ink-800">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => {
                    setText(preset.text);
                    setLayout(preset.layout);
                    setScale(preset.scale);
                    setBold(preset.bold);
                    setItalic(preset.italic);
                    setUppercase(preset.uppercase);
                  }}
                >
                  <p className="truncate text-base text-bone">{preset.name}</p>
                  <p className="line-clamp-2 text-small leading-snug text-bone-faint">{preset.text}</p>
                </button>
                <IconButton
                  label={t('common.send')}
                  size="sm"
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  onClick={() =>
                    void sendCue(
                      messageCue(preset.text, {
                        layout: preset.layout,
                        scale: preset.scale,
                        bold: preset.bold,
                        italic: preset.italic,
                        uppercase: preset.uppercase,
                      }),
                    )
                  }
                >
                  <Play size={11} />
                </IconButton>
                <IconButton
                  label={t('common.delete')}
                  size="sm"
                  tone="danger"
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  onClick={() => removePreset(preset.id)}
                >
                  <Trash2 size={11} />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}

function EmphasisToggle({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean;
  onClick(): void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={clsx(
        'flex h-row w-row items-center justify-center rounded-control border transition-colors',
        active
          ? 'border-signal-edge bg-signal-soft text-signal'
          : 'border-ink-600 text-bone-dim hover:text-bone',
      )}
    >
      {children}
    </button>
  );
}
