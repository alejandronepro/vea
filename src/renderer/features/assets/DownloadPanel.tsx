import { useEffect, useState } from 'react';
import { clsx } from 'clsx';
import {
  AlertTriangle,
  Check,
  Download,
  FolderOpen,
  Link2,
  ListVideo,
  Music,
  RefreshCw,
  Search,
  Video,
  X,
} from 'lucide-react';
import type { DownloaderInfo, DownloadJob, DownloadProbe, DownloadSearchResult } from '../../../shared/ipc';
import { useDownloads } from '../../state/downloadStore';
import { useUi } from '../../state/uiStore';
import { Button, Empty, IconButton, Segmented, Select } from '../../ui';
import { fileSize, timecode } from '../../lib/util';
import { t } from '../../lib/i18n';

type Mode = 'video' | 'audio';

/** A link is checked; anything else is words to search YouTube for. */
function isLink(text: string): boolean {
  return /^https?:\/\//i.test(text) || /^(www\.)?[\w-]+(\.[\w-]+)+\/\S*$/i.test(text);
}

/**
 * Download a video or its audio from YouTube, Facebook and the like.
 *
 * Paste a link, check it, pick video or audio, a resolution and — for a
 * playlist — one video or the whole list. Finished files go straight into Mis
 * recursos, so the panel never has to be revisited to use them.
 */
export function DownloadPanel() {
  const [info, setInfo] = useState<DownloaderInfo | null>(null);
  const [url, setUrl] = useState('');
  const [probing, setProbing] = useState(false);
  const [probe, setProbe] = useState<DownloadProbe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('video');
  const [height, setHeight] = useState<string>('1080');
  const [wholeList, setWholeList] = useState(false);
  const [updating, setUpdating] = useState<string | null>(null);
  const [results, setResults] = useState<DownloadSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const jobs = useDownloads((s) => s.jobs);

  useEffect(() => {
    void window.vea.downloaderInfo().then(setInfo);
  }, []);

  // On a Mac the tools are fetched the first time; check back until they are in.
  useEffect(() => {
    if (!info?.preparing) return;
    const timer = setTimeout(() => void window.vea.downloaderInfo().then(setInfo), 2000);
    return () => clearTimeout(timer);
  }, [info]);

  async function submit() {
    const text = url.trim();
    if (!text || probing || searching) return;
    if (isLink(text)) return check(/^https?:/i.test(text) ? text : `https://${text}`);
    setSearching(true);
    setError(null);
    setProbe(null);
    setResults(null);
    try {
      setResults(await window.vea.searchDownloads(text));
    } catch (err) {
      setError(stripIpc(err));
    } finally {
      setSearching(false);
    }
  }

  async function check(link: string) {
    if (!link || probing) return;
    setProbing(true);
    setError(null);
    setProbe(null);
    try {
      const found = await window.vea.probeDownload(link);
      setProbe(found);
      setWholeList(!found.hasVideo && !!found.playlist);
      // Keep the choice when it is on offer; otherwise take the best under 1080.
      if (found.heights.length && !found.heights.includes(Number(height))) {
        setHeight(String(found.heights.find((h) => h <= 1080) ?? found.heights[found.heights.length - 1]));
      }
    } catch (err) {
      setError(stripIpc(err));
    } finally {
      setProbing(false);
    }
  }

  async function start() {
    if (!probe) return;
    const playlist = wholeList && !!probe.playlist;
    await window.vea.startDownload({
      url: probe.url,
      mode,
      maxHeight: mode === 'video' && height !== 'best' ? Number(height) : null,
      playlist,
      title: playlist ? probe.playlist!.title : probe.title,
    });
    setProbe(null);
    // After a search, the list stays so a second video is one click away.
    if (!results) setUrl('');
  }

  async function updateTool() {
    setUpdating('…');
    const result = await window.vea.updateDownloader();
    setInfo(result);
    setUpdating(result.message || null);
  }

  if (info && !info.available) {
    return (
      <div className="flex-1">
        <Empty icon={<Download size={24} />}>{t('download.unavailable')}</Empty>
      </div>
    );
  }

  const heights = probe?.heights.length ? probe.heights : [2160, 1440, 1080, 720, 480, 360];

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-[720px] flex-col gap-4 p-4">
        <p className="flex items-start gap-2 rounded-panel border border-ink-600 bg-ink-850 px-3 py-2 text-small leading-relaxed text-bone-dim">
          <AlertTriangle size={13} className="mt-0.5 shrink-0 text-stage" />
          {t('download.terms')}
        </p>

        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="searchbar min-w-0 flex-1">
            {url.trim() && !isLink(url.trim()) ? (
              <Search size={13} className="shrink-0 text-bone-faint" />
            ) : (
              <Link2 size={13} className="shrink-0 text-bone-faint" />
            )}
            <input
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                setError(null);
              }}
              placeholder={t('download.paste')}
              aria-label={t('download.paste')}
              spellCheck={false}
              data-autofocus
            />
            {url && (
              <IconButton
                label={t('common.close')}
                size="sm"
                onClick={() => {
                  setUrl('');
                  setProbe(null);
                  setResults(null);
                  setError(null);
                }}
              >
                <X size={12} />
              </IconButton>
            )}
          </div>
          <Button type="submit" tone="outline" disabled={!url.trim() || probing || searching}>
            {searching
              ? t('download.searching')
              : probing
                ? t('download.checking')
                : url.trim() && !isLink(url.trim())
                  ? t('download.search')
                  : t('download.check')}
          </Button>
        </form>

        {error && (
          <p className="rounded-panel border border-onair-edge bg-onair-soft px-3 py-2 text-small text-onair" role="alert">
            {error}
          </p>
        )}

        {probe && (
          <section className="flex flex-col gap-3 rounded-panel border border-ink-600 bg-ink-850 p-3">
            <div className="flex gap-3">
              <div className="aspect-video w-[160px] shrink-0 overflow-hidden rounded-control bg-black">
                {probe.thumbnail ? (
                  <img src={probe.thumbnail} alt="" className="h-full w-full object-cover" draggable={false} />
                ) : (
                  <div className="flex h-full items-center justify-center text-bone-faint">
                    <Video size={18} />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-base font-medium text-bone" title={probe.title}>
                  {probe.title}
                </p>
                <p className="mt-1 truncate text-small text-bone-faint">
                  {[probe.extractor, probe.uploader, probe.duration ? timecode(probe.duration) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {probe.playlist && (
                  <p className="mt-1 flex items-center gap-1 truncate text-small text-bone-dim">
                    <ListVideo size={12} className="shrink-0" />
                    {probe.playlist.title} · {probe.playlist.count} {t('download.items')}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'video', label: t('download.video') },
                  { value: 'audio', label: t('download.audio') },
                ]}
              />

              {mode === 'video' && (
                <Select
                  value={height}
                  onChange={(event) => setHeight(event.target.value)}
                  aria-label={t('download.quality')}
                  className="!w-[190px]"
                >
                  <option value="best">{t('download.best')}</option>
                  {heights.map((h) => (
                    <option key={h} value={String(h)}>
                      {h >= 2160 ? '4K (2160p)' : `${h}p`}
                    </option>
                  ))}
                </Select>
              )}

              {probe.playlist && probe.hasVideo && (
                <Segmented
                  value={wholeList ? 'list' : 'one'}
                  onChange={(v) => setWholeList(v === 'list')}
                  options={[
                    { value: 'one', label: t('download.justThis') },
                    { value: 'list', label: `${t('download.wholeList')} (${probe.playlist.count})` },
                  ]}
                />
              )}

              <Button tone="solid" className="ml-auto" icon={<Download size={13} />} onClick={() => void start()}>
                {t('download.start')}
              </Button>
            </div>
            {mode === 'audio' && <p className="text-small text-bone-faint">{t('download.audioHint')}</p>}
            {mode === 'video' && info && !info.ffmpeg && (
              <p className="text-small text-stage">{t('download.noFfmpeg')}</p>
            )}
          </section>
        )}

        {results && !probe && (
          <SearchResults
            results={results}
            busy={probing}
            onPick={(result) => void check(result.url)}
          />
        )}

        {jobs.length > 0 && <JobList jobs={jobs} />}

        <footer className="flex flex-wrap items-center gap-2 text-small text-bone-faint">
          <span className="min-w-0 truncate" title={info?.folder}>
            {t('download.savedIn')} {info?.folder ?? '…'}
          </span>
          <Button size="sm" tone="quiet" icon={<FolderOpen size={12} />} onClick={() => void window.vea.revealDownloads()}>
            {t('download.openFolder')}
          </Button>
          <span className="ml-auto">{info?.preparing ? t('download.preparing') : `yt-dlp ${info?.version ?? '…'}`}</span>
          <Button
            size="sm"
            tone="quiet"
            icon={<RefreshCw size={12} className={clsx(updating === '…' && 'animate-spin')} />}
            disabled={updating === '…' || !!info?.preparing}
            onClick={() => void updateTool()}
            title={t('download.updateHint')}
          >
            {t('download.update')}
          </Button>
        </footer>
        {updating && updating !== '…' && <p className="text-small text-bone-dim">{updating}</p>}
      </div>
    </div>
  );
}

function JobList({ jobs }: { jobs: DownloadJob[] }) {
  const setPanel = useUi((s) => s.setPanel);
  const finished = jobs.some((job) => job.state !== 'queued' && job.state !== 'running');

  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex items-center">
        <span className="label">{t('download.list')}</span>
        {finished && (
          <Button size="sm" tone="quiet" className="ml-auto" onClick={() => void window.vea.clearDownloads()}>
            {t('download.clear')}
          </Button>
        )}
      </div>
      {jobs.map((job) => (
        <div key={job.id} className="flex flex-col gap-1.5 rounded-panel border border-ink-600 bg-ink-850 px-3 py-2">
          <div className="flex items-center gap-2">
            {job.request.mode === 'audio' ? (
              <Music size={13} className="shrink-0 text-bone-faint" />
            ) : (
              <Video size={13} className="shrink-0 text-bone-faint" />
            )}
            <span className="min-w-0 flex-1 truncate text-base text-bone-soft" title={job.title}>
              {job.title}
            </span>
            <span className={clsx('shrink-0 text-small', STATE_TONE[job.state])}>{describe(job)}</span>
            {(job.state === 'queued' || job.state === 'running') && (
              <IconButton label={t('download.cancel')} size="sm" onClick={() => void window.vea.cancelDownload(job.id)}>
                <X size={12} />
              </IconButton>
            )}
            {job.state === 'done' && (
              <Button
                size="sm"
                tone="outline"
                icon={<Check size={12} />}
                onClick={() => setPanel('assets', { mode: 'library', filter: 'all', query: '' })}
              >
                {t('download.seeInLibrary')}
              </Button>
            )}
          </div>
          {job.state === 'running' && (
            <div className="h-1 overflow-hidden rounded-full bg-ink-700" aria-hidden>
              <div
                className="h-full rounded-full bg-signal transition-[width] duration-300"
                style={{ width: `${Math.round(job.progress * 100)}%` }}
              />
            </div>
          )}
          {job.state === 'running' && job.current && job.item && (
            <p className="truncate text-small text-bone-faint">
              {job.item.index}/{job.item.count} · {job.current}
            </p>
          )}
          {job.message && job.state !== 'running' && (
            <p className={clsx('text-small', job.state === 'error' ? 'text-onair' : 'text-bone-faint')}>
              {job.message}
              {job.state === 'error' && ` ${t('download.tryUpdate')}`}
            </p>
          )}
        </div>
      ))}
    </section>
  );
}

const STATE_TONE: Record<DownloadJob['state'], string> = {
  queued: 'text-bone-faint',
  running: 'text-signal',
  done: 'text-good',
  error: 'text-onair',
  canceled: 'text-bone-faint',
};

function describe(job: DownloadJob): string {
  switch (job.state) {
    case 'queued':
      return t('download.queued');
    case 'running': {
      if (job.message) return job.message;
      const parts = [`${Math.round(job.progress * 100)} %`];
      if (job.speed) parts.push(`${fileSize(job.speed)}/s`);
      if (job.eta) parts.push(timecode(job.eta));
      return parts.join(' · ');
    }
    case 'done':
      return job.files.length > 1 ? `${job.files.length} ${t('download.files')}` : t('download.done');
    case 'error':
      return t('download.failed');
    case 'canceled':
      return t('download.canceled');
  }
}

/** Electron wraps a rejected handler: "Error invoking remote method '…': Error: …". */
function stripIpc(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  return text.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '');
}

/**
 * What a YouTube search found: picture, title, channel and length, so the
 * right video is recognisable without opening a browser. Elegir reads it like
 * a pasted link, which brings up the usual video or audio and quality choices.
 */
function SearchResults({
  results,
  busy,
  onPick,
}: {
  results: DownloadSearchResult[];
  busy: boolean;
  onPick(result: DownloadSearchResult): void;
}) {
  if (results.length === 0) {
    return <p className="px-1 text-small text-bone-dim">{t('download.noResults')}</p>;
  }
  return (
    <ul data-search-results className="flex flex-col gap-1 rounded-panel border border-ink-600 bg-ink-850 p-1.5">
      {results.map((result) => (
        <li key={result.id}>
          <button
            type="button"
            disabled={busy}
            onClick={() => onPick(result)}
            className="group flex w-full items-center gap-3 rounded-control p-1.5 text-left transition-colors hover:bg-ink-750 disabled:opacity-50"
          >
            <span className="relative aspect-video w-[120px] shrink-0 overflow-hidden bg-black">
              {result.thumbnail ? (
                <img src={result.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover" draggable={false} />
              ) : (
                <span className="flex h-full items-center justify-center text-bone-faint">
                  <Video size={16} />
                </span>
              )}
              {result.duration ? (
                <span className="num absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 text-micro text-white">
                  {timecode(result.duration)}
                </span>
              ) : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-base text-bone" title={result.title}>
                {result.title}
              </span>
              {result.channel && <span className="mt-0.5 block truncate text-small text-bone-faint">{result.channel}</span>}
            </span>
            <span className="shrink-0 rounded-control border border-ink-600 px-2.5 py-1 text-small font-semibold text-bone-soft group-hover:border-signal-edge group-hover:text-signal">
              {t('download.pick')}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
