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
let status: RemoteStatus = { live: '', next: null, staged: null, black: false };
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
  if (!server || port === null) return { enabled: false, urls: [], error: lastError };
  const urls = lanAddresses().map((ip) => `http://${ip}:${port}/${remoteKey()}`);
  return { enabled: true, urls };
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
  status = {
    live: text(v.live),
    next: typeof v.next === 'string' ? text(v.next) : null,
    staged: typeof v.staged === 'string' ? text(v.staged) : null,
    black: v.black === true,
  };
  const frame = `data: ${JSON.stringify(status)}\n\n`;
  for (const res of listeners) res.write(frame);
}

// ── Server ──────────────────────────────────────────────────────────────────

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

  if (req.method === 'GET' && route === '') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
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
<meta name="theme-color" content="#14110F">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<title>Vea · Control remoto</title>
<style>
  :root { --ink:#14110F; --ink2:#1E1A17; --ink3:#2A2521; --line:#3A332E; --bone:#F6F3EE; --dim:#B5ADA4; --faint:#7D746B; --live:#FF4A35; --staged:#F5A623; --signal:#35C6C0; }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; height: 100%; background: var(--ink); color: var(--bone); font: 16px/1.35 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
  body { display: flex; flex-direction: column; gap: 10px; padding: max(12px, env(safe-area-inset-top)) 14px max(14px, env(safe-area-inset-bottom)); user-select: none; -webkit-user-select: none; }
  header { display: flex; align-items: center; justify-content: space-between; font-weight: 600; }
  #conn { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 400; color: var(--faint); }
  #conn i { width: 8px; height: 8px; border-radius: 50%; background: var(--faint); }
  #conn.ok i { background: var(--signal); }
  .card { background: var(--ink2); border: 1px solid var(--line); border-radius: 4px; padding: 10px 12px; }
  .row { min-width: 0; }
  .row + .row { margin-top: 8px; }
  .tag { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: var(--faint); }
  .val { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  #live { font-weight: 600; font-size: 18px; }
  .on #live::before { content: ''; display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: var(--live); margin-right: 7px; vertical-align: 2px; }
  #stagedRow .val { color: var(--staged); }
  #stagedRow, #nextRow { display: none; }
  button { font: inherit; color: var(--bone); background: var(--ink3); border: 1px solid var(--line); border-radius: 4px; touch-action: manipulation; display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 600; }
  button:active { background: var(--line); }
  button:disabled { opacity: .45; }
  #next { flex: 1 1 auto; min-height: 140px; font-size: 26px; background: #233A38; border-color: var(--signal); }
  #next:active { background: #2E4E4B; }
  #next.take { background: #3D2E12; border-color: var(--staged); }
  #previous { height: 76px; font-size: 20px; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .pair button { height: 56px; font-size: 14px; font-weight: 500; color: var(--dim); white-space: nowrap; gap: 4px; }
  #black { height: 56px; font-size: 16px; }
  #black.on { background: #000; border-color: var(--live); color: var(--live); }
  svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
</style>
</head>
<body>
  <header><span>Vea</span><span id="conn"><i></i><span id="connText">Conectando…</span></span></header>

  <div class="card" id="card">
    <div class="row"><span class="tag">En pantalla</span><span class="val" id="live">—</span></div>
    <div class="row" id="stagedRow"><span class="tag">Preparado</span><span class="val" id="staged"></span></div>
    <div class="row" id="nextRow"><span class="tag">Sigue</span><span class="val" id="nextLabel"></span></div>
  </div>

  <button id="next" data-cmd="next"><span id="nextText">Siguiente</span><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>
  <button id="previous" data-cmd="previous"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>Anterior</button>
  <div class="pair">
    <button data-cmd="previousCue"><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>Elemento anterior</button>
    <button data-cmd="nextCue">Elemento siguiente<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>
  </div>
  <button id="black" data-cmd="black">Pantalla en negro</button>

<script>
(function () {
  var base = location.pathname.replace(/\\/+$/, '');
  var $ = function (id) { return document.getElementById(id); };
  var connected = false;

  function setConn(ok, label) {
    connected = ok;
    $('conn').className = ok ? 'ok' : '';
    $('connText').textContent = label;
    var buttons = document.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) buttons[i].disabled = !ok;
  }

  function show(s) {
    $('live').textContent = s.black ? 'Pantalla en negro' : (s.live || 'Nada en pantalla');
    $('card').className = 'card' + (s.live && !s.black ? ' on' : '');
    $('stagedRow').style.display = s.staged ? 'block' : 'none';
    $('staged').textContent = s.staged || '';
    $('nextRow').style.display = s.next && !s.staged ? 'block' : 'none';
    $('nextLabel').textContent = s.next || '';
    $('next').className = s.staged ? 'take' : '';
    $('nextText').textContent = s.staged ? 'Enviar' : 'Siguiente';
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
    source.onerror = function () { setConn(false, 'Sin conexión con Vea'); };
  }

  document.addEventListener('click', function (e) {
    var button = e.target.closest && e.target.closest('button[data-cmd]');
    if (!button || button.disabled) return;
    if (navigator.vibrate) navigator.vibrate(12);
    fetch(base + '/cmd/' + button.getAttribute('data-cmd'), { method: 'POST' })
      .then(function (r) { if (!r.ok) setConn(false, 'Vea no respondió'); })
      .catch(function () { setConn(false, 'Sin conexión con Vea'); });
  });

  setConn(false, 'Conectando…');
  listen();
})();
</script>
</body>
</html>
`;
