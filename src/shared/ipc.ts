/**
 * The renderer <-> main contract.
 *
 * `VeaAPI` is what `preload.ts` puts on `window.vea`. Keeping the channel names
 * and the signatures in one file means a renamed channel is a type error rather
 * than a silent no-op at runtime.
 */

import type {
  DirEntry,
  DisplayInfo,
  OutputState,
  OutputWindowState,
  PickedFile,
} from './types';
import type { StoreKey } from './schema';

export const CH = {
  // Output routing
  outputPush: 'output:push',
  outputSubscribe: 'output:subscribe',
  outputState: 'output:state',
  outputOpen: 'output:open',
  outputClose: 'output:close',
  outputWindowState: 'output:window-state',
  outputSetDisplay: 'output:set-display',

  // Displays
  displaysList: 'displays:list',
  displaysChanged: 'displays:changed',

  // Store
  storeLoad: 'store:load',
  storeSave: 'store:save',
  storeReveal: 'store:reveal',

  // Files
  filePick: 'file:pick',
  fileRoots: 'file:roots',
  fileList: 'file:list',
  fileStat: 'file:stat',

  // Hymnal audio
  hymnAudioAvailable: 'hymn:audio-available',

  // Updates
  updateStatus: 'update:status',
  updateGetStatus: 'update:get-status',
  updateCheck: 'update:check',
  updateInstall: 'update:install',
  hymnSyncStatus: 'hymn-sync:status',
  hymnSyncGetStatus: 'hymn-sync:get-status',
  hymnSyncStart: 'hymn-sync:start',

  // Downloads from the web
  downloadInfo: 'download:info',
  downloadUpdateTool: 'download:update-tool',
  downloadProbe: 'download:probe',
  downloadStart: 'download:start',
  downloadCancel: 'download:cancel',
  downloadClear: 'download:clear',
  downloadList: 'download:list',
  downloadJobs: 'download:jobs',
  downloadReveal: 'download:reveal',

  // App
  appInfo: 'app:info',
  appError: 'app:error',
} as const;

export type FilePickKind = 'image' | 'video' | 'audio' | 'media' | 'document';

export interface AppInfo {
  version: string;
  electron: string;
  platform: NodeJS.Platform;
  isDev: boolean;
  /** Where the JSON store lives, shown in Settings. */
  dataDir: string;
  /** True when a 1.x data folder was found and imported on first launch. */
  migratedFromLegacy: boolean;
}

/**
 * Where the updater is. `unsupported` carries why in `message`: `portable`
 * (the zip, updated by hand), `dev` or `platform`.
 */
export interface UpdateStatus {
  state: 'idle' | 'unsupported' | 'checking' | 'up-to-date' | 'downloading' | 'ready' | 'error';
  /** The running version. */
  current: string;
  /** The version being downloaded or ready to install. */
  version?: string;
  /** The source that answered. */
  source?: string;
  /** 0–1 while downloading. */
  progress?: number;
  message?: string;
  checkedAt?: number;
}

/**
 * The hymn recordings fetched from the church's server. `bundled` means this
 * copy carries its own and never downloads.
 */
export interface HymnSyncStatus {
  state: 'idle' | 'bundled' | 'downloading' | 'complete' | 'error';
  /** Recordings on this computer. */
  have: number;
  /** Recordings on the server, once it has answered. */
  total: number;
  /** 0–1 of the bytes still to fetch, while downloading. */
  progress?: number;
  message?: string;
}

/** Whether this copy can download from the web. */
export interface DownloaderInfo {
  available: boolean;
  /** yt-dlp's version, a date such as 2026.10.26. */
  version: string | null;
  /** False when ffmpeg is missing, which rules out merging and mp3. */
  ffmpeg: boolean;
  /** Where downloads are saved. */
  folder: string;
}

/** What a link holds, read before downloading it. */
export interface DownloadProbe {
  url: string;
  title: string;
  uploader?: string;
  /** Seconds. */
  duration?: number;
  thumbnail?: string;
  /** The site, as yt-dlp names it: Youtube, Facebook… */
  extractor?: string;
  /** True when the link names one video (it may also name a playlist). */
  hasVideo: boolean;
  /** Resolutions on offer, tallest first. Empty when unknown. */
  heights: number[];
  playlist?: { title: string; count: number };
}

export interface DownloadRequest {
  url: string;
  mode: 'video' | 'audio';
  /** Tallest resolution to fetch; null for the best there is. */
  maxHeight: number | null;
  /** The whole playlist, rather than the one video. */
  playlist: boolean;
  title?: string;
}

export interface DownloadJob {
  id: string;
  request: DownloadRequest;
  title: string;
  state: 'queued' | 'running' | 'done' | 'error' | 'canceled';
  /** 0–1 overall. */
  progress: number;
  /** Bytes per second. */
  speed?: number;
  /** Seconds left on the current file. */
  eta?: number;
  /** Which playlist item is downloading. */
  item?: { index: number; count: number };
  /** The title of the item downloading now. */
  current?: string;
  /** Finished files: full path, and the video's title to show in the library. */
  files: { path: string; title: string }[];
  message?: string;
  createdAt: number;
}

export interface VeaAPI {
  // ── Output ────────────────────────────────────────────────────────────────
  /** Replace the projector state. Main keeps the last one and replays it. */
  pushOutput(state: OutputState): void;
  /** Output window only: receive state. Returns an unsubscribe function. */
  onOutputState(cb: (state: OutputState) => void): () => void;
  /** Output window only: ask main for the current state after a reload. */
  requestOutputState(): void;

  openOutput(): Promise<OutputWindowState>;
  closeOutput(): Promise<OutputWindowState>;
  setOutputDisplay(displayId: number | 'auto'): Promise<OutputWindowState>;
  onOutputWindowState(cb: (state: OutputWindowState) => void): () => void;

  // ── Displays ──────────────────────────────────────────────────────────────
  listDisplays(): Promise<DisplayInfo[]>;
  onDisplaysChanged(cb: (displays: DisplayInfo[]) => void): () => void;

  // ── Store ─────────────────────────────────────────────────────────────────
  load<T>(key: StoreKey): Promise<T>;
  save(key: StoreKey, data: unknown): Promise<{ ok: boolean; error?: string }>;
  /** Open the data folder in the OS file manager. */
  revealDataDir(): Promise<void>;

  // ── Files ─────────────────────────────────────────────────────────────────
  pickFiles(kind: FilePickKind): Promise<PickedFile[]>;
  /** Home, Desktop, Documents, Downloads, Pictures, Movies, Music. */
  fileRoots(): Promise<{ name: string; path: string }[]>;
  listDir(dir: string): Promise<{ entries: DirEntry[]; error?: string }>;
  statFile(path: string): Promise<PickedFile | null>;
  /** The disk path of a dropped file. `File.path` was removed in Electron 32. */
  pathForFile(file: File): string;

  // ── Hymnal ────────────────────────────────────────────────────────────────
  /** Which hymn recordings exist on disk, as a set of hymn numbers. */
  hymnAudioAvailable(track: 'instrumental' | 'sung'): Promise<number[]>;

  // ── Updates ───────────────────────────────────────────────────────────────
  updateStatus(): Promise<UpdateStatus>;
  onUpdateStatus(cb: (status: UpdateStatus) => void): () => void;
  /** Check the update sources now (they are read from settings). */
  checkForUpdates(): Promise<UpdateStatus>;
  /** Close Vea, install the downloaded update and reopen. */
  installUpdate(): Promise<boolean>;

  hymnSyncStatus(): Promise<HymnSyncStatus>;
  onHymnSyncStatus(cb: (status: HymnSyncStatus) => void): () => void;
  /** Fetch any recordings missing from this computer now. */
  syncHymns(): Promise<HymnSyncStatus>;

  // ── Downloads from the web ────────────────────────────────────────────────
  downloaderInfo(): Promise<DownloaderInfo>;
  /** Update yt-dlp in place. `message` is what it said. */
  updateDownloader(): Promise<DownloaderInfo & { message: string }>;
  /** Read what a link holds. Rejects with a message fit to show. */
  probeDownload(url: string): Promise<DownloadProbe>;
  startDownload(request: DownloadRequest): Promise<DownloadJob | null>;
  cancelDownload(id: string): Promise<void>;
  /** Forget finished, failed and canceled downloads. */
  clearDownloads(): Promise<void>;
  listDownloads(): Promise<DownloadJob[]>;
  onDownloads(cb: (jobs: DownloadJob[]) => void): () => void;
  /** Open the downloads folder in the file manager. */
  revealDownloads(): Promise<void>;

  // ── App ───────────────────────────────────────────────────────────────────
  appInfo(): Promise<AppInfo>;
  /** Report a renderer crash so main can log it next to the data folder. */
  reportError(message: string, stack?: string): void;
}

declare global {
  interface Window {
    vea: VeaAPI;
  }
}
