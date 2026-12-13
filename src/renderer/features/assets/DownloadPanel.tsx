import { useEffect, useMemo, useState } from 'react';
import { clsx } from 'clsx';
import {
  AlertTriangle,
  BadgeCheck,
  CalendarDays,
  Download,
  Eye,
  HardDrive,
  Play,
  Radio,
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
import { useLibrary } from '../../state/libraryStore';
import { sendToStream, useCanStream } from '../../state/obs';
import { sendCue } from '../../state/actions';
import { cueForFile } from '../../state/decks';
import { Button, Empty, IconButton, Segmented, Select } from '../../ui';
import { fileSize, timecode } from '../../lib/util';
import { getLanguage, t } from '../../lib/i18n';

type Mode = 'video' | 'audio';
type Length = 'any' | 'short' | 'long';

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
  const [length, setLength] = useState<Length>('any');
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
    setLength('any');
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
    <div className="min-h-0 flex-1 overflow-y-auto" data-download-panel>
      <div className="mx-auto flex max-w-[calc(980px*var(--ui-scale))] flex-col gap-4 p-5">
        {/* The way in: one field for words or a link, big enough to aim at. */}
        <section className="dl-hero flex flex-col gap-3 rounded-float border border-ink-600 px-5 py-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-panel bg-signal-soft text-signal">
              <Download size={20} />
            </span>
            <div className="min-w-0">
              <h2 className="text-head font-semibold leading-tight text-bone">{t('download.heroTitle')}</h2>
              <p className="text-small text-bone-dim">{t('download.heroHint')}</p>
            </div>
          </div>
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <div className="searchbar tall min-w-0 flex-1 !bg-ink-900">
              {url.trim() && !isLink(url.trim()) ? (
                <Search size={15} className="shrink-0 text-bone-faint" />
              ) : (
                <Link2 size={15} className="shrink-0 text-bone-faint" />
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
            <Button
              type="submit"
              tone="solid"
              className="!h-[var(--bar)] !px-4"
              icon={url.trim() && !isLink(url.trim()) ? <Search size={14} /> : <Link2 size={14} />}
              disabled={!url.trim() || probing || searching}
            >
              {searching
                ? t('download.searching')
                : probing
                  ? t('download.checking')
                  : url.trim() && !isLink(url.trim())
                    ? t('download.search')
                    : t('download.check')}
            </Button>
          </form>
          <p className="flex items-start gap-1.5 text-micro leading-relaxed text-bone-faint">
            <AlertTriangle size={11} className="mt-0.5 shrink-0 text-stage" />
            {t('download.terms')}
          </p>
        </section>

        {error && (
          <p className="rise rounded-panel border border-onair-edge bg-onair-soft px-3 py-2 text-small text-onair" role="alert">
            {error}
          </p>
        )}

        {jobs.length > 0 && <JobList jobs={jobs} />}

        {probe && (
          <ProbeCard
            probe={probe}
            info={info}
            mode={mode}
            setMode={setMode}
            height={height}
            setHeight={setHeight}
            heights={heights}
            wholeList={wholeList}
            setWholeList={setWholeList}
            onStart={() => void start()}
            onClose={() => setProbe(null)}
          />
        )}

        {searching && <SearchSkeleton />}

        {results && !probe && !searching && (
          <SearchResults
            results={results}
            length={length}
            setLength={setLength}
            busy={probing}
            onPick={(result) => void check(result.url)}
          />
        )}

        <footer className="flex flex-wrap items-center gap-2 border-t border-ink-700 pt-3 text-small text-bone-faint">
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

/** A picked video: what it is, and the choices that make a download. */
function ProbeCard({
  probe,
  info,
  mode,
  setMode,
  height,
  setHeight,
  heights,
  wholeList,
  setWholeList,
  onStart,
  onClose,
}: {
  probe: DownloadProbe;
  info: DownloaderInfo | null;
  mode: Mode;
  setMode(mode: Mode): void;
  height: string;
  setHeight(height: string): void;
  heights: number[];
  wholeList: boolean;
  setWholeList(value: boolean): void;
  onStart(): void;
  onClose(): void;
}) {
  const playlist = wholeList && !!probe.playlist;
  // "La mejor" is the tallest on offer.
  const chosen = mode === 'audio' ? 0 : height === 'best' ? heights[0] : Number(height);
  const size = !playlist && probe.sizes ? probe.sizes[chosen] : undefined;
  const best = probe.heights[0];

  return (
    <section data-probe className="rise flex flex-col gap-4 rounded-float border border-signal-edge bg-ink-850 p-4 shadow-[var(--lift)]">
      <div className="flex gap-4">
        <div className="relative aspect-video w-[calc(260px*var(--ui-scale))] shrink-0 overflow-hidden rounded-panel bg-black">
          {probe.thumbnail ? (
            <img src={probe.thumbnail} alt="" className="fade-in h-full w-full object-cover" draggable={false} />
          ) : (
            <div className="flex h-full items-center justify-center text-bone-faint">
              <Video size={22} />
            </div>
          )}
          {probe.duration ? (
            <span className="num absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 text-small text-white">
              {timecode(probe.duration)}
            </span>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-start gap-2">
            <p className="line-clamp-2 flex-1 text-lead font-semibold leading-snug text-bone" title={probe.title}>
              {probe.title}
            </p>
            <IconButton label={t('common.close')} size="sm" onClick={onClose}>
              <X size={13} />
            </IconButton>
          </div>
          <p className="truncate text-small text-bone-dim">
            {[probe.uploader, probe.extractor].filter(Boolean).join(' · ')}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {probe.uploadDate && (
              <Fact icon={<CalendarDays size={11} />}>
                {t('download.uploaded')} {longDate(probe.uploadDate)}
              </Fact>
            )}
            {best ? <Fact icon={<Video size={11} />}>{qualityName(best)}</Fact> : null}
            {size ? (
              <Fact icon={<HardDrive size={11} />}>
                {t('download.size')} {fileSize(size)}
              </Fact>
            ) : null}
          </div>
          {probe.playlist && (
            <p className="flex items-center gap-1 truncate text-small text-bone-dim">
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
                {qualityName(h)}
                {!playlist && probe.sizes?.[h] ? ` · ${fileSize(probe.sizes[h])}` : ''}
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

        <Button tone="solid" className="ml-auto !h-[var(--bar)] !px-4" icon={<Download size={14} />} onClick={onStart}>
          {t('download.start')}
        </Button>
      </div>
      {mode === 'audio' && <p className="text-small text-bone-faint">{t('download.audioHint')}</p>}
      {mode === 'video' && info && !info.ffmpeg && <p className="text-small text-stage">{t('download.noFfmpeg')}</p>}
    </section>
  );
}

function Fact({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-control border border-ink-600 bg-ink-800 px-1.5 py-0.5 text-micro text-bone-soft">
      {icon}
      {children}
    </span>
  );
}

function qualityName(h: number): string {
  return h >= 2160 ? '4K (2160p)' : h >= 1440 ? '2K (1440p)' : `${h}p`;
}

function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(getLanguage() === 'en' ? 'en-US' : 'es', { day: 'numeric', month: 'short', year: 'numeric' });
}

function JobList({ jobs }: { jobs: DownloadJob[] }) {
  const setTab = useUi((s) => s.setTab);
  const setPanel = useUi((s) => s.setPanel);
  const canStream = useCanStream();
  const finished = jobs.some((job) => job.state !== 'queued' && job.state !== 'running');
  const seeInLibrary = () => {
    setPanel('assets', { mode: 'library', filter: 'all', query: '' });
    setTab('assets');
  };

  return (
    <section className="flex flex-col gap-2" data-download-jobs>
      <div className="flex items-center">
        <span className="label">{t('download.list')}</span>
        {finished && (
          <Button size="sm" tone="quiet" className="ml-auto" onClick={() => void window.vea.clearDownloads()}>
            {t('download.clear')}
          </Button>
        )}
      </div>
      {jobs.map((job) => {
        const file = job.state === 'done' && job.files.length === 1 ? job.files[0] : null;
        const video = job.request.mode === 'video';
        return (
          <div
            key={job.id}
            className={clsx(
              'rise flex items-center gap-3 rounded-panel border bg-ink-850 px-3 py-2.5',
              job.state === 'done' ? 'border-[color-mix(in_srgb,var(--good)_45%,transparent)]' : job.state === 'error' ? 'border-onair-edge' : 'border-ink-600',
            )}
          >
            <JobMark job={job} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                {video ? (
                  <Video size={12} className="shrink-0 text-bone-faint" />
                ) : (
                  <Music size={12} className="shrink-0 text-bone-faint" />
                )}
                <span className="min-w-0 flex-1 truncate text-base font-medium text-bone" title={job.title}>
                  {job.title}
                </span>
              </div>
              <p className={clsx('mt-0.5 truncate text-small', job.state === 'running' && 'num', STATE_TONE[job.state])}>
                {job.state === 'running' && job.current && job.item
                  ? `${job.item.index}/${job.item.count} · ${job.current} · ${describe(job)}`
                  : describe(job)}
              </p>
              {job.state === 'running' && (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-700" aria-hidden>
                  <div
                    className="dl-stripes h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${Math.max(3, Math.round(job.progress * 100))}%` }}
                  />
                </div>
              )}
              {job.message && job.state !== 'running' && (
                <p className={clsx('mt-0.5 text-small', job.state === 'error' ? 'text-onair' : 'text-bone-faint')}>
                  {job.message}
                  {job.state === 'error' && ` ${t('download.tryUpdate')}`}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {(job.state === 'queued' || job.state === 'running') && (
                <IconButton label={t('download.cancel')} size="sm" onClick={() => void window.vea.cancelDownload(job.id)}>
                  <X size={12} />
                </IconButton>
              )}
              {file && (
                <Button
                  size="sm"
                  tone="outline"
                  icon={<Play size={12} />}
                  onClick={() =>
                    void cueForFile(file.path, file.title).then((cue) => {
                      if (cue) void sendCue(cue);
                    })
                  }
                >
                  {t('download.project')}
                </Button>
              )}
              {file && canStream && (
                <Button
                  size="sm"
                  tone="outline"
                  icon={<Radio size={12} />}
                  title={t('streamVideo.onlyHint')}
                  data-stream-only
                  onClick={() => void sendToStream(file.path, file.title)}
                >
                  {t('streamVideo.only')}
                </Button>
              )}
              {job.state === 'done' && (
                <Button size="sm" tone="quiet" onClick={seeInLibrary}>
                  {t('download.seeInLibrary')}
                </Button>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}

/** A ring that fills while a file comes in, and a check that pops when it lands. */
function JobMark({ job }: { job: DownloadJob }) {
  if (job.state === 'done') {
    return (
      <span className="dl-pop flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-good bg-[color-mix(in_srgb,var(--good)_15%,transparent)]">
        <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
          <path d="M4 10.5l4 4 8-9" fill="none" stroke="var(--good)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }
  if (job.state === 'error' || job.state === 'canceled') {
    return (
      <span
        className={clsx(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2',
          job.state === 'error' ? 'border-onair-edge text-onair' : 'border-ink-600 text-bone-faint',
        )}
      >
        {job.state === 'error' ? <AlertTriangle size={15} /> : <X size={15} />}
      </span>
    );
  }
  const r = 17;
  const around = 2 * Math.PI * r;
  const done = job.state === 'running' ? job.progress : 0;
  return (
    <span className="dl-ring relative flex h-10 w-10 shrink-0 items-center justify-center">
      <svg width="40" height="40" viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="20" cy="20" r={r} fill="none" stroke="var(--ink-700)" strokeWidth="3.5" />
        <circle
          className={clsx('dl-ring-fill', job.state === 'queued' && 'opacity-0')}
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke="var(--signal)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={around}
          strokeDashoffset={around * (1 - done)}
        />
      </svg>
      <span className="num relative text-micro text-bone-soft">
        {job.state === 'running' ? `${Math.round(done * 100)}` : '…'}
      </span>
    </span>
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

/** Placeholders that shimmer while YouTube answers. */
function SearchSkeleton() {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(220px*var(--ui-scale)),1fr))] gap-3" aria-hidden>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-panel border border-ink-600 bg-ink-850">
          <div className="shimmer aspect-video" />
          <div className="flex flex-col gap-2 p-2.5">
            <div className="shimmer h-3 rounded-control" />
            <div className="shimmer h-3 w-2/3 rounded-control" />
            <div className="shimmer h-2.5 w-1/3 rounded-control" />
          </div>
        </div>
      ))}
    </div>
  );
}

const LENGTHS: { value: Length; key: 'download.anyLength' | 'download.under5' | 'download.over20' }[] = [
  { value: 'any', key: 'download.anyLength' },
  { value: 'short', key: 'download.under5' },
  { value: 'long', key: 'download.over20' },
];

function fits(result: DownloadSearchResult, length: Length): boolean {
  if (length === 'any') return true;
  if (!result.duration) return false;
  return length === 'short' ? result.duration < 300 : result.duration > 1200;
}

/** "1,2 M", "84 mil": how many people watched it, the way YouTube says it. */
function views(n: number): string {
  const en = getLanguage() === 'en';
  const fmt = (v: number) => v.toLocaleString(en ? 'en-US' : 'es', { maximumFractionDigits: 1 });
  if (n >= 1e6) return `${fmt(n / 1e6)} M`;
  if (n >= 1e3) return en ? `${fmt(n / 1e3)}K` : `${fmt(n / 1e3)} mil`;
  return String(n);
}

/**
 * What a YouTube search found, as cards: picture, length, title, channel, how
 * many watched it and the description's first line, so the right video is
 * recognisable without opening a browser. A card already in Mis recursos says
 * so; a vertical Short or a live stream says why it may not be the one.
 */
function SearchResults({
  results,
  length,
  setLength,
  busy,
  onPick,
}: {
  results: DownloadSearchResult[];
  length: Length;
  setLength(value: Length): void;
  busy: boolean;
  onPick(result: DownloadSearchResult): void;
}) {
  const assets = useLibrary((s) => s.assets);
  const have = useMemo(() => {
    const ids = new Set<string>();
    for (const asset of assets) {
      const m = /\[([\w-]{6,20})\]\.[a-z0-9]+$/i.exec(asset.path);
      if (m) ids.add(m[1]);
    }
    return ids;
  }, [assets]);

  if (results.length === 0) {
    return <p className="px-1 text-small text-bone-dim">{t('download.noResults')}</p>;
  }
  const shown = results.filter((r) => fits(r, length));

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5" role="radiogroup">
        {LENGTHS.map(({ value, key }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={length === value}
            onClick={() => setLength(value)}
            className={clsx(
              'rounded-full border px-3 py-1 text-small transition-colors',
              length === value
                ? 'border-signal-edge bg-signal-soft font-medium text-signal'
                : 'border-ink-600 text-bone-soft hover:border-ink-500 hover:text-bone',
            )}
          >
            {t(key)}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="px-1 text-small text-bone-dim">{t('download.noneShort')}</p>
      ) : (
        <ul
          data-search-results
          className="grid grid-cols-[repeat(auto-fill,minmax(calc(220px*var(--ui-scale)),1fr))] gap-3"
        >
          {shown.map((result, i) => (
            <li key={result.id} className="min-w-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => onPick(result)}
                style={{ animationDelay: `${Math.min(i, 11) * 55}ms` }}
                className="dl-card group flex h-full w-full flex-col overflow-hidden rounded-panel border border-ink-600 bg-ink-850 text-left hover:border-signal-edge disabled:opacity-50"
              >
                <span className="relative block aspect-video w-full overflow-hidden bg-black">
                  {result.thumbnail ? (
                    <img
                      src={result.thumbnail}
                      alt=""
                      loading="lazy"
                      className="dl-pic h-full w-full object-cover"
                      draggable={false}
                    />
                  ) : (
                    <span className="dl-pic flex h-full items-center justify-center text-bone-faint">
                      <Video size={18} />
                    </span>
                  )}
                  <span className="absolute left-1.5 top-1.5 flex flex-wrap gap-1">
                    {have.has(result.id) && (
                      <span className="rounded-control bg-signal px-1.5 py-px text-micro font-semibold text-ink-900">
                        {t('download.have')}
                      </span>
                    )}
                    {result.live && (
                      <span
                        className="rounded-control bg-onair px-1.5 py-px text-micro font-semibold text-white"
                        title={t('download.liveHint')}
                      >
                        {t('download.liveBadge')}
                      </span>
                    )}
                    {result.short && (
                      <span
                        className="rounded-control bg-stage px-1.5 py-px text-micro font-semibold text-ink-900"
                        title={t('download.shortHint')}
                      >
                        {t('download.shortBadge')}
                      </span>
                    )}
                  </span>
                  {result.duration ? (
                    <span className="num absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1 text-micro text-white">
                      {timecode(result.duration)}
                    </span>
                  ) : null}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 p-2.5">
                  <span className="line-clamp-2 text-base font-medium leading-snug text-bone" title={result.title}>
                    {result.title}
                  </span>
                  {result.channel && (
                    <span className="flex min-w-0 items-center gap-1 text-small text-bone-dim">
                      <span className="truncate">{result.channel}</span>
                      {result.verified && (
                        <BadgeCheck size={12} className="shrink-0 text-signal" aria-label={t('download.verified')} />
                      )}
                    </span>
                  )}
                  {result.views !== undefined && (
                    <span className="flex items-center gap-1 text-small text-bone-faint">
                      <Eye size={11} className="shrink-0" />
                      {views(result.views)} {t('download.views')}
                    </span>
                  )}
                  {result.description && (
                    <span className="line-clamp-1 text-micro italic text-bone-faint" title={result.description}>
                      {result.description}
                    </span>
                  )}
                  <span className="mt-auto flex items-center gap-1 pt-1.5 text-small font-semibold text-bone-soft opacity-70 transition-opacity group-hover:text-signal group-hover:opacity-100">
                    <Download size={12} />
                    {t('download.pick')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
