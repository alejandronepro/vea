import { clsx } from 'clsx';
import {
  BookOpen,
  Download,
  Home,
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
import { t } from '../lib/i18n';
import { MOD_KEY } from '../lib/util';
import { useUpdateStatus } from '../state/updateStatus';
import { useUpdatedNotice } from '../features/settings/UpdatesSection';
import { useObs } from '../state/obs';
import { useSettings } from '../state/settingsStore';
import { isLive } from '../features/stream/ObsControl';
import { Kbd } from '../ui';
import { ProjectorButton } from './Monitors';
import { DRAWS_OWN_CONTROLS, VeaMark, WindowControls } from './WindowControls';

/**
 * The top bar.
 *
 * It is the window's title bar: it carries the drag region (double-click
 * maximizes). Left, the two ways of working, Preparar and Culto. In the middle,
 * one search for everything (a hymn, a verse, a notice, a file). Right, the
 * outputs and the chrome: the projector, the stream, the phone, Ajustes. The
 * library's pages moved into Preparar, as chips over the library itself.
 */
export function TitleRail() {
  const tab = useUi((s) => s.tab);
  const go = useUi((s) => s.go);
  const mode = useUi((s) => s.mode);
  const setMode = useUi((s) => s.setMode);
  const openPalette = useUi((s) => s.openPalette);
  const openSettings = useUi((s) => s.openSettings);
  const setStreamWindowOpen = useUi((s) => s.setStreamWindowOpen);
  const update = useUpdateStatus();
  useUpdatedNotice(update?.current);
  // The stream is a second output: while it is up, its button carries a red
  // lamp so the operator can see it from anywhere.
  const streaming = useObs((s) => isLive(s.status));
  // A church that does not stream can put it away (Ajustes › Transmisión
  // brings it back); a live stream always shows it.
  const showStream = useSettings((s) => s.settings.showStream !== false) || streaming;
  const chrome =
    'no-drag flex h-[calc(32px*var(--ui-scale))] items-center justify-center rounded-control transition-colors';

  return (
    <header
      className={clsx(
        'drag-region rule-b relative grid h-rail shrink-0 grid-cols-[minmax(max-content,1fr)_minmax(0,600px)_minmax(max-content,1fr)] items-center gap-4 bg-ink-850',
        !DRAWS_OWN_CONTROLS && 'pr-2.5',
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {DRAWS_OWN_CONTROLS ? (
          <div className="flex shrink-0 select-none items-center gap-2 pl-3.5">
            <VeaMark size={20} />
            <span className="text-mid font-semibold tracking-tight text-bone-dim">Vea</span>
          </div>
        ) : (
          // Clearance for the macOS window controls.
          <div className="w-[76px] shrink-0" />
        )}

        {/* Preparar / Culto. Starting a program moves to Culto by itself. */}
        <div data-mode-switch className="no-drag flex shrink-0 items-center gap-0.5 rounded-control border border-ink-600 p-0.5">
          {(['prep', 'live'] as const).map((id) => (
            <button
              key={id}
              type="button"
              data-mode={id}
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
              className={clsx(
                'flex h-[calc(30px*var(--ui-scale))] items-center rounded-[3px] px-3.5 text-mid transition-colors',
                mode === id
                  ? 'bg-signal-soft font-semibold text-signal'
                  : 'text-bone-dim hover:bg-ink-700 hover:text-bone',
              )}
            >
              {t(id === 'prep' ? 'mode.prep' : 'mode.live')}
            </button>
          ))}
        </div>
      </div>

      {/* One search for everything. It looks like a field and opens the
          search (Ctrl K does too, and so does typing in most panels). */}
      <button
        type="button"
        onClick={() => openPalette()}
        data-search-button
        className="no-drag flex h-[calc(34px*var(--ui-scale))] min-w-0 items-center gap-2.5 rounded-control border border-ink-600 bg-ink-900 px-3 text-left text-bone-faint transition-colors hover:border-ink-500 hover:text-bone-dim"
      >
        <Search size={15} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate text-base">{t('top.search')}</span>
        <Kbd>{MOD_KEY === '⌘' ? '⌘K' : 'Ctrl K'}</Kbd>
      </button>

      <div className="flex h-full min-w-0 items-center justify-end gap-1.5">
        {/* A quiet pill, not a dialog: a new version waits for Vea to close. */}
        {update?.state === 'ready' && (
          <button
            type="button"
            onClick={() => openSettings('updates')}
            title={`${t('settings.updateReady')} (${update.version})`}
            className="no-drag flex h-[calc(30px*var(--ui-scale))] items-center gap-1.5 rounded-control border border-signal-edge bg-signal-soft px-2.5 text-small font-medium text-signal transition-colors hover:border-signal"
          >
            <Download size={13} />
            {t('update.pill')}
          </button>
        )}

        <ProjectorButton />

        {showStream && (
          <button
            type="button"
            data-stream-button
            // In Culto the screen stays in front: the stream opens beside it,
            // in its own window.
            onClick={() => (mode === 'live' ? setStreamWindowOpen(true) : go('stream'))}
            className={clsx(
              chrome,
              'gap-1.5 border px-3 text-small font-semibold',
              streaming
                ? 'border-onair-edge bg-onair-soft text-onair'
                : tab === 'stream' && mode === 'prep'
                  ? 'border-signal-edge bg-signal-soft text-signal'
                  : 'border-ink-600 text-bone-soft hover:bg-ink-700 hover:text-bone',
            )}
          >
            {streaming ? <span className="lamp h-1.5 w-1.5 rounded-full bg-onair" /> : <Radio size={14} />}
            {streaming ? t('obs.stream.live') : t('nav.stream')}
          </button>
        )}

        <PhoneButton />

        <button
          type="button"
          onClick={() => go('settings')}
          aria-label={t('nav.settings')}
          title={t('nav.settings')}
          className={clsx(
            chrome,
            'w-[calc(32px*var(--ui-scale))]',
            tab === 'settings' && mode === 'prep'
              ? 'bg-signal-soft text-signal'
              : 'text-bone-soft hover:bg-ink-700 hover:text-bone',
          )}
        >
          <Settings2 size={15} />
        </button>

        {DRAWS_OWN_CONTROLS && <WindowControls />}
      </div>
    </header>
  );
}

const CHIPS: { id: LibraryTab; icon: LucideIcon; label: Parameters<typeof t>[0] }[] = [
  { id: 'home', icon: Home, label: 'nav.home' },
  { id: 'hymnal', icon: ListMusic, label: 'nav.hymnal' },
  { id: 'bible', icon: BookOpen, label: 'nav.bible' },
  { id: 'messages', icon: Megaphone, label: 'nav.messages' },
  { id: 'assets', icon: Image, label: 'nav.assets' },
  { id: 'downloads', icon: Download, label: 'nav.downloads' },
];

/**
 * The library's pages, as chips over the library: Hoy, then everything that
 * can go on the screen. Transmisión and Ajustes are in the top bar.
 */
export function LibraryChips() {
  const tab = useUi((s) => s.tab);
  const go = useUi((s) => s.go);
  return (
    <nav data-library-chips className="rule-b flex shrink-0 items-center gap-1.5 overflow-x-auto px-3 py-2">
      {CHIPS.map(({ id, icon: Icon, label }) => {
        // The countdown is a page of Avisos.
        const active = tab === id || (id === 'messages' && tab === 'timer');
        return (
          <button
            key={id}
            type="button"
            data-chip={id}
            onClick={() => go(id)}
            aria-current={active ? 'page' : undefined}
            className={clsx(
              'flex h-[calc(32px*var(--ui-scale))] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-base transition-colors duration-100',
              active
                ? 'border-signal-edge bg-signal-soft font-semibold text-signal'
                : 'border-ink-600 text-bone-dim hover:border-ink-500 hover:text-bone',
            )}
          >
            <Icon size={14} strokeWidth={active ? 2.2 : 1.8} />
            {t(label)}
          </button>
        );
      })}
    </nav>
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
      data-phone-button
      className={clsx(
        'no-drag relative mr-1 flex h-[calc(30px*var(--ui-scale))] w-[calc(32px*var(--ui-scale))] items-center justify-center rounded-control transition-colors',
        online ? 'bg-signal-soft text-signal' : 'text-bone-soft hover:bg-ink-700 hover:text-bone',
      )}
    >
      <Smartphone size={15} />
      {online && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-good" />}
    </button>
  );
}
