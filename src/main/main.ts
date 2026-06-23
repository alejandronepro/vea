import { app, BrowserWindow, screen, ipcMain, dialog, protocol, net } from 'electron';
import path from 'path';
import fs from 'fs';

// ── Window references ──────────────────────────────────────────────
let controlWindow: BrowserWindow | null = null;
let presentationWindow: BrowserWindow | null = null;
let previewWindow: BrowserWindow | null = null;
let selectedPresentationDisplay: number | 'auto' = 'auto';

const isDev = !app.isPackaged;

// Register custom protocol scheme as privileged (must be before app.whenReady)
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'hymnal-audio',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true },
  },
  {
    scheme: 'hymnal-letra',
    privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: true },
  },
  {
    // Serves arbitrary local files (imported assets) by absolute path.
    scheme: 'vea-asset',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true },
  },
]);

const ASSET_MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  bmp: 'image/bmp', svg: 'image/svg+xml',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', avi: 'video/x-msvideo', mkv: 'video/x-matroska',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg',
  pdf: 'application/pdf',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppt: 'application/vnd.ms-powerpoint',
};

// ── Helpers ────────────────────────────────────────────────────────
function getRendererURL(route: string): string {
  if (isDev) {
    return `http://localhost:5173/#${route}`;
  }
  return `file://${path.join(__dirname, '..', 'renderer', 'index.html')}#${route}`;
}

// ── Control Panel Window (Primary Display) ─────────────────────────
function createControlWindow(): void {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { x, y, width, height } = primaryDisplay.workArea;

  controlWindow = new BrowserWindow({
    x,
    y,
    width: Math.min(width, 1440),
    height: Math.min(height, 900),
    title: 'Vea — Control Panel',
    backgroundColor: '#0f0f14',
    // Blend the OS title bar into the app: fully hidden bar (avoids the hiddenInset hairline),
    // with the traffic lights positioned into the nav-rail top. Drag region is in App.tsx.
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 18, y: 18 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  controlWindow.loadURL(getRendererURL('/'));

  if (isDev) {
    controlWindow.webContents.openDevTools({ mode: 'detach' });
  }

  controlWindow.on('closed', () => {
    controlWindow = null;
    // Close presentation + preview windows when control window is closed
    if (presentationWindow && !presentationWindow.isDestroyed()) {
      presentationWindow.close();
    }
    if (previewWindow && !previewWindow.isDestroyed()) {
      previewWindow.close();
    }
  });
}

// ── Presentation Output Window (External Display) ──────────────────
function createPresentationWindow(): void {
  const displays = screen.getAllDisplays();
  const primaryDisplay = screen.getPrimaryDisplay();

  const configured = selectedPresentationDisplay === 'auto'
    ? null
    : displays.find((d) => d.id === selectedPresentationDisplay) || null;

  // Pick selected display, else first non-primary, else floating on primary
  const externalDisplay = configured || displays.find((d) => d.id !== primaryDisplay.id);

  let bounds: { x: number; y: number; width: number; height: number };

  if (externalDisplay) {
    bounds = externalDisplay.bounds;
  } else {
    // No external display — open a 16:9 floating window at ~60% of screen width
    const { width, height } = primaryDisplay.workArea;
    const floatW = Math.round(Math.min(width * 0.6, height * 0.8 * (16 / 9)));
    const floatH = Math.round(floatW * 9 / 16);
    bounds = {
      x: Math.round((width - floatW) / 2),
      y: Math.round((height - floatH) / 2),
      width: floatW,
      height: floatH,
    };
  }

  presentationWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    frame: false,            // borderless
    fullscreen: !!externalDisplay,  // fullscreen only on real external display
    alwaysOnTop: !!externalDisplay,
    skipTaskbar: true,
    backgroundColor: '#000000',
    title: 'Vea — Presentation',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  presentationWindow.loadURL(getRendererURL('/presentation'));

  presentationWindow.on('closed', () => {
    presentationWindow = null;
  });
}

// ── Offscreen Preview Window (for pixel-perfect preview capture) ───
function ensurePreviewWindow(): Promise<void> {
  if (previewWindow && !previewWindow.isDestroyed()) return Promise.resolve();

  previewWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      offscreen: true,
    },
  });

  previewWindow.loadURL(getRendererURL('/presentation'));

  previewWindow.on('closed', () => {
    previewWindow = null;
  });

  return new Promise<void>((resolve) => {
    previewWindow!.webContents.once('did-finish-load', () => {
      // Give React a moment to mount
      setTimeout(resolve, 300);
    });
  });
}

// ── IPC Handlers ───────────────────────────────────────────────────

// Forward presentation state from control → presentation window
ipcMain.on('presentation:update', (_event, payload: unknown) => {
  if (presentationWindow && !presentationWindow.isDestroyed()) {
    presentationWindow.webContents.send('presentation:update', payload);
  }
});

// Render a preview payload in the offscreen window and capture it as an image
ipcMain.handle('preview:capture', async (_event, payload: unknown) => {
  await ensurePreviewWindow();

  // Send the payload to the offscreen preview window via the same IPC channel
  previewWindow!.webContents.send('presentation:update', payload);

  // Wait for the presentation to render
  await new Promise((resolve) => setTimeout(resolve, 150));

  // Capture the rendered page
  const image = await previewWindow!.webContents.capturePage();
  return image.toDataURL();
});

// Report connected displays back to the renderer
ipcMain.handle('displays:list', () => {
  return screen.getAllDisplays().map((d) => ({
    id: d.id,
    label: d.label,
    width: d.size.width,
    height: d.size.height,
    isPrimary: d.id === screen.getPrimaryDisplay().id,
  }));
});

ipcMain.handle('presentation:setDisplay', (_event, displayId: number | 'auto') => {
  selectedPresentationDisplay = displayId;
  if (!presentationWindow || presentationWindow.isDestroyed()) return true;

  const displays = screen.getAllDisplays();
  const primaryDisplay = screen.getPrimaryDisplay();
  const configured = selectedPresentationDisplay === 'auto'
    ? null
    : displays.find((d) => d.id === selectedPresentationDisplay) || null;
  const externalDisplay = configured || displays.find((d) => d.id !== primaryDisplay.id) || null;

  if (externalDisplay) {
    presentationWindow.setBounds(externalDisplay.bounds);
    presentationWindow.setAlwaysOnTop(true);
    presentationWindow.setFullScreen(true);
  } else {
    const { width, height } = primaryDisplay.workArea;
    const floatW = Math.round(Math.min(width * 0.6, height * 0.8 * (16 / 9)));
    const floatH = Math.round(floatW * 9 / 16);
    presentationWindow.setFullScreen(false);
    presentationWindow.setAlwaysOnTop(false);
    presentationWindow.setBounds({
      x: Math.round((width - floatW) / 2),
      y: Math.round((height - floatH) / 2),
      width: floatW,
      height: floatH,
    });
  }
  return true;
});

// Open file dialog for importing backgrounds/media
ipcMain.handle('dialog:openFile', async (_event, options: { type: 'image' | 'video-loop' | 'media' }) => {
  const filters =
    options.type === 'image'
      ? [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg'] }]
      : options.type === 'video-loop'
        ? [{ name: 'Videos', extensions: ['mp4', 'webm', 'mov', 'avi', 'mkv'] }]
        : [{ name: 'Media', extensions: ['mp4', 'webm', 'mov', 'avi', 'mkv', 'mp3', 'wav', 'ogg', 'flac', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'pptx', 'pdf'] }];

  const result = await dialog.showOpenDialog({
    title: `Import ${options.type === 'image' ? 'Image' : options.type === 'video-loop' ? 'Video' : 'Media'} File`,
    properties: ['openFile', 'multiSelections'],
    filters,
  });

  if (result.canceled || result.filePaths.length === 0) return null;

  return result.filePaths.map((fp) => ({
    name: path.basename(fp, path.extname(fp)),
    src: fp,
    ext: path.extname(fp),
  }));
});

// ── Persistent JSON data store ───────────────────────────────────
const dataDir = path.join(app.getPath('userData'), 'vea-data');

function ensureDataDir() {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
}

ipcMain.handle('db:load', async (_event, key: string) => {
  ensureDataDir();
  const filePath = path.join(dataDir, `${key}.json`);
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.error(`Failed to load ${key}:`, err);
  }
  return null;
});

ipcMain.handle('db:save', async (_event, key: string, data: unknown) => {
  ensureDataDir();
  const filePath = path.join(dataDir, `${key}.json`);
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.error(`Failed to save ${key}:`, err);
    return false;
  }
});

// ── Hymnal audio file path resolver ──────────────────────────────
ipcMain.handle('hymnal:audioPath', (_event, hymnNumber: number, mode: 'cantado' | 'instrumental') => {
  const padded = String(hymnNumber).padStart(3, '0');
  const audioDir = isDev
    ? path.join(__dirname, '..', '..', 'assets', 'hymnal-audio', mode)
    : path.join(process.resourcesPath, 'hymnal-audio', mode);
  const filePath = path.join(audioDir, `${padded}.mp3`);
  if (fs.existsSync(filePath)) {
    return filePath;
  }
  return null;
});

// ── Local file browser ────────────────────────────────────────────
const BROWSEABLE_EXTS = new Set([
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg',
  'mp4', 'webm', 'mov', 'avi', 'mkv',
  'pdf', 'pptx', 'ppt',
]);

ipcMain.handle('fs:standardDirs', () => [
  { name: 'Desktop',   path: app.getPath('desktop') },
  { name: 'Documents', path: app.getPath('documents') },
  { name: 'Downloads', path: app.getPath('downloads') },
  { name: 'Pictures',  path: app.getPath('pictures') },
  { name: 'Videos',    path: path.join(app.getPath('home'), 'Movies') },
]);

ipcMain.handle('fs:readDir', async (_event, dirPath: string) => {
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    return entries
      .filter((e) =>
        e.isDirectory()
          ? !e.name.startsWith('.')
          : BROWSEABLE_EXTS.has(path.extname(e.name).slice(1).toLowerCase())
      )
      .map((e) => {
        const fullPath = path.join(dirPath, e.name);
        let size = 0, mtime = 0;
        try { const st = fs.statSync(fullPath); size = st.size; mtime = st.mtimeMs; } catch {}
        return { name: e.name, path: fullPath, isDir: e.isDirectory(), size, mtime };
      });
  } catch {
    return [];
  }
});

// ── Display change watching ────────────────────────────────────────
function notifyDisplayChange() {
  const displays = screen.getAllDisplays().map((d) => ({
    id: d.id,
    label: d.label,
    width: d.size.width,
    height: d.size.height,
    isPrimary: d.id === screen.getPrimaryDisplay().id,
  }));
  if (controlWindow && !controlWindow.isDestroyed()) {
    controlWindow.webContents.send('displays:changed', displays);
  }
}

// ── App Lifecycle ──────────────────────────────────────────────────
app.whenReady().then(() => {
  // Register custom protocol to serve hymnal audio files
  protocol.handle('hymnal-audio', async (request) => {
    // URL format: hymnal-audio://cantado/001.mp3 or hymnal-audio://instrumental/001.mp3
    const url = new URL(request.url);
    const segments = url.pathname.replace(/^\/+/, '').split('/');
    const mode = url.hostname; // 'cantado' or 'instrumental'
    const file = segments[segments.length - 1] || segments[0] || '';
    const audioDir = isDev
      ? path.join(__dirname, '..', '..', 'assets', 'hymnal-audio', mode)
      : path.join(process.resourcesPath, 'hymnal-audio', mode);
    const filePath = path.join(audioDir, file);

    // Serve the mp3 with explicit Content-Length and HTTP Range support. The <audio> element
    // makes range requests while streaming longer files; without proper range/length handling
    // (as with a bare net.fetch(file://)) playback of long hymns could re-request mid-song and
    // RESTART. Returning 206 partial responses keeps long-hymn playback (and seeking) correct.
    let buf: Buffer;
    try {
      buf = await fs.promises.readFile(filePath);
    } catch {
      return new Response('Not found', { status: 404 });
    }
    const total = buf.length;
    const baseHeaders: Record<string, string> = {
      'Content-Type': 'audio/mpeg',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache',
    };
    const rangeHeader = request.headers.get('range');
    if (rangeHeader) {
      const m = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
      let start = m && m[1] ? parseInt(m[1], 10) : 0;
      let end = m && m[2] ? parseInt(m[2], 10) : total - 1;
      if (!Number.isFinite(start) || start < 0) start = 0;
      if (!Number.isFinite(end) || end >= total) end = total - 1;
      if (start > end) start = 0;
      const chunk = buf.subarray(start, end + 1);
      return new Response(chunk, {
        status: 206,
        headers: { ...baseHeaders, 'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Length': String(chunk.length) },
      });
    }
    return new Response(buf, { status: 200, headers: { ...baseHeaders, 'Content-Length': String(total) } });
  });

  // Register custom protocol to serve hymnal slide images from Letra/ folder
  protocol.handle('hymnal-letra', (request) => {
    // URL format: hymnal-letra://001/02.jpg (hymn folder / slide image)
    const url = new URL(request.url);
    const hymnFolder = url.hostname; // e.g. '001'
    const file = url.pathname.replace(/^\/+/, ''); // e.g. '02.jpg'
    const letraDir = isDev
      ? path.join(__dirname, '..', '..', 'Letra', hymnFolder)
      : path.join(process.resourcesPath, 'Letra', hymnFolder);
    const filePath = path.join(letraDir, file);
    return net.fetch(`file://${filePath}`);
  });

  // Serve imported assets (images / video / pdf) by absolute path: vea-asset://local/?p=<encoded path>
  protocol.handle('vea-asset', async (request) => {
    const url = new URL(request.url);
    const filePath = decodeURIComponent(url.searchParams.get('p') || '');
    if (!filePath) return new Response('Bad request', { status: 400 });
    let buf: Buffer;
    try {
      buf = await fs.promises.readFile(filePath);
    } catch {
      return new Response('Not found', { status: 404 });
    }
    const ext = path.extname(filePath).slice(1).toLowerCase();
    const mime = ASSET_MIME[ext] || 'application/octet-stream';
    const total = buf.length;
    const headers: Record<string, string> = { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
    const rangeHeader = request.headers.get('range');
    if (rangeHeader && mime.startsWith('video')) {
      const m = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
      let start = m && m[1] ? parseInt(m[1], 10) : 0;
      let end = m && m[2] ? parseInt(m[2], 10) : total - 1;
      if (!Number.isFinite(start) || start < 0) start = 0;
      if (!Number.isFinite(end) || end >= total) end = total - 1;
      if (start > end) start = 0;
      const chunk = buf.subarray(start, end + 1);
      return new Response(chunk, { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Length': String(chunk.length) } });
    }
    return new Response(buf, { status: 200, headers: { ...headers, 'Content-Length': String(total) } });
  });

  createControlWindow();
  createPresentationWindow();

  // Watch for display changes
  screen.on('display-added', () => notifyDisplayChange());
  screen.on('display-removed', () => notifyDisplayChange());
  screen.on('display-metrics-changed', () => notifyDisplayChange());

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createControlWindow();
      createPresentationWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
