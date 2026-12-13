import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  ArrowUpFromLine,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  FileUp,
  FolderOpen,
  Image as ImageIcon,
  Laptop,
  ListPlus,
  MonitorUp,
  Music,
  Play,
  Plus,
  Radio,
  Search,
  MonitorSmartphone,
  Smartphone,
  CalendarDays,
  Trash2,
  Usb,
  Video,
  X,
} from 'lucide-react';
import type { Asset, DirEntry } from '../../../shared/types';
import { assetUrl, baseName, kindOf } from '../../lib/assetUrl';
import { fileSize, matches } from '../../lib/util';
import type { Cue } from '../../../shared/types';
import { addCueToService, sendCue, showBackground, stageCue } from '../../state/actions';
import { cueDragProps, cuesForFiles } from '../../state/cueDrag';
import { DECK_READY, cueForFile, cueForFileNow, warmDecks } from '../../state/decks';
import { cachedDeck } from '../../domain/slides';
import { screenCue } from '../../domain/deck';
import { useScreenShares, useScreenStream } from '../../state/screenShare';
import type { FileRootName, ScreenShareInfo } from '../../../shared/ipc';
import { useLibrary } from '../../state/libraryStore';
import { dayLabel } from '../../state/inbox';
import { useOutput } from '../../state/outputStore';
import { sendToStream, useCanStream } from '../../state/obs';
import { useSettings } from '../../state/settingsStore';
import { toast, useUi } from '../../state/uiStore';
import { driveName, showUsb, useUsb } from '../../state/usb';
import { UsbFiles } from './UsbFiles';
import { Button, Chip, Empty, IconButton, Segmented } from '../../ui';
import { t, type MessageKey } from '../../lib/i18n';
import { EffectsGallery } from './EffectsGallery';
import { SlideBuilder } from './SlideBuilder';

type Mode = 'library' | 'browse' | 'effects' | 'slides';
/** Which kinds the library grid is showing. */
type Filter = 'all' | 'image' | 'video' | 'document' | 'audio' | 'received';

/** Build the cue for a file (rendering a presentation first), then act on it. */
function withCue(path: string, name: string | undefined, act: (cue: Cue) => unknown): void {
  void cueForFile(path, name).then((cue) => {
    if (cue) void act(cue);
  });
}

/**
 * Images, video and slides.
 *
 * One library. Exploring the computer's folders and downloading from the web
 * are ways of getting a file *into* it, so they open from the Añadir menu and
 * come back here, instead of standing beside the library as if they were other
 * libraries. What sits behind the words (background, effect) is not a file
 * question at all; it lives under Fondo on the bar at the bottom.
 */
export function AssetBrowser() {
  // Which view is open, what it is filtered to and what was typed are
  // remembered: coming back from the hymnal to a reset search and a folder you
  // had navigated three levels into is the same work done twice.
  const { mode: stored, filter: kind, query } = useUi((s) => s.panels.assets);
  const mode: Mode =
    stored === 'browse' || stored === 'effects' || stored === 'slides'
      ? stored
      : 'library';
  const setPanel = useUi((s) => s.setPanel);
  const setMode = (value: Mode) => setPanel('assets', { mode: value });
  const setKind = (value: Filter) => setPanel('assets', { filter: value });
  const setQuery = (value: string) => setPanel('assets', { query: value });
  const openPhone = useUi((s) => s.openPhone);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="rule-b flex h-bar shrink-0 items-center gap-2 px-2.5">
        {mode === 'browse' ? (
          <>
            <Button tone="outline" icon={<ChevronLeft size={13} />} onClick={() => setMode('library')}>
              {t('assets.library')}
            </Button>
            <h2 className="text-mid font-semibold text-bone">{t('assets.browse')}</h2>
          </>
        ) : (
          <>
            {/* Three pages: the files, the slides made here and the moving
                overlays. Downloading has its own section in the rail. */}
            <Segmented
              value={mode}
              onChange={(value: Mode) => setMode(value)}
              options={[
                { value: 'library', label: t('assets.tabFiles') },
                { value: 'slides', label: t('builder.tab') },
                { value: 'effects', label: t('assets.effects') },
              ]}
            />
            {mode === 'library' && (
              <>
                <div className="searchbar ml-auto w-[220px]">
                  <Search size={13} className="shrink-0 text-bone-faint" />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={t('assets.search')}
                    aria-label={t('assets.search')}
                  />
                  {query && (
                    <IconButton label={t('common.close')} size="sm" onClick={() => setQuery('')}>
                      <X size={12} />
                    </IconButton>
                  )}
                </div>
                <AddMenu onBrowse={() => setMode('browse')} onPhone={() => openPhone('share')} />
              </>
            )}
          </>
        )}
      </div>

      {mode === 'library' ? (
        <>
          <SharedScreens />
          <LibraryRows kind={kind} setKind={setKind} query={query} />
        </>
      ) : mode === 'browse' ? (
        <FileBrowser />
      ) : mode === 'effects' ? (
        <EffectsGallery />
      ) : mode === 'slides' ? (
        <SlideBuilder />
      ) : null}
    </div>
  );
}

/** The three ways a file gets into the library, behind one button. */
function AddMenu({ onBrowse, onPhone }: { onBrowse(): void; onPhone(): void }) {
  const addAssets = useLibrary((s) => s.addAssets);
  const drives = useUsb((s) => s.drives);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    // Escape closes the menu and goes no further: on its own it clears the
    // screen, which is not what someone dismissing a menu means.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const pick = async () => {
    setOpen(false);
    const files = await window.vea.pickFiles('media');
    if (files.length) {
      addAssets(files.map((file) => ({ path: file.path, name: baseName(file.path) })));
      warmDecks(files.map((file) => file.path));
    }
  };

  const item =
    'flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-left text-base text-bone-soft transition-colors hover:bg-ink-700 hover:text-bone';

  return (
    <div ref={ref} className="relative shrink-0">
      <Button
        tone="solid"
        icon={<Plus size={13} />}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(!open)}
      >
        {t('assets.addMenu')}
        <ChevronDown size={12} />
      </Button>
      {open && (
        <div
          role="menu"
          className="rise absolute right-0 top-[calc(100%+4px)] z-30 w-[340px] rounded-float border border-ink-600 bg-ink-800 p-1 shadow-lift"
        >
          {/* One row for "from this computer": the file picker, and the
              folder browser beside it for when the file is hard to find. */}
          <div className="flex items-center gap-1">
            <button type="button" role="menuitem" className={clsx(item, 'flex-1')} onClick={() => void pick()}>
              <FileUp size={14} className="shrink-0 text-bone-faint" />
              {t('assets.addFiles')}
            </button>
            <button
              type="button"
              role="menuitem"
              title={t('assets.browse')}
              className="shrink-0 rounded-control px-2 py-2 text-small text-bone-dim transition-colors hover:bg-ink-700 hover:text-bone"
              onClick={() => {
                setOpen(false);
                onBrowse();
              }}
            >
              {t('assets.browseShort')}
            </button>
          </div>
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() => {
              setOpen(false);
              onPhone();
            }}
          >
            <MonitorSmartphone size={14} className="shrink-0 text-bone-faint" />
            {t('assets.fromPhone')}
          </button>
          {drives.map((drive) => (
            <button
              key={drive.path}
              type="button"
              role="menuitem"
              className={item}
              onClick={() => {
                setOpen(false);
                showUsb(drive.path);
              }}
            >
              <Usb size={14} className="shrink-0 text-signal" />
              {t('usb.fromDrive').replace('{name}', driveName(drive))}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The rows of the Archivos page, in the order a service reaches for them. */
const ROWS: { kind: Exclude<Filter, 'all'>; label: MessageKey }[] = [
  { kind: 'received', label: 'assets.filterReceived' },
  { kind: 'image', label: 'assets.filterImages' },
  { kind: 'video', label: 'assets.filterVideo' },
  { kind: 'document', label: 'assets.filterSlides' },
  { kind: 'audio', label: 'assets.filterAudio' },
];

const inRow = (asset: Asset, kind: Exclude<Filter, 'all'>) =>
  kind === 'received' ? !!asset.receivedFrom : !asset.receivedFrom && asset.kind === kind;

/**
 * The library as one row per kind — pictures, videos, presentations — each
 * scrolling sideways with the newest file on the left, so what was added for
 * this week is the first thing in its row. "Ver todos" opens one kind as a
 * grid, for the week someone has to find a picture from last year.
 */
function LibraryRows({
  kind,
  setKind,
  query,
}: {
  kind: Filter;
  setKind(value: Filter): void;
  query: string;
}) {
  const assets = useLibrary((s) => s.assets);
  const removeAsset = useLibrary((s) => s.removeAsset);
  const addAssets = useLibrary((s) => s.addAssets);
  const settings = useSettings((s) => s.settings);
  const backdrop = useOutput((s) => s.live.backdrop);

  const shown = useMemo(
    () =>
      assets
        .filter((asset) => !asset.effect)
        .filter((asset) => !query.trim() || matches(asset.name, query) || matches(asset.receivedFrom ?? '', query))
        .sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt)),
    [assets, query],
  );

  if (assets.length === 0) {
    return (
      <div className="flex-1">
        <Empty
          dropZone
          icon={<ImageIcon size={22} />}
          action={
            <Button
              tone="outline"
              icon={<Plus size={13} />}
              onClick={() => {
                void window.vea.pickFiles('media').then((files) => {
                  if (!files.length) return;
                  addAssets(files.map((file) => ({ path: file.path, name: baseName(file.path) })));
                  warmDecks(files.map((file) => file.path));
                });
              }}
            >
              {t('assets.add')}
            </Button>
          }
        >
          {t('assets.empty')}
        </Empty>
      </div>
    );
  }

  if (shown.length === 0) {
    return (
      <div className="flex-1">
        <Empty icon={<Search size={22} />}>{t('assets.noMatches')}</Empty>
      </div>
    );
  }

  const tile = (asset: Asset) => (
    <AssetTile
      key={asset.id}
      asset={asset}
      isHouse={settings.houseBackgroundId === asset.id}
      isBackdrop={backdrop?.src === asset.path}
      onRemove={() => removeAsset(asset.id)}
    />
  );

  const open = ROWS.find((row) => row.kind === kind);
  if (open) {
    const files = shown.filter((asset) => inRow(asset, open.kind));
    return (
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <header className="mb-2.5 flex items-center gap-2">
          <Button tone="outline" size="sm" icon={<ChevronLeft size={12} />} onClick={() => setKind('all')}>
            {t('assets.tabFiles')}
          </Button>
          <h2 className="text-mid font-semibold text-bone">{t(open.label)}</h2>
          <span className="num text-small text-bone-faint">{files.length}</span>
        </header>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(208px*var(--ui-scale)),1fr))] gap-3">
          {files.map(tile)}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto py-2" data-asset-rows>
      {ROWS.map((row) => {
        const files = shown.filter((asset) => inRow(asset, row.kind));
        if (files.length === 0) return null;
        return (
          <section key={row.kind} className="pb-2" data-asset-row={row.kind}>
            <header className="flex h-row items-center gap-2 px-3">
              <h2 className="label">{t(row.label)}</h2>
              <span className="num text-small text-bone-faint">{files.length}</span>
              {files.length > 3 && (
                <button
                  type="button"
                  onClick={() => setKind(row.kind)}
                  className="ml-auto flex items-center gap-0.5 rounded-control px-1.5 py-0.5 text-small text-bone-dim transition-colors hover:text-bone"
                >
                  {t('assets.seeAll')}
                  <ChevronRight size={12} />
                </button>
              )}
            </header>
            <div className="flex gap-3 overflow-x-auto px-3 pb-2 [&>*]:w-[calc(208px*var(--ui-scale))] [&>*]:shrink-0">
              {files.map(tile)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/**
 * One file in the library.
 *
 * The thumbnail is the whole tile and the caption sits under it, because an
 * operator recognises last week's background by looking at it, not by reading
 * "fondo-culto-final-v2.jpg". What the file *is to this service* — the house
 * background, the one currently behind the slides — is a badge that stays put,
 * not something that appears when the mouse happens to be over the tile.
 */
function AssetTile({
  asset,
  isHouse,
  isBackdrop,
  onRemove,
}: {
  asset: Asset;
  isHouse: boolean;
  isBackdrop: boolean;
  onRemove(): void;
}) {
  const canStream = useCanStream() && (asset.kind === 'video' || asset.kind === 'audio');

  return (
    <figure
      {...cueDragProps(() => cuesForFiles([asset]), asset.name)}
      className={clsx(
        'group overflow-hidden rounded-panel border bg-ink-850 transition-colors',
        isBackdrop ? 'border-signal-edge' : 'border-ink-600 hover:border-ink-500',
      )}
    >
      <div className="relative aspect-video bg-black">
        <Thumbnail path={asset.path} kind={asset.kind} />

        {(isHouse || isBackdrop || asset.receivedFrom) && (
          <div className="pointer-events-none absolute left-1.5 top-1.5 flex min-w-0 max-w-[calc(100%-12px)] gap-1">
            {asset.receivedFrom && (
              <Chip solid className="min-w-0">
                {asset.forDate ? (
                  <CalendarDays size={10} className="mr-1 shrink-0" />
                ) : (
                  <Smartphone size={10} className="mr-1 shrink-0" />
                )}
                <span className="truncate">
                  {t('assets.receivedFrom')} {asset.receivedFrom}
                  {asset.forDate ? ` · ${dayLabel(asset.forDate)}` : ''}
                </span>
              </Chip>
            )}
            {isBackdrop && <Chip tone="signal" solid>{t('assets.inUse')}</Chip>}
            {isHouse && !isBackdrop && (
              <Chip tone="stage" solid>
                {t('assets.houseBackground')}
              </Chip>
            )}
          </div>
        )}

        {/* Actions appear on hover but stay reachable by keyboard. */}
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-0.5 bg-gradient-to-t from-black/90 to-transparent px-1 pb-1 pt-5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          <IconButton
            label={t('common.stage')}
            size="sm"
            tone="overlay"
            onClick={() => withCue(asset.path, asset.name, (cue) => stageCue(cue))}
          >
            <MonitorUp size={12} />
          </IconButton>
          <IconButton
            label={t('common.send')}
            size="sm"
            tone="overlay"
            onClick={() => withCue(asset.path, asset.name, (cue) => sendCue(cue))}
          >
            <Play size={12} />
          </IconButton>
          {canStream && (
            <IconButton
              label={`${t('streamVideo.only')}: ${t('streamVideo.onlyHint')}`}
              size="sm"
              tone="overlay"
              data-stream-only
              onClick={() => void sendToStream(asset.path, asset.name)}
            >
              <Radio size={12} />
            </IconButton>
          )}
          {asset.kind !== 'document' && (
          <IconButton
            label={t('assets.asBackdrop')}
            size="sm"
            tone="overlay"
            className={clsx(isBackdrop && 'text-signal hover:text-signal')}
            onClick={() => showBackground(asset)}
          >
            <ImageIcon size={12} />
          </IconButton>
          )}
          <IconButton
            label={t('service.addTo')}
            size="sm"
            tone="overlay"
            onClick={() => addCueToService(cueForFileNow(asset.path, asset.name))}
          >
            <ListPlus size={12} />
          </IconButton>
          <IconButton
            label={t('assets.remove')}
            size="sm"
            tone="overlay"
            className="ml-auto hover:bg-onair/70"
            onClick={onRemove}
          >
            <Trash2 size={12} />
          </IconButton>
        </div>
      </div>

      <figcaption className="flex items-center gap-1.5 px-2.5 py-2">
        <KindIcon kind={asset.kind} />
        <span className="min-w-0 flex-1 truncate text-base text-bone-soft" title={asset.name}>
          {asset.name}
        </span>
        {asset.sizeBytes ? (
          <span className="num shrink-0 text-micro text-bone-faint">
            {fileSize(asset.sizeBytes)}
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}

/**
 * Presenters sharing their laptop screen right now, above the files: a live
 * picture is the one thing in this panel that will not wait. Each tile is the
 * real picture, small, so the operator can see it is the presentation and not
 * an inbox before sending it. It disappears when the presenter stops.
 */
function SharedScreens() {
  const shares = useScreenShares((s) => s.shares);
  if (shares.length === 0) return null;
  return (
    <section className="rule-b shrink-0 px-3 pb-3 pt-2.5" aria-label={t('screen.title')}>
      <h3 className="mb-2 text-micro font-semibold uppercase tracking-[0.06em] text-bone-faint">
        {t('screen.title')}
      </h3>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(208px*var(--ui-scale)),1fr))] gap-3">
        {shares.map((share) => (
          <ScreenTile key={share.id} share={share} />
        ))}
      </div>
    </section>
  );
}

function ScreenTile({ share }: { share: ScreenShareInfo }) {
  const { stream, state, stats } = useScreenStream(share.id);
  const onAir = useOutput((s) => s.live.slide.kind === 'screen' && s.live.slide.data.id === share.id);
  const staged = useOutput((s) => s.staged?.slide.kind === 'screen' && s.staged.slide.data.id === share.id);
  const ref = useRef<HTMLVideoElement>(null);
  const label = `${t('screen.label')} ${share.name}`;
  const cue = () => screenCue(share.id, share.name, label);

  useEffect(() => {
    const video = ref.current;
    if (!video || video.srcObject === stream) return;
    video.srcObject = stream;
    if (stream) void video.play().catch(() => undefined);
  }, [stream]);

  return (
    <figure
      className={clsx(
        'overflow-hidden rounded-panel border bg-ink-850 transition-colors',
        onAir ? 'border-onair-edge' : staged ? 'border-stage-edge' : 'border-ink-600',
      )}
    >
      <div className="relative aspect-video bg-black">
        <video ref={ref} muted autoPlay playsInline className="h-full w-full object-contain" />
        {!stream && (
          <span className="absolute inset-0 flex items-center justify-center text-small text-bone-dim">
            {t('screen.connecting')} {share.name}…
          </span>
        )}
        {/* How far behind the presenter the picture runs, so a slow network is
            noticed before the sermon rather than during it. */}
        {stats && state === 'live' && (
          <span
            className="num pointer-events-auto absolute bottom-1.5 right-1.5 rounded-control bg-ink-900 px-1.5 py-0.5 text-micro text-bone-soft"
            title={t('screen.delayHint')}
          >
            {t('screen.delay')} ≈{stats.delayMs} ms{stats.projector ? ` · ${stats.fps} fps` : ''}
          </span>
        )}
        <div className="pointer-events-none absolute left-1.5 top-1.5 flex gap-1">
          {onAir ? (
            <Chip tone="live" solid>
              {t('screen.onAir')}
            </Chip>
          ) : staged ? (
            <Chip tone="stage" solid>
              {t('screen.staged')}
            </Chip>
          ) : state === 'reconnecting' ? (
            <Chip solid>{t('screen.reconnecting')}</Chip>
          ) : (
            <Chip solid>
              <span className="mr-1 h-1.5 w-1.5 rounded-full bg-signal" />
              {t('screen.receiving')}
            </Chip>
          )}
        </div>
      </div>
      <figcaption className="flex items-center gap-1.5 py-1 pl-2.5 pr-1">
        <Laptop size={13} className="shrink-0 text-bone-faint" />
        <span className="min-w-0 flex-1 truncate text-base text-bone-soft" title={label}>
          {label}
        </span>
        <IconButton label={t('common.stage')} size="sm" onClick={() => void stageCue(cue())}>
          <MonitorUp size={13} />
        </IconButton>
        <Button tone={onAir ? 'outline' : 'solid'} size="sm" icon={<Play size={12} />} onClick={() => void sendCue(cue())}>
          {t('common.send')}
        </Button>
      </figcaption>
    </figure>
  );
}

function FileBrowser() {
  const settings = useSettings((s) => s.settings);
  const updateSettings = useSettings((s) => s.update);
  const addAssets = useLibrary((s) => s.addAssets);

  const [roots, setRoots] = useState<{ name: FileRootName; path: string }[]>([]);
  const [dir, setDir] = useState<string | null>(settings.lastBrowseDir);
  const [entries, setEntries] = useState<DirEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void window.vea.fileRoots().then((found) => {
      setRoots(found);
      if (!dir && found[0]) setDir(found[0].path);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!dir) return;
    void window.vea.listDir(dir).then((result) => {
      setEntries(result.entries);
      setError(result.error ?? null);
    });
    updateSettings({ lastBrowseDir: dir });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dir]);

  const crumbs = useMemo(() => breadcrumbs(dir), [dir]);
  const files = entries.filter((entry) => !entry.isDir);
  const folders = entries.filter((entry) => entry.isDir);

  // A USB stick, when one is open, takes the place of the folder view.
  const drives = useUsb((s) => s.drives);
  const openDrive = useUsb((s) => s.open);
  const setOpenDrive = useUsb((s) => s.setOpen);
  const usb = drives.find((drive) => drive.path === openDrive) ?? null;
  const eject = async (path: string) => {
    const result = await window.vea.usbEject(path);
    toast(result.ok ? t('usb.ejected') : t('usb.ejectBusy'), { tone: result.ok ? 'good' : 'warn' });
  };

  return (
    <div className="flex min-h-0 flex-1">
      <nav className="rule-r w-[170px] shrink-0 overflow-y-auto py-1.5">
        {drives.map((drive) => (
          <div
            key={drive.path}
            data-usb-drive={drive.label}
            className={clsx(
              'flex w-full items-center transition-colors',
              usb?.path === drive.path ? 'bg-signal-soft text-signal' : 'text-bone-soft hover:bg-ink-800',
            )}
          >
            <button
              type="button"
              onClick={() => setOpenDrive(drive.path)}
              className="flex min-w-0 flex-1 items-center gap-1.5 py-1 pl-2.5 text-left text-base font-medium"
            >
              <Usb size={12} className="shrink-0" />
              <span className="truncate">{driveName(drive)}</span>
            </button>
            <IconButton label={t('usb.eject')} size="sm" onClick={() => void eject(drive.path)} className="mr-1">
              <ArrowUpFromLine size={12} />
            </IconButton>
          </div>
        ))}
        {drives.length > 0 && <div className="rule-b mx-2.5 my-1.5" />}
        {roots.map((root) => (
          <button
            key={root.path}
            type="button"
            onClick={() => {
              setOpenDrive(null);
              setDir(root.path);
            }}
            className={clsx(
              'flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-base transition-colors',
              !usb && dir === root.path ? 'bg-signal-soft text-signal' : 'text-bone-soft hover:bg-ink-800',
            )}
          >
            <FolderOpen size={12} className="shrink-0" />
            <span className="truncate">{t(`files.${root.name}`)}</span>
          </button>
        ))}
        {drives.length === 0 && (
          <p className="mt-3 flex gap-1.5 px-2.5 text-small leading-snug text-bone-faint">
            <Usb size={12} className="mt-[3px] shrink-0" />
            {t('usb.hint')}
          </p>
        )}
      </nav>

      {usb ? (
        <UsbFiles drive={usb} />
      ) : (
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="rule-b flex h-8 shrink-0 items-center gap-0.5 overflow-x-auto px-2.5">
          {crumbs.map((crumb, index) => (
            <span key={crumb.path} className="flex shrink-0 items-center gap-0.5">
              {index > 0 && <ChevronRight size={11} className="text-bone-faint" />}
              <button
                type="button"
                onClick={() => setDir(crumb.path)}
                className="rounded-control px-1 py-0.5 text-small text-bone-dim transition-colors hover:text-bone"
              >
                {crumb.label}
              </button>
            </span>
          ))}
        </div>

        {error ? (
          <Empty icon={<FolderOpen size={22} />}>{error}</Empty>
        ) : entries.length === 0 ? (
          <Empty icon={<FolderOpen size={22} />}>{t('assets.browseEmpty')}</Empty>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {folders.length > 0 && (
              <div className="mb-3 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-1.5">
                {folders.map((folder) => (
                  <button
                    key={folder.path}
                    type="button"
                    onDoubleClick={() => setDir(folder.path)}
                    onClick={() => setDir(folder.path)}
                    className="flex items-center gap-1.5 rounded-control border border-ink-600 px-2 py-1.5 text-left text-base text-bone-soft transition-colors hover:border-signal-edge hover:text-bone"
                  >
                    <FolderOpen size={12} className="shrink-0 text-bone-faint" />
                    <span className="truncate">{folder.name}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(208px*var(--ui-scale)),1fr))] gap-3">
              {files.map((file) => (
                <figure
                  key={file.path}
                  {...cueDragProps(() => cuesForFiles([file]), file.name)}
                  className="group overflow-hidden rounded-panel border border-ink-600 bg-ink-850"
                >
                  <div className="relative aspect-video bg-black">
                    <Thumbnail path={file.path} kind={kindOf(file.path)} />
                    {/* The same four verbs as a library tile, in the same
                        order. A file someone emailed this morning is just as
                        likely to belong in the rundown as one already
                        imported, and having to add it to the library first was
                        a step with no reason behind it. */}
                    <div className="absolute inset-x-0 bottom-0 flex items-center gap-0.5 bg-gradient-to-t from-black/90 to-transparent px-1 pb-1 pt-5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <IconButton
                        label={t('common.stage')}
                        size="sm"
                        tone="overlay"
                        onClick={() => withCue(file.path, undefined, (cue) => stageCue(cue))}
                      >
                        <MonitorUp size={12} />
                      </IconButton>
                      <IconButton
                        label={t('common.send')}
                        size="sm"
                        tone="overlay"
                        onClick={() => withCue(file.path, undefined, (cue) => sendCue(cue))}
                      >
                        <Play size={12} />
                      </IconButton>
                      <IconButton
                        label={t('service.addTo')}
                        size="sm"
                        tone="overlay"
                        onClick={() => addCueToService(cueForFileNow(file.path))}
                      >
                        <ListPlus size={12} />
                      </IconButton>
                      <IconButton
                        label={t('assets.add')}
                        size="sm"
                        tone="overlay"
                        className="ml-auto"
                        onClick={() => {
                          addAssets([{ path: file.path }]);
                          warmDecks([file.path]);
                        }}
                      >
                        <Plus size={12} />
                      </IconButton>
                    </div>
                  </div>
                  <figcaption className="flex items-center gap-1.5 px-2.5 py-2">
                    <KindIcon kind={kindOf(file.path)} />
                    <span className="min-w-0 flex-1 truncate text-base text-bone-soft" title={file.name}>
                      {file.name}
                    </span>
                    <span className="num shrink-0 text-micro text-bone-faint">
                      {fileSize(file.sizeBytes)}
                    </span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
}

/**
 * One tile's picture.
 *
 * Thumbnails come off disk over the file protocol, decoded one at a time, so a
 * folder of eighty photos used to fill in as a stuttering grid of black holes
 * punching into view in whatever order they happened to finish. Each tile now
 * holds a breathing placeholder from the moment it mounts and cross-fades the
 * picture over it, which turns the same wait into something that looks like
 * loading rather than like the app misfiring.
 */
export function Thumbnail({ path, kind }: { path: string; kind: Asset['kind'] }) {
  const deckCover = useDeckCover(kind === 'document' ? path : null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const url = assetUrl(deckCover ?? path);

  const nodeRef = useRef<HTMLImageElement | HTMLVideoElement | null>(null);

  /**
   * Reset to the placeholder for a new picture — and ask the element whether it
   * is in fact already showing one.
   *
   * Leaving the tab and coming back remounts the whole grid against a warm
   * cache, and a cached picture can be decoded before React's `load` handler
   * ever runs. The event then never arrives, and the library returns as a page
   * of shimmering grey boxes that resolve into nothing. Reading `complete` —
   * before paint, so the placeholder never flashes over a picture that is
   * already there — closes that window whichever way the race falls.
   */
  useLayoutEffect(() => {
    const node = nodeRef.current;
    if (node instanceof HTMLImageElement && node.complete) {
      setState(node.naturalWidth > 0 ? 'ready' : 'failed');
      return;
    }
    // HAVE_CURRENT_DATA: there is a frame to show.
    if (node instanceof HTMLVideoElement && node.readyState >= 2) {
      setState('ready');
      return;
    }
    setState('loading');
  }, [url]);

  if (state === 'failed' || kind === 'audio' || (kind === 'document' && !deckCover)) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-bone-faint">
        <KindIcon kind={kind} size={18} />
        {state === 'failed' && (
          <span className="px-2 text-center text-micro">{t('assets.missing')}</span>
        )}
      </div>
    );
  }

  const picture = clsx(
    'h-full w-full object-cover',
    state === 'ready' ? 'fade-in' : 'opacity-0',
  );

  return (
    <>
      {state === 'loading' && <div className="shimmer absolute inset-0" aria-hidden />}
      {kind === 'video' && !deckCover ? (
        <video
          ref={nodeRef as React.RefObject<HTMLVideoElement>}
          src={url}
          muted
          playsInline
          preload="metadata"
          onLoadedData={() => setState('ready')}
          onError={() => setState('failed')}
          className={picture}
        />
      ) : (
        <img
          ref={nodeRef as React.RefObject<HTMLImageElement>}
          src={url}
          alt=""
          loading="lazy"
          draggable={false}
          onLoad={() => setState('ready')}
          onError={() => setState('failed')}
          className={picture}
        />
      )}
    </>
  );
}

/** The first slide of a deck that has been rendered, to use as its thumbnail. */
function useDeckCover(path: string | null): string | null {
  const [cover, setCover] = useState<string | null>(null);
  useEffect(() => {
    setCover(null);
    if (!path) return;
    let alive = true;
    const look = () =>
      void cachedDeck(path).then((deck) => {
        if (alive && deck) setCover(deck.slides[0]?.image ?? null);
      });
    look();
    // A deck rendered after the tile mounted gets its picture then.
    const onReady = (event: Event) => {
      if ((event as CustomEvent<string>).detail === path) look();
    };
    window.addEventListener(DECK_READY, onReady);
    return () => {
      alive = false;
      window.removeEventListener(DECK_READY, onReady);
    };
  }, [path]);
  return cover;
}

export function KindIcon({ kind, size = 11 }: { kind: Asset['kind']; size?: number }) {
  const Icon =
    kind === 'video' ? Video : kind === 'audio' ? Music : kind === 'document' ? FileText : ImageIcon;
  return <Icon size={size} className="shrink-0 text-bone-faint" />;
}

function breadcrumbs(dir: string | null): { label: string; path: string }[] {
  if (!dir) return [];
  // Windows paths ("C:\Users\…") split on backslashes and start at a drive.
  const sep = dir.includes('\\') ? '\\' : '/';
  const parts = dir.split(/[\\/]/).filter(Boolean);
  const out: { label: string; path: string }[] = [];
  let path = '';
  for (const part of parts) {
    if (!path) path = sep === '/' ? `/${part}` : `${part}${sep}`;
    else path = path.endsWith(sep) ? `${path}${part}` : `${path}${sep}${part}`;
    out.push({ label: part, path });
  }
  // Keep the trail short enough to stay on one line.
  return out.slice(-4);
}
