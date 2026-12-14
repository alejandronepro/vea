/**
 * The livestream overlay.
 *
 * A transparent web page with the lower third on it, for OBS (or any other
 * streaming program) to lay over the camera as a Browser source. It listens on
 * this computer only, at a fixed address, so the source set up once in OBS
 * keeps working every week and Windows never asks about the firewall.
 *
 * The control window decides what the band says and sends it here; the page
 * keeps an event stream open and fades from one frame to the next.
 */

import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import type { StreamInfo } from '../shared/ipc';
import {
  LOWER_THIRD_EXIT_MS,
  lowerThirdStyle,
  LOWER_THIRD_CSS,
  LOWER_THIRD_HEIGHT,
  LOWER_THIRD_WIDTH,
  NO_LOWER_THIRD,
  lowerThirdMarkup,
  type LowerThirdFrame,
} from '../shared/lowerThird';
import { appendErrorLog } from './store';
import { lanAddresses, plexFile } from './remote';
import { mimeFor, parseRange } from './protocols';

/** Fixed when free, so the URL typed into OBS keeps working. */
const PREFERRED_PORT = 4317;
const LOCAL = '127.0.0.1';

/** Serving to the network too, and the key a network request must carry. */
let lan = false;
let key = '';
let server: http.Server | null = null;
let port: number | null = null;
let lastError: string | undefined;
let markup = '';
let heartbeat: ReturnType<typeof setInterval> | null = null;
const streams = new Set<http.ServerResponse>();
/** The page version each open event stream was loaded with; '' for pages from before versions. */
const versions = new Map<http.ServerResponse, string>();
/**
 * The one video lent to OBS on another computer, under a fresh random name so
 * the address says nothing about the file and stops working once replaced.
 */
let lent: { token: string; file: string } | null = null;

/**
 * Offer one file at `video/<token>` for OBS to play, or stop offering it.
 * Returns the path under this server, or null when nothing is lent.
 */
export function lendVideo(file: string | null): string | null {
  lent = file ? { token: crypto.randomBytes(12).toString('hex'), file } : null;
  return lent ? `video/${lent.token}` : null;
}

function serveLent(req: http.IncomingMessage, res: http.ServerResponse): void {
  const file = lent!.file;
  let total: number;
  try {
    total = fs.statSync(file).size;
  } catch {
    res.writeHead(404).end();
    return;
  }
  const base = { 'Content-Type': mimeFor(file) ?? 'application/octet-stream', 'Accept-Ranges': 'bytes' };
  const header = typeof req.headers.range === 'string' ? req.headers.range : null;
  const range = total > 0 ? parseRange(header, total) : null;
  if (header && !range) {
    res.writeHead(416, { ...base, 'Content-Range': `bytes */${total}` }).end();
    return;
  }
  if (range) {
    res.writeHead(206, {
      ...base,
      'Content-Range': `bytes ${range.start}-${range.end}/${total}`,
      'Content-Length': String(range.end - range.start + 1),
    });
    fs.createReadStream(file, { start: range.start, end: range.end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...base, 'Content-Length': String(total) });
  if (total > 0) fs.createReadStream(file).pipe(res);
  else res.end();
}

/** Told when a page from an older Vea connects, so OBS can be asked to reload it. */
let onStale: (() => void) | null = null;

export function onStalePage(handler: () => void): void {
  onStale = handler;
}

/** Open OBS pages that were loaded from an older Vea and lack its looks. */
export function stalePages(): number {
  let n = 0;
  for (const v of versions.values()) if (v !== PAGE_VERSION) n++;
  return n;
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

/** From the control window, so checked like any other IPC argument. */
function clean(value: unknown): LowerThirdFrame {
  const v = (value ?? {}) as Record<string, unknown>;
  const accent = text(v.accent, 16);
  const look = {
    style: lowerThirdStyle(v.style),
    opacity: typeof v.opacity === 'number' && Number.isFinite(v.opacity) ? v.opacity : undefined,
  };
  switch (v.kind) {
    case 'card':
      return { kind: 'card', title: text(v.title, 120), subtitle: text(v.subtitle, 160), accent, ...look };
    case 'lyrics':
      return {
        kind: 'lyrics',
        lines: Array.isArray(v.lines) ? v.lines.slice(0, 8).map((l) => text(l, 160)) : [],
        caption: text(v.caption, 160),
        accent,
        ...look,
      };
    case 'verse':
      return { kind: 'verse', text: text(v.text, 900), reference: text(v.reference, 120), accent, ...look };
    default:
      return NO_LOWER_THIRD;
  }
}

export function setStreamFrame(value: unknown): void {
  const next = lowerThirdMarkup(clean(value));
  if (next === markup) return;
  markup = next;
  const frame = `data: ${JSON.stringify({ html: markup })}\n\n`;
  for (const res of streams) res.write(frame);
}

export function streamInfo(): StreamInfo {
  const on = !!server && port !== null;
  return {
    enabled: !!server,
    url: on ? `http://${LOCAL}:${port}/` : null,
    lan: on && lan,
    lanUrls: on && lan ? lanAddresses().map((ip) => `http://${ip}:${port}/k/${key}/`) : [],
    width: LOWER_THIRD_WIDTH,
    height: LOWER_THIRD_HEIGHT,
    viewers: streams.size,
    error: server ? undefined : lastError,
  };
}

const PAGE_TEMPLATE = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Vea · Transmisión</title>
<style>
@font-face{font-family:'IBM Plex Sans';font-weight:400;src:url('font/400') format('woff2')}
@font-face{font-family:'IBM Plex Sans';font-weight:600;src:url('font/600') format('woff2')}
html,body{margin:0;background:transparent;overflow:hidden}
#stage{transform-origin:top left}
${LOWER_THIRD_CSS}
</style></head>
<body><div id="stage" class="lt-stage"></div>
<script>
var stage=document.getElementById('stage'),last=null;
function fit(){stage.style.transform='scale('+(innerWidth/${LOWER_THIRD_WIDTH})+')'}
addEventListener('resize',fit);fit();
function key(el){var c=el&&el.firstElementChild;return c?c.getAttribute('data-k'):null}
function show(html){
  if(html===last)return;last=html;
  var el=null;
  if(html){el=document.createElement('div');el.className='lt-layer';el.innerHTML=html}
  var cur=stage.querySelector('.lt-layer.lt-on:not(.lt-out):not(.lt-swapout)');
  var swap=!!(el&&cur&&key(el)&&key(el)===key(cur));
  var old=stage.querySelectorAll('.lt-layer:not(.lt-out):not(.lt-swapout)');
  for(var i=0;i<old.length;i++){(function(o){
    if(swap){o.classList.add('lt-swapout');setTimeout(function(){o.remove()},400)}
    else{o.classList.remove('lt-on');o.classList.add('lt-out');setTimeout(function(){o.remove()},${LOWER_THIRD_EXIT_MS})}
  })(old[i])}
  if(!el)return;
  if(swap){el.className='lt-layer lt-on lt-swap';stage.appendChild(el);return}
  stage.appendChild(el);
  requestAnimationFrame(function(){requestAnimationFrame(function(){el.classList.add('lt-on')})});
}
var es=new EventSource('events?v=__V__');
es.onmessage=function(e){try{var d=JSON.parse(e.data);if(d.reload){location.reload();return}show(d.html)}catch(_){}};
es.onerror=function(){show('')};
</script></body></html>`;

/**
 * OBS keeps a Browser source's page for as long as OBS runs, so after Vea
 * updates it would go on painting the band with the old styles: no new
 * designs, no entrances, no background setting. The page says which version
 * it is when it connects; an older one is reloaded.
 */
const PAGE_VERSION = crypto.createHash('sha256').update(PAGE_TEMPLATE).digest('hex').slice(0, 12);
const PAGE = PAGE_TEMPLATE.replace('__V__', PAGE_VERSION);

function handle(req: http.IncomingMessage, res: http.ServerResponse): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const url = new URL(req.url ?? '/', 'http://vea');
  let parts = url.pathname.split('/').filter(Boolean);
  // This computer may load the page at /; another one needs /k/<key>/.
  const keyed = parts[0] === 'k' && parts.length >= 2 && key.length > 0 && parts[1] === key;
  if (keyed) parts = parts.slice(2);
  const address = req.socket.remoteAddress ?? '';
  const local = address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
  if (!local && !keyed) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Esta dirección no es válida. Copie la dirección de red desde Vea › Configuración › Transmisión.');
    return;
  }
  // The page asks for its stream and fonts relative to itself, so it needs the slash.
  if (keyed && parts.length === 0 && !url.pathname.endsWith('/')) {
    res.writeHead(301, { Location: `${url.pathname}/` }).end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end();
    return;
  }

  if (parts[0] === 'video' && parts.length === 2 && lent && parts[1] === lent.token) {
    serveLent(req, res);
    return;
  }

  if (parts.length === 0) {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy':
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; font-src 'self'",
    });
    res.end(PAGE);
    return;
  }

  if (parts[0] === 'font' && (parts[1] === '400' || parts[1] === '600') && parts.length === 2) {
    const file = plexFile(parts[1]);
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'font/woff2', 'Cache-Control': 'max-age=604800' });
    fs.createReadStream(file).pipe(res);
    return;
  }

  if (parts[0] === 'events' && parts.length === 1) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive' });
    const version = url.searchParams.get('v') ?? '';
    if (version && version !== PAGE_VERSION) {
      // A page that knows how to reload itself is told to.
      res.end(`data: ${JSON.stringify({ reload: true })}\n\n`);
      return;
    }
    res.write(`retry: 2000\ndata: ${JSON.stringify({ html: markup })}\n\n`);
    streams.add(res);
    versions.set(res, version);
    req.on('close', () => {
      streams.delete(res);
      versions.delete(res);
    });
    // One from before pages had versions cannot; OBS has to reload it.
    if (!version) onStale?.();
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
    srv.listen(at, lan ? '0.0.0.0' : LOCAL);
  });
}

export interface StreamOptions {
  lan?: unknown;
  key?: unknown;
}

export async function startStream(options: StreamOptions = {}): Promise<StreamInfo> {
  const wantLan = options.lan === true;
  const wantKey = typeof options.key === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(options.key) ? options.key : '';
  // Without a key the network address would be open to anyone, so it stays local.
  const nextLan = wantLan && wantKey.length > 0;
  if (server && nextLan === lan && wantKey === key) return streamInfo();
  // Closing frees the port at once, so the address in OBS stays the same.
  if (server) stopStream();
  lan = nextLan;
  key = wantKey;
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
    srv.on('error', (err) => appendErrorLog('stream server error', String(err)));
    heartbeat = setInterval(() => {
      for (const res of streams) res.write(': ping\n\n');
    }, 15_000);
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    appendErrorLog('stream overlay failed to start', lastError);
    srv.close();
  }
  return streamInfo();
}

export function stopStream(): StreamInfo {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  for (const res of streams) res.end();
  streams.clear();
  versions.clear();
  if (server) {
    server.close();
    server.closeAllConnections();
  }
  server = null;
  port = null;
  return streamInfo();
}
