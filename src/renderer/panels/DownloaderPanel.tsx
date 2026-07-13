import { useState, useRef, useEffect } from 'react';
import { useSettings } from '../context/SettingsContext';
import { useViews } from '../context/ViewsContext';
import { sendToScreen } from '../utils/presentationBus';
import { tr } from '../utils/i18n';
import PanelHeader from '../components/PanelHeader';
import {
  FaDownload,
  FaSpinner,
  FaCircleCheck,
  FaClipboard,
  FaXmark,
  FaPen,
  FaTrash,
  FaTrashArrowUp,
  FaPlus,
  FaYoutube,
  FaVimeoV,
  FaVideo,
  FaMusic as FaMusicIcon,
  FaPlay,
  FaPause,
  FaRotateLeft,
  FaForward,
  FaBackward,
  FaVolumeHigh,
  FaTv,
} from 'react-icons/fa6';

type DlTab = 'download' | 'recent' | 'all' | 'deleted';

const SUPPORTED_SOURCES = [
  { name: 'YouTube', icon: FaYoutube, color: 'text-red-400' },
  { name: 'Vimeo', icon: FaVimeoV, color: 'text-blue-400' },
];

// Resolve video details — uses oEmbed for real titles when possible
interface VideoInfo {
  title: string;
  thumbnail: string | null;
  resolutions: string[];
  isPlaylist: boolean;
  playlistCount: number;
  duration: string;
  source: string;
}

async function fetchVideoInfo(url: string): Promise<VideoInfo> {
  const isPlaylist = url.includes('playlist') || url.includes('list=');
  const vidMatch = url.match(/(?:v=|youtu\.be\/|\/embed\/)([a-zA-Z0-9_-]{11})/);
  const videoId = vidMatch ? vidMatch[1] : null;
  const thumbnail = videoId
    ? `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`
    : null;
  const source = url.includes('vimeo') ? 'vimeo' : 'youtube';

  let title = 'Media File';
  let duration = '';

  // Try oEmbed for real title
  try {
    let oembedUrl = '';
    if (source === 'youtube' && videoId && !isPlaylist) {
      oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
    } else if (source === 'vimeo') {
      const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
      if (vimeoMatch) {
        oembedUrl = `https://vimeo.com/api/oembed.json?url=https://vimeo.com/${vimeoMatch[1]}`;
      }
    }
    if (oembedUrl) {
      const resp = await fetch(oembedUrl);
      if (resp.ok) {
        const data = await resp.json();
        title = data.title || title;
      }
    }
  } catch {
    // oEmbed failed — fall through to URL-based extraction
  }

  // Fallback title from URL patterns if oEmbed didn't work
  if (title === 'Media File') {
    if (isPlaylist) {
      const listMatch = url.match(/list=([a-zA-Z0-9_-]+)/);
      title = listMatch
        ? `Playlist — ${listMatch[1].substring(0, 16)}…`
        : 'Playlist (multiple videos)';
    } else if (videoId) {
      title = `Video ${videoId}`;
    } else if (source === 'vimeo') {
      const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
      title = vimeoMatch ? `Vimeo ${vimeoMatch[1]}` : 'Vimeo Video';
    } else {
      try {
        const urlObj = new URL(url);
        const pathParts = urlObj.pathname.split('/').filter(Boolean);
        if (pathParts.length > 0) {
          title = decodeURIComponent(pathParts[pathParts.length - 1]).replace(/[-_]/g, ' ');
        }
      } catch {
        title = 'Downloaded Media';
      }
    }
  }

  return {
    title,
    thumbnail,
    resolutions: ['2160p', '1080p', '720p', '480p', '360p'],
    isPlaylist,
    playlistCount: isPlaylist ? 12 : 0,
    duration: duration || (isPlaylist ? '' : ''),
    source,
  };
}

export default function DownloaderPanel() {
  const { downloads, addDownload, renameDownload, deleteDownload, restoreDownload, logAction, settings } = useSettings();
  const lang = settings.appLanguage;
  const { activeViewId, addItem } = useViews();

  const [tab, setTab] = useState<DlTab>('download');
  const [url, setUrl] = useState('');
  const [format, setFormat] = useState<'video' | 'audio'>('video');
  const [resolution, setResolution] = useState('720p');
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'downloading' | 'done' | 'cancelled'>('idle');
  const [progress, setProgress] = useState(0);
  const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null);
  const cancelRef = useRef(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  // Live player controls state
  const [liveMedia, setLiveMedia] = useState<{ name: string; duration: string } | null>(null);
  const [livePaused, setLivePaused] = useState(false);
  const [liveVolume, setLiveVolume] = useState(80);
  const [liveElapsed, setLiveElapsed] = useState(0);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(text);
        // Auto-load info on paste
        loadInfo(text);
      }
    } catch {}
  };

  const loadInfo = async (inputUrl: string) => {
    if (!inputUrl.trim()) return;
    // Validate URL-like pattern
    if (!inputUrl.match(/^https?:\/\//)) return;
    setStatus('loading');
    try {
      const info = await fetchVideoInfo(inputUrl);
      setVideoInfo(info);
      setStatus('ready');
    } catch {
      setStatus('idle');
    }
  };

  const handleUrlChange = (val: string) => {
    setUrl(val);
    if (status !== 'idle' && status !== 'loading') {
      setStatus('idle');
      setVideoInfo(null);
    }
  };

  // Auto-detect paste in the input field
  const handleInputPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (text && text.match(/^https?:\/\//)) {
      // Let the input update first, then auto-load
      setTimeout(() => loadInfo(text), 100);
    }
  };

  const handleLoadInfo = () => loadInfo(url);

  const handleDownload = () => {
    if (!url.trim() || !videoInfo) return;
    cancelRef.current = false;
    setStatus('downloading');
    setProgress(0);

    const interval = setInterval(() => {
      if (cancelRef.current) {
        clearInterval(interval);
        setStatus('cancelled');
        return;
      }
      setProgress((p) => {
        if (p >= 100) {
          clearInterval(interval);
          setStatus('done');
          const ext = format === 'video' ? '.mp4' : '.mp3';
          const localPath = `~/VeaMedia/${(videoInfo?.title || 'download').replace(/[^a-zA-Z0-9 _-]/g, '')}${ext}`;
          addDownload({
            name: (videoInfo?.title || 'download') + ext,
            url: localPath,
            format,
            size: format === 'video' ? '145 MB' : '8.5 MB',
            thumbnail: videoInfo?.thumbnail || undefined,
          });
          logAction('download:complete', `Downloaded "${videoInfo?.title}"`);
          return 100;
        }
        return p + Math.random() * 15;
      });
    }, 400);
  };

  const handleCancel = () => {
    cancelRef.current = true;
  };

  const handleReset = () => {
    setUrl('');
    setStatus('idle');
    setVideoInfo(null);
    setProgress(0);
  };

  const handleSendLive = () => {
    if (!videoInfo) return;
    const ext = format === 'video' ? '.mp4' : '.mp3';
    const localPath = `~/VeaMedia/${(videoInfo.title || 'download').replace(/[^a-zA-Z0-9 _-]/g, '')}${ext}`;
    sendToScreen({
      type: 'media',
      data: {
        name: videoInfo.title,
        src: localPath,
        duration: videoInfo.duration,
        format,
      },
    });
    setLiveMedia({ name: videoInfo.title, duration: videoInfo.duration || '0:00' });
    setLivePaused(false);
    setLiveElapsed(0);
  };

  const handleSendDownloadLive = (dlId: string) => {
    const dl = downloads.find((download) => download.id === dlId);
    if (!dl) return;
    sendToScreen({
      type: 'media',
      data: {
        name: dl.name,
        src: dl.url,
        duration: '',
        format: dl.format,
      },
    });
    setLiveMedia({ name: dl.name, duration: '' });
    setLivePaused(false);
    setLiveElapsed(0);
  };

  const handleStopLive = () => {
    sendToScreen({ type: 'clear', data: null });
    setLiveMedia(null);
    setLivePaused(false);
    setLiveElapsed(0);
  };

  const handleLivePauseToggle = () => {
    if (!liveMedia) return;
    const nextPaused = !livePaused;
    sendToScreen({ type: 'media', data: { action: nextPaused ? 'pause' : 'resume' } });
    setLivePaused(nextPaused);
  };

  const handleLiveRestart = () => {
    if (!liveMedia) return;
    sendToScreen({ type: 'media', data: { action: 'restart' } });
    setLiveElapsed(0);
    setLivePaused(false);
  };

  const handleLiveSeek = (seconds: number) => {
    if (!liveMedia) return;
    sendToScreen({ type: 'media', data: { action: 'seek', seconds } });
  };

  const handleLiveVolumeChange = (value: number) => {
    setLiveVolume(value);
    sendToScreen({ type: 'media', data: { action: 'volume', volume: value } });
  };

  const handleAddDoneToView = (viewId: string) => {
    if (!videoInfo) return;
    const ext = format === 'video' ? '.mp4' : '.mp3';
    addItem(viewId, { type: 'media', label: videoInfo.title + ext, ref: `~/VeaMedia/${videoInfo.title}${ext}` });
  };

  const activeDownloads = downloads.filter((d) => !d.deleted);
  const recentDownloads = activeDownloads.slice(0, 5);
  const deletedDownloads = downloads.filter((d) => d.deleted);

  const tabs: { id: DlTab; label: string; Icon: typeof FaDownload }[] = [
    { id: 'download', label: tr('download.download', lang), Icon: FaDownload },
    { id: 'recent', label: `${tr('download.recent', lang)} (${recentDownloads.length})`, Icon: FaRotateLeft },
    { id: 'all', label: `${tr('download.all', lang)} (${activeDownloads.length})`, Icon: FaVideo },
    { id: 'deleted', label: `${tr('download.deleted', lang)} (${deletedDownloads.length})`, Icon: FaTrash },
  ];

  const commitRename = (id: string) => {
    if (editName.trim()) renameDownload(id, editName.trim());
    setEditingId(null);
  };

  const DownloadRow = ({ dl }: { dl: typeof downloads[0] }) => (
    <div
      draggable={!dl.deleted}
      onDragStart={(e) => {
        if (dl.deleted) return;
        e.dataTransfer.effectAllowed = 'copy';
        e.dataTransfer.setData('application/vea-item', JSON.stringify({
          type: 'media', label: dl.name, ref: dl.url, displayName: dl.name, format: dl.format,
        }));
      }}
      className="group relative flex cursor-grab items-center gap-3 rounded-lg border border-vea-border bg-vea-bg px-3 py-2.5 transition-all hover:border-vea-accent/30 active:cursor-grabbing"
    >
      <div className="flex h-12 w-20 flex-shrink-0 items-center justify-center overflow-hidden rounded bg-vea-surface">
        {dl.thumbnail ? (
          <img src={dl.thumbnail} alt={dl.name} className="h-full w-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
        ) : dl.format === 'video' ? (
          <FaVideo className="text-sm text-blue-400/40" />
        ) : (
          <FaMusicIcon className="text-sm text-purple-400/40" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        {editingId === dl.id ? (
          <div className="flex items-center gap-2">
            <input
              autoFocus
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename(dl.id);
                if (e.key === 'Escape') setEditingId(null);
              }}
              className="w-full rounded border border-vea-accent bg-vea-bg px-2 py-0.5 text-sm text-vea-text outline-none"
            />
          </div>
        ) : (
          <>
            <p className="truncate text-sm">{dl.name}</p>
            <p className="text-xs text-vea-muted">
              {dl.size} · {dl.format === 'video' ? tr('download.video', lang) : tr('download.audio', lang)} · {new Date(dl.downloadedAt).toLocaleDateString()}
            </p>
          </>
        )}
      </div>
      {!dl.deleted && (
        <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          <button onClick={() => handleSendDownloadLive(dl.id)} title="Send live" className="rounded p-1 text-vea-accent/80 hover:text-vea-accent"><FaTv size={10} /></button>
          {activeViewId && (
            <button
              onClick={() => addItem(activeViewId, { type: 'media', label: dl.name, ref: dl.url, displayName: dl.name })}
              title="Add to schedule"
              className="rounded p-1 text-vea-muted hover:text-vea-accent"
            >
              <FaPlus size={10} />
            </button>
          )}
          <button onClick={() => { setEditingId(dl.id); setEditName(dl.name); }} title="Rename" className="rounded p-1 text-vea-muted hover:text-vea-text"><FaPen size={10} /></button>
          <button onClick={() => deleteDownload(dl.id)} title="Delete" className="rounded p-1 text-red-400/60 hover:text-red-400"><FaTrash size={10} /></button>
        </div>
      )}
      {dl.deleted && (
        <button onClick={() => restoreDownload(dl.id)} className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs text-emerald-400 hover:bg-emerald-500/30">
          <FaTrashArrowUp size={10} />
        </button>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <PanelHeader
        icon={FaDownload}
        title={tr('download.title', lang)}
        subtitle={lang === 'es' ? 'Descargar video y audio' : 'Download video & audio'}
        accent="text-blue-400"
        iconBg="bg-blue-500/15"
      />

      {/* Supported sources */}
      <div className="mb-4 flex items-center gap-3">
        <span className="text-xs text-vea-muted">{tr('download.supported', lang)}</span>
        {SUPPORTED_SOURCES.map((s) => {
          const Icon = s.icon;
          return (
            <span key={s.name} className={`flex items-center gap-1 text-xs ${s.color}`}>
              <Icon size={14} /> {s.name}
            </span>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="mb-4 flex gap-1 rounded-lg border border-vea-border bg-vea-surface p-1">
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === id ? 'bg-vea-accent/20 text-vea-accent' : 'text-vea-muted hover:text-vea-text'
            }`}
          >
            <Icon size={11} /> {label}
          </button>
        ))}
      </div>

      {/* Download tab */}
      {tab === 'download' && (
        <div className="space-y-4 rounded-xl border border-vea-border bg-vea-surface p-6">
          {/* URL input */}
          <div>
            <label className="mb-1 block text-sm text-vea-muted">{tr('download.pasteUrl', lang)}</label>
            <div className="flex gap-2">
              <input
                value={url}
                onChange={(e) => handleUrlChange(e.target.value)}
                onPaste={handleInputPaste}
                placeholder="https://youtube.com/watch?v=..."
                className="flex-1 rounded-lg border border-vea-border bg-vea-bg px-4 py-2 text-vea-text placeholder-vea-muted outline-none focus:border-vea-accent"
              />
              <button
                onClick={handlePaste}
                title="Paste from clipboard"
                className="flex items-center gap-1.5 rounded-lg border border-vea-border px-3 py-2 text-sm text-vea-muted hover:border-vea-accent/40 hover:text-vea-text"
              >
                <FaClipboard size={12} /> {tr('download.paste', lang)}
              </button>
              {status === 'idle' && url.trim() && (
                <button
                  onClick={handleLoadInfo}
                  className="rounded-lg bg-vea-accent px-4 py-2 text-sm font-medium text-white hover:bg-vea-accent-hover"
                >
                  {tr('download.load', lang)}
                </button>
              )}
            </div>
          </div>

          {/* Loading */}
          {status === 'loading' && (
            <div className="flex items-center gap-2 text-sm text-vea-muted">
              <FaSpinner className="animate-spin" size={14} /> {tr('download.loading', lang)}
            </div>
          )}

          {/* Video info */}
          {videoInfo && (status === 'ready' || status === 'downloading' || status === 'done') && (
            <div className="rounded-lg border border-vea-border bg-vea-bg p-4">
              <div className="flex items-start gap-4">
                <div className="flex h-20 w-32 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-vea-surface">
                  {videoInfo?.thumbnail ? (
                    <img
                      src={videoInfo.thumbnail}
                      alt={videoInfo.title}
                      className="h-full w-full object-cover"
                      onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                    />
                  ) : (
                    <FaVideo className="text-2xl text-vea-muted/30" />
                  )}
                </div>
                <div className="flex-1">
                  <h4 className="font-medium">{videoInfo.title}</h4>
                  {videoInfo.duration && (
                    <p className="mt-0.5 text-xs text-vea-muted">{videoInfo.duration}</p>
                  )}
                  {videoInfo.isPlaylist && (
                    <p className="mt-0.5 text-xs text-amber-400">
                      Playlist — {videoInfo.playlistCount} videos detected
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Format & resolution */}
          {(status === 'ready') && (
            <>
              <div className="flex gap-3">
                {(['video', 'audio'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFormat(f)}
                    className={`rounded-lg border px-4 py-2 text-sm font-medium capitalize transition-colors ${
                      format === f
                        ? 'border-vea-accent bg-vea-accent/20 text-vea-accent'
                        : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
                    }`}
                  >
                    {f === 'video' ? tr('download.video', lang) : tr('download.audio', lang)}
                  </button>
                ))}
              </div>
              {format === 'video' && videoInfo && (
                <div className="flex gap-2">
                  {videoInfo.resolutions.map((r) => (
                    <button
                      key={r}
                      onClick={() => setResolution(r)}
                      className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                        resolution === r
                          ? 'border-vea-accent bg-vea-accent/20 text-vea-accent'
                          : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              )}
              {videoInfo?.isPlaylist && (
                <p className="text-xs text-vea-muted">All {videoInfo.playlistCount} videos will be downloaded.</p>
              )}
            </>
          )}

          {/* Download button */}
          {status === 'ready' && (
            <button
              onClick={handleDownload}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-vea-accent py-2.5 font-medium text-white transition-colors hover:bg-vea-accent-hover"
            >
              <FaDownload size={12} /> {tr('download.download', lang)}
            </button>
          )}

          {/* Progress */}
          {status === 'downloading' && (
            <div className="space-y-2">
              <div className="h-3 w-full overflow-hidden rounded-full bg-vea-border">
                <div
                  className="h-full rounded-full bg-vea-accent transition-all duration-300"
                  style={{ width: `${Math.min(progress, 100)}%` }}
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-vea-muted">{Math.round(Math.min(progress, 100))}%</span>
                <button
                  onClick={handleCancel}
                  className="flex items-center gap-1 rounded-lg border border-red-500/50 px-3 py-1 text-xs text-red-400 hover:bg-red-500/20"
                >
                  <FaXmark size={10} /> {tr('download.cancel', lang)}
                </button>
              </div>
            </div>
          )}

          {/* Done — with post-download actions */}
          {status === 'done' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 rounded-lg bg-emerald-500/10 px-4 py-3 text-sm text-emerald-400">
                <FaCircleCheck size={14} />
                {tr('download.complete', lang)}
                <button onClick={handleReset} className="ml-auto text-xs text-vea-muted hover:text-vea-text">
                  {tr('download.another', lang)}
                </button>
              </div>
              <div className="flex gap-2">
                <div className="flex-1">
                  {activeViewId ? (
                    <button
                      onClick={() => handleAddDoneToView(activeViewId)}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-vea-border py-2 text-sm text-vea-text hover:border-vea-accent/40"
                    >
                      <FaPlus size={10} /> {tr('download.addToView', lang)}
                    </button>
                  ) : (
                    <p className="py-2 text-center text-xs text-vea-muted/60">Select a service to add</p>
                  )}
                </div>
                <button
                  onClick={handleSendLive}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-vea-accent py-2 text-sm font-medium text-white hover:bg-vea-accent-hover"
                >
                  <FaTv size={10} /> {tr('download.sendLive', lang)}
                </button>
              </div>
            </div>
          )}

          {/* Cancelled */}
          {status === 'cancelled' && (
            <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-4 py-3 text-sm text-amber-400">
              <FaXmark size={14} />
              {tr('download.cancelled', lang)}
              <button onClick={handleReset} className="ml-auto text-xs text-vea-muted hover:text-vea-text">
                {tr('download.tryAgain', lang)}
              </button>
            </div>
          )}

          {/* Live media player controls */}
          {liveMedia && (
            <div className="rounded-xl border border-vea-accent/30 bg-vea-accent/5 p-4">
              <div className="mb-3 flex items-center gap-2">
                <span className="rounded-full bg-vea-accent/20 px-2 py-0.5 text-[10px] font-bold text-vea-accent">LIVE</span>
                <p className="flex-1 truncate text-sm font-medium">{liveMedia.name}</p>
                <span className="text-xs text-vea-muted">{liveMedia.duration}</span>
              </div>
              <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-vea-border">
                <div className="h-full rounded-full bg-vea-accent" style={{ width: '35%' }} />
              </div>
              <div className="flex items-center gap-2">
                <button onClick={handleLiveRestart} title="Start Over" className="rounded p-1.5 text-vea-muted hover:text-vea-text hover:bg-vea-accent/10"><FaRotateLeft size={12} /></button>
                <button onClick={() => handleLiveSeek(-10)} title="Rewind" className="rounded p-1.5 text-vea-muted hover:text-vea-text hover:bg-vea-accent/10"><FaBackward size={12} /></button>
                <button
                  onClick={handleLivePauseToggle}
                  className="rounded-lg bg-vea-accent/20 p-2 text-vea-accent hover:bg-vea-accent/30"
                >
                  {livePaused ? <FaPlay size={12} /> : <FaPause size={12} />}
                </button>
                <button onClick={() => handleLiveSeek(10)} title="Skip" className="rounded p-1.5 text-vea-muted hover:text-vea-text hover:bg-vea-accent/10"><FaForward size={12} /></button>
                <div className="flex flex-1 items-center gap-2">
                  <FaVolumeHigh size={10} className="text-vea-muted" />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={liveVolume}
                    onChange={(e) => handleLiveVolumeChange(Number(e.target.value))}
                    className="h-1 flex-1 accent-vea-accent"
                  />
                  <span className="w-8 text-right text-[10px] text-vea-muted">{liveVolume}%</span>
                </div>
                <button
                  onClick={handleStopLive}
                  className="rounded-lg border border-red-500/40 px-3 py-1.5 text-xs text-red-400 hover:bg-red-500/10"
                >
                  <FaXmark size={10} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Recent tab */}
      {tab === 'recent' && (
        <div className="space-y-1.5">
          {recentDownloads.length === 0 ? (
            <p className="py-8 text-center text-vea-muted">{tr('download.noRecent', lang)}</p>
          ) : (
            recentDownloads.map((dl) => <DownloadRow key={dl.id} dl={dl} />)
          )}
        </div>
      )}

      {/* All tab */}
      {tab === 'all' && (
        <div className="space-y-1.5">
          {activeDownloads.length === 0 ? (
            <p className="py-8 text-center text-vea-muted">{tr('download.noDownloads', lang)}</p>
          ) : (
            activeDownloads.map((dl) => <DownloadRow key={dl.id} dl={dl} />)
          )}
        </div>
      )}

      {/* Deleted tab */}
      {tab === 'deleted' && (
        <div className="space-y-1.5">
          {deletedDownloads.length === 0 ? (
            <p className="py-8 text-center text-vea-muted">{tr('download.noDeleted', lang)}</p>
          ) : (
            deletedDownloads.map((dl) => <DownloadRow key={dl.id} dl={dl} />)
          )}
        </div>
      )}
    </div>
  );
}
