import { useLayoutEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bookmark,
  Eye,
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
import { addCueToService, sendCue, stageCue } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { useOutput } from '../../state/outputStore';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../../output/OutputCanvas';
import { Button, Empty, IconButton, Input, PanelBar, Segmented, Textarea } from '../../ui';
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
 * Two things matter and they are the two biggest things in the panel: the words
 * being typed, and the slide those words make. Everything else is settings, so
 * the settings are grouped into one strip under the preview rather than laid
 * out as a column of labelled fields that pushed the slide off the screen.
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
      {/* Saved notices sit on the left, where every other panel keeps the list
          you pick from. The thing being made is in the middle. */}
      <aside className="rule-r flex w-[calc(250px*var(--ui-scale))] shrink-0 flex-col">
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
                    label={t('common.stage')}
                    size="sm"
                    className="reveal"
                    onClick={() => void stageCue(messageCue(preset.text, saved))}
                  >
                    <Eye size={11} />
                  </IconButton>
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

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[620px] flex-col gap-4 p-4">
            {/* The message is typed at something close to the weight it will
                have on the screen, not in the same small field as a filename. */}
            <Textarea
              rows={3}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={t('messages.placeholder')}
              aria-label={t('messages.text')}
              className="!text-head min-h-[calc(var(--row)*3)] leading-[1.4]"
            />

            <MessagePreview text={text} style={style} />

            {/*
             * One option per line, each line named, each line ruled off from
             * the next. The version this replaced wrapped its controls into
             * whatever space was left, which left the alignment buttons sitting
             * under "Layout" with nothing saying what they were.
             */}
            <section className="rounded-panel border border-ink-600 bg-ink-850">
              <header className="rule-b flex h-row items-center gap-2 px-3">
                <h2 className="label">{t('messages.options')}</h2>
                <Button
                  size="sm"
                  icon={<RotateCcw size={11} />}
                  className="ml-auto"
                  onClick={() => setStyle(MESSAGE_DEFAULTS)}
                >
                  {t('messages.reset')}
                </Button>
              </header>

              <div className="px-3">
                <Row label={t('messages.layout')}>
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
                </Row>

                {/* Only a full-screen message has anywhere to sit. */}
                <Row label={t('messages.position')}>
                  <Segmented
                    className={clsx(!positioned && 'pointer-events-none opacity-30')}
                    value={style.vAlign}
                    onChange={(value: MessageVAlign) => set('vAlign', value)}
                    options={[
                      { value: 'top', label: t('messages.top') },
                      { value: 'middle', label: t('messages.middle') },
                      { value: 'bottom', label: t('messages.bottom') },
                    ]}
                  />
                </Row>

                <Row label={t('messages.align')}>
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
                </Row>

                <Row label={t('messages.size')}>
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
                </Row>

                <Row label={t('messages.colour')}>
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
                </Row>

                <Row label={t('messages.lineHeight')}>
                  <Slider
                    value={style.lineHeight}
                    min={1}
                    max={2}
                    step={0.05}
                    label={t('messages.lineHeight')}
                    format={(value) => value.toFixed(2)}
                    onChange={(value) => set('lineHeight', value)}
                  />
                </Row>

                <Row label={t('messages.scrimGroup')} last={style.layout !== 'ticker'}>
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
                </Row>

                {/* The ticker's speed is meaningless for every other layout, so
                    it is absent rather than greyed. */}
                {style.layout === 'ticker' && (
                  <Row label={t('messages.tickerSpeed')} last>
                    <Slider
                      value={style.tickerSeconds}
                      min={6}
                      max={40}
                      step={1}
                      label={t('messages.tickerSpeed')}
                      format={(value) => `${value}s`}
                      onChange={(value) => set('tickerSeconds', value)}
                    />
                  </Row>
                )}
              </div>
            </section>
          </div>
        </div>

        <PanelBar
          actions={
            <>
              <IconButton
                label={t('service.addTo')}
                tone="outline"
                disabled={!ready}
                onClick={() => addCueToService(messageCue(text.trim(), style))}
              >
                <ListPlus size={14} />
              </IconButton>
              <IconButton
                label={t('common.stage')}
                tone="outline"
                disabled={!ready}
                onClick={() => void stageCue(messageCue(text.trim(), style))}
              >
                <Eye size={14} />
              </IconButton>
              <Button
                tone="solid"
                icon={<Play size={12} />}
                disabled={!ready}
                onClick={() => void sendCue(messageCue(text.trim(), style))}
              >
                {t('common.send')}
              </Button>
            </>
          }
        >
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('messages.save')}
            aria-label={t('messages.save')}
            className="max-w-[200px]"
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
        </PanelBar>
      </div>
    </div>
  );
}

/** One option: its name on the left, its controls after it, ruled off below. */
function Row({
  label,
  last,
  children,
}: {
  label: string;
  last?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={clsx('flex flex-wrap items-center gap-2 py-2', !last && 'rule-b')}>
      <span className="label w-[calc(104px*var(--ui-scale))] shrink-0">{label}</span>
      {children}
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
    <div
      ref={ref}
      className="relative w-full overflow-hidden bg-black shadow-[inset_0_0_0_1px_var(--ink-600)]"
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
  );
}

/** A bare slider. Its name is the row's label, so it carries only its value. */
function Slider({
  value,
  min,
  max,
  step,
  label,
  format,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  label: string;
  format(value: number): string;
  onChange(value: number): void;
}) {
  return (
    <div className="flex h-row items-center gap-2.5">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1 w-[168px] accent-[var(--signal)]"
      />
      <span className="num w-[36px] shrink-0 text-small text-bone-dim">{format(value)}</span>
    </div>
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
