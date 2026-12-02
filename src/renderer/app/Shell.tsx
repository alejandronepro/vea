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
import { useSettings } from '../state/settingsStore';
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
  const openSettings = useUi((s) => s.openSettings);
  const update = useUpdateStatus();
  // The stream is a second output: while it is up, its tab carries a red lamp
  // so the operator can see it from any other tab.
  const streaming = useObs((s) => isLive(s.status));
  // A church that does not stream can put the tab away (Ajustes › Transmisión
  // brings it back); a live stream always shows it.
  const showStream = useSettings((s) => s.settings.showStream !== false) || streaming;

  return (
    <header
      className={clsx(
        // Three columns: the app name, the sections, the buttons. The outer
        // two share what is left equally, so the sections sit in the middle of
        // the window when there is room, and slide over (never under the
        // buttons) when there is not.
        'drag-region rule-b relative grid h-rail shrink-0 grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] items-center bg-ink-850',
        !DRAWS_OWN_CONTROLS && 'pr-2.5',
      )}
    >
      {DRAWS_OWN_CONTROLS ? (
        <div className="flex shrink-0 select-none items-center gap-2 pl-3.5">
          <VeaMark size={20} />
          <span className="text-mid font-semibold tracking-tight text-bone-dim">Vea</span>
        </div>
      ) : (
        <div className="flex shrink-0 items-center">
          {/* Clearance for the macOS window controls. */}
          <div className="w-[76px] shrink-0" />
          <span className="shrink-0 select-none text-mid font-semibold tracking-tight text-bone-dim">
            Vea
          </span>
        </div>
      )}

      {/*
       * The sections sit in the middle of the rail rather than tucked beside
       * the app name: they are the one piece of chrome the operator aims at
       * during a service, and the centre of a wide window is the easiest place
       * on it to hit without looking.
       */}
      {/*
       * The grid keeps them clear of Teléfono and Buscar at any width: the
       * old fixed breakpoint let a fifth tab run under the buttons.
       */}
      <nav
        className="no-drag mx-4 flex items-center gap-1"
      >
        {TABS.filter(({ id }) => id !== 'stream' || showStream).map(({ id, icon: Icon, key }) => {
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

      <div className="flex h-full min-w-0 items-center justify-end">
      {/*
       * A quiet pill, not a dialog: a new version waits for Vea to close, so
       * the operator only needs to know it is there.
       */}
      {update?.state === 'ready' && (
        <button
          type="button"
          onClick={() => openSettings('updates')}
          title={`${t('settings.updateReady')} (${update.version})`}
          className="no-drag mr-1.5 flex h-[calc(30px*var(--ui-scale))] items-center gap-1.5 rounded-control border border-signal-edge bg-signal-soft px-2.5 text-small font-medium text-signal transition-colors hover:border-signal"
        >
          <Download size={13} />
          {t('update.pill')}
        </button>
      )}

      <PhoneButton />

      <button
        type="button"
        onClick={() => openPalette()}
        aria-label={t('nav.search')}
        title={t('nav.search')}
        className="no-drag flex h-[calc(30px*var(--ui-scale))] items-center gap-2 rounded-control border border-ink-600 bg-ink-850 pl-2.5 pr-1.5 text-small text-bone-soft transition-colors hover:border-ink-500 hover:text-bone"
      >
        <Search size={13} />
        {/*
         * The word stays at every width: typing is the fastest way to
         * anything in Vea, and a volunteer will not know what Ctrl K means.
         * The shortcut hint is what goes when the rail runs short.
         */}
        <span>{t('nav.searchShort')}</span>
        <span className={DRAWS_OWN_CONTROLS ? 'hidden min-[1440px]:inline' : 'hidden lg:inline'}>
          <Kbd>{MOD_KEY === '⌘' ? '⌘K' : 'Ctrl K'}</Kbd>
        </span>
      </button>

      <button
        type="button"
        onClick={() => setTab('settings')}
        aria-label={t('nav.settings')}
        title={t('nav.settings')}
        className={clsx(
          'no-drag ml-1.5 flex h-[calc(30px*var(--ui-scale))] items-center gap-1.5 rounded-control px-2 text-small transition-colors',
          tab === 'settings'
            ? 'bg-signal-soft text-signal'
            : 'text-bone-soft hover:bg-ink-700 hover:text-bone',
        )}
      >
        {/* Named like Teléfono and Buscar beside it: a bare sliders glyph was
            the one button in the bar a volunteer had to guess at. */}
        <Settings2 size={14} />
        <span>{t('nav.settings')}</span>
      </button>

      {DRAWS_OWN_CONTROLS && <WindowControls />}
      </div>
    </header>
  );
}

/**
 * Teléfono: every way a phone reaches Vea, and whether one is connected.
 *
 * Always there, with its word, because pairing a phone used to live in two
 * places nobody would look on a Saturday morning. Teal while a phone is talking
 * to Vea; quiet otherwise. Pressing it opens the phone dialog, which asks what
 * the phone is for.
 */
function PhoneButton() {
  const openPhone = useUi((s) => s.openPhone);
  const [online, setOnline] = useState(false);

  useEffect(() => {
    let alive = true;
    const look = () =>
      void window.vea
        .remoteInfo()
        .then((info) => alive && setOnline(info.enabled && info.devices.some((d) => d.online)))
        .catch(() => {});
    look();
    const id = setInterval(look, 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  return (
    <button
      type="button"
      onClick={() => openPhone()}
      title={online ? t('remote.chipOnline') : t('phone.button')}
      aria-label={online ? t('remote.chipOnline') : t('phone.button')}
      className={clsx(
        'no-drag mr-1.5 flex h-[calc(30px*var(--ui-scale))] items-center gap-1.5 rounded-control border px-2.5 text-small transition-colors',
        online
          ? 'border-signal-edge bg-signal-soft font-medium text-signal hover:border-signal'
          : 'border-ink-600 text-bone-soft hover:border-ink-500 hover:text-bone',
      )}
    >
      <Smartphone size={13} />
      <span>{t('phone.button')}</span>
      {online && <span className="h-1.5 w-1.5 rounded-full bg-signal" />}
    </button>
  );
}
