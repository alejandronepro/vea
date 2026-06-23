import { contextBridge, ipcRenderer } from 'electron';

/**
 * Expose a safe API surface to the renderer processes.
 * This is the only bridge between Node and the browser context.
 */
contextBridge.exposeInMainWorld('veaAPI', {
  // ── Presentation routing ──────────────────
  /** Send a state update to the Presentation window */
  sendToPresentation: (payload: unknown) => {
    ipcRenderer.send('presentation:update', payload);
  },

  /** Listen for presentation updates (used by the Presentation window) */
  onPresentationUpdate: (callback: (payload: unknown) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on('presentation:update', handler);
    // Return cleanup function
    return () => ipcRenderer.removeListener('presentation:update', handler);
  },

  // ── Display info ──────────────────────────
  /** Get list of connected displays */
  getDisplays: () => ipcRenderer.invoke('displays:list'),

  /** Listen for display changes (added/removed/metrics) */
  onDisplaysChanged: (callback: (displays: unknown[]) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, displays: unknown[]) => callback(displays);
    ipcRenderer.on('displays:changed', handler);
    return () => ipcRenderer.removeListener('displays:changed', handler);
  },

  /** Set preferred presentation display and apply immediately */
  setPresentationDisplay: (displayId: number | 'auto') =>
    ipcRenderer.invoke('presentation:setDisplay', displayId),

  // ── Persistent data store ─────────────────
  /** Load data by key from the JSON store */
  dbLoad: (key: string) => ipcRenderer.invoke('db:load', key),

  /** Save data by key to the JSON store */
  dbSave: (key: string, data: unknown) => ipcRenderer.invoke('db:save', key, data),

  // ── Preview capture ────────────────────────
  /** Render a payload in an offscreen window and return a data-URL screenshot */
  renderPreview: (payload: unknown) => ipcRenderer.invoke('preview:capture', payload),

  // ── File dialog ───────────────────────────
  /** Open a file picker dialog for importing media files */
  openFileDialog: (type: 'image' | 'video-loop' | 'media') =>
    ipcRenderer.invoke('dialog:openFile', { type }),

  // ── Hymnal audio ──────────────────────────
  /** Get the file path for a hymnal audio file */
  getHymnAudioPath: (hymnNumber: number, mode: 'cantado' | 'instrumental') =>
    ipcRenderer.invoke('hymnal:audioPath', hymnNumber, mode),

  // ── Local file browser ────────────────────
  getStandardDirs: (): Promise<{ name: string; path: string }[]> =>
    ipcRenderer.invoke('fs:standardDirs'),

  readDir: (dirPath: string): Promise<{ name: string; path: string; isDir: boolean }[]> =>
    ipcRenderer.invoke('fs:readDir', dirPath),
});
