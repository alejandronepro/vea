import { clsx } from 'clsx';
import {
  BookOpen,
  Download,
  Image,
  ListMusic,
  Megaphone,
  Radio,
  Search,
  Settings2,
  Smartphone,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { useUi, type LibraryTab } from '../state/uiStore';
import { Kbd } from '../ui';
import { t } from '../lib/i18n';
import { MOD_KEY } from '../lib/util';
import { useUpdateStatus } from '../state/updateStatus';
import { useObs } from '../state/obs';
import { isLive } from '../features/stream/ObsControl';
import { DRAWS_OWN_CONTROLS, VeaMark, WindowControls } from './WindowControls';

const TABS: { id: LibraryTab; icon: LucideIcon; key: keyof typeof LABELS }[] = [
  { id: 'hymnal', icon: ListMusic, key: 'hymnal' },
  { id: 'bible', icon: BookOpen, key: 'bible' },
  { id: 'assets', icon: Image, key: 'assets' },
  { id: 'messages', icon: Megaphone, key: 'messages' },
  { id: 'stream', icon: Radio, key: 'stream' },
];

const LABELS = {
  hymnal: 'nav.hymnal',
  bible: 'nav.bible',
  assets: 'nav.assets',
  messages: 'nav.messages',
  stream: 'nav.stream',
} as const;

/**
 * The title rail.
 *
 * It is the window's title bar: it carries the drag region (double-click
 * maximizes), the library tabs and the one global control — search. On macOS
 * the app name sits right of the traffic lights; on Windows the rail draws the
 * Vea mark at the left and its own minimize / maximize / close at the right.
 * The name is deliberately quiet: the operator knows which app they are in.
 */
export function TitleRail() {
  const tab = useUi((s) => s.tab);
  const setTab = useUi((s) => s.setTab);
  const openPalette = useUi((s) => s.openPalette);
  const update = useUpdateStatus();
  // The stream is a second output: while it is up, its tab carries a red lamp
  // so the operator can see it from any other tab.
  const streaming = useObs((s) => isLive(s.status));

  return (
    <header
      className={clsx(
        'drag-region rule-b relative flex h-rail shrink-0 items-center bg-ink-850',
        !DRAWS_OWN_CONTROLS && 'pr-2.5',
      )}
    >
      {DRAWS_OWN_CONTROLS ? (
        <div className="flex shrink-0 select-none items-center gap-2 pl-3.5">
          <VeaMark size={20} />
          <span className="text-mid font-semibold tracking-tight text-bone-dim">Vea</span>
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
          // The countdown is a page of Mensajes.
          const active = tab === id || (id === 'messages' && tab === 'timer');
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={active ? 'page' : undefined}
              className={clsx(
                'flex h-[calc(36px*var(--ui-scale))] items-center gap-2 whitespace-nowrap rounded-control px-3.5 text-mid transition-colors duration-100',
                active
                  ? 'bg-signal-soft font-semibold text-signal'
                  : 'text-bone-dim hover:bg-ink-700 hover:text-bone',
              )}
            >
              <Icon size={16} strokeWidth={active ? 2.2 : 1.8} />
              {t(LABELS[key])}
              {id === 'stream' && streaming && (
                <span className="lamp h-1.5 w-1.5 rounded-full bg-onair" aria-label={t('obs.stream.live')} />
              )}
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

      <RemoteChip />

      <button
        type="button"
        onClick={openPalette}
        aria-label={t('nav.search')}
        title={t('nav.search')}
        className="no-drag flex h-[calc(30px*var(--ui-scale))] items-center gap-2 rounded-control border border-ink-600 bg-ink-850 pl-2.5 pr-1.5 text-small text-bone-faint transition-colors hover:border-ink-500 hover:text-bone-dim"
      >
        <Search size={13} />
        {/*
         * The window buttons take ~150 px of the rail on Windows, so the
         * search pill gives up its label, then its hint, before it would run
         * under the centred tabs on a narrow window.
         */}
        <span className={DRAWS_OWN_CONTROLS ? 'hidden min-[1440px]:inline' : 'hidden sm:inline'}>
          {t('nav.search')}
        </span>
        <span className={DRAWS_OWN_CONTROLS ? 'hidden min-[1240px]:inline' : undefined}>
          <Kbd>{MOD_KEY === '⌘' ? '⌘K' : 'Ctrl K'}</Kbd>
        </span>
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

      {DRAWS_OWN_CONTROLS && <WindowControls />}
    </header>
  );
}

/**
 * The phone remote, at a glance.
 *
 * Pairing lives in Ajustes, which is the wrong place to find out on a Saturday
 * morning whether the phone is still connected. While the remote is switched
 * on, the rail says so: teal when a phone is talking to Vea, grey while it
 * waits for one. Pressing it opens the remote's settings.
 */
function RemoteChip() {
  const openSettings = useUi((s) => s.openSettings);
  const [state, setState] = useState<'off' | 'waiting' | 'online'>('off');

  useEffect(() => {
    let alive = true;
    const look = () =>
      void window.vea
        .remoteInfo()
        .then((info) => {
          if (!alive) return;
          setState(!info.enabled ? 'off' : info.devices.some((d) => d.online) ? 'online' : 'waiting');
        })
        .catch(() => {});
    look();
    const id = setInterval(look, 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  if (state === 'off') return null;
  const online = state === 'online';

  return (
    <button
      type="button"
      onClick={() => openSettings('remote')}
      title={t('remote.chipHint')}
      className={clsx(
        'no-drag mr-1.5 flex h-[calc(30px*var(--ui-scale))] items-center gap-1.5 rounded-control border px-2.5 text-small transition-colors',
        online
          ? 'border-signal-edge bg-signal-soft font-medium text-signal hover:border-signal'
          : 'border-ink-600 text-bone-faint hover:border-ink-500 hover:text-bone-dim',
      )}
    >
      <Smartphone size={13} />
      <span className={DRAWS_OWN_CONTROLS ? 'hidden min-[1340px]:inline' : 'hidden md:inline'}>
        {online ? t('remote.chipOnline') : t('remote.chipWaiting')}
      </span>
    </button>
  );
}
