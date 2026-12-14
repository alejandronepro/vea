import { PhoneDialog } from '../features/phone/PhoneDialog';
import { useEffect, useState } from 'react';
import { clsx } from 'clsx';
import { Upload } from 'lucide-react';
import { LibraryChips, TitleRail } from './Shell';
import { HomePage } from '../features/home/HomePage';
import { Monitors } from './Monitors';
import { SHORTCUTS, useHotkeys } from './useHotkeys';
import { HymnalBrowser } from '../features/hymnal/HymnalBrowser';
import { BibleBrowser } from '../features/bible/BibleBrowser';
import { AssetBrowser } from '../features/assets/AssetBrowser';
import { DownloadPanel } from '../features/assets/DownloadPanel';
import { MessageComposer, MessagesPages } from '../features/messages/MessageComposer';
import { StreamPanel } from '../features/stream/StreamPanel';
import { StreamWindow } from '../features/stream/StreamWindow';
import { TimerPanel } from '../features/timer/TimerPanel';
import { ServiceRundown } from '../features/services/ServiceRundown';
import { SettingsPanel } from '../features/settings/SettingsPanel';
import { CommandPalette } from '../features/palette/CommandPalette';
import { useLibrary } from '../state/libraryStore';
import { useSettings } from '../state/settingsStore';
import { useUi } from '../state/uiStore';
import { offerSessionResume } from '../state/session';
import { ResumeCard } from './ResumeCard';
import { warmDecks } from '../state/decks';
import { PresenterView } from '../features/presenter/PresenterView';
import { DeckMediaHost } from './DeckMediaHost';
import { ScreenSoundHost } from './ScreenSoundHost';
import { useScreenShareList } from '../state/screenShare';
import { useUpdateStatus } from '../state/updateStatus';
import { usePhoneRemote } from '../state/phoneRemote';
import { useInboxLink } from '../state/inbox';
import { useUsbWatch } from '../state/usb';
import { useProgramSyncEngine } from '../state/programSync';
import { useStreamOverlay } from '../state/streamOverlay';
import '../state/hymnHistory';
import { useObsLink } from '../state/obs';
import { baseName } from '../lib/assetUrl';
import { Dialog, Kbd } from '../ui';
import { t, useLanguage } from '../lib/i18n';

/**
 * The control surface.
 *
 * Left is the library the operator picks from; right is the live rail — what is
 * staged, what is on air, and what comes next. The transport runs the full
 * width beneath both, because it acts on whatever is live regardless of which
 * library tab happens to be open.
 */
export function App() {
  // Both selectors must run on every render. Short-circuiting with `&&` skips
  // the second hook until the first turns true, which changes the hook count
  // mid-life and crashes the tree the moment settings finish loading.
  const settingsReady = useSettings((s) => s.ready);
  const libraryReady = useLibrary((s) => s.ready);
  // Panels are waited on too: they carry the open tab and every field the
  // operator had typed, and mounting before they arrive shows one frame of an
  // empty hymnal before snapping to wherever the work actually was.
  const panelsReady = useUi((s) => s.panelsReady);
  const ready = settingsReady && libraryReady && panelsReady;
  const tab = useUi((s) => s.tab);
  const mode = useUi((s) => s.mode);

  // Re-renders the whole tree when the operator switches language, which is
  // what makes the module-level `t()` calls below pick up the change.
  useLanguage();

  useHotkeys();
  usePhoneRemote();
  useInboxLink();
  useUsbWatch();
  useScreenShareList();
  useProgramSyncEngine(libraryReady);
  useStreamOverlay();
  useObsLink();
  useUndoToast();
  useUpdateToast();

  useEffect(() => {
    if (libraryReady) void offerSessionResume();
  }, [libraryReady]);

  if (!ready) return <Splash />;

  return (
    <FileDropZone>
      <div className="flex h-full flex-col bg-ink-900">
        <TitleRail />

        {mode === 'prep' ? (
          // Preparar: the program on the left, the library in the middle, the
          // screen on the right. Whatever is picked previews on the screen.
          <div data-layout="prep" className="flex min-h-0 flex-1">
            <aside data-program-pane className="rule-r flex w-[clamp(calc(280px*var(--ui-scale)),22vw,calc(360px*var(--ui-scale)))] shrink-0 flex-col bg-ink-850">
              <ServiceRundown />
            </aside>

            <main className="rule-r flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              {tab !== 'settings' && tab !== 'stream' && <LibraryChips />}
              <div className="min-h-0 flex-1">
                {tab === 'home' && <HomePage />}
                {tab === 'hymnal' && <HymnalBrowser />}
                {tab === 'bible' && <BibleBrowser />}
                {tab === 'assets' && <AssetBrowser />}
                {tab === 'downloads' && <DownloadPanel />}
                {tab === 'messages' && <MessageComposer />}
                {tab === 'stream' && <StreamPanel />}
                {tab === 'timer' && (
                  <div className="flex h-full min-h-0 flex-col">
                    <MessagesPages />
                    <div className="min-h-0 flex-1">
                      <TimerPanel />
                    </div>
                  </div>
                )}
                {tab === 'settings' && <SettingsPanel />}
              </div>
            </main>

            <aside className="flex w-[clamp(calc(360px*var(--ui-scale)),28vw,calc(560px*var(--ui-scale)))] shrink-0 flex-col overflow-y-auto bg-ink-850">
              <ResumeCard />
              <Monitors />
            </aside>
          </div>
        ) : (
          // Culto: the program on the left, and the screen big in front, with
          // Siguiente under it. The library is one search away (Ctrl K).
          <div data-layout="live" className="mode-live flex min-h-0 flex-1">
            <aside data-program-pane className="rule-r flex w-[clamp(calc(300px*var(--ui-scale)),24vw,calc(400px*var(--ui-scale)))] shrink-0 flex-col bg-ink-850">
              <ServiceRundown />
            </aside>
            <main className="flex min-h-0 min-w-0 flex-1 justify-center overflow-y-auto bg-ink-900">
              {/* As wide as the window's height lets the picture be, so the
                  controls under it never fall off the bottom. */}
              <div className="flex w-full max-w-[min(1100px,calc((100vh-310px)*16/9+24px))] flex-col pt-2">
                <ResumeCard />
                <Monitors />
              </div>
            </main>
          </div>
        )}
      </div>

      <PresenterView />
      <StreamWindow />
      <DeckMediaHost />
      <ScreenSoundHost />
      <CommandPalette />
      <ShortcutsDialog />
      <PhoneDialog />
      <Toasts />
    </FileDropZone>
  );
}

function Splash() {
  return (
    <div className="flex h-full items-center justify-center bg-ink-900">
      <span className="text-head font-semibold tracking-tight text-bone-faint">Vea</span>
    </div>
  );
}

/** Dropping files anywhere in the window adds them to the asset library. */
function FileDropZone({ children }: { children: React.ReactNode }) {
  const addAssets = useLibrary((s) => s.addAssets);
  const setTab = useUi((s) => s.setTab);
  const toast = useUi((s) => s.toast);
  const [over, setOver] = useState(false);

  return (
    <div
      className="relative h-full"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        // Over the programa, files go into it (and the library) where they
        // are dropped, so the "add to your media" cover gets out of the way.
        setOver(!(event.target as Element).closest?.('[data-cue-drop]'));
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);

        const paths = Array.from(event.dataTransfer.files)
          .map((file) => window.vea?.pathForFile(file))
          .filter((path): path is string => !!path);

        const added = addAssets(paths.map((path) => ({ path, name: baseName(path) })));
        warmDecks(added.map((asset) => asset.path));
        if (added.length > 0) {
          setTab('assets');
          toast(`${added.length} ${added.length === 1 ? 'archivo añadido' : 'archivos añadidos'}`, {
            tone: 'good',
          });
        }
      }}
    >
      {children}

      {over && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-ink-900/85">
          <div className="flex flex-col items-center gap-2.5 rounded-float border-2 border-dashed border-signal px-14 py-9">
            <Upload size={26} className="text-signal" />
            <p className="text-mid font-medium text-signal">Suelta para añadir a tus archivos</p>
          </div>
        </div>
      )}
    </div>
  );
}

function ShortcutsDialog() {
  const open = useUi((s) => s.shortcutsOpen);
  const setOpen = useUi((s) => s.setShortcutsOpen);

  return (
    <Dialog open={open} onClose={() => setOpen(false)} title={t('common.keyboard')} width={420}>
      <dl className="flex flex-col gap-2">
        {SHORTCUTS.map((shortcut) => (
          <div key={shortcut.description} className="flex items-baseline gap-3">
            <dt className="flex w-[84px] shrink-0 justify-end gap-1">
              {shortcut.keys.map((key) => (
                <Kbd key={key}>{key}</Kbd>
              ))}
            </dt>
            <dd className="text-base text-bone-soft">{shortcut.description}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}

/** Says once, per version, that an update is waiting for Vea to close. */
function useUpdateToast(): void {
  const update = useUpdateStatus();
  const toast = useUi((s) => s.toast);
  const setTab = useUi((s) => s.setTab);
  const [shown, setShown] = useState<string | null>(null);
  const version = update?.state === 'ready' ? update.version ?? '' : null;

  useEffect(() => {
    if (version === null || version === shown) return;
    setShown(version);
    toast(t('update.toast'), {
      tone: 'good',
      action: { label: t('update.view'), run: () => setTab('settings') },
    });
  }, [version, shown, toast, setTab]);
}

/** A removal offers its undo as a toast, which is the only place undo lives. */
function useUndoToast(): void {
  const lastUndo = useLibrary((s) => s.lastUndo);
  const clearUndo = useLibrary((s) => s.clearUndo);
  const toast = useUi((s) => s.toast);

  useEffect(() => {
    if (!lastUndo) return;
    toast(lastUndo.message, {
      action: {
        label: t('common.undo'),
        run: lastUndo.undo,
      },
    });
    // The entry has been surfaced; drop it so it cannot fire twice.
    const id = setTimeout(clearUndo, 0);
    return () => clearTimeout(id);
  }, [lastUndo, toast, clearUndo]);
}

function Toasts() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    // Bottom left, just above each panel's bar of buttons. Centred, a toast
    // landed on Enviar; at the right it covered the foot of the programa,
    // which is exactly where "Añadido al programa" had just put the new item.
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-[calc(var(--transport)+64px*var(--ui-scale))] left-3 z-40 flex w-[calc(416px*var(--ui-scale))] flex-col items-start gap-1.5"
    >
      {toasts.map((entry) => (
        <div
          key={entry.id}
          className={clsx(
            'rise pointer-events-auto flex max-w-full items-center gap-3 rounded-float border bg-ink-800 py-2 pl-3.5 pr-2 shadow-lift',
            entry.tone === 'good'
              ? 'border-signal-edge'
              : entry.tone === 'warn'
                ? 'border-stage-edge'
                : 'border-ink-600',
          )}
        >
          <span className="text-base text-bone">{entry.message}</span>
          {entry.action && (
            <button
              type="button"
              onClick={() => {
                entry.action?.run();
                dismiss(entry.id);
              }}
              className="shrink-0 rounded-control px-2 py-1 text-base font-medium text-signal transition-colors hover:bg-signal-soft"
            >
              {entry.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
