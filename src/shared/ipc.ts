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

  // Window frame (Windows draws its own title bar)
  windowMinimize: 'window:minimize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',
  windowIsMaximized: 'window:is-maximized',
  windowMaximized: 'window:maximized',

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

  // ── Window frame ──────────────────────────────────────────────────────────
  /** The OS, known synchronously so the title rail renders right first time. */
  platform: NodeJS.Platform;
  minimizeWindow(): void;
  toggleMaximizeWindow(): void;
  /** Same as the native close button: asks first while something is on air. */
  closeWindow(): void;
  isWindowMaximized(): Promise<boolean>;
  onWindowMaximized(cb: (maximized: boolean) => void): () => void;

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
