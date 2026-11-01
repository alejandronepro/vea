/**
 * The phone remote.
 *
 * A small web page, served on the local network, with the buttons a helper
 * needs from the back of the room: next, previous, next item, previous item
 * and black. The page shows what is on the screen and what comes next, so the
 * person holding the phone does not have to look up at the projector to know
 * where they are.
 *
 * Off until the operator turns it on in Settings, because listening on the
 * network makes Windows ask about the firewall. Every address carries a
 * random key, kept between launches so a phone that scanned the code once
 * keeps working; anyone else on the church Wi-Fi gets a 404.
 *
 * The playback engine lives in the control window, so a button press is handed
 * to it as a command, and the control window sends back what the phone shows.
 */

import { app } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { CH, REMOTE_COMMANDS, type RemoteCommand, type RemoteInfo, type RemoteStatus } from '../shared/ipc';
import { appendErrorLog } from './store';
import { getControlWindow } from './windows';

/** Fixed when free, so the address on a phone's home screen keeps working. */
const PREFERRED_PORT = 4316;

let server: http.Server | null = null;
let port: number | null = null;
let lastError: string | undefined;
let status: RemoteStatus = { live: '', text: '', position: null, next: null, staged: null, black: false };
const listeners = new Set<http.ServerResponse>();
let heartbeat: ReturnType<typeof setInterval> | null = null;

// ── Key ─────────────────────────────────────────────────────────────────────

let key: string | null = null;

function remoteKey(): string {
  if (key) return key;
  const file = path.join(app.getPath('userData'), 'remote-key');
  try {
    const stored = fs.readFileSync(file, 'utf8').trim();
    if (/^[a-z0-9]{10,64}$/.test(stored)) return (key = stored);
  } catch {
    // First run: make one below.
  }
  key = crypto.randomBytes(8).toString('hex');
  try {
    fs.writeFileSync(file, key + '\n', { mode: 0o600 });
  } catch (err) {
    // Without the file the key changes each launch; the code still works.
    appendErrorLog('could not save the phone remote key', String(err));
  }
  return key;
}

// ── Addresses ───────────────────────────────────────────────────────────────

/** This computer's IPv4 addresses, home and church networks first. */
function lanAddresses(): string[] {
  const found: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const entry of list ?? []) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (entry.address.startsWith('169.254.')) continue; // no DHCP answer
      found.push(entry.address);
    }
  }
  const rank = (ip: string) =>
    ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3;
  return [...new Set(found)].sort((a, b) => rank(a) - rank(b));
}

export function remoteInfo(): RemoteInfo {
  if (!server || port === null) return { enabled: false, urls: [], clients: 0, error: lastError };
  const urls = lanAddresses().map((ip) => `http://${ip}:${port}/${remoteKey()}`);
  return { enabled: true, urls, clients: listeners.size };
}

// ── Commands and status ─────────────────────────────────────────────────────

function isCommand(value: string): value is RemoteCommand {
  return (REMOTE_COMMANDS as readonly string[]).includes(value);
}

function text(value: unknown, max = 200): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

/** From the control window, so checked like any other IPC argument. */
export function setRemoteStatus(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  const v = value as Record<string, unknown>;
  const p = v.position as Record<string, unknown> | null | undefined;
  const position =
    p && Number.isInteger(p.index) && Number.isInteger(p.total)
      ? { index: p.index as number, total: p.total as number }
      : null;
  status = {
    live: text(v.live),
    text: text(v.text, 600),
    position,
    next: typeof v.next === 'string' ? text(v.next) : null,
    staged: typeof v.staged === 'string' ? text(v.staged) : null,
    black: v.black === true,
  };
  const frame = `data: ${JSON.stringify(status)}\n\n`;
  for (const res of listeners) res.write(frame);
}

// ── Server ──────────────────────────────────────────────────────────────────

/** IBM Plex Sans as Vite bundled it, found by name since the file is hashed. */
function plexFile(weight: string): string | null {
  const dir = path.join(__dirname, '..', 'renderer', 'assets');
  try {
    const name = fs
      .readdirSync(dir)
      .find((f) => f.startsWith(`ibm-plex-sans-latin-${weight}-normal-`) && f.endsWith('.woff2'));
    return name ? path.join(dir, name) : null;
  } catch {
    return null;
  }
}

function handle(req: http.IncomingMessage, res: http.ServerResponse): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  const url = new URL(req.url ?? '/', 'http://vea');
  const parts = url.pathname.split('/').filter(Boolean);
  const secret = remoteKey();

  if (parts[0] !== secret) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Escanee de nuevo el código de Vea (Configuración › Control remoto).');
    return;
  }

  const route = parts.slice(1).join('/');

  // The control window's own type, so the phone reads like the rest of Vea.
  const font = /^font\/(400|600)$/.exec(route);
  if (req.method === 'GET' && font) {
    const file = plexFile(font[1]);
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'max-age=604800');
    res.writeHead(200, { 'Content-Type': 'font/woff2' });
    fs.createReadStream(file).pipe(res);
    return;
  }

  // The page's own links are relative, so it lives at the key's folder.
  if (req.method === 'GET' && route === '' && !url.pathname.endsWith('/')) {
    res.writeHead(302, { Location: `/${secret}/` }).end();
    return;
  }

  if (req.method === 'GET' && route === '') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; font-src 'self'; img-src data:",
    });
    res.end(PAGE);
    return;
  }

  if (req.method === 'GET' && route === 'events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      Connection: 'keep-alive',
    });
    res.write(`retry: 1500\ndata: ${JSON.stringify(status)}\n\n`);
    listeners.add(res);
    req.on('close', () => listeners.delete(res));
    return;
  }

  const command = parts[2];
  if (req.method === 'POST' && parts[1] === 'cmd' && parts.length === 3 && command && isCommand(command)) {
    // Drain the (empty) body so the connection can be reused.
    req.resume();
    const control = getControlWindow();
    if (!control) {
      res.writeHead(503).end();
      return;
    }
    control.webContents.send(CH.remoteCommand, command);
    res.writeHead(204).end();
    return;
  }

  res.writeHead(404).end();
}

function listen(srv: http.Server, at: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      srv.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      srv.off('error', onError);
      const address = srv.address();
      resolve(typeof address === 'object' && address ? address.port : at);
    };
    srv.once('error', onError);
    srv.once('listening', onListening);
    srv.listen(at, '0.0.0.0');
  });
}

export async function startRemote(): Promise<RemoteInfo> {
  if (server) return remoteInfo();
  const srv = http.createServer(handle);
  try {
    let bound: number;
    try {
      bound = await listen(srv, PREFERRED_PORT);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw err;
      bound = await listen(srv, 0);
    }
    server = srv;
    port = bound;
    lastError = undefined;
    srv.on('error', (err) => appendErrorLog('phone remote server error', String(err)));
    heartbeat = setInterval(() => {
      for (const res of listeners) res.write(': ping\n\n');
    }, 15_000);
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    appendErrorLog('phone remote failed to start', lastError);
    srv.close();
  }
  return remoteInfo();
}

export function stopRemote(): RemoteInfo {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  for (const res of listeners) res.end();
  listeners.clear();
  server?.close();
  server = null;
  port = null;
  return remoteInfo();
}

// ── The page ────────────────────────────────────────────────────────────────

/*
 * One file, no requests beyond its own: the phone may be on a Wi-Fi with no
 * internet. Colour means state as in the control window — red on air, amber
 * staged — and the biggest target is the one pressed most: Next.
 */
const PAGE = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<meta name="theme-color" content="#14110f">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Vea">
<title>Vea · Control remoto</title>
<style>
  @font-face { font-family: 'IBM Plex Sans'; font-weight: 400; font-display: swap; src: url('font/400') format('woff2'); }
  @font-face { font-family: 'IBM Plex Sans'; font-weight: 600; font-display: swap; src: url('font/600') format('woff2'); }
  :root {
    --ink-900:#14110f; --ink-850:#191614; --ink-800:#1f1b19; --ink-750:#272220; --ink-700:#322c28; --ink-600:#3d3632; --ink-500:#564d47;
    --bone:#efe9e1; --bone-soft:#c2b8ae; --bone-dim:#8d827a; --bone-faint:#645b55;
    --onair:#ff4a35; --onair-soft:rgba(255,74,53,.14); --onair-edge:rgba(255,74,53,.45);
    --stage:#f5a623; --stage-soft:rgba(245,166,35,.13); --stage-edge:rgba(245,166,35,.42);
    --signal:#38c7c0; --signal-soft:rgba(56,199,192,.14); --signal-edge:rgba(56,199,192,.42);
    --font:'IBM Plex Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    --mono:ui-monospace, 'SF Mono', Menlo, monospace;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; height: 100%; background: var(--ink-900); color: var(--bone); font: 400 15px/1.35 var(--font); }
  body { display: flex; flex-direction: column; gap: 12px; padding: max(10px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom)); user-select: none; -webkit-user-select: none; }

  header { display: flex; align-items: center; gap: 9px; height: 36px; }
  header svg { width: 24px; height: 24px; flex: none; }
  .brand { font-weight: 600; font-size: 16px; letter-spacing: -.01em; }
  .sub { color: var(--bone-dim); font-size: 14px; }
  .conn { margin-left: auto; display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--ink-600); color: var(--bone-dim); font-size: 12.5px; }
  .conn i { width: 7px; height: 7px; border-radius: 50%; background: var(--bone-faint); }
  .conn.ok { border-color: var(--signal-edge); color: var(--signal); }
  .conn.ok i { background: var(--signal); }

  .monitor { position: relative; aspect-ratio: 16 / 9; background: #000; border: 1px solid var(--ink-600); display: flex; align-items: center; justify-content: center; padding: 30px 20px 22px; overflow: hidden; }
  .monitor.on { border-color: var(--onair-edge); box-shadow: 0 0 0 1px var(--onair-edge); }
  .screen { color: #f6f3ee; font-weight: 600; font-size: 19px; line-height: 1.3; text-align: center; white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  .screen.empty { color: var(--bone-faint); font-weight: 400; font-size: 15px; }
  .badge { position: absolute; top: 8px; left: 8px; display: flex; align-items: center; gap: 5px; height: 20px; padding: 0 7px; border-radius: 4px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; background: var(--ink-800); color: var(--bone-dim); }
  .badge i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
  .on .badge { background: var(--onair); color: #fff; }
  .count { position: absolute; top: 8px; right: 10px; font: 500 12px var(--mono); color: var(--bone-dim); }
  .bar { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: var(--ink-750); }
  .bar b { display: block; height: 100%; width: 0; background: var(--onair); transition: width .2s ease-out; }

  .meta { display: flex; flex-direction: column; gap: 6px; min-height: 22px; }
  .line { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
  .line .k { flex: none; width: 80px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--bone-faint); }
  .line .v { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--bone-soft); }
  .line.live .v { color: var(--bone-soft); font-size: 14px; }
  .line.staged { padding: 7px 10px; margin: 0 -2px; border: 1px solid var(--stage-edge); background: var(--stage-soft); border-radius: 4px; }
  .line.staged .k, .line.staged .v { color: var(--stage); }
  [hidden] { display: none !important; }

  .controls { flex: 1 1 auto; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: minmax(128px, 1fr) 68px 52px 52px; gap: 8px; }
  button { font: inherit; color: var(--bone); background: var(--ink-750); border: 1px solid var(--ink-600); border-radius: 6px; touch-action: manipulation; display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 600; transition: background .08s, transform .08s; }
  button:active { background: var(--ink-700); transform: scale(.985); }
  button:disabled { opacity: .4; }
  button svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; flex: none; }
  #next { grid-column: 1 / -1; font-size: 26px; background: var(--signal-soft); border-color: var(--signal-edge); }
  #next svg { width: 30px; height: 30px; color: var(--signal); }
  #next:active { background: rgba(56,199,192,.24); }
  #next.take { background: var(--stage-soft); border-color: var(--stage); color: var(--stage); }
  #next.take svg { color: var(--stage); }
  #previous { grid-column: 1 / -1; font-size: 19px; }
  .item { font-size: 14px; font-weight: 500; color: var(--bone-soft); white-space: nowrap; gap: 5px; }
  .item svg { width: 18px; height: 18px; }
  #black { grid-column: 1 / -1; font-size: 15px; background: var(--ink-850); color: var(--bone-soft); }
  #black.on { background: #000; border-color: var(--onair); color: var(--onair); }
</style>
</head>
<body>
  <header>
    <svg viewBox="0 0 1024 1024" aria-hidden="true">
      <rect x="16" y="16" width="992" height="992" rx="200" fill="#272220"/>
      <rect x="150" y="170" width="724" height="70" rx="16" fill="#f6f3ee"/>
      <path d="M170 300 L360 300 L512 650 L664 300 L854 300 L590 840 L434 840 Z" fill="#e6ded5"/>
      <circle cx="512" cy="852" r="66" fill="#ff4a35"/>
    </svg>
    <span class="brand">Vea</span><span class="sub">Control remoto</span>
    <span class="conn" id="conn"><i></i><span id="connText">Conectando…</span></span>
  </header>

  <div class="monitor" id="monitor">
    <span class="badge" id="badge"><i></i><span id="badgeText">Vacía</span></span>
    <span class="count" id="count"></span>
    <div class="screen empty" id="screen">Nada en pantalla</div>
    <div class="bar"><b id="bar"></b></div>
  </div>

  <div class="meta">
    <div class="line live" id="liveRow" hidden><span class="v" id="live"></span></div>
    <div class="line staged" id="stagedRow" hidden><span class="k">Preparado</span><span class="v" id="staged"></span></div>
    <div class="line" id="nextRow" hidden><span class="k">Sigue</span><span class="v" id="nextLabel"></span></div>
  </div>

  <div class="controls">
    <button id="next" data-cmd="next"><span id="nextText">Siguiente</span><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
    <button id="previous" data-cmd="previous"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>Anterior</button>
    <button class="item" data-cmd="previousCue"><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>Elemento anterior</button>
    <button class="item" data-cmd="nextCue">Elemento siguiente<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>
    <button id="black" data-cmd="black">Pantalla en negro</button>
  </div>

<script>
(function () {
  var base = location.pathname.replace(/\\/+$/, '');
  var $ = function (id) { return document.getElementById(id); };
  var connected = false;

  function setConn(ok, label) {
    connected = ok;
    $('conn').className = 'conn' + (ok ? ' ok' : '');
    $('connText').textContent = label;
    var buttons = document.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) buttons[i].disabled = !ok;
  }

  function show(s) {
    var on = !!s.live && !s.black;
    $('monitor').className = 'monitor' + (on ? ' on' : '');
    $('badgeText').textContent = s.black ? 'Negro' : on ? 'En pantalla' : 'Vacía';
    var words = s.black ? 'Pantalla en negro' : (s.live ? (s.text || s.live) : 'Nada en pantalla');
    $('screen').textContent = words;
    $('screen').className = 'screen' + (on && s.text ? '' : ' empty');
    var p = s.position;
    $('count').textContent = p ? (p.index + 1) + ' / ' + p.total : '';
    $('bar').style.width = p && on ? ((p.index + 1) / p.total * 100) + '%' : '0';

    $('liveRow').hidden = !s.live;
    $('live').textContent = s.live || '';
    $('stagedRow').hidden = !s.staged;
    $('staged').textContent = s.staged || '';
    $('nextRow').hidden = !s.next || !!s.staged;
    $('nextLabel').textContent = s.next || '';

    $('next').className = s.staged ? 'take' : '';
    $('nextText').textContent = s.staged ? 'Enviar a pantalla' : 'Siguiente';
    $('black').className = s.black ? 'on' : '';
    $('black').textContent = s.black ? 'Quitar el negro' : 'Pantalla en negro';
  }

  function listen() {
    var source = new EventSource(base + '/events');
    source.onopen = function () { setConn(true, 'Conectado'); };
    source.onmessage = function (e) {
      if (!connected) setConn(true, 'Conectado');
      try { show(JSON.parse(e.data)); } catch (err) {}
    };
    source.onerror = function () { setConn(false, 'Sin conexión'); };
  }

  document.addEventListener('click', function (e) {
    var button = e.target.closest && e.target.closest('button[data-cmd]');
    if (!button || button.disabled) return;
    if (navigator.vibrate) navigator.vibrate(12);
    fetch(base + '/cmd/' + button.getAttribute('data-cmd'), { method: 'POST' })
      .then(function (r) { if (!r.ok) setConn(false, 'Vea no respondió'); })
      .catch(function () { setConn(false, 'Sin conexión'); });
  });

  setConn(false, 'Conectando…');
  listen();
})();
</script>
</body>
</html>
`;
