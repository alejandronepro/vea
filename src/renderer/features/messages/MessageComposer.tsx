import { useLayoutEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Bookmark,
  Eye,
  EyeOff,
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
import { usePreviewPick, useUi } from '../../state/uiStore';
import { useSettings } from '../../state/settingsStore';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../../output/OutputCanvas';
import {
  Button,
  IconButton,
  PanelBar,
  refusePointerFocus,
  Segmented,
  Textarea,
} from '../../ui';
import { AddToProgram } from '../services/AddToProgram';
import { t } from '../../lib/i18n';
import { TickerControl } from './TickerControl';
import { MiniSlide, PickCard, PickList, PickRow } from './PickList';
import { MESSAGE_TEMPLATES, pick } from '../../domain/messageTemplates';

type Style = Omit<MessageSlideData, 'text'>;

const PREVIEW_KEY = 'vea.messages.preview';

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
 * The panel is laid out the way a document editor is, because that is the shape
 * everyone who will ever use it already knows: the tools run along the top, the
 * thing being made fills the middle, and the words are typed underneath it.
 *
 * It replaces a column of labelled setting rows that pushed the slide — the
 * only thing here that tells you whether the announcement is any good — down to
 * a strip. Options that cannot affect the chosen layout are not greyed out but
 * absent: "Posición" means nothing to a ticker crawling along the bottom edge,
 * and a disabled control still costs the operator a look to rule out.
 */
/**
 * The three things the room can be told, each with its own page: a message
 * that takes the screen, the countdown before the service, and the notices
 * ticker that crawls over whatever is up. The countdown was its own tab on the
 * rail, which ran the rail into the search box on a Windows laptop; it is the
 * same job (type a few words, send them), so it lives here.
 */
export function MessagesPages() {
  const tab = useUi((s) => s.tab);
  const setTab = useUi((s) => s.setTab);
  const setPanel = useUi((s) => s.setPanel);
  const storedMode = useUi((s) => s.panels.messages.mode);
  const tickerOn = useSettings((s) => s.settings.ticker.show);
  const page = tab === 'timer' ? 'countdown' : storedMode === 'ticker' ? 'ticker' : 'message';

  return (
    <div className="rule-b flex h-bar shrink-0 items-center gap-2 px-2.5">
      <Segmented
        value={page}
        onChange={(value: 'message' | 'countdown' | 'ticker') => {
          if (value === 'countdown') return setTab('timer');
          setPanel('messages', { mode: value });
          setTab('messages');
        }}
        options={[
          { value: 'message', label: t('messages.modeMessage') },
          { value: 'countdown', label: t('nav.timer') },
          { value: 'ticker', label: t('ticker.title') },
        ]}
      />
      {tickerOn && (
        <span className="flex items-center gap-1.5 whitespace-nowrap text-micro font-bold uppercase tracking-[0.06em] text-onair">
          <span className="lamp h-1.5 w-1.5 rounded-full bg-onair" />
          {t('ticker.onAir')}
        </span>
      )}
    </div>
  );
}

export function MessageComposer() {
  const presets = useLibrary((s) => s.presets);
  const savePreset = useLibrary((s) => s.savePreset);
  const removePreset = useLibrary((s) => s.removePreset);

  // The draft survives leaving the tab, and the app closing. Retyping an
  // announcement because you went to look up a hymn number is the single most
  // annoying thing this panel used to do.
  const { text, style: storedStyle, mode: storedMode = 'message' } = useUi((s) => s.panels.messages);
  // Transmisión and OBS were pages here before the stream had its own tab.
  const mode = storedMode === 'ticker' ? 'ticker' : 'message';
  const setPanel = useUi((s) => s.setPanel);
  // "Cinta" is the notices ticker and nothing else. A message saved with the
  // old crawling layout opens as a lower third, the nearest thing that stays
  // still.
  const style: Style =
    storedStyle.layout === 'ticker' ? { ...storedStyle, layout: 'lower-third' } : storedStyle;
  const setText = (value: string) => setPanel('messages', { text: value });
  const setStyle = (value: Style) => setPanel('messages', { style: value });

  const set = <K extends keyof Style>(key: K, value: Style[K]) =>
    setStyle({ ...style, [key]: value });

  const [showPreview, setShowPreview] = useState(() => {
    try {
      return localStorage.getItem(PREVIEW_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const togglePreview = (value: boolean) => {
    setShowPreview(value);
    try {
      localStorage.setItem(PREVIEW_KEY, value ? '1' : '0');
    } catch {
      /* remembering is a convenience */
    }
  };

  const ready = text.trim().length > 0;
  usePreviewPick(
    'messages',
    ready && mode === 'message' ? { cue: messageCue(text.trim(), style) } : null,
    ready && mode === 'message' ? JSON.stringify([text.trim(), style]) : '',
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <MessagesPages />
      {mode === 'ticker' ? (
        <TickerControl />
      ) : (
    <div className="flex min-h-0 flex-1">
      {/* Templates and saved notices sit on the left, where every other
          panel keeps the list you pick from. The thing being made is in the
          middle. Picking one fills the words and the style; nothing goes to
          the screen until Enviar. */}
      <PickList
        cards
        savedCount={presets.length}
        templates={MESSAGE_TEMPLATES.map((template) => {
          const words = pick(template.text);
          return (
            <PickCard
              key={template.id}
              name={pick(template.name)}
              active={text === words}
              picture={<MiniSlide fill patch={{ slide: { kind: 'message', data: { ...template.style, text: words } } }} />}
              onPick={() => setPanel('messages', { text: words, style: template.style })}
            />
          );
        })}
        saved={presets.map((preset) => {
          // A notice saved before an option existed keeps the look it had.
          const saved: Style = {
            ...MESSAGE_DEFAULTS,
            layout: preset.layout === 'ticker' ? 'lower-third' : preset.layout,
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
            <PickRow
              key={preset.id}
              name={preset.name}
              detail={preset.text}
              active={text === preset.text}
              picture={<MiniSlide patch={{ slide: { kind: 'message', data: { ...saved, text: preset.text } } }} />}
              onPick={() => setPanel('messages', { text: preset.text, style: saved })}
              actions={
                <>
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
                </>
              }
            />
          );
        })}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* The words come first: most weeks the operator types a line and
            sends it in the house style. The look is one click away, folded
            into a single row that still says what it is set to. */}
        {/* The slide is the only thing here that says whether the
            announcement is any good, so it sits on top and stays in view;
            the words and the look scroll underneath it. */}
        <div
          className={clsx('rule-b shrink-0 bg-ink-850 px-4', showPreview ? 'pb-3 pt-1.5' : 'py-1')}
          data-message-preview={showPreview ? 'shown' : 'hidden'}
        >
          {/* It can be folded away: while something is on air the operator
              may want the room for the words, and the monitor on the right
              already shows what is up. The choice is remembered. */}
          <div className="flex h-7 items-center justify-between">
            <span className="label">{t('messages.preview')}</span>
            <button
              type="button"
              onClick={() => togglePreview(!showPreview)}
              className="flex items-center gap-1 rounded-control px-1.5 text-small text-bone-dim hover:bg-ink-800 hover:text-bone"
              data-preview-toggle
            >
              {showPreview ? <EyeOff size={12} /> : <Eye size={12} />}
              {showPreview ? t('messages.hidePreview') : t('messages.showPreview')}
            </button>
          </div>
          {showPreview && <MessagePreview text={text} style={style} />}
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          <Textarea
            rows={3}
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={t('messages.placeholder')}
            aria-label={t('messages.text')}
            className="!text-lead min-h-[calc(var(--row)*2.5)] shrink-0 leading-[1.45]"
          />

          {/* The style is always open: it is one ribbon, and a fold that
              hid it was one more click every week to reach the size. */}
          <div className="shrink-0 overflow-hidden rounded-control border border-ink-600" data-message-style>
            <Ribbon style={style} set={set} onReset={() => setStyle(MESSAGE_DEFAULTS)} />
          </div>
        </div>

        <PanelBar
          actions={
            <>
              <AddToProgram
                disabled={!ready}
                onAdd={() => addCueToService(messageCue(text.trim(), style))}
              />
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
          <Button
            tone="outline"
            icon={<Bookmark size={12} />}
            disabled={!ready}
            onClick={() => savePreset({ name: text.trim().slice(0, 40), text: text.trim(), ...style })}
          >
            {t('messages.save')}
          </Button>
        </PanelBar>
      </div>
    </div>
      )}
    </div>
  );
}

/**
 * The toolbar.
 *
 * Grouped and named the way a word processor's ribbon is — a strip of small
 * controls with the group's name under it — because that is a layout the
 * operator has read a thousand times before they ever opened this app. It wraps
 * onto a second row rather than scrolling: a tool that has slid out of sight is
 * a tool nobody knows exists.
 */
function Ribbon({
  style,
  set,
  onReset,
}: {
  style: Style;
  set<K extends keyof Style>(key: K, value: Style[K]): void;
  onReset(): void;
}) {
  // What each layout can actually be told to do. A full-screen block is the
  // only one with room to sit high or low; a ticker is a single line crawling
  // across the foot of the screen, so it has neither a position nor an
  // alignment nor line spacing to set.
  const ticker = style.layout === 'ticker';
  const positioned = style.layout === 'full';

  return (
    <div className="flex shrink-0 flex-wrap items-stretch gap-x-5 gap-y-2.5 bg-ink-850 px-3 py-2.5">
      <Group label={t('messages.layout')}>
        <Segmented
          size="sm"
          value={style.layout}
          onChange={(value: MessageLayout) => set('layout', value)}
          options={[
            { value: 'full', label: t('messages.full') },
            { value: 'banner', label: t('messages.banner') },
            { value: 'lower-third', label: t('messages.lowerThird') },
          ]}
        />
      </Group>

      {!ticker && (
        <Group label={t('messages.align')}>
          {(
            [
              ['left', AlignLeft, t('messages.alignLeft')],
              ['center', AlignCenter, t('messages.alignCenter')],
              ['right', AlignRight, t('messages.alignRight')],
            ] as const
          ).map(([value, Icon, label]) => (
            <Tool
              key={value}
              active={style.align === value}
              onClick={() => set('align', value as MessageAlign)}
              label={label}
            >
              <Icon size={14} />
            </Tool>
          ))}
        </Group>
      )}

      {positioned && (
        <Group label={t('messages.position')}>
          {(
            [
              ['top', AlignVerticalJustifyStart, t('messages.top')],
              ['middle', AlignVerticalJustifyCenter, t('messages.middle')],
              ['bottom', AlignVerticalJustifyEnd, t('messages.bottom')],
            ] as const
          ).map(([value, Icon, label]) => (
            <Tool
              key={value}
              active={style.vAlign === value}
              onClick={() => set('vAlign', value as MessageVAlign)}
              label={label}
            >
              <Icon size={14} />
            </Tool>
          ))}
        </Group>
      )}

      <Group label={t('messages.size')}>
        <Segmented
          size="sm"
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
        <Tool active={style.bold} onClick={() => set('bold', !style.bold)} label={t('messages.bold')}>
          <span className="font-bold">B</span>
        </Tool>
        <Tool
          active={style.italic}
          onClick={() => set('italic', !style.italic)}
          label={t('messages.italic')}
        >
          <span className="italic">I</span>
        </Tool>
        <Tool
          active={style.uppercase}
          onClick={() => set('uppercase', !style.uppercase)}
          label={t('messages.caps')}
        >
          <span className="text-micro tracking-wider">AA</span>
        </Tool>
      </Group>

      <Group label={t('messages.colour')}>
        {COLOURS.map((colour) => (
          <button
            key={colour.label}
            type="button"
            title={colour.value === null ? t('messages.colourTheme') : colour.label}
            aria-label={colour.value === null ? t('messages.colourTheme') : colour.label}
            aria-pressed={style.color === colour.value}
            onMouseDown={refusePointerFocus}
            onClick={() => set('color', colour.value)}
            className={clsx(
              'flex h-7 w-6 items-center justify-center rounded-control border-2 transition-colors',
              style.color === colour.value ? 'border-signal' : 'border-transparent',
            )}
          >
            <span
              className="block h-3.5 w-3.5 rounded-full border border-ink-500"
              style={{ background: colour.swatch }}
            />
          </button>
        ))}
      </Group>

      <Group label={t('messages.scrimGroup')}>
        <Segmented
          size="sm"
          value={style.scrim}
          onChange={(value: MessageScrim) => set('scrim', value)}
          options={[
            { value: 'none', label: t('messages.scrimNone') },
            { value: 'shade', label: t('messages.scrimShade') },
            { value: 'solid', label: t('messages.scrimSolid') },
            { value: 'accent', label: t('messages.scrimAccent') },
          ]}
        />
      </Group>

      {/* Line spacing is meaningless on a ticker, which is one line that never
          wraps; the crawl speed is meaningless on everything else. Each shows
          up only where it does something. */}
      {ticker ? (
        <Group label={t('messages.tickerSpeed')}>
          <Slider
            value={style.tickerSeconds}
            min={6}
            max={40}
            step={1}
            label={t('messages.tickerSpeed')}
            format={(value) => `${value}s`}
            onChange={(value) => set('tickerSeconds', value)}
          />
        </Group>
      ) : (
        <Group label={t('messages.lineHeight')}>
          <Slider
            value={style.lineHeight}
            min={1}
            max={2}
            step={0.05}
            label={t('messages.lineHeight')}
            format={(value) => value.toFixed(2)}
            onChange={(value) => set('lineHeight', value)}
          />
        </Group>
      )}

      <div className="ml-auto flex items-center pl-1">
        <IconButton label={t('messages.reset')} size="sm" onClick={onReset}>
          <RotateCcw size={12} />
        </IconButton>
      </div>
    </div>
  );
}

/**
 * One named cluster of the ribbon.
 *
 * Named above, separated by space alone: a box around every group made six
 * frames inside the ribbon's own frame. No dividers either, because the strip
 * wraps onto a second row on a narrow window and a divider at the end of a
 * wrapped row points at nothing.
 */
function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="text-micro leading-none text-bone-faint">{label}</span>
      <div className="flex h-7 items-center gap-1">{children}</div>
    </div>
  );
}

/** A square ribbon control that latches on. */
function Tool({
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
      onMouseDown={refusePointerFocus}
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={clsx(
        'flex h-7 w-7 items-center justify-center rounded-control border transition-colors',
        active
          ? 'border-signal-edge bg-signal-soft text-signal'
          : 'border-transparent text-bone-dim hover:bg-ink-700 hover:text-bone',
      )}
    >
      {children}
    </button>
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
      data: { ...style, text: text.trim() || t('messages.previewSample') },
    },
  };

  return (
    <div
      ref={ref}
      className="relative mx-auto w-full shrink-0 overflow-hidden bg-black shadow-[inset_0_0_0_1px_var(--ink-600)]"
      style={{ aspectRatio: '16 / 9', maxWidth: 'calc(34vh * 16 / 9)' }}
    >
      <div
        style={{
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          pointerEvents: 'none',
          // The sample line is a hint, not a message: dimmed, it cannot be
          // mistaken for something that is ready to send.
          opacity: text.trim() ? 1 : 0.35,
        }}
      >
        <OutputCanvas state={state} />
      </div>
    </div>
  );
}

/** A bare slider. Its name is the group's label, so it carries only its value. */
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
    <div className="flex h-7 items-center gap-2">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1 w-[92px] accent-[var(--signal)]"
      />
      <span className="num w-[32px] shrink-0 text-micro text-bone-dim">{format(value)}</span>
    </div>
  );
}
