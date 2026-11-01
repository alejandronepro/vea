import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  ChevronRight,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  ListPlus,
  Monitor,
  MonitorUp,
  Music,
  Play,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type { Asset, DirEntry } from '../../../shared/types';
import { assetUrl, baseName, kindOf } from '../../lib/assetUrl';
import { fileSize, matches } from '../../lib/util';
import type { Cue } from '../../../shared/types';
import {
  addCueToService,
  applyHouseBackground,
  sendCue,
  setEffect,
  showBackground,
  stageCue,
} from '../../state/actions';
import { cueDragProps, cuesForFiles } from '../../state/cueDrag';
import { DECK_READY, cueForFile, warmDecks } from '../../state/decks';
import { cachedDeck } from '../../domain/slides';
import { useLibrary } from '../../state/libraryStore';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { toast, useUi } from '../../state/uiStore';
import { Button, Chip, Empty, IconButton, PanelBar, Segmented } from '../../ui';
import { t, type MessageKey } from '../../lib/i18n';
import { EffectsGallery } from './EffectsGallery';
import { DownloadPanel } from './DownloadPanel';

type Mode = 'library' | 'browse' | 'download' | 'effects';
/** Which kinds the library grid is showing. */
type Filter = 'all' | 'image' | 'video' | 'document';

/** Build the cue for a file (rendering a presentation first), then act on it. */
function withCue(path: string, name: string | undefined, act: (cue: Cue) => unknown): void {
  void cueForFile(path, name).then((cue) => {
    if (cue) void act(cue);
  });
}

/**
 * Images, video and slides.
 *
 * Two modes, because an operator has two habits: the handful of backgrounds
 * they reuse every week, and the one file someone emailed them this morning.
 * The library is for the first; the browser reaches the second without making
 * them import it first. A third, Descargar, fetches a video or song from the
 * web straight into the library.
 */
export function AssetBrowser() {
  // Which half of the panel is open, what it is filtered to and what was typed
  // are remembered: coming back from the hymnal to a reset search and a folder
  // you had navigated three levels into is the same work done twice.
  const { mode, filter: kind, query } = useUi((s) => s.panels.assets);
  const setPanel = useUi((s) => s.setPanel);
  const setMode = (value: Mode) => setPanel('assets', { mode: value });
  const setKind = (value: Filter) => setPanel('assets', { filter: value });
  const setQuery = (value: string) => setPanel('assets', { query: value });
  const backdrop = useOutput((s) => s.live.backdrop);
  const setBackdrop = useOutput((s) => s.setBackdrop);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="rule-b flex h-bar shrink-0 items-center gap-2 px-2.5">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'library', label: t('assets.library') },
            { value: 'browse', label: t('assets.browse') },
            { value: 'download', label: t('assets.download') },
            { value: 'effects', label: t('assets.effects') },
          ]}
        />

        {mode === 'library' && (
          <>
            {/* A library of one folder needs no filter; a library of eighty
                backgrounds and four videos needs one every week. */}
            <Segmented
              value={kind}
              onChange={setKind}
              options={[
                { value: 'all', label: t('assets.filterAll') },
                { value: 'image', label: t('assets.filterImages') },
                { value: 'video', label: t('assets.filterVideo') },
                { value: 'document', label: t('assets.filterSlides') },
              ]}
            />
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
          </>
        )}
      </div>

      {mode === 'library' ? (
        <LibraryGrid kind={kind} query={query} />
      ) : mode === 'browse' ? (
        <FileBrowser />
      ) : mode === 'effects' ? (
        <EffectsGallery />
      ) : (
        <DownloadPanel />
      )}

      {/* The same bar as every other panel. What is behind the slides is the
          one piece of state this panel owns, so it is stated here rather than
          being something the operator has to remember setting. */}
      <PanelBar
        actions={
          <>
            <WallpaperButton />
            <AddFilesButton />
          </>
        }
      >
        <span className="label shrink-0">{t('assets.backdropNow')}</span>
        <span className="min-w-0 max-w-[180px] truncate text-base text-bone-soft">
          {backdrop ? backdrop.name : t('assets.noBackdrop')}
        </span>
        {backdrop && (
          <Button size="sm" tone="outline" onClick={() => setBackdrop(null, null)}>
            {t('assets.clearBackdrop')}
          </Button>
        )}
        <EffectStatus />
      </PanelBar>
    </div>
  );
}

/**
 * Which effect is up, said beside the background, with the way to take it off.
 * Choosing one is done in the Efectos gallery.
 */
function EffectStatus() {
  const effect = useSettings((s) => s.settings.effect);
  const assets = useLibrary((s) => s.assets);
  const setPanel = useUi((s) => s.setPanel);
  const name =
    effect.kind === 'video'
      ? (assets.find((asset) => asset.id === effect.assetId)?.name ?? t('assets.effectVideo'))
      : t(`effect.${effect.kind}` as MessageKey);

  return (
    <div className="flex min-w-0 shrink items-center gap-2 border-l border-ink-600 pl-2">
      <span className="label shrink-0">{t('assets.effect')}</span>
      {effect.show ? (
        <>
          <span className="flex min-w-0 items-center gap-1.5 truncate text-base text-onair">
            <span className="lamp h-1.5 w-1.5 shrink-0 rounded-full bg-onair" />
            <span className="truncate">{name}</span>
          </span>
          <Button size="sm" tone="outline" onClick={() => setEffect({ show: false })}>
            {t('effects.off')}
          </Button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setPanel('assets', { mode: 'effects' })}
          className="truncate text-base text-bone-dim underline-offset-2 hover:text-bone hover:underline"
        >
          {t('assets.effectNone')}
        </button>
      )}
    </div>
  );
}

/** Copy the computer's own wallpaper in and make it the house background. */
function WallpaperButton() {
  const addAssets = useLibrary((s) => s.addAssets);
  const updateSettings = useSettings((s) => s.update);
  const [busy, setBusy] = useState(false);

  return (
    <Button
      tone="outline"
      icon={<Monitor size={12} />}
      title={t('assets.wallpaperHint')}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const result = await window.vea.importWallpaper();
          if (!result.ok) {
            toast(t('assets.wallpaperMissing'), { tone: 'warn' });
            return;
          }
          const [asset] = addAssets([{ path: result.path, name: t('assets.wallpaper') }]);
          if (!asset) return;
          updateSettings({ houseBackgroundId: asset.id });
          showBackground(asset);
          toast(t('assets.wallpaperDone'), { tone: 'good' });
        } finally {
          setBusy(false);
        }
      }}
    >
      {t('assets.wallpaper')}
    </Button>
  );
}

function AddFilesButton() {
  const addAssets = useLibrary((s) => s.addAssets);

  return (
    <Button
      tone="outline"
      icon={<Plus size={12} />}
      onClick={async () => {
        const files = await window.vea.pickFiles('media');
        if (files.length) {
          addAssets(files.map((file) => ({ path: file.path, name: baseName(file.path) })));
          warmDecks(files.map((file) => file.path));
        }
      }}
    >
      {t('assets.add')}
    </Button>
  );
}

function LibraryGrid({ kind, query }: { kind: Filter; query: string }) {
  const assets = useLibrary((s) => s.assets);
  const removeAsset = useLibrary((s) => s.removeAsset);
  const settings = useSettings((s) => s.settings);
  const updateSettings = useSettings((s) => s.update);
  const backdrop = useOutput((s) => s.live.backdrop);

  const shown = useMemo(
    () =>
      assets.filter(
        (asset) =>
          (kind === 'all' || asset.kind === kind) && (!query.trim() || matches(asset.name, query)),
      ),
    [assets, kind, query],
  );

  if (assets.length === 0) {
    return (
      <div className="flex-1">
        <Empty icon={<ImageIcon size={24} />}>{t('assets.empty')}</Empty>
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

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(208px*var(--ui-scale)),1fr))] gap-3">
        {shown.map((asset) => (
          <AssetTile
            key={asset.id}
            asset={asset}
            isHouse={settings.houseBackgroundId === asset.id}
            isBackdrop={backdrop?.src === asset.path}
            onToggleHouse={() => {
              const becoming = settings.houseBackgroundId !== asset.id;
              updateSettings({ houseBackgroundId: becoming ? asset.id : null });
              // Up on the screen at once when nothing else is behind the slides.
              if (becoming) applyHouseBackground();
            }}
            onRemove={() => removeAsset(asset.id)}
          />
        ))}
      </div>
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
  onToggleHouse,
  onRemove,
}: {
  asset: Asset;
  isHouse: boolean;
  isBackdrop: boolean;
  onToggleHouse(): void;
  onRemove(): void;
}) {
  const effect = useSettings((s) => s.settings.effect);
  const updateAsset = useLibrary((s) => s.updateAsset);
  const isEffect = effect.show && effect.kind === 'video' && effect.assetId === asset.id;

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

        {(isHouse || isBackdrop) && (
          <div className="pointer-events-none absolute left-1.5 top-1.5 flex gap-1">
            {isBackdrop && <Chip tone="signal" className="bg-ink-900/80">{t('assets.inUse')}</Chip>}
            {isHouse && (
              <Chip tone="stage" className="bg-ink-900/80">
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
          {asset.kind === 'video' && (
            <IconButton
              label={t('assets.asEffect')}
              size="sm"
              tone="overlay"
              className={clsx(isEffect && 'text-onair hover:text-onair')}
              onClick={() => {
                // Saved to Mis loops as well, so it is there next time.
                updateAsset(asset.id, { effect: true });
                setEffect({ show: true, kind: 'video', assetId: asset.id });
              }}
            >
              <Sparkles size={12} />
            </IconButton>
          )}
          <IconButton
            label={t('service.addTo')}
            size="sm"
            tone="overlay"
            onClick={() => withCue(asset.path, asset.name, addCueToService)}
          >
            <ListPlus size={12} />
          </IconButton>
          <IconButton
            label={isHouse ? t('assets.houseBackground') : t('assets.setHouse')}
            size="sm"
            tone="overlay"
            className={clsx('ml-auto', isHouse && 'text-stage hover:text-stage')}
            onClick={onToggleHouse}
          >
            <Star size={12} fill={isHouse ? 'currentColor' : 'none'} />
          </IconButton>
          <IconButton
            label={t('assets.remove')}
            size="sm"
            tone="overlay"
            className="hover:bg-onair/70"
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

function FileBrowser() {
  const settings = useSettings((s) => s.settings);
  const updateSettings = useSettings((s) => s.update);
  const addAssets = useLibrary((s) => s.addAssets);

  const [roots, setRoots] = useState<{ name: string; path: string }[]>([]);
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

  return (
    <div className="flex min-h-0 flex-1">
      <nav className="rule-r w-[150px] shrink-0 overflow-y-auto py-1.5">
        {roots.map((root) => (
          <button
            key={root.path}
            type="button"
            onClick={() => setDir(root.path)}
            className={clsx(
              'flex w-full items-center gap-1.5 px-2.5 py-1 text-left text-base transition-colors',
              dir === root.path ? 'bg-signal-soft text-signal' : 'text-bone-soft hover:bg-ink-800',
            )}
          >
            <FolderOpen size={12} className="shrink-0" />
            <span className="truncate">{root.name}</span>
          </button>
        ))}
      </nav>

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
                        onClick={() => withCue(file.path, undefined, addCueToService)}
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
function Thumbnail({ path, kind }: { path: string; kind: Asset['kind'] }) {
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

function KindIcon({ kind, size = 11 }: { kind: Asset['kind']; size?: number }) {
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
