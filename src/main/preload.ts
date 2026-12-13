/**
 * The only bridge between Node and the renderer.
 *
 * Every function here is a thin, typed wrapper over one IPC channel. Listener
 * registrations return an unsubscribe function so React effects can clean up
 * without leaking handlers across hot reloads.
 */

import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import {
  CH,
  type DownloadJob,
  type FilePickKind,
  type ForwardedKey,
  type UsbDrive,
  type HymnSyncStatus,
  type InboxFile,
  type InboxInfo,
  type ObsAudioInput,
  type ObsStatus,
  type RemoteCommand,
  type RemoteReceived,
  type RemoteRequest,
  type ScreenShareInfo,
  type ScreenSignalIn,
  type ScreenStatsReport,
  type UpdateStatus,
  type VeaAPI,
} from '../shared/ipc';
import type { DisplayInfo, OutputState, OutputWindowState } from '../shared/types';
import type { StoreKey } from '../shared/schema';

function subscribe<T>(channel: string, cb: (value: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, value: T) => cb(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: VeaAPI = {
  // Output
  pushOutput: (state: OutputState) => ipcRenderer.send(CH.outputPush, state),
  onOutputState: (cb) => subscribe<OutputState>(CH.outputState, cb),
  requestOutputState: () => ipcRenderer.send(CH.outputSubscribe),

  openOutput: () => ipcRenderer.invoke(CH.outputOpen),
  closeOutput: () => ipcRenderer.invoke(CH.outputClose),
  setOutputDisplay: (displayId) => ipcRenderer.invoke(CH.outputSetDisplay, displayId),
  onOutputWindowState: (cb) => subscribe<OutputWindowState>(CH.outputWindowState, cb),

  // Displays
  listDisplays: () => ipcRenderer.invoke(CH.displaysList),
  onDisplaysChanged: (cb) => subscribe<DisplayInfo[]>(CH.displaysChanged, cb),

  // Store
  load: <T,>(key: StoreKey) => ipcRenderer.invoke(CH.storeLoad, key) as Promise<T>,
  save: (key: StoreKey, data: unknown) => ipcRenderer.invoke(CH.storeSave, key, data),
  revealDataDir: () => ipcRenderer.invoke(CH.storeReveal),

  // Files
  pickFiles: (kind: FilePickKind) => ipcRenderer.invoke(CH.filePick, kind),
  fileRoots: () => ipcRenderer.invoke(CH.fileRoots),
  listDir: (dir: string) => ipcRenderer.invoke(CH.fileList, dir),
  statFile: (file: string) => ipcRenderer.invoke(CH.fileStat, file),
  pathForFile: (file: File) => webUtils.getPathForFile(file),

  // Slide decks
  slidesLoad: (source) => ipcRenderer.invoke(CH.slidesLoad, source),
  slidesConvert: (source) => ipcRenderer.invoke(CH.slidesConvert, source),
  slidesWritePage: (source, index, png) => ipcRenderer.invoke(CH.slidesWritePage, source, index, png),
  slidesCommit: (source, count, width, height) => ipcRenderer.invoke(CH.slidesCommit, source, count, width, height),
  sendOutputKey: (key) => ipcRenderer.send(CH.outputKey, key),
  onOutputKey: (cb) => subscribe<ForwardedKey>(CH.outputKey, cb),

  usbDrives: () => ipcRenderer.invoke(CH.usbList),
  onUsbDrives: (cb) => subscribe<UsbDrive[]>(CH.usbDrives, cb),
  usbFiles: (root) => ipcRenderer.invoke(CH.usbFiles, root),
  usbImport: (paths) => ipcRenderer.invoke(CH.usbImport, paths),
  usbEject: (root) => ipcRenderer.invoke(CH.usbEject, root),

  // Hymnal
  hymnAudioAvailable: (track) => ipcRenderer.invoke(CH.hymnAudioAvailable, track),

  // Updates
  updateStatus: () => ipcRenderer.invoke(CH.updateGetStatus),
  onUpdateStatus: (cb) => subscribe<UpdateStatus>(CH.updateStatus, cb),
  checkForUpdates: () => ipcRenderer.invoke(CH.updateCheck),
  installUpdate: () => ipcRenderer.invoke(CH.updateInstall),
  hymnSyncStatus: () => ipcRenderer.invoke(CH.hymnSyncGetStatus),
  onHymnSyncStatus: (cb) => subscribe<HymnSyncStatus>(CH.hymnSyncStatus, cb),
  syncHymns: () => ipcRenderer.invoke(CH.hymnSyncStart),

  // Downloads from the web
  downloaderInfo: () => ipcRenderer.invoke(CH.downloadInfo),
  updateDownloader: () => ipcRenderer.invoke(CH.downloadUpdateTool),
  probeDownload: (url) => ipcRenderer.invoke(CH.downloadProbe, url),
  searchDownloads: (query) => ipcRenderer.invoke(CH.downloadSearch, query),
  startDownload: (request) => ipcRenderer.invoke(CH.downloadStart, request),
  cancelDownload: (id) => ipcRenderer.invoke(CH.downloadCancel, id),
  clearDownloads: () => ipcRenderer.invoke(CH.downloadClear),
  listDownloads: () => ipcRenderer.invoke(CH.downloadList),
  onDownloads: (cb) => subscribe<DownloadJob[]>(CH.downloadJobs, cb),
  revealDownloads: () => ipcRenderer.invoke(CH.downloadReveal),
  importWallpaper: () => ipcRenderer.invoke(CH.wallpaperImport),
  installTemplateBackground: (id) => ipcRenderer.invoke(CH.templateBackground, id),

  // Window frame
  platform: process.platform,
  minimizeWindow: () => ipcRenderer.send(CH.windowMinimize),
  toggleMaximizeWindow: () => ipcRenderer.send(CH.windowToggleMaximize),
  closeWindow: () => ipcRenderer.send(CH.windowClose),
  isWindowMaximized: () => ipcRenderer.invoke(CH.windowIsMaximized),
  onWindowMaximized: (cb) => subscribe<boolean>(CH.windowMaximized, cb),

  // Phone remote
  remoteInfo: () => ipcRenderer.invoke(CH.remoteInfo),
  setRemoteEnabled: (enabled) => ipcRenderer.invoke(CH.remoteSetEnabled, enabled),
  remotePair: (scope) => ipcRenderer.invoke(CH.remotePair, scope),
  remoteShare: (canPage) => ipcRenderer.invoke(CH.remoteShare, canPage),
  onRemoteReceived: (cb) => subscribe<RemoteReceived>(CH.remoteReceived, cb),
  inboxInfo: () => ipcRenderer.invoke(CH.inboxInfo),
  onInboxInfo: (cb) => subscribe<InboxInfo>(CH.inboxInfo, cb),
  inboxConnect: (key) => ipcRenderer.invoke(CH.inboxConnect, key),
  inboxDisconnect: () => ipcRenderer.invoke(CH.inboxDisconnect),
  inboxCheck: () => ipcRenderer.invoke(CH.inboxCheck),
  inboxPending: () => ipcRenderer.invoke(CH.inboxPending),
  onInboxFiles: (cb) => subscribe<InboxFile[]>(CH.inboxFiles, cb),
  inboxAck: (ids) => ipcRenderer.invoke(CH.inboxAck, ids),
  remoteForget: (id) => ipcRenderer.invoke(CH.remoteForget, id),
  remoteRename: (id, name) => ipcRenderer.invoke(CH.remoteRename, id, name),
  onRemoteCommand: (cb) => subscribe<RemoteCommand>(CH.remoteCommand, cb),
  sendRemoteStatus: (status) => ipcRenderer.send(CH.remoteStatus, status),
  onRemoteRequest: (handler) => {
    const listener = (_event: IpcRendererEvent, id: number, request: RemoteRequest) => {
      handler(request).then(
        (reply) => ipcRenderer.send(CH.remoteReply, id, reply),
        () => ipcRenderer.send(CH.remoteReply, id, null),
      );
    };
    ipcRenderer.on(CH.remoteRequest, listener);
    return () => ipcRenderer.removeListener(CH.remoteRequest, listener);
  },

  // A presenter's laptop screen
  screenList: () => ipcRenderer.invoke(CH.screenList),
  onScreenShares: (cb) => subscribe<ScreenShareInfo[]>(CH.screenShares, cb),
  screenSignal: (message) => ipcRenderer.send(CH.screenSignal, message),
  onScreenSignal: (cb) => subscribe<ScreenSignalIn>(CH.screenSignalIn, cb),
  sendScreenStats: (stats) => ipcRenderer.send(CH.screenStats, stats),
  onScreenStats: (cb) => subscribe<ScreenStatsReport>(CH.screenStats, cb),

  // Program sync
  syncInfo: () => ipcRenderer.invoke(CH.syncInfo),
  syncChoose: () => ipcRenderer.invoke(CH.syncChoose),
  syncStop: () => ipcRenderer.invoke(CH.syncStop),
  syncRun: (snapshot) => ipcRenderer.invoke(CH.syncRun, snapshot),
  syncNoteDeleted: (deleted) => ipcRenderer.invoke(CH.syncNoteDeleted, deleted),
  syncReveal: () => ipcRenderer.invoke(CH.syncReveal),
  // Livestream overlay
  streamInfo: () => ipcRenderer.invoke(CH.streamInfo),
  setStreamEnabled: (enabled, options) => ipcRenderer.invoke(CH.streamSetEnabled, enabled, options),
  sendStreamFrame: (frame) => ipcRenderer.send(CH.streamFrame, frame),

  // OBS remote control
  obsStatus: () => ipcRenderer.invoke(CH.obsGetStatus),
  onObsStatus: (cb) => subscribe<ObsStatus>(CH.obsStatus, cb),
  obsConnect: (target) => ipcRenderer.invoke(CH.obsConnect, target),
  obsDisconnect: () => ipcRenderer.invoke(CH.obsDisconnect),
  obsSetScene: (scene) => ipcRenderer.invoke(CH.obsSetScene, scene),
  obsPlayVideo: (file, title) => ipcRenderer.invoke(CH.obsPlayVideo, file, title),
  obsVideoAction: (action) => ipcRenderer.invoke(CH.obsVideoAction, action),
  obsSetStreaming: (on) => ipcRenderer.invoke(CH.obsSetStreaming, on),
  onObsAudio: (cb) => subscribe<ObsAudioInput[]>(CH.obsAudio, cb),
  obsSetMute: (input, muted) => ipcRenderer.invoke(CH.obsSetMute, input, muted),
  obsSoundPrefs: (prefs) => ipcRenderer.invoke(CH.obsSoundPrefs, prefs),
  obsLeveling: () => ipcRenderer.invoke(CH.obsLeveling),
  obsSetLeveling: (on) => ipcRenderer.invoke(CH.obsSetLeveling, on),
  obsScreenshot: () => ipcRenderer.invoke(CH.obsScreenshot),
  obsFind: (port) => ipcRenderer.invoke(CH.obsFind, port),
  obsService: () => ipcRenderer.invoke(CH.obsService),
  obsSetYoutubeKey: (key) => ipcRenderer.invoke(CH.obsSetYoutubeKey, key),
  obsOverlayScenes: () => ipcRenderer.invoke(CH.obsOverlayScenes),
  obsSetOverlayScenes: (scenes) => ipcRenderer.invoke(CH.obsSetOverlayScenes, scenes),
  obsSaveSetupTool: (options) => ipcRenderer.invoke(CH.obsSaveSetupTool, options),
  obsRunSetupHere: (options) => ipcRenderer.invoke(CH.obsRunSetupHere, options),
  firewallStatus: () => ipcRenderer.invoke(CH.firewallStatus),
  firewallRepair: () => ipcRenderer.invoke(CH.firewallRepair),
  obsLocal: () => ipcRenderer.invoke(CH.obsLocal),
  obsLaunch: () => ipcRenderer.invoke(CH.obsLaunch),

  // Backups
  backupInfo: () => ipcRenderer.invoke(CH.backupInfo),
  backupSave: () => ipcRenderer.invoke(CH.backupSave),
  backupRestore: () => ipcRenderer.invoke(CH.backupRestore),
  backupReveal: () => ipcRenderer.invoke(CH.backupReveal),
  programPdf: (html: string, name: string) => ipcRenderer.invoke(CH.programPdf, html, name),

  // App
  appInfo: () => ipcRenderer.invoke(CH.appInfo),
  reportError: (message: string, stack?: string) => ipcRenderer.send(CH.appError, message, stack),
};

contextBridge.exposeInMainWorld('vea', api);
