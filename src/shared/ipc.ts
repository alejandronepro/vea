/**
 * The renderer <-> main contract.
 *
 * `VeaAPI` is what `preload.ts` puts on `window.vea`. Keeping the channel names
 * and the signatures in one file means a renamed channel is a type error rather
 * than a silent no-op at runtime.
 */

import type {
  DeckLinkTarget,
  DirEntry,
  DisplayInfo,
  HymnTrack,
  OutputState,
  OutputWindowState,
  PickedFile,
  SlideDeck,
} from './types';
import type { StoreKey } from './schema';
import type { ProgramSyncInfo, ProgramSyncResult, SyncSnapshot, SyncTombstone } from './programSync';
import type { LowerThirdFrame } from './lowerThird';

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

  // Slide decks
  slidesLoad: 'slides:load',
  slidesConvert: 'slides:convert',
  slidesWritePage: 'slides:write-page',
  slidesCommit: 'slides:commit',

  // Keys pressed while the output window has focus, handed to the control window
  outputKey: 'output:key',

  // USB sticks: the list (pushed when it changes), their files, copying, eject.
  usbDrives: 'usb:drives',
  usbList: 'usb:list',
  usbFiles: 'usb:files',
  usbImport: 'usb:import',
  usbEject: 'usb:eject',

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
  downloadSearch: 'download:search',
  downloadStart: 'download:start',
  downloadCancel: 'download:cancel',
  downloadClear: 'download:clear',
  downloadList: 'download:list',
  downloadJobs: 'download:jobs',
  downloadReveal: 'download:reveal',

  // Control window frame (Windows/Linux draw their own title bar controls)
  windowMinimize: 'window:minimize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',
  windowIsMaximized: 'window:is-maximized',
  windowMaximized: 'window:maximized',

  // Phone remote
  remoteInfo: 'remote:info',
  remoteSetEnabled: 'remote:set-enabled',
  remotePair: 'remote:pair',
  remoteShare: 'remote:share',
  remoteReceived: 'remote:received',
  // Files members send from home (src/main/inbox.ts)
  inboxInfo: 'inbox:info',
  inboxFiles: 'inbox:files',
  inboxConnect: 'inbox:connect',
  inboxDisconnect: 'inbox:disconnect',
  inboxCheck: 'inbox:check',
  inboxPending: 'inbox:pending',
  inboxAck: 'inbox:ack',
  remoteForget: 'remote:forget',
  remoteRename: 'remote:rename',
  remoteCommand: 'remote:command',
  remoteStatus: 'remote:status',
  remoteRequest: 'remote:request',
  remoteReply: 'remote:reply',

  // A presenter's laptop screen
  screenShares: 'screen:shares',
  screenList: 'screen:list',
  screenSignal: 'screen:signal',
  screenSignalIn: 'screen:signal-in',
  screenStats: 'screen:stats',

  // Livestream overlay
  streamInfo: 'stream:info',
  streamSetEnabled: 'stream:set-enabled',
  streamFrame: 'stream:frame',

  // OBS remote control
  obsStatus: 'obs:status',
  obsGetStatus: 'obs:get-status',
  obsConnect: 'obs:connect',
  obsDisconnect: 'obs:disconnect',
  obsSetScene: 'obs:set-scene',
  obsPlayVideo: 'obs:play-video',
  obsVideoAction: 'obs:video-action',
  obsSetStreaming: 'obs:set-streaming',
  obsAudio: 'obs:audio',
  obsSetMute: 'obs:set-mute',
  obsSoundPrefs: 'obs:sound-prefs',
  obsLeveling: 'obs:leveling',
  obsSetLeveling: 'obs:set-leveling',
  obsScreenshot: 'obs:screenshot',
  obsFind: 'obs:find',
  obsService: 'obs:service',
  obsSetYoutubeKey: 'obs:set-youtube-key',
  obsOverlayScenes: 'obs:overlay-scenes',
  obsSetOverlayScenes: 'obs:set-overlay-scenes',
  obsSaveSetupTool: 'obs:save-setup-tool',
  obsRunSetupHere: 'obs:run-setup-here',
  firewallStatus: 'firewall:status',
  firewallRepair: 'firewall:repair',
  obsLocal: 'obs:local',
  obsLaunch: 'obs:launch',

  // Backgrounds
  wallpaperImport: 'wallpaper:import',
  templateBackground: 'backgrounds:template',

  // Program sync through a shared folder
  syncInfo: 'sync:info',
  syncChoose: 'sync:choose',
  syncStop: 'sync:stop',
  syncRun: 'sync:run',
  syncNoteDeleted: 'sync:note-deleted',
  syncReveal: 'sync:reveal',

  // App
  appInfo: 'app:info',

  // Backups
  backupInfo: 'backup:info',
  backupSave: 'backup:save',
  backupRestore: 'backup:restore',
  backupReveal: 'backup:reveal',
  programPdf: 'program:pdf',
  appError: 'app:error',
} as const;

/** The desktop picture, copied into Vea's own folder, or why it could not be. */
export type WallpaperResult =
  | { ok: true; path: string }
  | { ok: false; reason: 'not-found' | 'failed'; message?: string };

export type FilePickKind = 'image' | 'video' | 'audio' | 'media' | 'document';

/**
 * What converting a deck produced: the finished deck (PowerPoint rendered it),
 * a PDF the control window must rasterise page by page (LibreOffice, or the
 * source was a PDF), or why nothing could be done.
 */
/** The user folders the file browser starts from. */
export type FileRootName = 'home' | 'desktop' | 'documents' | 'downloads' | 'pictures' | 'videos' | 'music';

export type SlidesConvertResult =
  | { ok: true; deck: SlideDeck; pdf?: undefined }
  | { ok: true; pdf: string; deck?: undefined }
  | { ok: false; reason: 'no-converter' | 'failed' | 'missing' | 'unsupported'; message: string };

/** A USB stick that is plugged in. */
export interface UsbDrive {
  /** Where it is mounted: "E:\\" or "/Volumes/KINGSTON". */
  path: string;
  /** The name printed on it, or "USB". */
  label: string;
  /** "E:" on Windows. */
  letter: string | null;
}

/** A file on a stick that Vea can show. */
export interface UsbFile {
  name: string;
  path: string;
  /** The folders it is in, "Sermones › Diciembre", or '' at the top. */
  folder: string;
  sizeBytes: number;
  modifiedAt: number;
}

/** A key pressed on the output window, forwarded as the parts a handler reads. */
export interface ForwardedKey {
  key: string;
  shift: boolean;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  /** A click on a PowerPoint button on the projector, sent as key 'DeckLink'. */
  link?: DeckLinkTarget;
}

/** Where the daily copies go, and when the last one was written. */
export interface BackupInfo {
  folder: string;
  lastAuto: number | null;
}

/** `ok: false` with no error means the operator cancelled. */
export interface BackupResult {
  ok: boolean;
  file?: string;
  error?: string;
}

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
 * (the zip, updated by hand), `move` (a Mac copy outside a folder it can
 * write to, such as one run from the dmg), `dev` or `platform`.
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
  /** Fetching yt-dlp and ffmpeg the first time (Mac); ask again shortly. */
  preparing: boolean;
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
  /** When it was put up, as YYYY-MM-DD. */
  uploadDate?: string;
  /** Rough size in bytes of the video download at each height on offer, and
   *  under `0` the audio alone. Missing when the site does not say. */
  sizes?: Record<number, number>;
}

/** One YouTube search result, read from yt-dlp's flat listing. */
export interface DownloadSearchResult {
  id: string;
  /** The watch link, ready for `probeDownload`. */
  url: string;
  title: string;
  channel?: string;
  /** Seconds. */
  duration?: number;
  thumbnail?: string;
  views?: number;
  /** The channel carries YouTube's verified check. */
  verified?: boolean;
  /** The first line of the description, as the listing gives it. */
  description?: string;
  /** A vertical Short: it fills a third of a projector. */
  short?: boolean;
  /** Live now: it cannot be downloaded whole until it ends. */
  live?: boolean;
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

/** What a button on the phone remote asks for. */
export const REMOTE_COMMANDS = ['next', 'previous', 'nextCue', 'previousCue', 'black'] as const;
/** A button, or a jump: to an item of the service (`cue:3`) or a slide of the item on screen (`slide:7`). */
export type RemoteCommand = (typeof REMOTE_COMMANDS)[number] | `cue:${number}` | `slide:${number}`;

/**
 * How long a paired device may control Vea: until Vea closes (one service),
 * until midnight, or until someone removes it (a tablet that lives on stage).
 */
export type RemoteScope = 'service' | 'day' | 'always';

/** A phone, tablet or computer that has scanned the code. */
export interface RemoteDevice {
  id: string;
  name: string;
  kind: 'phone' | 'tablet' | 'computer';
  scope: RemoteScope;
  pairedAt: number;
  /** Epoch ms it stops working; null for 'always' and 'service'. */
  expiresAt: number | null;
  /** Has the page open right now. */
  online: boolean;
  lastSeen: number;
  /** A presenter who joined to send files; absent for a remote. */
  role?: 'guest';
  /** A presenter may page through their own file while it is on screen. */
  canPage?: boolean;
  /** The name the presenter typed on their phone. */
  sender?: string;
}

/** A file a presenter sent from their phone, saved on this computer. */
export interface RemoteReceived {
  path: string;
  name: string;
  /** The presenter's name, or the device's when they gave none. */
  from: string;
}

/** The church's mailbox for files members send from home. */
export interface InboxInfo {
  connected: boolean;
  /** The church's name on the server; null until the key is confirmed. */
  church: string | null;
  /** The code members type, and the link that carries it. */
  code: string | null;
  link: string | null;
  lastCheck: string | null;
  error: string | null;
  busy: boolean;
}

/** A member's file, fetched onto this computer. */
export interface InboxFile {
  id: string;
  path: string;
  name: string;
  /** The name the member typed. */
  from: string;
  /** ISO date of the service it is for; '' when unknown. */
  forDate: string;
  /** What it is for, in the member's words; may be ''. */
  note: string;
}

/** What a presenter's page is told: their own files, and their file on screen. */
export interface GuestStatus {
  /** Names of the files they sent today, oldest first. */
  sent: string[];
  /** One of their files is on screen. */
  mine: boolean;
  title: string;
  position: { index: number; total: number } | null;
  black: boolean;
  /** They may move through it from the phone. */
  canPage: boolean;
}

/** A presenter sharing their screen right now. */
export interface ScreenShareInfo {
  id: string;
  /** The name they typed, or their computer's. */
  name: string;
  startedAt: number;
}

/**
 * Setting up the picture between a window that shows a share and the
 * presenter's browser. Vea only ever answers: the presenter offers.
 */
export type ScreenSignalOut =
  /** This window wants the picture; `quality` is lower for the operator's monitors. */
  | { type: 'join'; shareId: string; viewer: string; quality: 'full' | 'monitor' }
  | { type: 'answer'; shareId: string; viewer: string; sdp: string }
  | { type: 'leave'; shareId: string; viewer: string };

/** How the projector's picture of a share is arriving. */
export interface ScreenStatsReport {
  shareId: string;
  delayMs: number;
  fps: number;
  width: number;
  height: number;
}

export type ScreenSignalIn =
  | { type: 'offer'; shareId: string; viewer: string; sdp: string }
  /** The presenter's page came back after a drop: ask again if the picture was lost. */
  | { type: 'rejoin'; shareId: string; viewer: string }
  /** The presenter stopped sharing, or closed the page. */
  | { type: 'ended'; shareId: string };

/** A hymn or a passage picked on the phone, to send to the screen. */
export type RemotePick =
  | { kind: 'hymn'; number: number; track: HymnTrack }
  | { kind: 'bible'; ref: string };

/** What the phone asks the control window for, beyond a button. */
export type RemoteRequest = { type: 'search'; query: string } | { type: 'send'; pick: RemotePick };

export interface RemoteHymnHit {
  number: number;
  title: string;
  /** The first line, or the line the words were found in. */
  line: string;
}

export interface RemoteVerseHit {
  /** `"<bookIndex>:<chapter>:<verses>"`, as a cue stores it. */
  ref: string;
  label: string;
  text: string;
}

/** Results for what was typed on the phone. */
export interface RemoteSearchResult {
  /** A typed reference such as "Juan 3:16", shown first. */
  passage: RemoteVerseHit | null;
  hymns: RemoteHymnHit[];
  /** Verses that contain the words, when they are not a reference. */
  verses: RemoteVerseHit[];
  /** The recording a hymn uses unless the phone picks another. */
  track: HymnTrack;
  /** The Bible versions a passage is shown in, as labels (RVR1960, KJV). */
  versions: string[];
}

export interface RemoteSendResult {
  result: 'sent' | 'staged' | 'failed';
  label: string;
}

/** Whether the remote is serving, and the devices allowed to use it. */
export interface RemoteInfo {
  enabled: boolean;
  devices: RemoteDevice[];
  /** Why it could not start, fit to show. */
  error?: string;
}

/** Whether other computers on the network can reach Vea through this computer's firewall. */
export interface FirewallInfo {
  platform: 'win' | 'mac' | 'other';
  /** open: allowed. blocked: a rule (or the prompt someone closed) stops it. missing: no rule yet. off: no firewall. */
  state: 'open' | 'blocked' | 'missing' | 'off' | 'unknown';
  /** Mac: "Block all incoming connections" is on. */
  blockAll?: boolean;
}

export interface FirewallRepair {
  result: 'done' | 'cancelled' | 'failed' | 'unsupported';
  info: FirewallInfo;
}

/** Whether the OBS overlay page is being served, and where. */
export interface StreamInfo {
  enabled: boolean;
  /** The address to give OBS on this computer; null while off. */
  url: string | null;
  /** Serving to the local network as well. */
  lan: boolean;
  /** Addresses for a streaming computer on the network, likeliest first. */
  lanUrls: string[];
  width: number;
  height: number;
  /** Pages (OBS sources) connected right now. */
  viewers: number;
  /** Why it could not start, fit to show. */
  error?: string;
}

export type ObsStreamState = 'stopped' | 'starting' | 'live' | 'reconnecting' | 'stopping';

/** The connection to OBS on the streaming computer, as the panel shows it. */
export interface ObsStatus {
  /** 'connecting' also covers waiting to try again after OBS went away. */
  state: 'off' | 'connecting' | 'connected' | 'error';
  /** host:port being reached, or null while off. */
  address: string | null;
  /** Scene names, in the order OBS lists them. */
  scenes: string[];
  /** The scene on the stream now. */
  scene: string | null;
  stream: ObsStreamState;
  /** When the stream started (ms since epoch), for the timer. */
  streamStartedAt: number | null;
  /** What went wrong last, as a word the panel turns into a sentence. */
  error: 'address' | 'unreachable' | 'lost' | 'password' | 'version' | 'stream' | null;
  /** obs-websocket version, once known. */
  version: string | null;
  /** Upload rate while streaming, from OBS's byte count; null until two readings exist. */
  bitrateKbps: number | null;
  /** Share of frames OBS dropped on the way out since the stream started, 0 to 1. */
  dropped: number | null;
  /** OBS's own CPU use, 0 to 100, while connected. */
  cpu: number | null;
  /** A video Vea sent to the stream only, while it is on. */
  video: ObsVideo | null;
}

/** A video playing on the stream alone, in OBS's "Vea · Video" scene. */
export interface ObsVideo {
  title: string;
  state: 'loading' | 'playing' | 'paused';
  /** Seconds played and in all, once OBS says. */
  cursor: number | null;
  duration: number | null;
  /** The scene the stream goes back to when the video ends or is taken off. */
  returnTo: string | null;
}

/** Why a video could not go to the stream, as a word the panel turns into a sentence. */
export type ObsVideoError = 'offline' | 'file' | 'serve' | 'failed';

/** OBS on this computer: whether it is installed, and whether it is open. */
export interface ObsLocalInfo {
  installed: boolean;
  running: boolean;
}

/** One OBS source with sound, as the meter shows it. */
export interface ObsAudioInput {
  name: string;
  /** Loudest channel, mapped from −60 dB…0 dB onto 0…1. */
  level: number;
  muted: boolean;
  /**
   * What the source is, from its OBS kind: a microphone or the church mixer
   * ('mic'), this computer's own sound captured back ('loop', which must never
   * play on the monitor or it feeds itself), or anything else, such as videos
   * and music ('media'). Unknown until OBS lists its sources.
   */
  kind?: ObsSoundKind;
  /** Plays on OBS's monitor as well as the stream. */
  monitored?: boolean;
  /** How far automatic volume has moved it, in dB; 0 or unset when untouched. */
  autoDb?: number;
}

export type ObsSoundKind = 'mic' | 'loop' | 'media';

/** How Vea handles the stream's sound in OBS, from the control window's settings. */
export interface ObsSoundPrefs {
  /** Sources going to the stream also play on OBS's monitor. */
  listen: boolean;
  /** Microphones too (only with headphones, or they echo). */
  listenMics: boolean;
  /** Raise or lower a levelled microphone, slowly, toward an even voice. */
  autoVolume: boolean;
  /** The operator's own choice for single sources, over the two above. */
  pick: Record<string, boolean>;
}

/** Where OBS sends its main stream, without the key itself. */
export interface ObsServiceInfo {
  platform: 'youtube' | 'facebook' | 'other' | 'none';
  /** Last four characters of the key, so the operator can tell which one it is. */
  keyTail: string;
}

/** What the streaming computer's setup tool carries. */
export interface ObsSetupOptions {
  port: number;
  password: string;
  youtubeKey: string;
  facebookKey: string;
  /** OBS is on this computer: leave the firewall closed and skip the network steps. */
  local?: boolean;
}

/** A code a new device scans to join. */
export interface RemotePairing {
  scope: RemoteScope;
  /** One address per network this computer is on, likeliest first. Empty when off the network. */
  urls: string[];
  expiresAt: number;
  /** Guest codes: four digits to type at `typed` on a laptop, which cannot scan. */
  pin?: string;
  /** Short addresses (no http://) for the PIN page, one per network. */
  typed?: string[];
}

/** What the phone shows: the words for the screen and what comes next. */
export interface RemoteStatus {
  /** What is on the projector, or '' when nothing is. */
  live: string;
  /** What the slide says (a lyric, a verse), or a word for it (Video, Imagen). */
  text: string;
  /** Where the live slide sits in its cue, when it has more than one. */
  position: { index: number; total: number } | null;
  /** What Next would show, when a deck is running. */
  next: string | null;
  /** The words of the slide Next would show (the staged one first), or null at the end. */
  nextText: string | null;
  nextPosition: { index: number; total: number } | null;
  /** A slide waiting in Preview; the phone's Next sends it. */
  staged: string | null;
  black: boolean;
  /** The running service: its name, its items, and which one is on screen. */
  order: {
    title: string;
    items: { title: string; kind: string; skipped: boolean }[];
    current: number;
  } | null;
  /** The slides of the item on screen, as one line each. */
  slides: { items: string[]; current: number } | null;
  /** When the service started, by Vea's clock, and Vea's clock now, so a device can correct its own. */
  startedAt: number | null;
  /** When the item on screen came up, by Vea's clock: the stage screen's "Esta parte". */
  partStartedAt: number | null;
  now: number;
  /** The file on screen (a picture or a presentation), so a presenter's phone knows it is theirs. */
  source: string | null;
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
  fileRoots(): Promise<{ name: FileRootName; path: string }[]>;
  listDir(dir: string): Promise<{ entries: DirEntry[]; error?: string }>;
  statFile(path: string): Promise<PickedFile | null>;
  /** The disk path of a dropped file. `File.path` was removed in Electron 32. */
  pathForFile(file: File): string;

  // ── Slide decks ───────────────────────────────────────────────────────────
  /** The rendered deck for a .pptx/.pdf, if it exists and is current. */
  slidesLoad(source: string): Promise<SlideDeck | null>;
  /** Render a deck. May hand back a PDF for the caller to rasterise. */
  slidesConvert(source: string): Promise<SlidesConvertResult>;
  /** One rasterised PDF page, as PNG bytes. */
  slidesWritePage(source: string, index: number, png: Uint8Array): Promise<boolean>;
  /** Every page is written: store the manifest and return the deck. */
  slidesCommit(source: string, count: number, width: number, height: number): Promise<SlideDeck | null>;

  /** Output window: report a key pressed while it had focus. */
  sendOutputKey(key: ForwardedKey): void;
  /** Control window: keys the operator pressed while the output window had focus. */
  onOutputKey(cb: (key: ForwardedKey) => void): () => void;

  // ── USB sticks ────────────────────────────────────────────────────────────
  usbDrives(): Promise<UsbDrive[]>;
  /** Pushed when a stick is plugged in or taken out. */
  onUsbDrives(cb: (drives: UsbDrive[]) => void): () => void;
  /** The files on a stick Vea can show, from every folder. */
  usbFiles(root: string): Promise<{ files: UsbFile[]; more: boolean }>;
  /** Copy files off a stick into Vea; where each landed, or null. */
  usbImport(paths: string[]): Promise<(string | null)[]>;
  usbEject(root: string): Promise<{ ok: boolean; message?: string }>;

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
  /** Search YouTube for words. Rejects with a message fit to show. */
  searchDownloads(query: string): Promise<DownloadSearchResult[]>;
  startDownload(request: DownloadRequest): Promise<DownloadJob | null>;
  cancelDownload(id: string): Promise<void>;
  /** Forget finished, failed and canceled downloads. */
  clearDownloads(): Promise<void>;
  listDownloads(): Promise<DownloadJob[]>;
  onDownloads(cb: (jobs: DownloadJob[]) => void): () => void;
  /** Open the downloads folder in the file manager. */
  revealDownloads(): Promise<void>;
  /** Copy the computer's desktop picture into Vea, to use as a background. */
  importWallpaper(): Promise<WallpaperResult>;
  /** Copy one of the bundled template backgrounds into Vea, by its id. */
  installTemplateBackground(id: string): Promise<WallpaperResult>;

  // ── Window frame ──────────────────────────────────────────────────────────
  /** The OS, known before anything async so the title rail lays out once. */
  platform: NodeJS.Platform;
  minimizeWindow(): void;
  toggleMaximizeWindow(): void;
  /** Same as the OS close button: asks first while something is on screen. */
  closeWindow(): void;
  isWindowMaximized(): Promise<boolean>;
  onWindowMaximized(cb: (maximized: boolean) => void): () => void;

  // ── Phone remote ──────────────────────────────────────────────────────────
  remoteInfo(): Promise<RemoteInfo>;
  /** Start or stop serving the phone page. Remembered in settings by the caller. */
  setRemoteEnabled(enabled: boolean): Promise<RemoteInfo>;
  /** A code for a new device; the same one again while it is fresh. */
  remotePair(scope: RemoteScope): Promise<RemotePairing | null>;
  /** A code for a presenter to send files from their phone, today only. */
  remoteShare(canPage: boolean): Promise<RemotePairing | null>;
  /** A presenter's file arrived. */
  onRemoteReceived(cb: (file: RemoteReceived) => void): () => void;

  // ── Files from members, through the server ────────────────────────────────
  inboxInfo(): Promise<InboxInfo>;
  onInboxInfo(cb: (info: InboxInfo) => void): () => void;
  /** Connect with the mailbox's key; `error` says why when it was not taken. */
  inboxConnect(key: string): Promise<InboxInfo>;
  inboxDisconnect(): Promise<InboxInfo>;
  inboxCheck(): Promise<InboxInfo>;
  /** Fetched files the library does not have yet. */
  inboxPending(): Promise<InboxFile[]>;
  onInboxFiles(cb: (files: InboxFile[]) => void): () => void;
  /** These are in the library now. */
  inboxAck(ids: string[]): Promise<void>;
  /** Stop a device (or every device) from controlling Vea. */
  remoteForget(id: string | 'all'): Promise<RemoteInfo>;
  remoteRename(id: string, name: string): Promise<RemoteInfo>;
  /** Buttons pressed on a phone. */
  onRemoteCommand(cb: (command: RemoteCommand) => void): () => void;
  /** Tell the phones what is on screen now. */
  sendRemoteStatus(status: RemoteStatus): void;
  /** Searches and picks from a phone; the handler's answer goes back to it. */
  onRemoteRequest(handler: (request: RemoteRequest) => Promise<unknown>): () => void;

  // ── A presenter's laptop screen ───────────────────────────────────────────
  /** Who is sharing now. */
  screenList(): Promise<ScreenShareInfo[]>;
  /** Someone started or stopped sharing. Control window only. */
  onScreenShares(cb: (shares: ScreenShareInfo[]) => void): () => void;
  screenSignal(message: ScreenSignalOut): void;
  onScreenSignal(cb: (message: ScreenSignalIn) => void): () => void;
  /** The projector window reports how its picture arrives; the control window hears it. */
  sendScreenStats(stats: ScreenStatsReport): void;
  onScreenStats(cb: (stats: ScreenStatsReport) => void): () => void;

  // ── Program sync ──────────────────────────────────────────────────────────
  syncInfo(): Promise<ProgramSyncInfo>;
  /** Ask for the shared folder. Unchanged when the operator cancels. */
  syncChoose(): Promise<ProgramSyncInfo>;
  syncStop(): Promise<ProgramSyncInfo>;
  /** Merge everything this window has with the shared folder. */
  syncRun(snapshot: SyncSnapshot): Promise<ProgramSyncResult>;
  /** Record deletes so the next run carries them to the folder. */
  syncNoteDeleted(deleted: SyncTombstone[]): Promise<void>;
  syncReveal(): Promise<void>;
  // ── Livestream overlay ────────────────────────────────────────────────────
  streamInfo(): Promise<StreamInfo>;
  /** Start or stop serving the OBS page. Remembered in settings by the caller. */
  setStreamEnabled(enabled: boolean, options?: { lan: boolean; key: string }): Promise<StreamInfo>;
  /** What the lower third says now. */
  sendStreamFrame(frame: LowerThirdFrame): void;

  // ── OBS remote control ────────────────────────────────────────────────────
  obsStatus(): Promise<ObsStatus>;
  onObsStatus(cb: (status: ObsStatus) => void): () => void;
  /** Connect, and keep reconnecting until told to stop. */
  obsConnect(target: { host: string; port: number; password: string }): Promise<ObsStatus>;
  obsDisconnect(): Promise<ObsStatus>;
  /** Switch the stream to a scene. False when OBS is not there or has no such scene. */
  obsSetScene(scene: string): Promise<boolean>;
  /** Play a video on the stream only, leaving the projector alone. */
  obsPlayVideo(file: string, title: string): Promise<{ ok: boolean; error?: ObsVideoError }>;
  /** Pause, carry on, or take the stream-only video off and go back to the scene before it. */
  obsVideoAction(action: 'pause' | 'play' | 'stop'): Promise<void>;
  obsSetStreaming(on: boolean): Promise<ObsStatus>;
  /** Sound sources and their levels, about ten times a second while connected. */
  onObsAudio(cb: (inputs: ObsAudioInput[]) => void): () => void;
  obsSetMute(input: string, muted: boolean): Promise<boolean>;
  /** How the stream's sound is handled: monitoring and automatic volume. Applied at once and on every connect. */
  obsSoundPrefs(prefs: ObsSoundPrefs): Promise<void>;
  /** Which sources carry Vea's sound leveling; null when OBS cannot say. */
  obsLeveling(): Promise<string[] | null>;
  /** Add or take away the leveling filters on every source with sound. */
  obsSetLeveling(on: boolean): Promise<{ ok: boolean; sources: string[] }>;
  /** The scene on the stream as a small JPEG data URL, or null. */
  obsScreenshot(): Promise<string | null>;
  /** Computers on this network answering on OBS's WebSocket port. */
  obsFind(port: number): Promise<string[]>;
  obsService(): Promise<ObsServiceInfo | null>;
  /** Point OBS's main stream at YouTube with this key. Refused while live. */
  obsSetYoutubeKey(key: string): Promise<{ ok: boolean; error?: 'live' | 'key' | 'failed'; service?: ObsServiceInfo | null }>;
  /** Scenes that carry Vea's lower thirds, or null when OBS is not connected. */
  obsOverlayScenes(): Promise<string[] | null>;
  /** Put the lower thirds in exactly these scenes. */
  obsSetOverlayScenes(scenes: string[]): Promise<{ ok: boolean; error?: 'serve' | 'failed'; scenes?: string[] | null }>;
  /** Ask for a folder and write the streaming computer's setup tool there. Its path, or null. */
  obsSaveSetupTool(options: ObsSetupOptions): Promise<string | null>;
  /** Run the setup tool on this computer, for OBS installed here. */
  obsRunSetupHere(options: ObsSetupOptions): Promise<'started' | 'unsupported' | 'failed'>;
  obsLocal(): Promise<ObsLocalInfo>;
  /** Whether the firewall lets the network reach Vea. */
  firewallStatus(): Promise<FirewallInfo>;
  /** Allow Vea on the local network again, through the UAC or administrator prompt. */
  firewallRepair(): Promise<FirewallRepair>;
  /** Open OBS on this computer. 'running' when it already was. */
  obsLaunch(): Promise<'opened' | 'running' | 'missing' | 'failed'>;

  // ── Backups ───────────────────────────────────────────────────────────────
  backupInfo(): Promise<BackupInfo>;
  /** Ask where, and save a copy of everything there. */
  backupSave(): Promise<BackupResult>;
  /** Pick a copy, confirm, restore it and restart Vea. */
  backupRestore(): Promise<BackupResult>;
  backupReveal(): Promise<void>;
  /** Ask where, and save a program laid out as HTML as a PDF, then open it. */
  programPdf(html: string, name: string): Promise<BackupResult>;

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
