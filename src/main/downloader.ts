/**
 * Downloads from YouTube, Facebook and the other sites yt-dlp understands.
 *
 * The Windows build carries `yt-dlp.exe`, `ffmpeg.exe` and `ffprobe.exe` in
 * `resources/bin` (see `scripts/fetch-tools.ps1`). yt-dlp has to keep up with
 * the sites, so it is not run from there: it is copied once into the user's
 * data folder, where it can update itself (`yt-dlp -U`) without waiting for a
 * new Vea. A newer copy bundled with a newer Vea replaces it.
 *
 * The Mac build carries none of them: a universal app would need every tool
 * twice, and each update would drag 120 MB more over the church's Wi-Fi. Mac
 * (and Linux) fetch them instead, into the same writable folder, the first
 * time Descargar opens. Downloading needs the internet anyway. yt-dlp comes
 * from its latest release, checked against its SHA2-256SUMS; ffmpeg and
 * ffprobe from a pinned ffmpeg-static release, checked against the hashes
 * below.
 *
 * YouTube now needs a JavaScript runtime to unlock its formats. Vea's own
 * executable is one: with ELECTRON_RUN_AS_NODE set it runs as Node, so no
 * third program ships for that.
 *
 * One download runs at a time; the rest wait in a queue. Finished files land in
 * `Videos/Vea` and the renderer adds them to the media library.
 */

import { app, BrowserWindow, net, shell } from 'electron';
import { spawn, execFile, type ChildProcess } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { CH, type DownloadJob, type DownloadProbe, type DownloadRequest, type DownloadSearchResult, type DownloaderInfo } from '../shared/ipc';
import { isDev, resourceRoot } from './paths';
import { appendErrorLog } from './store';

const EXE = process.platform === 'win32' ? '.exe' : '';
/** yt-dlp checks for a new version at most this often, before a download. */
const UPDATE_EVERY_MS = 3 * 24 * 60 * 60 * 1000;
const PROBE_TIMEOUT_MS = 60_000;
const HEIGHTS = [2160, 1440, 1080, 720, 480, 360];

// ── Where the tools are ─────────────────────────────────────────────────────

/** `assets/bin` in dev, `resources/bin` in a packaged build. */
export function bundledBinDir(): string {
  return isDev ? path.join(resourceRoot(), 'assets', 'bin') : path.join(resourceRoot(), 'bin');
}

function toolsDir(): string {
  return path.join(app.getPath('userData'), 'tools');
}

function exists(file: string): boolean {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Versions are dates (2026.10.26), so they compare as strings. */
function runVersion(exe: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(exe, ['--version'], { timeout: 30_000, windowsHide: true }, (err, stdout) => {
      resolve(err ? null : stdout.toString().trim().split(/\s+/)[0] || null);
    });
  });
}

// ── Fetched on first use (Mac, Linux) ──────────────────────────────────────

const YTDLP_RELEASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';
const FFMPEG_RELEASE = 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1';

interface OnlineTools {
  /** yt-dlp's release asset: a standalone build that needs no Python. */
  ytdlp: string;
  /** ffmpeg-static's name for this system, and its gzipped files' SHA-256. */
  ffmpeg: { name: string; ffmpeg: string; ffprobe: string };
}

const ONLINE_TOOLS: Record<string, OnlineTools> = {
  'darwin-arm64': {
    ytdlp: 'yt-dlp_macos',
    ffmpeg: {
      name: 'darwin-arm64',
      ffmpeg: '8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa',
      ffprobe: 'd986a8ec7b030899fe66a8a288ed809a3543338705a3ce178cfb85869c5d80be',
    },
  },
  'darwin-x64': {
    ytdlp: 'yt-dlp_macos',
    ffmpeg: {
      name: 'darwin-x64',
      ffmpeg: '929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106',
      ffprobe: 'd4da574d6e2e197bd259b47d69cf262df9e312af24ad960444f6d806d3d4c186',
    },
  },
  'linux-x64': {
    ytdlp: 'yt-dlp_linux',
    ffmpeg: {
      name: 'linux-x64',
      ffmpeg: 'bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa',
      ffprobe: '25d9b6ccb05e3d9de9e04e31e2506d8dd7f9f0418981965ac6df12e8d3afd067',
    },
  },
  'linux-arm64': {
    ytdlp: 'yt-dlp_linux_aarch64',
    ffmpeg: {
      name: 'linux-arm64',
      ffmpeg: '754a678672298bc68156adff58aa7385a592c2b30b1d0ae8750c45c915c4bac0',
      ffprobe: '2ab6aba60ee84412dff9188720703376cb4e7aaf7e0b5e43aa8249f2acae5bf8',
    },
  },
};

/** What this system fetches, or null where Vea brings its own (Windows). */
function onlineTools(): OnlineTools | null {
  if (process.platform === 'win32') return null;
  return ONLINE_TOOLS[`${process.platform}-${process.arch}`] ?? null;
}

function toolsInstalled(): boolean {
  return ['yt-dlp', 'ffmpeg', 'ffprobe'].every((name) => exists(path.join(toolsDir(), name)));
}

async function fetchBytes(url: string): Promise<Buffer> {
  const res = await net.fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

function sha256(data: Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function run(cmd: string, args: string[]): Promise<boolean> {
  return new Promise((resolve) => execFile(cmd, args, { timeout: 60_000 }, (err) => resolve(!err)));
}

/** Write a program into the tools folder, ready to run. */
async function placeTool(name: string, data: Buffer): Promise<void> {
  const file = path.join(toolsDir(), name);
  const temp = `${file}.part`;
  fs.writeFileSync(temp, data, { mode: 0o755 });
  fs.renameSync(temp, file);
  if (process.platform === 'darwin') {
    // Nothing Vea writes is quarantined, but a copy restored from a backup can
    // be. Apple silicon also refuses to run a program with no signature at
    // all, so one without gets an ad hoc signature, which is enough.
    await run('/usr/bin/xattr', ['-d', 'com.apple.quarantine', file]);
    if (!(await run('/usr/bin/codesign', ['--verify', file]))) {
      await run('/usr/bin/codesign', ['--force', '--sign', '-', file]);
    }
  }
}

async function installTools(tools: OnlineTools): Promise<void> {
  fs.mkdirSync(toolsDir(), { recursive: true });

  if (!exists(path.join(toolsDir(), 'yt-dlp'))) {
    const [sums, exe] = await Promise.all([
      fetchBytes(`${YTDLP_RELEASE}/SHA2-256SUMS`),
      fetchBytes(`${YTDLP_RELEASE}/${tools.ytdlp}`),
    ]);
    const expected = sums
      .toString('utf8')
      .split('\n')
      .map((line) => line.trim().split(/\s+/))
      .find(([, name]) => name === tools.ytdlp)?.[0];
    if (!expected || expected.toLowerCase() !== sha256(exe)) throw new Error(`${tools.ytdlp}: checksum mismatch`);
    await placeTool('yt-dlp', exe);
    // Just fetched from the latest release: no need to look for an update yet.
    fs.writeFileSync(updateStampFile(), String(Date.now()));
  }

  for (const name of ['ffmpeg', 'ffprobe'] as const) {
    if (exists(path.join(toolsDir(), name))) continue;
    const gz = await fetchBytes(`${FFMPEG_RELEASE}/${name}-${tools.ffmpeg.name}.gz`);
    if (sha256(gz) !== tools.ffmpeg[name]) throw new Error(`${name}: checksum mismatch`);
    await placeTool(name, zlib.gunzipSync(gz));
  }
}

function notReady(): string {
  return onlineTools()
    ? 'No se pudo preparar el descargador. Revisa la conexión a internet y vuelve a intentar.'
    : 'El descargador no está instalado en esta copia de Vea';
}

let installing: Promise<boolean> | null = null;
/** The last attempt failed and the panel has not been told yet. */
let fetchFailed = false;

/**
 * Fetch whatever is missing, once at a time. Resolves false when it could not
 * (no internet, a site down); the next call tries again.
 */
function ensureTools(tools: OnlineTools): Promise<boolean> {
  if (toolsInstalled()) return Promise.resolve(true);
  installing ??= installTools(tools)
    .then(() => {
      fetchFailed = false;
      return true;
    })
    .catch((err) => {
      appendErrorLog('downloader: could not fetch the tools', String(err));
      fetchFailed = true;
      return false;
    })
    .finally(() => {
      installing = null;
    });
  return installing;
}

let ytdlpPath: string | null = null;
let ytdlpVersion: string | null = null;

/**
 * The yt-dlp to run: the writable copy, refreshed from the bundle when Vea
 * brings a newer one. Falls back to one on PATH (a Mac or Linux dev machine).
 */
async function resolveYtdlp(): Promise<string | null> {
  if (ytdlpPath && exists(ytdlpPath)) return ytdlpPath;

  const bundled = path.join(bundledBinDir(), `yt-dlp${EXE}`);
  const copy = path.join(toolsDir(), `yt-dlp${EXE}`);

  if (exists(bundled)) {
    const bundledVersion = await runVersion(bundled);
    const copyVersion = exists(copy) ? await runVersion(copy) : null;
    if (!copyVersion || (bundledVersion && bundledVersion > copyVersion)) {
      try {
        fs.mkdirSync(toolsDir(), { recursive: true });
        fs.copyFileSync(bundled, copy);
        ytdlpPath = copy;
        ytdlpVersion = bundledVersion;
      } catch (err) {
        appendErrorLog('downloader: could not copy yt-dlp', String(err));
        ytdlpPath = bundled;
        ytdlpVersion = bundledVersion;
      }
    } else {
      ytdlpPath = copy;
      ytdlpVersion = copyVersion;
    }
    return ytdlpPath;
  }

  const tools = onlineTools();
  if (tools) await ensureTools(tools);

  if (exists(copy)) {
    ytdlpPath = copy;
    ytdlpVersion = await runVersion(copy);
    return ytdlpPath;
  }

  // Development without the bundle: whatever is installed.
  const onPath = await runVersion('yt-dlp');
  if (onPath) {
    ytdlpPath = 'yt-dlp';
    ytdlpVersion = onPath;
    return ytdlpPath;
  }
  return null;
}

/** The folder holding ffmpeg and ffprobe, or null to let yt-dlp look on PATH. */
function ffmpegDir(): string | null {
  for (const dir of [bundledBinDir(), toolsDir()]) {
    if (exists(path.join(dir, `ffmpeg${EXE}`))) return dir;
  }
  return null;
}

function updateStampFile(): string {
  return path.join(toolsDir(), 'last-update-check');
}

function lastUpdateCheck(): number {
  try {
    return Number(fs.readFileSync(updateStampFile(), 'utf8')) || 0;
  } catch {
    return 0;
  }
}

/** The arguments every run shares. */
function baseArgs(): string[] {
  const args = [
    '--no-color',
    '--no-warnings',
    '--ignore-config',
    // Vea's executable is the JavaScript runtime YouTube's challenges need.
    '--js-runtimes', `node:${process.execPath}`,
  ];
  const ff = ffmpegDir();
  if (ff) args.push('--ffmpeg-location', ff);
  return args;
}

function toolEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    // Titles are full of accents; Windows' console code page would mangle them.
    PYTHONIOENCODING: 'utf-8',
    PYTHONUTF8: '1',
  };
}

export async function downloaderInfo(): Promise<DownloaderInfo> {
  // The first look at Descargar starts fetching the tools and answers at once,
  // so the panel can say so; the operator pastes a link meanwhile.
  const tools = onlineTools();
  if (tools && !toolsInstalled() && !exists(path.join(bundledBinDir(), 'yt-dlp'))) {
    if (!installing && fetchFailed) {
      // Say so once; opening Descargar again tries again.
      fetchFailed = false;
      return { available: false, preparing: false, version: null, ffmpeg: false, folder: downloadFolder() };
    }
    void ensureTools(tools);
    return { available: true, preparing: true, version: null, ffmpeg: true, folder: downloadFolder() };
  }
  const exe = await resolveYtdlp();
  return {
    available: exe !== null,
    preparing: false,
    version: ytdlpVersion,
    ffmpeg: ffmpegDir() !== null || (process.platform !== 'win32' && !tools),
    folder: downloadFolder(),
  };
}

/** Ask yt-dlp to update itself. Only the writable copy can. */
export async function updateDownloader(): Promise<DownloaderInfo & { message: string }> {
  const exe = await resolveYtdlp();
  if (!exe) return { ...(await downloaderInfo()), message: 'yt-dlp no está instalado' };
  if (exe !== path.join(toolsDir(), `yt-dlp${EXE}`)) {
    return { ...(await downloaderInfo()), message: 'Esta copia de yt-dlp no se puede actualizar desde Vea' };
  }
  const message = await new Promise<string>((resolve) => {
    execFile(exe, ['-U'], { timeout: 120_000, windowsHide: true, env: toolEnv() }, (err, stdout, stderr) => {
      const out = `${stdout}\n${stderr}`.trim().split('\n').filter(Boolean).pop() ?? '';
      resolve(err ? `No se pudo actualizar: ${out || err.message}` : out);
    });
  });
  try {
    fs.mkdirSync(toolsDir(), { recursive: true });
    fs.writeFileSync(updateStampFile(), String(Date.now()));
  } catch {
    /* only a missed stamp: it checks again next time */
  }
  ytdlpVersion = await runVersion(exe);
  return { ...(await downloaderInfo()), message };
}

// ── Probe ───────────────────────────────────────────────────────────────────

function checkUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
}

function runJson(exe: string, args: string[]): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    execFile(
      exe,
      args,
      { timeout: PROBE_TIMEOUT_MS, windowsHide: true, env: toolEnv(), maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(cleanError(String(stderr) || err.message)));
        try {
          resolve(JSON.parse(String(stdout)));
        } catch {
          reject(new Error('Respuesta no válida de yt-dlp'));
        }
      },
    );
  });
}

/** The last "ERROR:" line yt-dlp printed, without the prefix. */
function cleanError(text: string): string {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const error = [...lines].reverse().find((l) => l.startsWith('ERROR:'));
  return (error ?? lines.pop() ?? 'Error desconocido').replace(/^ERROR:\s*/, '').slice(0, 400);
}

function heightsOf(info: Record<string, unknown>): number[] {
  const formats = Array.isArray(info.formats) ? (info.formats as Record<string, unknown>[]) : [];
  const max = formats.reduce((best, f) => {
    const h = typeof f.height === 'number' && f.vcodec !== 'none' ? f.height : 0;
    return Math.max(best, h);
  }, 0);
  if (!max) return [];
  return HEIGHTS.filter((h) => h <= max + 8);
}

/**
 * A rough download size for each height: the largest video stream at or under
 * it plus the best audio, the way `bestvideo[height<=h]+bestaudio` picks.
 * `0` holds the audio alone.
 */
function sizesOf(info: Record<string, unknown>, heights: number[]): Record<number, number> | undefined {
  const formats = Array.isArray(info.formats) ? (info.formats as Record<string, unknown>[]) : [];
  const size = (f: Record<string, unknown>) =>
    typeof f.filesize === 'number' ? f.filesize : typeof f.filesize_approx === 'number' ? f.filesize_approx : 0;
  const audio = formats
    .filter((f) => f.vcodec === 'none' && f.acodec !== 'none')
    .reduce((best, f) => Math.max(best, size(f)), 0);
  const out: Record<number, number> = {};
  if (audio) out[0] = audio;
  for (const h of heights) {
    const video = formats
      .filter((f) => typeof f.height === 'number' && f.height <= h + 8 && f.vcodec !== 'none')
      .reduce((best, f) => {
        const fh = f.height as number;
        const bh = (best?.height as number | undefined) ?? 0;
        return !best || fh > bh || (fh === bh && size(f) > size(best)) ? f : best;
      }, null as Record<string, unknown> | null);
    if (!video || !size(video)) continue;
    out[h] = size(video) + (video.acodec === 'none' ? audio : 0);
  }
  return Object.keys(out).length ? out : undefined;
}

function isoDate(value: unknown): string | undefined {
  const text = str(value);
  return text && /^\d{8}$/.test(text) ? `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}` : undefined;
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

/**
 * Look at a link before downloading: what it is called, whether it is a
 * playlist, and which resolutions it comes in.
 *
 * A YouTube link can be both a video and a playlist (`watch?v=…&list=…`), so it
 * is read both ways at once: `--flat-playlist` keeps the playlist read cheap,
 * and `--no-playlist` tells whether there is a single video to offer instead.
 */
export async function probe(rawUrl: unknown): Promise<DownloadProbe> {
  const url = checkUrl(rawUrl);
  if (!url) throw new Error('Pega un enlace que empiece por http:// o https://');
  const exe = await resolveYtdlp();
  if (!exe) throw new Error(notReady());

  const common = [...baseArgs(), '-J', '--flat-playlist', '--', url];
  const [asListed, asSingle] = await Promise.allSettled([
    runJson(exe, ['--yes-playlist', ...common]),
    runJson(exe, ['--no-playlist', ...common]),
  ]);

  if (asListed.status === 'rejected' && asSingle.status === 'rejected') {
    throw asListed.reason instanceof Error ? asListed.reason : new Error(String(asListed.reason));
  }

  const listed = asListed.status === 'fulfilled' ? asListed.value : null;
  const single = asSingle.status === 'fulfilled' ? asSingle.value : null;
  const singleIsVideo = single && single._type !== 'playlist' ? single : null;
  const playlist = listed && listed._type === 'playlist' ? listed : null;

  const entries = playlist && Array.isArray(playlist.entries) ? playlist.entries.length : 0;
  const main = singleIsVideo ?? playlist ?? listed ?? single!;

  return {
    url,
    title: str(main.title) ?? url,
    uploader: str(main.uploader) ?? str(main.channel),
    duration: typeof main.duration === 'number' ? main.duration : undefined,
    thumbnail: str(main.thumbnail),
    extractor: str(main.extractor_key) ?? str(main.extractor),
    hasVideo: singleIsVideo !== null,
    heights: singleIsVideo ? heightsOf(singleIsVideo) : [],
    uploadDate: isoDate(main.upload_date),
    sizes: singleIsVideo ? sizesOf(singleIsVideo, heightsOf(singleIsVideo)) : undefined,
    playlist: playlist
      ? { title: str(playlist.title) ?? 'Lista', count: entries || (Number(playlist.playlist_count) || 0) }
      : undefined,
  };
}

const SEARCH_RESULTS = 12;
const YOUTUBE_ID = /^[\w-]{6,20}$/;

/**
 * Search YouTube for words, through the yt-dlp Vea already has, so finding a
 * video never means a browser inside the control window. `--flat-playlist`
 * keeps it to one listing request; the picture comes from YouTube's own
 * thumbnail address for the id.
 */
export async function searchVideos(rawQuery: unknown): Promise<DownloadSearchResult[]> {
  const query = typeof rawQuery === 'string' ? rawQuery.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 200) : '';
  if (!query) throw new Error('Escribe qué video buscas');
  const exe = await resolveYtdlp();
  if (!exe) throw new Error(notReady());

  const listing = await runJson(exe, [...baseArgs(), '-J', '--flat-playlist', '--', `ytsearch${SEARCH_RESULTS}:${query}`]);
  const entries = Array.isArray(listing.entries) ? (listing.entries as Record<string, unknown>[]) : [];
  const results: DownloadSearchResult[] = [];
  for (const entry of entries) {
    const id = str(entry.id);
    if (!id || !YOUTUBE_ID.test(id)) continue;
    results.push({
      id,
      url: `https://www.youtube.com/watch?v=${id}`,
      title: str(entry.title) ?? id,
      channel: str(entry.channel) ?? str(entry.uploader),
      duration: typeof entry.duration === 'number' ? entry.duration : undefined,
      thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
      views: typeof entry.view_count === 'number' ? entry.view_count : undefined,
      verified: entry.channel_is_verified === true || undefined,
      description: str(entry.description)?.split('\n').find((line) => line.trim())?.trim().slice(0, 160),
      short: /\/shorts\//.test(str(entry.url) ?? '') || undefined,
      live: entry.live_status === 'is_live' || undefined,
    });
  }
  return results;
}

// ── Jobs ────────────────────────────────────────────────────────────────────

let jobs: DownloadJob[] = [];
let current: { id: string; child: ChildProcess; canceled: boolean } | null = null;
let seq = 0;

export function downloadFolder(): string {
  return path.join(app.getPath('videos'), 'Vea');
}

export function listJobs(): DownloadJob[] {
  return jobs;
}

function broadcast(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(CH.downloadJobs, jobs);
  }
}

function patch(id: string, change: Partial<DownloadJob>): void {
  jobs = jobs.map((job) => (job.id === id ? { ...job, ...change } : job));
  broadcast();
}

function validRequest(req: unknown): DownloadRequest | null {
  if (!req || typeof req !== 'object') return null;
  const r = req as Partial<DownloadRequest>;
  const url = checkUrl(r.url);
  if (!url) return null;
  const mode = r.mode === 'audio' ? 'audio' : 'video';
  const maxHeight =
    typeof r.maxHeight === 'number' && HEIGHTS.includes(r.maxHeight) ? r.maxHeight : null;
  return {
    url,
    mode,
    maxHeight,
    playlist: r.playlist === true,
    title: typeof r.title === 'string' ? r.title.slice(0, 300) : undefined,
  };
}

export function startDownload(raw: unknown): DownloadJob | null {
  const req = validRequest(raw);
  if (!req) return null;
  const job: DownloadJob = {
    id: `dl${Date.now().toString(36)}${(seq++).toString(36)}`,
    request: req,
    title: req.title ?? req.url,
    state: 'queued',
    progress: 0,
    files: [],
    createdAt: Date.now(),
  };
  jobs = [job, ...jobs].slice(0, 50);
  broadcast();
  void pump();
  return job;
}

export function cancelDownload(id: unknown): void {
  if (typeof id !== 'string') return;
  const job = jobs.find((j) => j.id === id);
  if (!job) return;
  if (job.state === 'queued') {
    patch(id, { state: 'canceled' });
  } else if (job.state === 'running' && current?.id === id) {
    current.canceled = true;
    killTree(current.child);
  }
}

export function stopDownloads(): void {
  jobs = jobs.map((job) => (job.state === 'queued' ? { ...job, state: 'canceled' } : job));
  if (current) {
    current.canceled = true;
    killTree(current.child);
  }
}

export function clearFinished(): void {
  jobs = jobs.filter((job) => job.state === 'queued' || job.state === 'running');
  broadcast();
}

export function revealDownloads(): void {
  fs.mkdirSync(downloadFolder(), { recursive: true });
  void shell.openPath(downloadFolder());
}

/** yt-dlp.exe is a launcher with a child, which in turn runs ffmpeg. */
function killTree(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
  } else {
    child.kill('SIGTERM');
  }
}

function formatArgs(req: DownloadRequest): string[] {
  if (req.mode === 'audio') {
    return ['-f', 'ba/b', '-x', '--audio-format', 'mp3', '--audio-quality', '0'];
  }
  // Prefer H.264 + AAC in mp4: it plays on every projector PC without fuss.
  const sort = ['vcodec:h264', 'acodec:aac', 'ext:mp4:m4a'];
  if (req.maxHeight) sort.unshift(`res:${req.maxHeight}`);
  return ['-f', 'bv*+ba/b', '-S', sort.join(','), '--merge-output-format', 'mp4'];
}

function outputTemplate(req: DownloadRequest): string {
  const folder = downloadFolder();
  if (req.playlist) {
    return path.join(folder, '%(playlist_title).80B', '%(playlist_index)03d - %(title).120B.%(ext)s');
  }
  return path.join(folder, '%(title).150B [%(id)s].%(ext)s');
}

const MARK = 'VEA\t';

async function pump(): Promise<void> {
  if (current) return;
  const next = [...jobs].reverse().find((job) => job.state === 'queued');
  if (!next) return;

  if (onlineTools() && !toolsInstalled()) {
    patch(next.id, { state: 'running', message: 'Preparando el descargador (solo la primera vez)…' });
  }
  const exe = await resolveYtdlp();
  if (!exe) {
    patch(next.id, { state: 'error', message: notReady() });
    return void pump();
  }

  // Sites change and yt-dlp follows; an out-of-date copy is the usual reason a
  // link that worked last month fails today.
  if (exe === path.join(toolsDir(), `yt-dlp${EXE}`) && Date.now() - lastUpdateCheck() > UPDATE_EVERY_MS) {
    patch(next.id, { state: 'running', message: 'Buscando actualización del descargador…' });
    await updateDownloader().catch(() => undefined);
  }

  const req = next.request;
  fs.mkdirSync(downloadFolder(), { recursive: true });

  const args = [
    ...baseArgs(),
    ...formatArgs(req),
    req.playlist ? '--yes-playlist' : '--no-playlist',
    '-o', outputTemplate(req),
    '--no-overwrites',
    '--newline',
    '--progress',
    '--no-simulate',
    '--quiet',
    '--progress-template',
    `download:${MARK}P\t%(progress.downloaded_bytes)s\t%(progress.total_bytes)s\t%(progress.total_bytes_estimate)s\t%(progress.speed)s\t%(progress.eta)s`,
    '--print', `before_dl:${MARK}I\t%(playlist_index)s\t%(playlist_count)s\t%(title)s`,
    '--print', `after_move:${MARK}F\t%(filepath)s\t%(title)s`,
    '--', req.url,
  ];

  const child = spawn(exe, args, { windowsHide: true, env: toolEnv() });
  current = { id: next.id, child, canceled: false };
  patch(next.id, { state: 'running', message: undefined, progress: 0 });

  let stderr = '';
  let buffer = '';
  const files: DownloadJob['files'] = [];
  let item = { index: 0, count: 0 };

  const onLine = (line: string) => {
    if (!line.startsWith(MARK)) return;
    const [, kind, ...rest] = line.split('\t');
    if (kind === 'P') {
      const [done, total, estimate, speed, eta] = rest.map((v) => Number(v));
      const size = total || estimate;
      const fraction = size ? Math.min(1, done / size) : 0;
      // A playlist's progress is the items done plus the share of this one.
      const overall = item.count ? (Math.max(0, item.index - 1) + fraction) / item.count : fraction;
      patch(next.id, {
        progress: overall,
        speed: Number.isFinite(speed) ? speed : undefined,
        eta: Number.isFinite(eta) ? eta : undefined,
      });
    } else if (kind === 'I') {
      const [index, count, ...title] = rest;
      item = { index: Number(index) || 0, count: Number(count) || 0 };
      patch(next.id, {
        item: item.count ? { index: item.index, count: item.count } : undefined,
        current: title.join('\t') || undefined,
      });
    } else if (kind === 'F') {
      const [file, ...title] = rest;
      if (file && !files.some((f) => f.path === file)) {
        files.push({ path: file, title: title.join('\t') || path.parse(file).name });
        patch(next.id, { files: [...files] });
      }
    }
  };

  child.stdout?.setEncoding('utf8');
  child.stdout?.on('data', (chunk: string) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    lines.forEach(onLine);
  });
  child.stderr?.setEncoding('utf8');
  child.stderr?.on('data', (chunk: string) => {
    stderr = (stderr + chunk).slice(-8000);
  });

  child.on('close', (code) => {
    if (buffer) onLine(buffer);
    const canceled = current?.canceled ?? false;
    current = null;
    if (canceled) {
      patch(next.id, { state: 'canceled', speed: undefined, eta: undefined });
    } else if (code === 0 || files.length > 0) {
      // A playlist with one private video still delivers the rest.
      patch(next.id, {
        state: 'done',
        progress: 1,
        speed: undefined,
        eta: undefined,
        message: code === 0 ? undefined : cleanError(stderr),
      });
    } else {
      const message = cleanError(stderr);
      appendErrorLog(`downloader: ${req.url} failed (${code})`, stderr.slice(-2000));
      patch(next.id, { state: 'error', message, speed: undefined, eta: undefined });
    }
    void pump();
  });

  child.on('error', (err) => {
    appendErrorLog('downloader: spawn failed', String(err));
  });
}
