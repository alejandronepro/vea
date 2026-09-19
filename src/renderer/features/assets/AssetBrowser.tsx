import { useEffect, useMemo, useState } from 'react';
import { clsx } from 'clsx';
import {
  ChevronRight,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  ListPlus,
  Music,
  Play,
  Plus,
  Star,
  Trash2,
  Video,
} from 'lucide-react';
import type { Asset, DirEntry } from '../../../shared/types';
import { assetUrl, baseName, kindOf } from '../../lib/assetUrl';
import { fileSize } from '../../lib/util';
import { fileCue } from '../../domain/deck';
import { addCueToService, sendCue } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { Button, Empty, IconButton, Segmented } from '../../ui';
import { t } from '../../lib/i18n';

type Mode = 'library' | 'browse';

/**
 * Images, video and slides.
 *
 * Two modes, because an operator has two habits: the handful of backgrounds
 * they reuse every week, and the one file someone emailed them this morning.
 * The library is for the first; the browser reaches the second without making
 * them import it first.
 */
export function AssetBrowser() {
  const [mode, setMode] = useState<Mode>('library');

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="rule-b flex h-10 shrink-0 items-center gap-2 px-2.5">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'library', label: t('assets.library') },
            { value: 'browse', label: t('assets.browse') },
          ]}
        />
        <div className="ml-auto">
          <AddFilesButton />
        </div>
      </div>

      {mode === 'library' ? <LibraryGrid /> : <FileBrowser />}
    </div>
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
        if (files.length) addAssets(files.map((file) => ({ path: file.path, name: baseName(file.path) })));
      }}
    >
      {t('assets.add')}
    </Button>
  );
}

function LibraryGrid() {
  const assets = useLibrary((s) => s.assets);
  const removeAsset = useLibrary((s) => s.removeAsset);
  const settings = useSettings((s) => s.settings);
  const updateSettings = useSettings((s) => s.update);

  if (assets.length === 0) {
    return (
      <div className="flex-1">
        <Empty icon={<ImageIcon size={24} />}>{t('assets.empty')}</Empty>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-2.5">
        {assets.map((asset) => (
          <AssetTile
            key={asset.id}
            asset={asset}
            isHouse={settings.houseBackgroundId === asset.id}
            onToggleHouse={() =>
              updateSettings({
                houseBackgroundId: settings.houseBackgroundId === asset.id ? null : asset.id,
              })
            }
            onRemove={() => removeAsset(asset.id)}
          />
        ))}
      </div>
    </div>
  );
}

function AssetTile({
  asset,
  isHouse,
  onToggleHouse,
  onRemove,
}: {
  asset: Asset;
  isHouse: boolean;
  onToggleHouse(): void;
  onRemove(): void;
}) {
  const setBackdrop = useOutput((s) => s.setBackdrop);

  return (
    <figure className="group overflow-hidden rounded-panel border border-ink-600 bg-ink-850">
      <div className="relative aspect-video bg-black">
        <Thumbnail path={asset.path} kind={asset.kind} />

        {/* Actions appear on hover but stay reachable by keyboard. */}
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-0.5 bg-gradient-to-t from-black/85 to-transparent p-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          <IconButton
            label={t('common.send')}
            size="sm"
            className="text-white hover:bg-white/15"
            onClick={() => void sendCue(fileCue(asset.path, asset.name))}
          >
            <Play size={11} />
          </IconButton>
          <IconButton
            label={t('assets.asBackdrop')}
            size="sm"
            className="text-white hover:bg-white/15"
            onClick={() =>
              setBackdrop(
                asset.kind === 'video'
                  ? {
                      src: asset.path,
                      name: asset.name,
                      loop: true,
                      muted: true,
                      volume: 0,
                      commandId: Date.now(),
                      command: 'play',
                      seekTo: null,
                    }
                  : { src: asset.path, name: asset.name, fit: 'cover' },
                asset.kind === 'video' ? 'media' : 'image',
              )
            }
          >
            <ImageIcon size={11} />
          </IconButton>
          <IconButton
            label={t('service.addTo')}
            size="sm"
            className="text-white hover:bg-white/15"
            onClick={() => addCueToService(fileCue(asset.path, asset.name))}
          >
            <ListPlus size={11} />
          </IconButton>
          <IconButton
            label={isHouse ? t('assets.houseBackground') : t('assets.setHouse')}
            size="sm"
            className={clsx('ml-auto hover:bg-white/15', isHouse ? 'text-stage' : 'text-white')}
            onClick={onToggleHouse}
          >
            <Star size={11} fill={isHouse ? 'currentColor' : 'none'} />
          </IconButton>
          <IconButton
            label={t('assets.remove')}
            size="sm"
            className="text-white hover:bg-onair/60"
            onClick={onRemove}
          >
            <Trash2 size={11} />
          </IconButton>
        </div>
      </div>

      <figcaption className="flex items-center gap-1.5 px-2 py-1.5">
        <KindIcon kind={asset.kind} />
        <span className="min-w-0 flex-1 truncate text-small text-bone-soft">{asset.name}</span>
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

            <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-2.5">
              {files.map((file) => (
                <figure
                  key={file.path}
                  className="group overflow-hidden rounded-panel border border-ink-600 bg-ink-850"
                >
                  <div className="relative aspect-video bg-black">
                    <Thumbnail path={file.path} kind={kindOf(file.path)} />
                    <div className="absolute inset-x-0 bottom-0 flex items-center gap-0.5 bg-gradient-to-t from-black/85 to-transparent p-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <IconButton
                        label={t('common.send')}
                        size="sm"
                        className="text-white hover:bg-white/15"
                        onClick={() => void sendCue(fileCue(file.path))}
                      >
                        <Play size={11} />
                      </IconButton>
                      <IconButton
                        label={t('assets.add')}
                        size="sm"
                        className="ml-auto text-white hover:bg-white/15"
                        onClick={() => addAssets([{ path: file.path }])}
                      >
                        <Plus size={11} />
                      </IconButton>
                    </div>
                  </div>
                  <figcaption className="flex items-center gap-1.5 px-2 py-1.5">
                    <KindIcon kind={kindOf(file.path)} />
                    <span className="min-w-0 flex-1 truncate text-small text-bone-soft">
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

function Thumbnail({ path, kind }: { path: string; kind: Asset['kind'] }) {
  const [failed, setFailed] = useState(false);
  const url = assetUrl(path);

  if (failed || kind === 'audio' || kind === 'document') {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-bone-faint">
        <KindIcon kind={kind} size={18} />
        {failed && <span className="px-2 text-center text-micro">{t('assets.missing')}</span>}
      </div>
    );
  }

  if (kind === 'video') {
    return (
      <video
        src={url}
        muted
        playsInline
        preload="metadata"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
    );
  }

  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      draggable={false}
      onError={() => setFailed(true)}
      className="h-full w-full object-cover"
    />
  );
}

function KindIcon({ kind, size = 11 }: { kind: Asset['kind']; size?: number }) {
  const Icon =
    kind === 'video' ? Video : kind === 'audio' ? Music : kind === 'document' ? FileText : ImageIcon;
  return <Icon size={size} className="shrink-0 text-bone-faint" />;
}

function breadcrumbs(dir: string | null): { label: string; path: string }[] {
  if (!dir) return [];
  const parts = dir.split('/').filter(Boolean);
  const out: { label: string; path: string }[] = [];
  let path = '';
  for (const part of parts) {
    path += `/${part}`;
    out.push({ label: part, path });
  }
  // Keep the trail short enough to stay on one line.
  return out.slice(-4);
}
