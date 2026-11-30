import { useState } from 'react';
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
}: {
  templates: React.ReactNode;
  saved: React.ReactNode;
  savedCount: number;
  emptySaved?: string;
}) {
  const [tab, setTab] = useState<'templates' | 'saved'>(savedCount > 0 ? 'saved' : 'templates');
  return (
    <aside className="rule-r flex w-[calc(250px*var(--ui-scale))] shrink-0 flex-col" data-pick-list>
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
      <ul className="min-h-0 flex-1 overflow-y-auto py-1">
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

/** A slide drawn small: the real `OutputCanvas`, over what is up now. */
export function MiniSlide({ patch, width = 72 }: { patch: Partial<OutputState>; width?: number }) {
  const live = useOutput((s) => s.live);
  const state: OutputState = { ...live, black: false, freeze: false, ticker: undefined, ...patch };
  return (
    <span
      className="relative block shrink-0 overflow-hidden rounded-[2px] bg-black shadow-[inset_0_0_0_1px_var(--ink-600)]"
      style={{ width, height: (width * 9) / 16 }}
      aria-hidden
    >
      <span
        className="block"
        style={{
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT,
          transform: `scale(${width / CANVAS_WIDTH})`,
          transformOrigin: 'top left',
          pointerEvents: 'none',
        }}
      >
        <OutputCanvas state={state} />
      </span>
    </span>
  );
}
