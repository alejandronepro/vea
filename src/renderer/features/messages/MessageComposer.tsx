import { useLayoutEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bookmark,
  ListPlus,
  Megaphone,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  MessageAlign,
  MessageLayout,
  MessageScale,
  MessageScrim,
  MessageSlideData,
  MessageVAlign,
  OutputState,
} from '../../../shared/types';
import { MESSAGE_DEFAULTS, messageCue } from '../../domain/deck';
import { addCueToService, sendCue } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { useOutput } from '../../state/outputStore';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../../output/OutputCanvas';
import { Button, Empty, Field, IconButton, Input, Segmented, Textarea } from '../../ui';
import { t } from '../../lib/i18n';

type Style = Omit<MessageSlideData, 'text'>;

/** Text colours worth one click. `null` follows the slide theme. */
const COLOURS: { value: string | null; label: string; swatch: string }[] = [
  { value: null, label: 'Del tema', swatch: 'var(--bone)' },
  { value: '#FFFFFF', label: 'Blanco', swatch: '#FFFFFF' },
  { value: '#F5A623', label: 'Ámbar', swatch: '#F5A623' },
  { value: '#35C6C0', label: 'Turquesa', swatch: '#35C6C0' },
  { value: '#FF4A35', label: 'Rojo', swatch: '#FF4A35' },
  { value: '#111111', label: 'Negro', swatch: '#111111' },
];

/**
 * Announcements.
 *
 * Composing on the left, saved notices on the right, and the real slide in
 * between — an announcement has no source material telling it how it should
 * look, so every choice is the operator's and every choice is shown back to
 * them at the size the congregation will read it.
 */
export function MessageComposer() {
  const presets = useLibrary((s) => s.presets);
  const savePreset = useLibrary((s) => s.savePreset);
  const removePreset = useLibrary((s) => s.removePreset);

  const [text, setText] = useState('');
  const [style, setStyle] = useState<Style>(MESSAGE_DEFAULTS);
  const [name, setName] = useState('');

  const set = <K extends keyof Style>(key: K, value: Style[K]) =>
    setStyle((previous) => ({ ...previous, [key]: value }));

  const ready = text.trim().length > 0;
  const positioned = style.layout === 'full';

  return (
    <div className="flex h-full min-h-0">
      <div className="rule-r flex min-w-0 flex-1 flex-col gap-3.5 overflow-y-auto p-3.5">
        <Field label={t('messages.text')}>
          <Textarea
            rows={4}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={t('messages.placeholder')}
            aria-label={t('messages.text')}
          />
        </Field>

        <MessagePreview text={text} style={style} />

        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <Field label={t('messages.layout')}>
            <Segmented
              value={style.layout}
              onChange={(value: MessageLayout) => set('layout', value)}
              options={[
                { value: 'full', label: t('messages.full') },
                { value: 'banner', label: t('messages.banner') },
                { value: 'lower-third', label: t('messages.lowerThird') },
                { value: 'ticker', label: t('messages.ticker') },
              ]}
            />
          </Field>

          <Field label={t('messages.size')}>
            <Segmented
              value={style.scale}
              onChange={(value: MessageScale) => set('scale', value)}
              options={[
                { value: 'xs', label: 'XS' },
                { value: 'sm', label: 'S' },
                { value: 'md', label: 'M' },
                { value: 'lg', label: 'L' },
                { value: 'xl', label: 'XL' },
              ]}
            />
          </Field>

          <Field label={t('messages.emphasis')}>
            <div className="flex gap-1">
              <Toggle active={style.bold} onClick={() => set('bold', !style.bold)} label="Negrita">
                <span className="font-bold">B</span>
              </Toggle>
              <Toggle
                active={style.italic}
                onClick={() => set('italic', !style.italic)}
                label="Cursiva"
              >
                <span className="italic">I</span>
              </Toggle>
              <Toggle
                active={style.uppercase}
                onClick={() => set('uppercase', !style.uppercase)}
                label="Mayúsculas"
              >
                <span className="text-micro tracking-wider">AA</span>
              </Toggle>
            </div>
          </Field>
        </div>

        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <Field label={t('messages.align')}>
            <div className="flex gap-1">
              {(
                [
                  ['left', AlignLeft, t('messages.alignLeft')],
                  ['center', AlignCenter, t('messages.alignCenter')],
                  ['right', AlignRight, t('messages.alignRight')],
                ] as const
              ).map(([value, Icon, label]) => (
                <Toggle
                  key={value}
                  active={style.align === value}
                  onClick={() => set('align', value as MessageAlign)}
                  label={label}
                >
                  <Icon size={14} />
                </Toggle>
              ))}
            </div>
          </Field>

          <Field label={t('messages.position')}>
            <Segmented
              className={clsx(!positioned && 'pointer-events-none opacity-35')}
              value={style.vAlign}
              onChange={(value: MessageVAlign) => set('vAlign', value)}
              options={[
                { value: 'top', label: t('messages.top') },
                { value: 'middle', label: t('messages.middle') },
                { value: 'bottom', label: t('messages.bottom') },
              ]}
            />
          </Field>

          <Field label={t('messages.scrim')}>
            <Segmented
              value={style.scrim}
              onChange={(value: MessageScrim) => set('scrim', value)}
              options={[
                { value: 'none', label: t('messages.scrimNone') },
                { value: 'shade', label: t('messages.scrimShade') },
                { value: 'solid', label: t('messages.scrimSolid') },
                { value: 'accent', label: t('messages.scrimAccent') },
              ]}
            />
          </Field>

          <Field label={t('messages.colour')}>
            <div className="flex gap-1">
              {COLOURS.map((colour) => (
                <button
                  key={colour.label}
                  type="button"
                  title={colour.value === null ? t('messages.colourTheme') : colour.label}
                  aria-label={colour.value === null ? t('messages.colourTheme') : colour.label}
                  aria-pressed={style.color === colour.value}
                  onClick={() => set('color', colour.value)}
                  className={clsx(
                    'h-row w-row rounded-control border-2 transition-colors',
                    style.color === colour.value ? 'border-signal' : 'border-ink-600',
                  )}
                >
                  <span
                    className="mx-auto block h-3.5 w-3.5 rounded-full border border-ink-500"
                    style={{ background: colour.swatch }}
                  />
                </button>
              ))}
            </div>
          </Field>
        </div>

        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <Slider
            label={t('messages.lineHeight')}
            value={style.lineHeight}
            min={1}
            max={2}
            step={0.05}
            format={(value) => value.toFixed(2)}
            onChange={(value) => set('lineHeight', value)}
          />
          <Slider
            label={t('messages.tickerSpeed')}
            value={style.tickerSeconds}
            min={6}
            max={40}
            step={1}
            disabled={style.layout !== 'ticker'}
            format={(value) => `${value}s`}
            onChange={(value) => set('tickerSeconds', value)}
          />
          <Button
            size="sm"
            tone="outline"
            icon={<RotateCcw size={11} />}
            onClick={() => setStyle(MESSAGE_DEFAULTS)}
          >
            {t('messages.reset')}
          </Button>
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
                ...style,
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

      <aside className="flex w-[calc(280px*var(--ui-scale))] shrink-0 flex-col">
        <header className="rule-b flex h-row shrink-0 items-center px-3">
          <h2 className="label">{t('messages.presets')}</h2>
        </header>

        {presets.length === 0 ? (
          <Empty icon={<Megaphone size={20} />}>{t('messages.presetsEmpty')}</Empty>
        ) : (
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {presets.map((preset) => {
              // A notice saved before an option existed keeps the look it had.
              const saved: Style = {
                ...MESSAGE_DEFAULTS,
                layout: preset.layout,
                scale: preset.scale,
                bold: preset.bold,
                italic: preset.italic,
                uppercase: preset.uppercase,
                align: preset.align ?? MESSAGE_DEFAULTS.align,
                vAlign: preset.vAlign ?? MESSAGE_DEFAULTS.vAlign,
                color: preset.color ?? MESSAGE_DEFAULTS.color,
                scrim: preset.scrim ?? MESSAGE_DEFAULTS.scrim,
                lineHeight: preset.lineHeight ?? MESSAGE_DEFAULTS.lineHeight,
                tickerSeconds: preset.tickerSeconds ?? MESSAGE_DEFAULTS.tickerSeconds,
              };

              return (
                <li
                  key={preset.id}
                  className="group flex items-start gap-1 px-2.5 py-2 hover:bg-ink-800"
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      setText(preset.text);
                      setStyle(saved);
                    }}
                  >
                    <p className="truncate text-base text-bone">{preset.name}</p>
                    <p className="line-clamp-2 text-small leading-snug text-bone-faint">
                      {preset.text}
                    </p>
                  </button>
                  <IconButton
                    label={t('common.send')}
                    size="sm"
                    className="reveal"
                    onClick={() => void sendCue(messageCue(preset.text, saved))}
                  >
                    <Play size={11} />
                  </IconButton>
                  <IconButton
                    label={t('common.delete')}
                    size="sm"
                    tone="danger"
                    className="reveal"
                    onClick={() => removePreset(preset.id)}
                  >
                    <Trash2 size={11} />
                  </IconButton>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </div>
  );
}

/** The message as the congregation will see it, at the size it will be read. */
function MessagePreview({ text, style }: { text: string; style: Style }) {
  const live = useOutput((s) => s.live);
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / CANVAS_WIDTH));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const state: OutputState = {
    ...live,
    black: false,
    freeze: false,
    slide: {
      kind: 'message',
      data: { ...style, text: text.trim() || t('messages.placeholder') },
    },
  };

  return (
    <div>
      <p className="label mb-1.5">{t('messages.preview')}</p>
      <div
        ref={ref}
        className="relative w-full max-w-[520px] overflow-hidden bg-black shadow-[inset_0_0_0_1px_var(--ink-600)]"
        style={{ aspectRatio: '16 / 9' }}
      >
        <div
          style={{
            width: CANVAS_WIDTH,
            height: CANVAS_HEIGHT,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            pointerEvents: 'none',
          }}
        >
          <OutputCanvas state={state} />
        </div>
      </div>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  disabled,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  format(value: number): string;
  onChange(value: number): void;
}) {
  return (
    <Field label={label} className={clsx('w-[180px]', disabled && 'opacity-35')}>
      <div className="flex h-row items-center gap-2">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(Number(event.target.value))}
          className="h-1 flex-1 accent-[var(--signal)]"
        />
        <span className="num w-[38px] shrink-0 text-small text-bone-dim">{format(value)}</span>
      </div>
    </Field>
  );
}

function Toggle({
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
