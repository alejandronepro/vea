import { clsx } from 'clsx';
import {
  BookOpen,
  Image,
  ListMusic,
  Megaphone,
  Search,
  Settings2,
  Timer,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useUi, type LibraryTab } from '../state/uiStore';
import { Kbd } from '../ui';
import { t } from '../lib/i18n';

const TABS: { id: LibraryTab; icon: LucideIcon; key: keyof typeof LABELS }[] = [
  { id: 'hymnal', icon: ListMusic, key: 'hymnal' },
  { id: 'bible', icon: BookOpen, key: 'bible' },
  { id: 'assets', icon: Image, key: 'assets' },
  { id: 'messages', icon: Megaphone, key: 'messages' },
  { id: 'timer', icon: Timer, key: 'timer' },
];

const LABELS = {
  hymnal: 'nav.hymnal',
  bible: 'nav.bible',
  assets: 'nav.assets',
  messages: 'nav.messages',
  timer: 'nav.timer',
} as const;

/**
 * The title rail.
 *
 * It carries the window drag region, the library tabs and the one global
 * control — search. The app name sits left of the traffic lights' clearance and
 * is deliberately quiet: the operator knows which app they are in.
 */
export function TitleRail() {
  const tab = useUi((s) => s.tab);
  const setTab = useUi((s) => s.setTab);
  const openPalette = useUi((s) => s.openPalette);

  return (
    <header className="drag-region rule-b flex h-rail shrink-0 items-center gap-1 bg-ink-850 pr-2.5">
      {/* Clearance for the macOS window controls. */}
      <div className="w-[76px] shrink-0" />

      <span className="mr-3 shrink-0 select-none text-mid font-semibold tracking-tight text-bone-dim">
        Vea
      </span>

      <nav className="no-drag flex items-center gap-0.5">
        {TABS.map(({ id, icon: Icon, key }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={active ? 'page' : undefined}
              className={clsx(
                'flex h-[26px] items-center gap-1.5 rounded-control px-2.5 text-base transition-colors duration-100',
                active
                  ? 'bg-signal-soft font-medium text-signal'
                  : 'text-bone-dim hover:bg-ink-700 hover:text-bone',
              )}
            >
              <Icon size={13} strokeWidth={active ? 2.2 : 1.8} />
              {t(LABELS[key])}
            </button>
          );
        })}
      </nav>

      <div className="flex-1" />

      <button
        type="button"
        onClick={openPalette}
        className="no-drag flex h-[26px] items-center gap-2 rounded-control border border-ink-600 bg-ink-850 pl-2 pr-1.5 text-small text-bone-faint transition-colors hover:border-ink-500 hover:text-bone-dim"
      >
        <Search size={12} />
        <span className="hidden sm:inline">{t('nav.search')}</span>
        <Kbd>⌘K</Kbd>
      </button>

      <button
        type="button"
        onClick={() => setTab('settings')}
        aria-label={t('nav.settings')}
        title={t('nav.settings')}
        className={clsx(
          'no-drag flex h-[26px] w-[26px] items-center justify-center rounded-control transition-colors',
          tab === 'settings'
            ? 'bg-signal-soft text-signal'
            : 'text-bone-dim hover:bg-ink-700 hover:text-bone',
        )}
      >
        <Settings2 size={14} />
      </button>
    </header>
  );
}
