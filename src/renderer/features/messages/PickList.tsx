import { useLayoutEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import type { OutputState } from '../../../shared/types';
import { useOutput } from '../../state/outputStore';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../../output/OutputCanvas';
import { Segmented } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * The column to pick from, on the left of Mensaje and Cinta: ready-made
 * templates, and what this church saved. Templates come first until something
 * has been saved, because an empty "Guardados" list says nothing on day one.
 */
export function PickList({
  templates,
  saved,
  savedCount,
  emptySaved = t('messages.presetsEmpty'),
  cards = false,
}: {
  templates: React.ReactNode;
  saved: React.ReactNode;
  savedCount: number;
  emptySaved?: string;
  /** Templates as a grid of slide cards, wide enough to read, not rows. */
  cards?: boolean;
}) {
  const [tab, setTab] = useState<'templates' | 'saved'>(savedCount > 0 ? 'saved' : 'templates');
  return (
    <aside
      className={clsx(
        'rule-r flex shrink-0 flex-col',
        cards ? 'w-[calc(296px*var(--ui-scale))]' : 'w-[calc(250px*var(--ui-scale))]',
      )}
      data-pick-list
    >
      <header className="rule-b flex h-bar shrink-0 items-center px-2">
        <Segmented
          size="sm"
          className="w-full [&>button]:flex-1"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'templates', label: t('messages.templates') },
            { value: 'saved', label: savedCount ? `${t('messages.presets')} (${savedCount})` : t('messages.presets') },
          ]}
        />
      </header>
      <ul
        className={clsx(
          'min-h-0 flex-1 overflow-y-auto',
          cards && tab === 'templates' ? 'grid grid-cols-2 content-start gap-2 p-2' : 'py-1',
        )}
        data-pick-cards={cards && tab === 'templates' ? '' : undefined}
      >
        {tab === 'templates' ? (
          templates
        ) : savedCount === 0 ? (
          <li className="px-3 py-4 text-small leading-snug text-bone-faint">{emptySaved}</li>
        ) : (
          saved
        )}
      </ul>
    </aside>
  );
}

/** One row of the pick list: a picture, a name and a line of text. */
export function PickRow({
  picture,
  name,
  detail,
  active,
  onPick,
  actions,
}: {
  picture?: React.ReactNode;
  name: string;
  detail: string;
  active?: boolean;
  onPick(): void;
  actions?: React.ReactNode;
}) {
  return (
    <li
      className={clsx(
        'group flex items-center gap-2 px-2 py-1.5',
        active ? 'bg-signal-soft' : 'hover:bg-ink-800',
      )}
    >
      <button type="button" className="flex min-w-0 flex-1 items-center gap-2.5 text-left" onClick={onPick}>
        {picture}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={clsx('truncate text-base', active ? 'text-signal' : 'text-bone')}>{name}</span>
          <span className="truncate text-small leading-snug text-bone-faint">{detail}</span>
        </span>
      </button>
      {actions}
    </li>
  );
}

/**
 * One template as a card: the slide big enough to read what it says, its name
 * underneath. The slide is the point of a template, so it gets the width.
 */
export function PickCard({
  picture,
  name,
  active,
  onPick,
}: {
  picture: React.ReactNode;
  name: string;
  active?: boolean;
  onPick(): void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onPick}
        title={name}
        className={clsx(
          'flex w-full flex-col gap-1 rounded-control p-1 text-left',
          active ? 'bg-signal-soft shadow-[inset_0_0_0_1px_var(--signal-edge)]' : 'hover:bg-ink-800',
        )}
      >
        {picture}
        <span className={clsx('truncate px-0.5 text-small', active ? 'text-signal' : 'text-bone-soft')}>{name}</span>
      </button>
    </li>
  );
}

/** A slide drawn small: the real `OutputCanvas`, over what is up now. */
export function MiniSlide({
  patch,
  width = 72,
  fill = false,
}: {
  patch: Partial<OutputState>;
  width?: number;
  /** Stretch to the parent's width instead of a fixed `width`. */
  fill?: boolean;
}) {
  const live = useOutput((s) => s.live);
  const ref = useRef<HTMLSpanElement>(null);
  const [measured, setMeasured] = useState(width);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!fill || !node) return;
    const observer = new ResizeObserver(([entry]) => setMeasured(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, [fill]);
  const drawn = fill ? measured : width;
  const state: OutputState = { ...live, black: false, freeze: false, ticker: undefined, ...patch };
  return (
    <span
      ref={ref}
      className="relative block shrink-0 overflow-hidden rounded-[2px] bg-black shadow-[inset_0_0_0_1px_var(--ink-600)]"
      style={fill ? { width: '100%', aspectRatio: '16 / 9' } : { width, height: (width * 9) / 16 }}
      aria-hidden
    >
      <span
        className="block"
        style={{
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT,
          transform: `scale(${drawn / CANVAS_WIDTH})`,
          transformOrigin: 'top left',
          pointerEvents: 'none',
        }}
      >
        <OutputCanvas state={state} />
      </span>
    </span>
  );
}
