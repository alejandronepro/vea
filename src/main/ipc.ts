/**
 * IPC handlers. Every handler treats its arguments as untrusted input.
 */

import { app, dialog, ipcMain, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { CH, type AppInfo, type FileRootName, type FilePickKind } from '../shared/ipc';
import type { DirEntry, OutputState, PickedFile } from '../shared/types';
import { BROWSEABLE, dataDir, ensureDir, hymnAudioDir, isAllowedPath } from './paths';
import { usbDrives, usbEject, usbFiles, usbImport } from './drives';
import { appendErrorLog, didMigrateFromLegacy, load, save } from './store';
import { checkForUpdates, getUpdateStatus, installNow } from './updater';
import { getHymnSyncStatus, syncHymns } from './hymnSync';
import {
  obsConnect,
  obsDisconnect,
  obsFind,
  obsOverlayScenes,
  obsScreenshot,
  obsService,
  obsSetMute,
  obsLeveling,
  obsSoundPrefs,
  obsSetLeveling,
  obsSetOverlayScenes,
  obsSetScene,
  obsPlayVideo,
  obsVideoAction,
  obsSetStreaming,
  obsSetYoutubeKey,
  obsStatus,
} from './obs';
import { obsLaunch, obsLocal, runObsSetupHere, saveObsSetupTool } from './obsSetup';
import { firewallStatus, repairFirewall } from './firewall';
import { setStreamFrame, startStream, stopStream, streamInfo, type StreamOptions } from './stream';
import {
  forgetDevice,
  pairDevice,
  pairGuest,
  remoteInfo,
  remoteReply,
  renameDevice,
  setRemoteStatus,
  startRemote,
  stopRemote,
} from './remote';
import { importWallpaper } from './wallpaper';
import { backupInfo, restoreBackup, revealBackups, saveBackupAs } from './backup';
import { saveProgramPdf } from './programPdf';
import { listShares, viewerSignal } from './screenShare';
import { installTemplateBackground } from './backgrounds';
import { ackInbox, checkInbox, connectInbox, disconnectInbox, inboxInfo, inboxPending } from './inbox';
import { chooseSyncFolder, noteDeleted, revealSyncFolder, runSync, stopSync, syncInfo } from './programSync';
import { commitDeck, convertDeck, openRenderedDeck, writeDeckPage } from './slides';
import {
  cancelDownload,
  clearFinished,
  downloaderInfo,
  searchVideos,
  listJobs,
  probe,
  revealDownloads,
  startDownload,
  updateDownloader,
} from './downloader';
import {
  closeOutputWindow,
  describeDisplays,
  forwardOutputKey,
  getControlWindow,
  openOutputWindow,
  outputWindowState,
  pushOutput,
  replayOutput,
  setOutputDisplay,
} from './windows';

const PICK_FILTERS: Record<FilePickKind, Electron.FileFilter[]> = {
  image: [{ name: 'Imágenes', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'] }],
  video: [{ name: 'Video', extensions: ['mp4', 'webm', 'mov', 'm4v', 'mkv', 'avi'] }],
  audio: [{ name: 'Audio', extensions: ['mp3', 'm4a', 'wav', 'ogg', 'aac', 'flac'] }],
  document: [{ name: 'Presentaciones', extensions: ['pptx', 'ppt', 'pptm', 'ppsx', 'pps', 'odp', 'pdf'] }],
  media: [
    {
      name: 'Multimedia',
      extensions: [
        'jpg','jpeg','png','webp','gif','bmp','avif',
        'mp4','webm','mov','m4v','mkv','avi',
        'mp3','m4a','wav','ogg','aac','flac',
        'pdf','pptx','ppt','pptm','ppsx','pps','odp',
      ],
    },
  ],
};

/** Extensions the in-app file browser will list. */

function describeFile(file: string): PickedFile | null {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile()) return null;
    return {
      name: path.basename(file),
      path: file,
      ext: path.extname(file).slice(1).toLowerCase(),
      sizeBytes: stat.size,
    };
  } catch {
    return null;
  }
}

export function registerIpc(): void {
  // ── Output ────────────────────────────────────────────────────────────────
  ipcMain.on(CH.outputPush, (_e, state: OutputState) => {
    if (!state || typeof state !== 'object') return;
    pushOutput(state);
  });

  ipcMain.on(CH.outputSubscribe, () => replayOutput());

  // ── Phone remote ──────────────────────────────────────────────────────────
  ipcMain.handle(CH.remoteInfo, () => remoteInfo());
  ipcMain.handle(CH.remoteSetEnabled, (_e, enabled: unknown) =>
    enabled === true ? startRemote() : stopRemote(),
  );
  ipcMain.handle(CH.remotePair, (_e, scope: unknown) => pairDevice(scope));
  ipcMain.handle(CH.remoteShare, (_e, canPage: unknown) => pairGuest(canPage));
  ipcMain.handle(CH.remoteForget, (_e, id: unknown) => forgetDevice(id));
  ipcMain.handle(CH.remoteRename, (_e, id: unknown, name: unknown) => renameDevice(id, name));
  ipcMain.on(CH.remoteStatus, (_e, status: unknown) => setRemoteStatus(status));
  ipcMain.on(CH.remoteReply, (e, id: unknown, reply: unknown) => {
    if (e.sender === getControlWindow()?.webContents) remoteReply(id, reply);
  });
  ipcMain.handle(CH.screenList, () => listShares());
  ipcMain.on(CH.screenSignal, (e, message: unknown) => viewerSignal(e.sender, message));
  // The projector's own numbers, for the operator's tile. Only numbers pass.
  ipcMain.on(CH.screenStats, (e, value: unknown) => {
    const control = getControlWindow()?.webContents;
    if (!control || e.sender === control || !value || typeof value !== 'object') return;
    const v = value as Record<string, unknown>;
    const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(100_000, Math.round(x))) : 0);
    if (typeof v.shareId !== 'string' || v.shareId.length > 40) return;
    control.send(CH.screenStats, { shareId: v.shareId, delayMs: n(v.delayMs), fps: n(v.fps), width: n(v.width), height: n(v.height) });
  });

  // ── Livestream overlay ────────────────────────────────────────────────────
  ipcMain.handle(CH.streamInfo, () => streamInfo());
  ipcMain.handle(CH.streamSetEnabled, (_e, enabled: unknown, options: unknown) =>
    enabled === true ? startStream((options ?? {}) as StreamOptions) : stopStream(),
  );
  ipcMain.on(CH.streamFrame, (_e, frame: unknown) => setStreamFrame(frame));

  // ── OBS remote control ────────────────────────────────────────────────────
  ipcMain.handle(CH.obsGetStatus, () => obsStatus());
  ipcMain.handle(CH.obsConnect, (_e, target: unknown) => obsConnect(target));
  ipcMain.handle(CH.obsDisconnect, () => obsDisconnect());
  ipcMain.handle(CH.obsSetScene, (_e, scene: unknown) => obsSetScene(scene));
  ipcMain.handle(CH.obsPlayVideo, (_e, file: unknown, title: unknown) => obsPlayVideo(file, title));
  ipcMain.handle(CH.obsVideoAction, (_e, action: unknown) => obsVideoAction(action));
  ipcMain.handle(CH.obsSetStreaming, (_e, on: unknown) => obsSetStreaming(on));
  ipcMain.handle(CH.obsSetMute, (_e, input: unknown, muted: unknown) => obsSetMute(input, muted));
  ipcMain.handle(CH.obsSoundPrefs, (_e, prefs: unknown) => obsSoundPrefs(prefs));
  ipcMain.handle(CH.obsLeveling, () => obsLeveling());
  ipcMain.handle(CH.obsSetLeveling, (_e, on: unknown) => obsSetLeveling(on));
  ipcMain.handle(CH.obsScreenshot, () => obsScreenshot());
  ipcMain.handle(CH.obsFind, (_e, port: unknown) => obsFind(port));
  ipcMain.handle(CH.obsService, () => obsService());
  ipcMain.handle(CH.obsSetYoutubeKey, (_e, key: unknown) => obsSetYoutubeKey(key));
  ipcMain.handle(CH.obsOverlayScenes, () => obsOverlayScenes());
  ipcMain.handle(CH.obsSetOverlayScenes, (_e, scenes: unknown) => obsSetOverlayScenes(scenes));
  ipcMain.handle(CH.obsSaveSetupTool, (_e, options: unknown) => saveObsSetupTool(options));
  ipcMain.handle(CH.obsRunSetupHere, (_e, options: unknown) => runObsSetupHere(options));
  ipcMain.handle(CH.obsLocal, () => obsLocal());
  ipcMain.handle(CH.firewallStatus, () => firewallStatus(process.execPath));
  ipcMain.handle(CH.firewallRepair, () => repairFirewall(process.execPath));
  ipcMain.handle(CH.obsLaunch, () => obsLaunch());
  ipcMain.on(CH.outputKey, (_e, key: unknown) => forwardOutputKey(key));

  // ── USB sticks ────────────────────────────────────────────────────────────
  ipcMain.handle(CH.usbList, () => usbDrives());
  ipcMain.handle(CH.usbFiles, (_e, root: unknown) => usbFiles(root));
  ipcMain.handle(CH.usbImport, (_e, paths: unknown) => usbImport(paths));
  ipcMain.handle(CH.usbEject, (_e, root: unknown) => usbEject(root));

  ipcMain.handle(CH.outputOpen, () => openOutputWindow());
  ipcMain.handle(CH.outputClose, () => closeOutputWindow());
  ipcMain.handle(CH.outputSetDisplay, (_e, displayId: number | 'auto') => {
    const valid = displayId === 'auto' || Number.isInteger(displayId);
    return valid ? setOutputDisplay(displayId) : outputWindowState();
  });

  // ── Displays ──────────────────────────────────────────────────────────────
  ipcMain.handle(CH.displaysList, () => describeDisplays());

  // ── Store ─────────────────────────────────────────────────────────────────
  ipcMain.handle(CH.storeLoad, (_e, key: string) => {
    try {
      return load(key);
    } catch (err) {
      appendErrorLog(`store.load(${key}) failed`, String(err));
      throw err;
    }
  });

  ipcMain.handle(CH.storeSave, (_e, key: string, data: unknown) => {
    try {
      save(key, data);
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      appendErrorLog(`store.save(${key}) failed: ${message}`);
      return { ok: false, error: message };
    }
  });

  ipcMain.handle(CH.storeReveal, async () => {
    ensureDir(dataDir());
    await shell.openPath(dataDir());
  });

  // ── Files ─────────────────────────────────────────────────────────────────
  ipcMain.handle(CH.filePick, async (_e, kind: FilePickKind): Promise<PickedFile[]> => {
    const filters = PICK_FILTERS[kind] ?? PICK_FILTERS.media;
    const parent = getControlWindow();
    const options: Electron.OpenDialogOptions = {
      properties: ['openFile', 'multiSelections'],
      filters,
    };
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled) return [];
    return result.filePaths.map(describeFile).filter((f): f is PickedFile => f !== null);
  });

  ipcMain.handle(CH.fileRoots, () => {
    // Named by key; the control window shows them in its language.
    const roots: { name: FileRootName; path: string }[] = (
      ['home', 'desktop', 'documents', 'downloads', 'pictures', 'videos', 'music'] as const
    ).map((name) => ({ name, path: app.getPath(name) }));
    return roots.filter((r) => {
      try {
        return fs.statSync(r.path).isDirectory();
      } catch {
        return false;
      }
    });
  });

  ipcMain.handle(CH.fileList, (_e, dir: string): { entries: DirEntry[]; error?: string } => {
    if (typeof dir !== 'string' || !dir) return { entries: [], error: 'Ruta vacía' };
    const resolved = path.resolve(dir);
    if (!isAllowedPath(resolved)) return { entries: [], error: 'Carpeta fuera de las rutas permitidas' };

    let raw: fs.Dirent[];
    try {
      raw = fs.readdirSync(resolved, { withFileTypes: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo leer la carpeta';
      return { entries: [], error: message };
    }

    const entries: DirEntry[] = [];
    for (const item of raw) {
      if (item.name.startsWith('.')) continue;
      const isDir = item.isDirectory();
      if (!isDir && !BROWSEABLE.has(path.extname(item.name).slice(1).toLowerCase())) continue;

      const full = path.join(resolved, item.name);
      let sizeBytes = 0;
      let modifiedAt = 0;
      try {
        const stat = fs.statSync(full);
        sizeBytes = stat.size;
        modifiedAt = stat.mtimeMs;
      } catch {
        continue; // a broken symlink or a file we cannot stat is not listable
      }
      entries.push({ name: item.name, path: full, isDir, sizeBytes, modifiedAt });
    }

    entries.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' });
    });
    return { entries };
  });

  ipcMain.handle(CH.fileStat, (_e, file: string) => {
    if (typeof file !== 'string' || !isAllowedPath(file)) return null;
    return describeFile(path.resolve(file));
  });

  // ── Slide decks ───────────────────────────────────────────────────────────
  ipcMain.handle(CH.slidesLoad, (_e, source: string) => openRenderedDeck(source));
  ipcMain.handle(CH.slidesConvert, (_e, source: string) => convertDeck(source));
  ipcMain.handle(CH.slidesWritePage, (_e, source: string, index: number, png: Uint8Array) => {
    try {
      return writeDeckPage(source, index, png);
    } catch (err) {
      appendErrorLog(`slides: writing page ${index} of ${source} failed`, String(err));
      return false;
    }
  });
  ipcMain.handle(CH.slidesCommit, (_e, source: string, count: number, width: number, height: number) => {
    try {
      return commitDeck(source, count, width, height);
    } catch (err) {
      appendErrorLog(`slides: committing ${source} failed`, String(err));
      return null;
    }
  });

  // ── Hymnal ────────────────────────────────────────────────────────────────
  ipcMain.handle(CH.hymnAudioAvailable, (_e, track: 'instrumental' | 'sung'): number[] => {
    const dir = hymnAudioDir(track === 'sung' ? 'sung' : 'instrumental');
    try {
      return fs
        .readdirSync(dir)
        .filter((f) => f.toLowerCase().endsWith('.mp3'))
        .map((f) => parseInt(f, 10))
        .filter((n) => Number.isInteger(n) && n > 0)
        .sort((a, b) => a - b);
    } catch {
      return [];
    }
  });

  // ── Updates ───────────────────────────────────────────────────────────────
  ipcMain.handle(CH.updateGetStatus, () => getUpdateStatus());
  ipcMain.handle(CH.updateCheck, () => checkForUpdates());
  ipcMain.handle(CH.updateInstall, () => installNow());
  ipcMain.handle(CH.hymnSyncGetStatus, () => getHymnSyncStatus());
  ipcMain.handle(CH.hymnSyncStart, () => syncHymns());

  // ── Downloads from the web ────────────────────────────────────────────────
  ipcMain.handle(CH.downloadInfo, () => downloaderInfo());
  ipcMain.handle(CH.downloadUpdateTool, () => updateDownloader());
  ipcMain.handle(CH.downloadProbe, (_e, url: unknown) => probe(url));
  ipcMain.handle(CH.downloadSearch, (_e, query: unknown) => searchVideos(query));
  ipcMain.handle(CH.downloadStart, (_e, request: unknown) => startDownload(request));
  ipcMain.handle(CH.downloadCancel, (_e, id: unknown) => cancelDownload(id));
  ipcMain.handle(CH.downloadClear, () => clearFinished());
  ipcMain.handle(CH.downloadList, () => listJobs());
  ipcMain.handle(CH.downloadReveal, () => revealDownloads());
  ipcMain.handle(CH.wallpaperImport, () => importWallpaper());
  ipcMain.handle(CH.templateBackground, (_e, id: unknown) => installTemplateBackground(id));

  // ── Window frame ──────────────────────────────────────────────────────────
  ipcMain.on(CH.windowMinimize, () => getControlWindow()?.minimize());
  ipcMain.on(CH.windowToggleMaximize, () => {
    const win = getControlWindow();
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  // close(), not destroy(): the "¿Cerrar Vea?" guard still runs.
  ipcMain.on(CH.windowClose, () => getControlWindow()?.close());
  ipcMain.handle(CH.windowIsMaximized, () => getControlWindow()?.isMaximized() ?? false);

  // ── Program sync ──────────────────────────────────────────────────────────
  // The folder only ever comes from main's own dialog; the snapshot and the
  // tombstones are validated in programSync.ts.
  ipcMain.handle(CH.syncInfo, () => syncInfo());
  ipcMain.handle(CH.syncChoose, () => chooseSyncFolder());
  ipcMain.handle(CH.syncStop, () => stopSync());
  ipcMain.handle(CH.syncRun, (_e, snapshot: unknown) => runSync(snapshot));
  ipcMain.handle(CH.syncNoteDeleted, (_e, deleted: unknown) => noteDeleted(deleted));
  ipcMain.handle(CH.syncReveal, () => revealSyncFolder());

  // ── Files from members ────────────────────────────────────────────────────
  ipcMain.handle(CH.inboxInfo, () => inboxInfo());
  ipcMain.handle(CH.inboxConnect, (_e, key: unknown) => connectInbox(key));
  ipcMain.handle(CH.inboxDisconnect, () => disconnectInbox());
  ipcMain.handle(CH.inboxCheck, () => checkInbox());
  ipcMain.handle(CH.inboxPending, () => inboxPending());
  ipcMain.handle(CH.inboxAck, (_e, ids: unknown) => ackInbox(ids));

  // ── Backups ───────────────────────────────────────────────────────────────
  ipcMain.handle(CH.backupInfo, () => backupInfo());
  ipcMain.handle(CH.backupSave, () => saveBackupAs());
  ipcMain.handle(CH.backupRestore, () => restoreBackup());
  ipcMain.handle(CH.backupReveal, () => revealBackups());
  ipcMain.handle(CH.programPdf, (_event, html: unknown, name: unknown) => saveProgramPdf(html, name));

  // ── App ───────────────────────────────────────────────────────────────────
  ipcMain.handle(CH.appInfo, (): AppInfo => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    platform: process.platform,
    isDev: !app.isPackaged,
    dataDir: dataDir(),
    migratedFromLegacy: didMigrateFromLegacy(),
  }));

  ipcMain.on(CH.appError, (_e, message: string, stack?: string) => {
    console.error('[vea:renderer]', message, stack ?? '');
    appendErrorLog(`renderer: ${message}`, stack);
  });
}
