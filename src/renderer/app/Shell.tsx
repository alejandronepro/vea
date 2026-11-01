import { clsx } from 'clsx';
import {
  BookOpen,
  Download,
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
import { MOD_KEY } from '../lib/util';
import { useUpdateStatus } from '../state/updateStatus';
import { DRAWS_OWN_FRAME, VeaMark, WindowControls } from './WindowControls';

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
 * control — search. The app name sits right of the traffic lights' clearance and
 * is deliberately quiet: the operator knows which app they are in.
 *
 * On Windows there is no system title bar, so the rail is the title bar: the
 * app mark leads, the minimise, maximise and close buttons end it, and a
 * double-click on any empty part of it maximises, as the OS bar would.
 */
export function TitleRail() {
  const tab = useUi((s) => s.tab);
  const setTab = useUi((s) => s.setTab);
  const openPalette = useUi((s) => s.openPalette);
  const update = useUpdateStatus();

  return (
    <header
      className={clsx(
        'drag-region rule-b relative flex h-rail shrink-0 items-center bg-ink-850',
        !DRAWS_OWN_FRAME && 'pr-2.5',
      )}
    >
      {DRAWS_OWN_FRAME ? (
        <div className="flex shrink-0 items-center gap-2 pl-3.5 pr-1">
          <VeaMark size={20} />
          <span className="select-none text-mid font-semibold tracking-tight text-bone-dim">Vea</span>
        </div>
      ) : (
        <>
          {/* Clearance for the macOS window controls. */}
          <div className="w-[76px] shrink-0" />
          <span className="shrink-0 select-none text-mid font-semibold tracking-tight text-bone-dim">
            Vea
          </span>
        </>
      )}

      {/*
       * The sections sit in the middle of the rail rather than tucked beside
       * the app name: they are the one piece of chrome the operator aims at
       * during a service, and the centre of a wide window is the easiest place
       * on it to hit without looking.
       */}
      <nav className="no-drag absolute left-1/2 flex -translate-x-1/2 items-center gap-1">
        {TABS.map(({ id, icon: Icon, key }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={active ? 'page' : undefined}
              className={clsx(
                'flex h-[calc(36px*var(--ui-scale))] items-center gap-2 rounded-control px-3.5 text-mid transition-colors duration-100',
                active
                  ? 'bg-signal-soft font-semibold text-signal'
                  : 'text-bone-dim hover:bg-ink-700 hover:text-bone',
              )}
            >
              <Icon size={16} strokeWidth={active ? 2.2 : 1.8} />
              {t(LABELS[key])}
            </button>
          );
        })}
      </nav>

      <div className="flex-1" />

      {/*
       * A quiet pill, not a dialog: a new version waits for Vea to close, so
       * the operator only needs to know it is there.
       */}
      {update?.state === 'ready' && (
        <button
          type="button"
          onClick={() => setTab('settings')}
          title={`${t('settings.updateReady')} (${update.version})`}
          className="no-drag mr-1.5 flex h-[calc(30px*var(--ui-scale))] items-center gap-1.5 rounded-control border border-signal-edge bg-signal-soft px-2.5 text-small font-medium text-signal transition-colors hover:border-signal"
        >
          <Download size={13} />
          {t('update.pill')}
        </button>
      )}

      <button
        type="button"
        onClick={openPalette}
        className="no-drag flex h-[calc(30px*var(--ui-scale))] items-center gap-2 rounded-control border border-ink-600 bg-ink-850 pl-2.5 pr-1.5 text-small text-bone-faint transition-colors hover:border-ink-500 hover:text-bone-dim"
      >
        <Search size={13} />
        <span className="hidden sm:inline">{t('nav.search')}</span>
        <Kbd>{MOD_KEY === '⌘' ? '⌘K' : 'Ctrl K'}</Kbd>
      </button>

      <button
        type="button"
        onClick={() => setTab('settings')}
        aria-label={t('nav.settings')}
        title={t('nav.settings')}
        className={clsx(
          'no-drag ml-1.5 flex h-[calc(30px*var(--ui-scale))] w-[calc(30px*var(--ui-scale))] items-center justify-center rounded-control transition-colors',
          tab === 'settings'
            ? 'bg-signal-soft text-signal'
            : 'text-bone-dim hover:bg-ink-700 hover:text-bone',
        )}
      >
        <Settings2 size={15} />
      </button>

      {DRAWS_OWN_FRAME && <WindowControls />}
    </header>
  );
}
