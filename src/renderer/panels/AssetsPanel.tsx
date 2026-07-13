import { useState, useRef, useEffect, useCallback } from 'react';
import {
  FaPalette, FaImage, FaFilm, FaFilePdf, FaFilePowerpoint,
  FaPen, FaTrash, FaTrashArrowUp, FaUpload, FaTv,
  FaVolumeHigh, FaVolumeXmark, FaMagnifyingGlass, FaXmark,
  FaPlus, FaFolder, FaChevronLeft, FaHouse, FaCheck,
  FaPlay, FaPause, FaStop,
} from 'react-icons/fa6';
import { useSettings } from '../context/SettingsContext';
import type { BackgroundAsset } from '../context/SettingsContext';
import { useViews } from '../context/ViewsContext';
import { sendToScreen, onPresentationEvent } from '../utils/presentationBus';
import { assetUrl, assetKind } from '../utils/assetUrl';
import { tr } from '../utils/i18n';
import PanelHeader from '../components/PanelHeader';

type AssetType = 'image' | 'video-loop' | 'document';
type Filter = 'all' | 'image' | 'video-loop' | 'document';

const VIDEO_EXTS = ['mp4', 'webm', 'mov', 'avi', 'mkv'];
const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg'];
const DOC_EXTS   = ['pdf', 'pptx', 'ppt'];

function typeFromExt(src: string): AssetType | null {
  const ext = src.split('.').pop()?.toLowerCase() ?? '';
  if (IMAGE_EXTS.includes(ext)) return 'image';
  if (VIDEO_EXTS.includes(ext)) return 'video-loop';
  if (DOC_EXTS.includes(ext))   return 'document';
  return null;
}

function formatTime(s: number) {
  if (!isFinite(s)) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatMtime(ms: number) {
  const d = new Date(ms);
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86400000);
  if (diffDays === 0) return 'Hoy';
  if (diffDays === 1) return 'Ayer';
  if (diffDays < 30) return `${diffDays}d`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// ── Shared media preview (used in list rows) ───────────────────────────────────

export function MediaPreview({ src, name, className }: { src: string; name: string; className?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const kind = assetKind(src);
  const url  = assetUrl(src);

  return (
    <div className={`relative flex items-center justify-center overflow-hidden bg-black ${className ?? ''}`}>
      {kind === 'image' && (
        <img src={url} alt={name} className="h-full w-full object-contain" draggable={false} />
      )}
      {kind === 'video' && (
        <>
          <video ref={videoRef} src={url} muted loop playsInline className="h-full w-full object-contain" />
          <button
            onClick={(e) => {
              e.stopPropagation();
              const v = videoRef.current;
              if (!v) return;
              v.muted = !v.muted;
              setMuted(v.muted);
              if (!v.muted) v.play().catch(() => undefined);
            }}
            title={muted ? 'Unmute' : 'Mute'}
            className="absolute bottom-2 left-2 rounded-lg bg-black/60 px-2 py-1 text-[10px] text-white/80 hover:bg-black/80"
          >
            {muted ? <FaVolumeXmark size={10} /> : <FaVolumeHigh size={10} />}
          </button>
        </>
      )}
      {kind === 'pdf' && (
        <div className="absolute inset-0 overflow-hidden bg-white">
          <iframe
            src={url}
            scrolling="no"
            title={name}
            style={{
              border: 'none',
              width: '850px',
              height: '1100px',
              transform: 'scale(0.37)',
              transformOrigin: 'top left',
              pointerEvents: 'none',
            }}
          />
        </div>
      )}
      {kind === 'pptx' && (
        <div className="flex flex-col items-center gap-2 text-vea-muted/40">
          <FaFilePowerpoint className="text-5xl" />
          <span className="text-xs uppercase">{src.split('.').pop()}</span>
          <p className="px-4 text-center text-[10px] text-vea-muted/30">Exporta a PDF para proyectar</p>
        </div>
      )}
      {(kind === 'other') && (
        <div className="flex flex-col items-center gap-2 text-vea-muted/40">
          <FaFilePdf className="text-5xl" />
          <span className="text-xs uppercase">{src.split('.').pop()}</span>
        </div>
      )}
    </div>
  );
}

// ── Video detail preview with full controls ────────────────────────────────────

function VideoDetailPreview({ src, name }: { src: string; name: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const url = assetUrl(src);

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) { v.play().catch(() => {}); }
    else v.pause();
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  };

  return (
    <div className="relative flex h-full w-full items-center justify-center bg-black overflow-hidden group/vid">
      <video
        ref={videoRef}
        src={url}
        muted
        loop
        playsInline
        className="h-full w-full object-contain"
        onTimeUpdate={(e) => setProgress(e.currentTarget.currentTime)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      {/* Controls overlay */}
      <div className="absolute bottom-0 left-0 right-0 translate-y-1 opacity-0 transition-all duration-150 group-hover/vid:translate-y-0 group-hover/vid:opacity-100 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3">
        {/* Seek bar */}
        <input
          type="range"
          min={0}
          max={duration || 100}
          step={0.1}
          value={progress}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            const v = videoRef.current;
            const t = Number(e.target.value);
            if (v) v.currentTime = t;
            setProgress(t);
          }}
          className="mb-2 h-1 w-full cursor-pointer accent-vea-accent"
        />
        <div className="flex items-center gap-2">
          <button onClick={togglePlay} className="rounded bg-white/10 p-1.5 text-white hover:bg-white/20">
            {playing ? <FaPause size={10} /> : <FaPlay size={10} />}
          </button>
          <span className="text-[10px] text-white/60">{formatTime(progress)} / {formatTime(duration)}</span>
          <div className="ml-auto">
            <button onClick={toggleMute} className="rounded bg-white/10 p-1.5 text-white hover:bg-white/20">
              {muted ? <FaVolumeXmark size={10} /> : <FaVolumeHigh size={10} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main panel ────────────────────────────────────────────────────────────────

export default function AssetsPanel() {
  const { backgrounds, addBackground, renameBackground, deleteBackground, restoreBackground, logAction, settings } = useSettings();
  const lang = settings.appLanguage;
  const { activeViewId, addItem } = useViews();

  // ── Source: 'vea' or a directory path
  const [source, setSource] = useState<'vea' | string>('vea');

  // ── Asset-list state
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<'recent' | 'name' | 'type'>('recent');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [query, setQuery] = useState('');
  const [showTrash, setShowTrash] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [addedId, setAddedId] = useState<string | null>(null);

  // ── Browse state
  const [standardDirs, setStandardDirs] = useState<{ name: string; path: string }[]>([]);
  const [browsePath, setBrowsePath] = useState<string | null>(null);
  const [browseItems, setBrowseItems] = useState<{ name: string; path: string; isDir: boolean; size?: number; mtime?: number }[]>([]);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [historyStack, setHistoryStack] = useState<string[]>([]);
  const [selectedBrowse, setSelectedBrowse] = useState<{ name: string; path: string } | null>(null);
  const [browseSort, setBrowseSort] = useState<'name' | 'type' | 'size' | 'mtime'>('mtime');
  const [browseSortDir, setBrowseSortDir] = useState<'asc' | 'desc'>('desc');

  // ── Live video tracking
  const [liveVideoSrc, setLiveVideoSrc] = useState<string | null>(null);
  const [liveVideoPaused, setLiveVideoPaused] = useState(false);

  // ── Derived lists
  const activeBgs  = backgrounds.filter((b) => !b.deleted);
  const deletedBgs = backgrounds.filter((b) => b.deleted);
  const counts = {
    all: activeBgs.length,
    image: activeBgs.filter((b) => b.type === 'image').length,
    'video-loop': activeBgs.filter((b) => b.type === 'video-loop').length,
    document: activeBgs.filter((b) => b.type === 'document').length,
  };
  const q = query.trim().toLowerCase();
  let visible = activeBgs.filter((b) => (filter === 'all' || b.type === filter) && (!q || b.name.toLowerCase().includes(q)));
  if (sort === 'name') visible = [...visible].sort((a, b) => sortDir === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name));
  else if (sort === 'type') visible = [...visible].sort((a, b) => { const c = a.type.localeCompare(b.type) || a.name.localeCompare(b.name); return sortDir === 'asc' ? c : -c; });
  else visible = sortDir === 'desc' ? [...visible].reverse() : [...visible];

  const selectedAsset = selectedId ? activeBgs.find((b) => b.id === selectedId) ?? null : null;

  // The detail pane reveals when a file is selected; clicking the row again collapses it.
  const assetExpanded = source !== 'vea' ? selectedBrowse !== null : selectedAsset !== null;

  // Retained copies so the detail can animate *out* (fade + column collapse) before unmounting.
  const [displayAsset, setDisplayAsset] = useState<BackgroundAsset | null>(null);
  const [displayBrowse, setDisplayBrowse] = useState<{ name: string; path: string } | null>(null);
  useEffect(() => {
    if (selectedAsset) { setDisplayAsset(selectedAsset); return; }
    const t = setTimeout(() => setDisplayAsset(null), 360);
    return () => clearTimeout(t);
  }, [selectedAsset]);
  useEffect(() => {
    if (selectedBrowse) { setDisplayBrowse(selectedBrowse); return; }
    const t = setTimeout(() => setDisplayBrowse(null), 360);
    return () => clearTimeout(t);
  }, [selectedBrowse]);

  // ── Track presentation events to sync live state
  useEffect(() => {
    return onPresentationEvent((payload) => {
      if (payload.type === 'clear') setLiveVideoSrc(null);
      else if (payload.type !== 'background') setLiveVideoSrc(null);
    });
  }, []);

  // ── Load standard dirs once
  useEffect(() => {
    window.veaAPI?.getStandardDirs?.()
      ?.then((dirs) => setStandardDirs(dirs ?? []))
      ?.catch(() => {});
  }, []);

  const navigateTo = useCallback(async (dirPath: string) => {
    setBrowseLoading(true);
    setSelectedBrowse(null);
    try {
      const items = await window.veaAPI?.readDir?.(dirPath);
      setBrowseItems(items ?? []);
      setBrowsePath(dirPath);
    } catch {
      setBrowseItems([]);
    }
    setBrowseLoading(false);
  }, []);

  const navigateInto = useCallback((dirPath: string) => {
    if (browsePath !== null) setHistoryStack((s) => [...s, browsePath]);
    navigateTo(dirPath);
  }, [browsePath, navigateTo]);

  const switchToDir = useCallback((dirPath: string) => {
    setSource(dirPath);
    setHistoryStack([]);
    setBrowsePath(null);
    setSelectedBrowse(null);
    setBrowseItems([]);
    navigateTo(dirPath);
  }, [navigateTo]);

  const navigateBack = () => {
    setSelectedBrowse(null);
    if (historyStack.length > 0) {
      const prev = historyStack[historyStack.length - 1];
      setHistoryStack((s) => s.slice(0, -1));
      navigateTo(prev);
    } else {
      setBrowsePath(null);
      setBrowseItems([]);
    }
  };

  // ── Asset actions
  const commitRename = (id: string) => {
    if (editName.trim()) renameBackground(id, editName.trim());
    setEditingId(null);
  };

  const handleImport = async () => {
    try {
      const files = await window.veaAPI?.openFileDialog('media');
      if (!files?.length) return;
      for (const f of files) {
        const type = typeFromExt(f.src);
        if (!type) continue;
        addBackground({ name: f.name.replace(/\.[^.]+$/, ''), type, src: f.src });
        logAction('asset:import', `Imported ${type} "${f.name}"`);
      }
      setSource('vea');
    } catch { /* dev without electron */ }
  };

  const flashAdded = (id: string) => {
    setAddedId(id);
    setTimeout(() => setAddedId(null), 1500);
  };

  const importFromBrowse = (src: string, name: string) => {
    const type = typeFromExt(src);
    if (!type) return;
    addBackground({ name: name.replace(/\.[^.]+$/, ''), type, src });
    logAction('asset:import', `Imported ${type} "${name}"`);
  };

  // ── Live video controls
  const sendVideoLive = (asset: BackgroundAsset) => {
    sendToScreen({ type: 'background', data: { name: asset.name, src: asset.src, bgType: asset.type, videoPaused: false } });
    setLiveVideoSrc(asset.src);
    setLiveVideoPaused(false);
  };

  const sendBrowseLive = (src: string, name: string) => {
    const bgType = typeFromExt(src) ?? 'image';
    sendToScreen({ type: 'background', data: { name, src, bgType, videoPaused: false } });
    if (bgType === 'video-loop') {
      setLiveVideoSrc(src);
      setLiveVideoPaused(false);
    }
  };

  const toggleLivePause = (src: string, name: string) => {
    const bgType = typeFromExt(src) ?? 'image';
    const newPaused = !liveVideoPaused;
    sendToScreen({ type: 'background', data: { name, src, bgType, videoPaused: newPaused } });
    setLiveVideoPaused(newPaused);
  };

  const stopLiveVideo = () => {
    sendToScreen({ type: 'clear', data: null });
    setLiveVideoSrc(null);
  };

  // ── Path breadcrumb segments: each segment is {label, path}
  const breadcrumbSegments = (() => {
    if (!browsePath) return [];
    const sourceSegments = source.split(/[\\/]/).filter(Boolean);
    const browseSegments = browsePath.split(/[\\/]/).filter(Boolean);
    // Only show segments beyond the source root
    const extra = browseSegments.slice(sourceSegments.length);
    return extra.map((seg, i) => ({
      label: seg,
      path: '/' + browseSegments.slice(0, sourceSegments.length + i + 1).join('/'),
    }));
  })();

  const filters: { id: Filter; label: string }[] = [
    { id: 'all',       label: lang === 'es' ? 'Todos' : 'All' },
    { id: 'image',     label: lang === 'es' ? 'Imágenes' : 'Images' },
    { id: 'video-loop',label: lang === 'es' ? 'Videos' : 'Videos' },
    { id: 'document',  label: lang === 'es' ? 'Docs' : 'Docs' },
  ];

  const isBrowse = source !== 'vea';

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col animate-fade-in">
      {/* ── Header ── */}
      <PanelHeader
        icon={FaPalette}
        title={tr('nav.assets', lang)}
        subtitle={lang === 'es' ? 'Fondos, imágenes y video' : 'Backgrounds, images & video'}
        accent="text-pink-400"
        iconBg="bg-pink-500/15"
      />

      {/* ── Master/detail: list animates open into list + preview (animated CSS grid — fr
           tracks interpolate on the compositor; the detail is staged to fade in after the
           column settles). ── */}
      <div
        className="grid min-h-0 flex-1 transition-[grid-template-columns,column-gap] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{
          gridTemplateColumns: assetExpanded ? 'minmax(14rem, 2fr) minmax(0, 3fr)' : 'minmax(0, 1fr) minmax(0, 0fr)',
          columnGap: assetExpanded ? '0.75rem' : '0rem',
        }}
      >

        {/* ── LEFT: sources + list ── */}
        <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-vea-border bg-vea-surface/30">

          {/* Sources bar */}
          <div className="border-b border-vea-border/60 p-2">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-vea-muted/50">
              {lang === 'es' ? 'Origen' : 'Source'}
            </p>
            <div className="flex flex-wrap gap-1">
              {/* Vea pill */}
              <button
                onClick={() => { setSource('vea'); setSelectedBrowse(null); }}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium transition-colors ${source === 'vea' ? 'border-vea-accent bg-vea-accent/15 text-vea-accent' : 'border-vea-border text-vea-muted hover:border-vea-accent/40 hover:text-vea-text'}`}
              >
                <FaPalette size={8} /> Vea
              </button>
              {/* Standard dirs */}
              {standardDirs.map((d) => (
                <button
                  key={d.path}
                  onClick={() => switchToDir(d.path)}
                  className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium transition-colors ${
                    isBrowse && (browsePath?.startsWith(d.path) || source === d.path)
                      ? 'border-vea-accent bg-vea-accent/15 text-vea-accent'
                      : 'border-vea-border text-vea-muted hover:border-vea-accent/40 hover:text-vea-text'
                  }`}
                >
                  <FaFolder size={8} className="text-vea-accent/60" /> {d.name}
                </button>
              ))}
            </div>
          </div>

          {/* Vea asset list */}
          {!isBrowse && (
            <>
              {/* Search + controls */}
              <div className="border-b border-vea-border/60 p-2 space-y-2">
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <FaMagnifyingGlass size={11} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-vea-muted/50" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={lang === 'es' ? 'Buscar...' : 'Search...'}
                      className="w-full rounded-lg border border-vea-border bg-vea-bg py-1.5 pl-8 pr-7 text-xs text-vea-text placeholder-vea-muted outline-none focus:border-vea-accent"
                    />
                    {query && (
                      <button onClick={() => setQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-vea-muted/60 hover:text-vea-text">
                        <FaXmark size={10} />
                      </button>
                    )}
                  </div>
                  <button
                    onClick={handleImport}
                    title={lang === 'es' ? 'Importar archivo' : 'Import file'}
                    className="flex-shrink-0 flex items-center gap-1 rounded-lg border border-vea-accent/40 bg-vea-accent/10 px-2 py-1.5 text-[10px] font-semibold text-vea-accent transition-colors hover:bg-vea-accent hover:text-white"
                  >
                    <FaPlus size={9} /> {lang === 'es' ? 'Importar' : 'Import'}
                  </button>
                </div>
                {/* Filter pills */}
                <div className="flex flex-wrap gap-1">
                  {filters.map(({ id, label }) => (
                    <button
                      key={id}
                      onClick={() => setFilter(id)}
                      className={`flex-shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                        filter === id ? 'border-vea-accent bg-vea-accent/15 text-vea-accent' : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
                      }`}
                    >
                      {label} <span className="text-vea-muted/50">{counts[id]}</span>
                    </button>
                  ))}
                </div>
                {/* Sort controls */}
                <div className="flex items-center gap-1">
                  <div className="flex flex-1 gap-0.5">
                    {(['recent', 'name', 'type'] as const).map((s) => (
                      <button
                        key={s}
                        onClick={() => sort === s ? setSortDir((d) => d === 'asc' ? 'desc' : 'asc') : setSort(s)}
                        className={`flex flex-1 items-center justify-center gap-0.5 rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                          sort === s ? 'border-vea-accent/50 bg-vea-accent/15 text-vea-accent' : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
                        }`}
                      >
                        {s === 'recent' ? (lang === 'es' ? 'Fecha' : 'Date') : s === 'name' ? (lang === 'es' ? 'Nombre' : 'Name') : (lang === 'es' ? 'Tipo' : 'Type')}
                        {sort === s && <span className="opacity-60">{sortDir === 'asc' ? ' ↑' : ' ↓'}</span>}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => { setShowTrash((s) => !s); setSelectedId(null); }}
                    title={lang === 'es' ? 'Papelera' : 'Trash'}
                    className={`flex-shrink-0 flex items-center gap-1 rounded border px-1.5 py-1 text-[10px] ${showTrash ? 'border-vea-accent/40 bg-vea-accent/10 text-vea-accent' : 'border-vea-border text-vea-muted hover:border-vea-accent/40'}`}
                  >
                    <FaTrash size={9} />{deletedBgs.length > 0 && <span>{deletedBgs.length}</span>}
                  </button>
                </div>
              </div>

              {/* Asset list */}
              <div className="min-h-0 flex-1 overflow-y-auto">
                {showTrash ? (
                  deletedBgs.length === 0 ? (
                    <p className="py-8 text-center text-sm text-vea-muted">{tr('assets.noDeleted', lang)}</p>
                  ) : (
                    deletedBgs.map((bg) => (
                      <div key={bg.id} className="flex items-center gap-2 border-b border-vea-border/40 px-3 py-2.5">
                        <AssetTypeIcon type={bg.type} />
                        <span className="flex-1 truncate text-xs text-vea-muted">{bg.name}</span>
                        <button
                          onClick={() => restoreBackground(bg.id)}
                          className="flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-400 hover:bg-emerald-500/30"
                        >
                          <FaTrashArrowUp size={8} /> {lang === 'es' ? 'Restaurar' : 'Restore'}
                        </button>
                      </div>
                    ))
                  )
                ) : visible.length === 0 ? (
                  <p className="py-10 text-center text-sm text-vea-muted">
                    {q ? (lang === 'es' ? 'Sin resultados' : 'No results') : (lang === 'es' ? 'Importa o arrastra archivos' : 'Import or drag files here')}
                  </p>
                ) : (
                  visible.map((bg) => {
                    const isSel = selectedId === bg.id;
                    const isLiveSrc = liveVideoSrc === bg.src;
                    return (
                      <div
                        key={bg.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'copy';
                          e.dataTransfer.setData('application/vea-item', JSON.stringify({ type: 'background', label: bg.name, ref: bg.name, displayName: bg.name }));
                        }}
                        onClick={() => setSelectedId((prev) => (prev === bg.id ? null : bg.id))}
                        className={`flex cursor-pointer items-center gap-2.5 border-b border-vea-border/40 px-3 py-2.5 transition-colors ${isSel ? 'bg-vea-accent/10' : 'hover:bg-vea-surface/50'}`}
                      >
                        <div className="h-9 w-14 flex-shrink-0 overflow-hidden rounded bg-black">
                          <TinyPreview src={bg.src} name={bg.name} />
                        </div>
                        <div className="min-w-0 flex-1">
                          {editingId === bg.id ? (
                            <input
                              autoFocus
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') commitRename(bg.id); if (e.key === 'Escape') setEditingId(null); }}
                              onBlur={() => commitRename(bg.id)}
                              onClick={(e) => e.stopPropagation()}
                              className="w-full rounded border border-vea-accent bg-vea-bg px-1.5 py-0.5 text-xs text-vea-text outline-none"
                            />
                          ) : (
                            <p className={`truncate text-xs font-medium ${isSel ? 'text-vea-text' : ''}`}>{bg.name}</p>
                          )}
                          <p className="text-[10px] text-vea-muted/60">
                            {typeLabel(bg.type, lang)}{bg.addedAt ? ` · ${formatMtime(bg.addedAt)}` : ''}
                          </p>
                        </div>
                        <div className="flex flex-shrink-0 items-center gap-1">
                          {isLiveSrc && (
                            <span className="rounded-full bg-red-500/20 px-1.5 py-0.5 text-[9px] font-bold text-red-400">LIVE</span>
                          )}
                          {addedId === bg.id && <FaCheck size={10} className="text-emerald-400" />}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {/* Browse file list */}
          {isBrowse && (
            <>
              {/* Nav bar + sort */}
              <div className="flex items-center gap-1 border-b border-vea-border/60 px-2 py-1.5">
                {/* Back button — only when inside a subdirectory (hidden at source root) */}
                {historyStack.length > 0 && (
                  <button onClick={navigateBack} className="flex-shrink-0 rounded border border-vea-border p-1 text-vea-muted hover:text-vea-text" title="Back">
                    <FaChevronLeft size={9} />
                  </button>
                )}
                {/* Root button */}
                <button
                  onClick={() => { setBrowsePath(null); setBrowseItems([]); setHistoryStack([]); setSelectedBrowse(null); navigateTo(source); }}
                  className="flex-shrink-0 rounded border border-vea-border p-1 text-vea-muted hover:text-vea-text"
                  title="Root"
                >
                  <FaHouse size={9} />
                </button>
                {/* Clickable breadcrumb segments */}
                {breadcrumbSegments.length > 0 && (
                  <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden">
                    {breadcrumbSegments.map((seg, i) => (
                      <span key={seg.path} className="flex items-center gap-0.5 min-w-0">
                        <span className="text-[9px] text-vea-muted/40">/</span>
                        <button
                          onClick={() => {
                            const sliceIdx = historyStack.findIndex((p) => p === seg.path);
                            if (sliceIdx >= 0) setHistoryStack(historyStack.slice(0, sliceIdx));
                            else setHistoryStack((s) => s.slice(0, s.length - (breadcrumbSegments.length - i - 1)));
                            navigateTo(seg.path);
                            setSelectedBrowse(null);
                          }}
                          className={`truncate rounded px-1 py-0.5 text-[10px] transition-colors ${i === breadcrumbSegments.length - 1 ? 'font-medium text-vea-text' : 'text-vea-muted hover:text-vea-accent'}`}
                          title={seg.label}
                        >
                          {seg.label}
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {/* Sort pills */}
                <div className="ml-auto flex items-center gap-0.5">
                  {(['mtime', 'name', 'type', 'size'] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => browseSort === s ? setBrowseSortDir((d) => d === 'asc' ? 'desc' : 'asc') : setBrowseSort(s)}
                      className={`flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[9px] font-medium transition-colors ${
                        browseSort === s ? 'border-vea-accent/50 bg-vea-accent/15 text-vea-accent' : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
                      }`}
                    >
                      {s === 'mtime' ? (lang === 'es' ? 'Fecha' : 'Date') : s === 'name' ? (lang === 'es' ? 'Nombre' : 'Name') : s === 'type' ? (lang === 'es' ? 'Tipo' : 'Type') : (lang === 'es' ? 'Tam.' : 'Size')}
                      {browseSort === s && <span className="opacity-60">{browseSortDir === 'asc' ? '↑' : '↓'}</span>}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                {browseLoading ? (
                  <p className="py-8 text-center text-sm text-vea-muted">{lang === 'es' ? 'Cargando...' : 'Loading...'}</p>
                ) : browseItems.length === 0 ? (
                  <p className="py-8 text-center text-sm text-vea-muted">{lang === 'es' ? 'Carpeta vacía' : 'Empty folder'}</p>
                ) : (
                  [...browseItems]
                    .sort((a, b) => {
                      // Directories always first
                      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
                      if (browseSort === 'size') return browseSortDir === 'desc' ? (b.size ?? 0) - (a.size ?? 0) : (a.size ?? 0) - (b.size ?? 0);
                      if (browseSort === 'mtime') return browseSortDir === 'desc' ? (b.mtime ?? 0) - (a.mtime ?? 0) : (a.mtime ?? 0) - (b.mtime ?? 0);
                      if (browseSort === 'type') {
                        const extA = a.name.split('.').pop()?.toLowerCase() ?? '';
                        const extB = b.name.split('.').pop()?.toLowerCase() ?? '';
                        const c = extA.localeCompare(extB) || a.name.localeCompare(b.name);
                        return browseSortDir === 'asc' ? c : -c;
                      }
                      return browseSortDir === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
                    })
                    .map((item) => {
                    const isSelBrowse = selectedBrowse?.path === item.path;
                    return (
                      <div
                        key={item.path}
                        onClick={() => item.isDir ? navigateInto(item.path) : setSelectedBrowse((prev) => (prev?.path === item.path ? null : item))}
                        className={`flex cursor-pointer items-center gap-2.5 border-b border-vea-border/40 px-3 py-2.5 transition-colors ${isSelBrowse ? 'bg-vea-accent/10' : 'hover:bg-vea-surface/50'}`}
                      >
                        {item.isDir ? (
                          <div className="flex h-9 w-14 flex-shrink-0 items-center justify-center rounded bg-vea-surface">
                            <FaFolder className="text-xl text-vea-muted/40" />
                          </div>
                        ) : (
                          <div className="h-9 w-14 flex-shrink-0 overflow-hidden rounded bg-black">
                            <TinyPreview src={item.path} name={item.name} />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className={`truncate text-xs font-medium ${isSelBrowse ? 'text-vea-text' : ''}`}>
                            {item.isDir ? item.name : item.name.replace(/\.[^.]+$/, '')}
                          </p>
                          <p className="text-[10px] text-vea-muted/60">
                            {item.isDir
                              ? (lang === 'es' ? 'Carpeta' : 'Folder')
                              : [item.name.split('.').pop()?.toUpperCase(), item.size ? formatBytes(item.size) : null, item.mtime ? formatMtime(item.mtime) : null].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>

        {/* ── RIGHT: preview + detail — column animated by the grid, content staged in ── */}
        <div className="min-w-0 overflow-hidden rounded-xl border border-vea-border bg-vea-surface/30"
          style={{ borderWidth: assetExpanded ? undefined : 0 }}
        >
        <div className={`flex h-full flex-col transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${assetExpanded ? 'translate-x-0 opacity-100 delay-150' : 'translate-x-4 opacity-0'}`}>
          {!isBrowse ? (
            displayAsset ? (
              <AssetDetail
                bg={displayAsset}
                lang={lang}
                activeViewId={activeViewId}
                editingId={editingId}
                editName={editName}
                setEditName={setEditName}
                liveVideoSrc={liveVideoSrc}
                liveVideoPaused={liveVideoPaused}
                onStartRename={() => { setEditingId(displayAsset.id); setEditName(displayAsset.name); }}
                onCommitRename={() => commitRename(displayAsset.id)}
                onCancelRename={() => setEditingId(null)}
                onSendLive={() => {
                  if (displayAsset.type === 'video-loop') sendVideoLive(displayAsset);
                  else sendToScreen({ type: 'background', data: { name: displayAsset.name, src: displayAsset.src, bgType: displayAsset.type } });
                }}
                onToggleLivePause={() => toggleLivePause(displayAsset.src, displayAsset.name)}
                onStopLive={stopLiveVideo}
                onAddToSchedule={activeViewId ? () => { addItem(activeViewId, { type: 'background', label: displayAsset.name, ref: displayAsset.name, displayName: displayAsset.name }); flashAdded(displayAsset.id); } : undefined}
                onDelete={() => { deleteBackground(displayAsset.id); setSelectedId(null); }}
              />
            ) : (
              <EmptyDetail lang={lang} />
            )
          ) : (
            displayBrowse ? (
              <BrowseDetail
                item={displayBrowse}
                lang={lang}
                activeViewId={activeViewId}
                liveVideoSrc={liveVideoSrc}
                liveVideoPaused={liveVideoPaused}
                onSendLive={() => sendBrowseLive(displayBrowse.path, displayBrowse.name)}
                onToggleLivePause={() => toggleLivePause(displayBrowse.path, displayBrowse.name.replace(/\.[^.]+$/, ''))}
                onStopLive={stopLiveVideo}
                onAddToAssets={() => importFromBrowse(displayBrowse.path, displayBrowse.name)}
                onAddToSchedule={activeViewId ? () => {
                  addItem(activeViewId, { type: 'background', label: displayBrowse.name, ref: displayBrowse.name, displayName: displayBrowse.name });
                } : undefined}
                browseItems={browseItems.filter((i) => !i.isDir)}
                onSelectBrowse={setSelectedBrowse}
              />
            ) : (
              <EmptyDetail lang={lang} />
            )
          )}
        </div>
        </div>

      </div>
    </div>
  );
}

// ── Small thumbnail used in list rows ─────────────────────────────────────────

function TinyPreview({ src, name }: { src: string; name: string }) {
  const kind = assetKind(src);
  const url  = assetUrl(src);
  if (kind === 'image') return <img src={url} alt={name} className="h-full w-full object-cover" draggable={false} />;
  if (kind === 'video') return <video src={url} muted loop playsInline className="h-full w-full object-cover" />;
  if (kind === 'pdf')   return <div className="flex h-full w-full items-center justify-center bg-red-900/20"><FaFilePdf className="text-red-400/60" size={14} /></div>;
  if (kind === 'pptx')  return <div className="flex h-full w-full items-center justify-center bg-orange-900/20"><FaFilePowerpoint className="text-orange-400/60" size={14} /></div>;
  return <div className="flex h-full w-full items-center justify-center bg-vea-surface"><FaImage className="text-vea-muted/30" size={12} /></div>;
}

// ── Detail panels ──────────────────────────────────────────────────────────────

function EmptyDetail({ lang }: { lang: 'es' | 'en' }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-vea-muted/30">
      <FaImage size={48} />
      <p className="text-sm">{lang === 'es' ? 'Selecciona un archivo para previsualizar' : 'Select a file to preview'}</p>
    </div>
  );
}

// ── Live video control bar ─────────────────────────────────────────────────────

function LiveVideoBar({ src, name, paused, onToggle, onStop, lang }: {
  src: string; name: string; paused: boolean;
  onToggle: () => void; onStop: () => void;
  lang: 'es' | 'en';
}) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/8 px-3 py-2">
      <span className="animate-pulse text-[10px] font-bold text-red-400">● LIVE</span>
      <span className="flex-1 truncate text-xs text-vea-muted">{name}</span>
      <div className="flex items-center gap-1">
        <button
          onClick={onToggle}
          title={paused ? (lang === 'es' ? 'Reanudar' : 'Resume') : (lang === 'es' ? 'Pausar' : 'Pause')}
          className="flex items-center gap-1 rounded border border-vea-border px-2 py-1 text-[10px] text-vea-muted hover:border-vea-accent/40 hover:text-vea-text"
        >
          {paused ? <FaPlay size={9} /> : <FaPause size={9} />}
        </button>
        <button
          onClick={onStop}
          title={lang === 'es' ? 'Detener' : 'Stop'}
          className="flex items-center gap-1 rounded border border-vea-border px-2 py-1 text-[10px] text-red-400/60 hover:border-red-500/40 hover:text-red-400"
        >
          <FaStop size={9} />
        </button>
      </div>
    </div>
  );
}

function AssetDetail({
  bg, lang, activeViewId, editingId, editName, setEditName,
  liveVideoSrc, liveVideoPaused,
  onStartRename, onCommitRename, onCancelRename,
  onSendLive, onToggleLivePause, onStopLive,
  onAddToSchedule, onDelete,
}: {
  bg: BackgroundAsset;
  lang: 'es' | 'en';
  activeViewId: string | null;
  editingId: string | null;
  editName: string;
  setEditName: (s: string) => void;
  liveVideoSrc: string | null;
  liveVideoPaused: boolean;
  onStartRename: () => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onSendLive: () => void;
  onToggleLivePause: () => void;
  onStopLive: () => void;
  onAddToSchedule?: () => void;
  onDelete: () => void;
}) {
  const ext = bg.src.split('.').pop()?.toUpperCase() ?? '';
  const isVideoLive = liveVideoSrc === bg.src;

  return (
    <>
      {/* Large preview */}
      <div className="aspect-video w-full overflow-hidden rounded-t-xl bg-black">
        {bg.type === 'video-loop' && bg.src ? (
          <VideoDetailPreview src={bg.src} name={bg.name} />
        ) : (
          <MediaPreview src={bg.src ?? ''} name={bg.name} className="h-full w-full" />
        )}
      </div>

      {/* Info + actions */}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
        {/* Name (editable) */}
        {editingId === bg.id ? (
          <input
            autoFocus
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') onCommitRename(); if (e.key === 'Escape') onCancelRename(); }}
            onBlur={onCommitRename}
            className="rounded-lg border border-vea-accent bg-vea-bg px-3 py-1.5 text-base font-semibold text-vea-text outline-none"
          />
        ) : (
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-base font-semibold leading-tight">{bg.name}</p>
              <p className="mt-0.5 text-xs text-vea-muted">{typeLabel(bg.type, lang)} · {ext}</p>
            </div>
            <button onClick={onStartRename} className="flex-shrink-0 rounded-lg border border-vea-border p-1.5 text-vea-muted hover:border-vea-accent/40 hover:text-vea-text">
              <FaPen size={11} />
            </button>
          </div>
        )}

        {/* Live video controls */}
        {isVideoLive && bg.type === 'video-loop' && (
          <LiveVideoBar
            src={bg.src}
            name={bg.name}
            paused={liveVideoPaused}
            onToggle={onToggleLivePause}
            onStop={onStopLive}
            lang={lang}
          />
        )}

        {/* Primary actions */}
        {!isVideoLive && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={onSendLive}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-vea-accent py-2.5 text-sm font-semibold text-white hover:bg-vea-accent-hover"
            >
              <FaTv size={12} /> {lang === 'es' ? 'Enviar en vivo' : 'Send Live'}
            </button>
            {onAddToSchedule && (
              <button
                onClick={onAddToSchedule}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-vea-border py-2.5 text-sm font-medium text-vea-muted hover:border-vea-accent/40 hover:text-vea-accent"
              >
                <FaUpload size={12} /> {lang === 'es' ? 'Agregar al programa' : 'Add to program'}
              </button>
            )}
          </div>
        )}
        {isVideoLive && onAddToSchedule && (
          <button
            onClick={onAddToSchedule}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-vea-border py-2 text-sm font-medium text-vea-muted hover:border-vea-accent/40 hover:text-vea-accent"
          >
            <FaUpload size={12} /> {lang === 'es' ? 'Agregar al programa' : 'Add to program'}
          </button>
        )}

        {/* Danger */}
        <div className="mt-auto border-t border-vea-border/60 pt-3">
          <button onClick={onDelete} className="flex items-center gap-1.5 text-xs text-red-400/70 hover:text-red-400">
            <FaTrash size={10} /> {lang === 'es' ? 'Eliminar archivo' : 'Delete file'}
          </button>
        </div>
      </div>
    </>
  );
}

function BrowseDetail({
  item, lang, activeViewId, liveVideoSrc, liveVideoPaused,
  onSendLive, onToggleLivePause, onStopLive, onAddToAssets, onAddToSchedule,
  browseItems, onSelectBrowse,
}: {
  item: { name: string; path: string };
  lang: 'es' | 'en';
  activeViewId: string | null;
  liveVideoSrc: string | null;
  liveVideoPaused: boolean;
  onSendLive: () => void;
  onToggleLivePause: () => void;
  onStopLive: () => void;
  onAddToAssets: () => void;
  onAddToSchedule?: () => void;
  browseItems?: { name: string; path: string }[];
  onSelectBrowse?: (item: { name: string; path: string }) => void;
}) {
  const [added, setAdded] = useState(false);
  const ext = item.path.split('.').pop()?.toUpperCase() ?? '';
  const kind = assetKind(item.path);
  const isVideo = kind === 'video';
  const isVideoLive = liveVideoSrc === item.path;

  const handleAdd = () => {
    onAddToAssets();
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  };

  return (
    <>
      <div className="aspect-video w-full overflow-hidden rounded-t-xl bg-black">
        {isVideo ? (
          <VideoDetailPreview src={item.path} name={item.name} />
        ) : (
          <MediaPreview src={item.path} name={item.name} className="h-full w-full" />
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold leading-tight">{item.name.replace(/\.[^.]+$/, '')}</p>
            <p className="mt-0.5 truncate text-xs text-vea-muted">{ext} · {item.path}</p>
          </div>
          {/* Save to Vea — always visible */}
          <button
            onClick={handleAdd}
            title={lang === 'es' ? 'Guardar en Vea' : 'Save to Vea'}
            className={`flex-shrink-0 flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${added ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400' : 'border-vea-border text-vea-muted hover:border-vea-accent/40 hover:text-vea-accent'}`}
          >
            {added ? <><FaCheck size={9} /> {lang === 'es' ? 'Guardado' : 'Saved'}</> : <><FaPlus size={9} /> Vea</>}
          </button>
        </div>

        {/* Live video controls */}
        {isVideoLive && isVideo && (
          <LiveVideoBar
            src={item.path}
            name={item.name.replace(/\.[^.]+$/, '')}
            paused={liveVideoPaused}
            onToggle={onToggleLivePause}
            onStop={onStopLive}
            lang={lang}
          />
        )}

        {/* Primary actions */}
        {!isVideoLive && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={onSendLive}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-vea-accent py-2.5 text-sm font-semibold text-white hover:bg-vea-accent-hover"
            >
              <FaTv size={12} /> {lang === 'es' ? 'Enviar en vivo' : 'Send Live'}
            </button>
            {onAddToSchedule && (
              <button
                onClick={onAddToSchedule}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-vea-border py-2.5 text-sm font-medium text-vea-muted hover:border-vea-accent/40 hover:text-vea-accent"
              >
                <FaUpload size={12} /> {lang === 'es' ? 'Programa' : 'Program'}
              </button>
            )}
          </div>
        )}
        {isVideoLive && onAddToSchedule && (
          <button
            onClick={onAddToSchedule}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-vea-border py-2 text-sm font-medium text-vea-muted hover:border-vea-accent/40 hover:text-vea-accent"
          >
            <FaUpload size={12} /> {lang === 'es' ? 'Programa' : 'Program'}
          </button>
        )}

        {/* Other files in this folder */}
        {browseItems && browseItems.filter((f) => f.path !== item.path).length > 0 && (
          <div className="mt-auto border-t border-vea-border/60 pt-3">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-vea-muted/50">
              {lang === 'es' ? 'En esta carpeta' : 'In this folder'}
            </p>
            <div className="grid grid-cols-4 gap-1">
              {browseItems
                .filter((f) => f.path !== item.path)
                .slice(0, 12)
                .map((f) => (
                  <button
                    key={f.path}
                    onClick={() => onSelectBrowse?.(f)}
                    className="overflow-hidden rounded border border-vea-border/40 text-left transition-colors hover:border-vea-accent/50"
                  >
                    <div className="aspect-video bg-black">
                      <TinyPreview src={f.path} name={f.name} />
                    </div>
                    <p className="truncate px-1 py-0.5 text-[8px] text-vea-muted">{f.name.replace(/\.[^.]+$/, '')}</p>
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function AssetTypeIcon({ type }: { type: AssetType }) {
  if (type === 'video-loop') return <FaFilm className="flex-shrink-0 text-xs text-vea-muted" />;
  if (type === 'document')   return <FaFilePdf className="flex-shrink-0 text-xs text-vea-muted" />;
  return <FaImage className="flex-shrink-0 text-xs text-vea-muted" />;
}

function typeLabel(type: AssetType, lang: 'es' | 'en') {
  if (type === 'video-loop') return lang === 'es' ? 'Video' : 'Video';
  if (type === 'document')   return lang === 'es' ? 'Documento' : 'Document';
  return lang === 'es' ? 'Imagen' : 'Image';
}
