/**
 * The remote.
 *
 * A web page, served on the local network, with the buttons a helper needs
 * from a phone at the back of the room, a tablet on the platform or a laptop
 * at the sound desk: next, previous, next item, previous item and black. It
 * shows what is on the screen and what comes next, so the person holding it
 * does not have to look up at the projector to know where they are.
 *
 * Off until the operator turns it on in Settings, because listening on the
 * network makes Windows ask about the firewall.
 *
 * Nobody controls Vea by knowing the address. A device joins by scanning a
 * short-lived code from Settings, which hands it a cookie of its own, and the
 * operator chose how long it lasts: until Vea closes, until midnight, or until
 * someone removes it — a tablet that lives on stage keeps working week after
 * week. Settings lists every device and can remove any of them.
 *
 * The playback engine lives in the control window, so a button press is handed
 * to it as a command, and the control window sends back what the page shows.
 * A search typed on the phone is answered by the control window too, from the
 * same hymnal and Bibles, so nothing is copied to the phone.
 */

import { app } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import {
  CH,
  REMOTE_COMMANDS,
  type RemoteCommand,
  type RemoteDevice,
  type RemoteInfo,
  type RemotePairing,
  type RemotePick,
  type RemoteRequest,
  type RemoteSearchResult,
  type RemoteSendResult,
  type RemoteScope,
  type RemoteStatus,
} from '../shared/ipc';
import { appendErrorLog } from './store';
import { getControlWindow } from './windows';
import { remotePage, noticePage } from './remotePage';

/** Fixed when free, so the address saved on a tablet keeps working. */
const PREFERRED_PORT = 4316;
/** How long a code on screen lets new devices join. */
const PAIRING_MS = 10 * 60_000;
const COOKIE = 'vea_device';
const SCOPES: RemoteScope[] = ['service', 'day', 'always'];

let server: http.Server | null = null;
let port: number | null = null;
let lastError: string | undefined;
let status: RemoteStatus = {
  live: '',
  text: '',
  position: null,
  next: null,
  nextText: null,
  nextPosition: null,
  staged: null,
  black: false,
  order: null,
  slides: null,
  startedAt: null,
  now: 0,
};
let heartbeat: ReturnType<typeof setInterval> | null = null;

// ── Devices ─────────────────────────────────────────────────────────────────

interface Device extends Omit<RemoteDevice, 'online'> {
  /** sha256 of the cookie, so the file on disk cannot be replayed. */
  tokenHash: string;
}

/** Open event streams, by device id. */
const streams = new Map<http.ServerResponse, string>();
let devices: Device[] | null = null;

function devicesFile(): string {
  return path.join(app.getPath('userData'), 'remote-devices.json');
}

function hash(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function allDevices(): Device[] {
  if (devices) return devices;
  devices = [];
  try {
    const raw = JSON.parse(fs.readFileSync(devicesFile(), 'utf8')) as unknown;
    if (Array.isArray(raw)) {
      for (const d of raw as Partial<Device>[]) {
        if (
          typeof d.id === 'string' &&
          typeof d.tokenHash === 'string' &&
          typeof d.name === 'string' &&
          (d.scope === 'day' || d.scope === 'always')
        ) {
          devices.push({
            id: d.id,
            tokenHash: d.tokenHash,
            name: d.name.slice(0, 60),
            kind: d.kind === 'phone' || d.kind === 'tablet' ? d.kind : 'computer',
            scope: d.scope,
            pairedAt: Number(d.pairedAt) || Date.now(),
            expiresAt: typeof d.expiresAt === 'number' ? d.expiresAt : null,
            lastSeen: Number(d.lastSeen) || 0,
          });
        }
      }
    }
  } catch {
    // No file yet, or unreadable: start with no devices.
  }
  return devices;
}

/** 'service' devices end with Vea, so only the others are written down. */
function saveDevices(): void {
  const keep = allDevices().filter((d) => d.scope !== 'service');
  try {
    const file = devicesFile();
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(keep, null, 2), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
  } catch (err) {
    appendErrorLog('could not save remote devices', String(err));
  }
}

function expired(d: Device, now = Date.now()): boolean {
  return d.expiresAt !== null && d.expiresAt <= now;
}

/** Drop expired devices and close their pages. */
function sweep(): void {
  const before = allDevices().length;
  const gone = allDevices().filter((d) => expired(d));
  if (gone.length === 0) return;
  devices = allDevices().filter((d) => !expired(d));
  for (const d of gone) disconnect(d.id, 'expired');
  if (devices.length !== before) saveDevices();
}

function disconnect(id: string, reason: 'removed' | 'expired'): void {
  for (const [res, owner] of streams) {
    if (owner !== id) continue;
    res.write(`event: bye\ndata: ${reason}\n\n`);
    res.end();
    streams.delete(res);
  }
}

function endOfToday(): number {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

/** A name the operator recognises, from what the browser says it is. */
function describeAgent(agent: string): Pick<Device, 'name' | 'kind'> {
  const ua = agent.toLowerCase();
  if (ua.includes('iphone')) return { name: 'iPhone', kind: 'phone' };
  if (ua.includes('ipad')) return { name: 'iPad', kind: 'tablet' };
  if (ua.includes('android')) {
    return ua.includes('mobile')
      ? { name: 'Teléfono Android', kind: 'phone' }
      : { name: 'Tableta Android', kind: 'tablet' };
  }
  if (ua.includes('cros')) return { name: 'Chromebook', kind: 'computer' };
  if (ua.includes('windows')) return { name: 'Computadora Windows', kind: 'computer' };
  // iPads ask for the desktop site and say Macintosh; the page corrects this
  // once it can count touch points.
  if (ua.includes('macintosh')) return { name: 'Mac', kind: 'computer' };
  if (ua.includes('linux')) return { name: 'Computadora Linux', kind: 'computer' };
  return { name: 'Dispositivo', kind: 'computer' };
}

function uniqueName(base: string): string {
  const taken = new Set(allDevices().map((d) => d.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
}

function cookieToken(req: http.IncomingMessage): string | null {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=') || null;
  }
  return null;
}

function deviceFor(req: http.IncomingMessage): Device | null {
  const token = cookieToken(req);
  if (!token) return null;
  const h = hash(token);
  const device = allDevices().find((d) => d.tokenHash === h);
  if (!device || expired(device)) return null;
  device.lastSeen = Date.now();
  return device;
}

function publicDevice(d: Device): RemoteDevice {
  const { tokenHash: _hash, ...rest } = d;
  return { ...rest, online: [...streams.values()].includes(d.id) };
}

// ── Pairing ─────────────────────────────────────────────────────────────────

const codes = new Map<string, { scope: RemoteScope; expiresAt: number }>();

function freshCode(scope: RemoteScope): { code: string; expiresAt: number } {
  const now = Date.now();
  for (const [code, entry] of codes) {
    if (entry.expiresAt <= now) codes.delete(code);
    // Reuse a code with time left, so the one on screen keeps matching.
    else if (entry.scope === scope && entry.expiresAt - now > 2 * 60_000) return { code, ...entry };
  }
  const code = crypto.randomBytes(6).toString('base64url');
  const expiresAt = now + PAIRING_MS;
  codes.set(code, { scope, expiresAt });
  return { code, expiresAt };
}

export function pairDevice(scope: unknown): RemotePairing | null {
  if (!server || port === null) return null;
  if (!SCOPES.includes(scope as RemoteScope)) return null;
  const s = scope as RemoteScope;
  const { code, expiresAt } = freshCode(s);
  return { scope: s, expiresAt, urls: lanAddresses().map((ip) => `http://${ip}:${port}/pair/${code}`) };
}

function join(req: http.IncomingMessage, res: http.ServerResponse, code: string): void {
  const entry = codes.get(code);
  if (!entry || entry.expiresAt <= Date.now()) {
    page(res, 410, noticePage('Este código ya venció', 'En Vea, abra Configuración › Control remoto y escanee el código nuevo.'));
    return;
  }

  // Scanning again from a device that already joined updates it instead of
  // adding a second copy.
  const existing = deviceFor(req);
  if (existing) devices = allDevices().filter((d) => d.id !== existing.id);

  const token = crypto.randomBytes(24).toString('base64url');
  const described = describeAgent(String(req.headers['user-agent'] ?? ''));
  const now = Date.now();
  const device: Device = {
    id: crypto.randomBytes(6).toString('hex'),
    tokenHash: hash(token),
    name: existing?.name ?? uniqueName(described.name),
    kind: existing?.kind ?? described.kind,
    scope: entry.scope,
    pairedAt: now,
    expiresAt: entry.scope === 'day' ? endOfToday() : null,
    lastSeen: now,
  };
  allDevices().push(device);
  saveDevices();

  // The cookie outlives the device on purpose for 'service': Vea forgets the
  // device when it closes, which is what actually ends it.
  const maxAge =
    entry.scope === 'day' ? Math.ceil((endOfToday() - now) / 1000) : 400 * 24 * 3600;
  res.writeHead(303, {
    'Set-Cookie': `${COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict`,
    Location: '/',
  });
  res.end();
}

export function forgetDevice(id: unknown): RemoteInfo {
  if (id === 'all') {
    for (const d of allDevices()) disconnect(d.id, 'removed');
    devices = [];
  } else if (typeof id === 'string') {
    disconnect(id, 'removed');
    devices = allDevices().filter((d) => d.id !== id);
  }
  saveDevices();
  return remoteInfo();
}

export function renameDevice(id: unknown, name: unknown): RemoteInfo {
  const device = allDevices().find((d) => d.id === id);
  const clean = typeof name === 'string' ? name.trim().slice(0, 60) : '';
  if (device && clean) {
    device.name = clean;
    saveDevices();
  }
  return remoteInfo();
}

// ── Addresses ───────────────────────────────────────────────────────────────

/** This computer's IPv4 addresses, home and church networks first. */
export function lanAddresses(): string[] {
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
  sweep();
  const list = allDevices()
    .map(publicDevice)
    .sort((a, b) => Number(b.online) - Number(a.online) || b.pairedAt - a.pairedAt);
  return { enabled: !!server, devices: list, error: server ? undefined : lastError };
}

// ── Commands and status ─────────────────────────────────────────────────────

function isCommand(value: string): value is RemoteCommand {
  return (REMOTE_COMMANDS as readonly string[]).includes(value) || /^(cue|slide):\d+$/.test(value);
}

function text(value: unknown, max = 200): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function place(value: unknown): { index: number; total: number } | null {
  const p = value as Record<string, unknown> | null | undefined;
  return p && Number.isInteger(p.index) && Number.isInteger(p.total)
    ? { index: p.index as number, total: p.total as number }
    : null;
}

function index(value: unknown): number {
  return Number.isInteger(value) ? (value as number) : -1;
}

function order(value: unknown): RemoteStatus['order'] {
  const o = value as Record<string, unknown> | null | undefined;
  if (!o || !Array.isArray(o.items)) return null;
  return {
    title: text(o.title, 120),
    current: index(o.current),
    items: (o.items as unknown[]).slice(0, 200).map((item) => {
      const i = (item ?? {}) as Record<string, unknown>;
      return { title: text(i.title, 120), kind: text(i.kind, 20), skipped: i.skipped === true };
    }),
  };
}

function slides(value: unknown): RemoteStatus['slides'] {
  const o = value as Record<string, unknown> | null | undefined;
  if (!o || !Array.isArray(o.items)) return null;
  return { current: index(o.current), items: (o.items as unknown[]).slice(0, 500).map((t) => text(t, 120)) };
}

/** From the control window, so checked like any other IPC argument. */
export function setRemoteStatus(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  const v = value as Record<string, unknown>;
  status = {
    live: text(v.live),
    text: text(v.text, 600),
    position: place(v.position),
    next: typeof v.next === 'string' ? text(v.next) : null,
    nextText: typeof v.nextText === 'string' ? text(v.nextText, 600) : null,
    nextPosition: place(v.nextPosition),
    staged: typeof v.staged === 'string' ? text(v.staged) : null,
    black: v.black === true,
    order: order(v.order),
    slides: slides(v.slides),
    startedAt: typeof v.startedAt === 'number' ? v.startedAt : null,
    now: typeof v.now === 'number' ? v.now : Date.now(),
  };
  const frame = `data: ${JSON.stringify({ ...status, now: Date.now() })}\n\n`;
  for (const res of streams.keys()) res.write(frame);
}

// ── Search and send ─────────────────────────────────────────────────────────

const TRACKS = ['none', 'instrumental', 'sung'] as const;
const pending = new Map<number, (reply: unknown) => void>();
let nextRequest = 1;

/** Ask the control window, which holds the hymnal and the Bibles. Null when it does not answer. */
function ask(request: RemoteRequest, timeoutMs: number): Promise<unknown> {
  const control = getControlWindow();
  if (!control) return Promise.resolve(null);
  const id = nextRequest++;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve(null);
    }, timeoutMs);
    pending.set(id, (reply) => {
      clearTimeout(timer);
      pending.delete(id);
      resolve(reply);
    });
    control.webContents.send(CH.remoteRequest, id, request);
  });
}

/** The control window's answer to `ask`. */
export function remoteReply(id: unknown, reply: unknown): void {
  if (typeof id === 'number') pending.get(id)?.(reply);
}

function verse(value: unknown): RemoteSearchResult['passage'] {
  const v = value as Record<string, unknown> | null | undefined;
  if (!v || typeof v.ref !== 'string' || !REF.test(v.ref)) return null;
  return { ref: v.ref, label: text(v.label, 80), text: text(v.text, 600) };
}

/** From the control window, so checked like any other IPC argument. */
function searchResult(value: unknown): RemoteSearchResult | null {
  const v = value as Record<string, unknown> | null | undefined;
  if (!v || typeof v !== 'object') return null;
  const list = (x: unknown, max: number) => (Array.isArray(x) ? x.slice(0, max) : []);
  return {
    passage: verse(v.passage),
    hymns: list(v.hymns, 40).flatMap((item) => {
      const h = (item ?? {}) as Record<string, unknown>;
      return Number.isInteger(h.number) ? [{ number: h.number as number, title: text(h.title, 120), line: text(h.line, 160) }] : [];
    }),
    verses: list(v.verses, 20).flatMap((item) => {
      const hit = verse(item);
      return hit ? [hit] : [];
    }),
    track: (TRACKS as readonly unknown[]).includes(v.track) ? (v.track as RemoteSearchResult['track']) : 'none',
    versions: list(v.versions, 4).map((x) => text(x, 20)),
  };
}

/** "<book>:<chapter>:<verses>", the way a Bible cue stores its reference. */
const REF = /^\d{1,2}:\d{1,3}:[\d,\-]{0,120}$/;

function pick(value: unknown): RemotePick | null {
  const v = value as Record<string, unknown> | null | undefined;
  if (!v || typeof v !== 'object') return null;
  if (v.kind === 'hymn' && Number.isInteger(v.number) && (v.number as number) > 0 && (v.number as number) < 10000) {
    const track = (TRACKS as readonly unknown[]).includes(v.track) ? (v.track as RemoteSearchResult['track']) : 'none';
    return { kind: 'hymn', number: v.number as number, track };
  }
  if (v.kind === 'bible' && typeof v.ref === 'string' && REF.test(v.ref)) return { kind: 'bible', ref: v.ref };
  return null;
}

/** A small JSON body, or null when it is too big or not JSON. */
function readJson(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve) => {
    let body = '';
    let tooBig = false;
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => {
      // Read to the end and drop it, so the phone still gets an answer.
      if (tooBig) return;
      body += chunk;
      if (body.length > 2048) {
        tooBig = true;
        body = '';
      }
    });
    req.on('end', () => {
      if (tooBig) return resolve(null);
      try {
        resolve(JSON.parse(body));
      } catch {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

function json(res: http.ServerResponse, value: unknown): void {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

async function search(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const body = (await readJson(req)) as Record<string, unknown> | null;
  const query = typeof body?.q === 'string' ? body.q.trim().slice(0, 80) : '';
  const result = searchResult(await ask({ type: 'search', query }, 8000));
  if (!result) {
    res.writeHead(503).end();
    return;
  }
  json(res, result);
}

async function sendPick(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const chosen = pick(await readJson(req));
  if (!chosen) {
    res.writeHead(400).end();
    return;
  }
  const reply = (await ask({ type: 'send', pick: chosen }, 8000)) as Record<string, unknown> | null;
  const result: RemoteSendResult = {
    result: reply?.result === 'sent' || reply?.result === 'staged' ? reply.result : 'failed',
    label: text(reply?.label, 160),
  };
  if (!reply) {
    res.writeHead(503).end();
    return;
  }
  json(res, result);
}

// ── Server ──────────────────────────────────────────────────────────────────

/** IBM Plex Sans as Vite bundled it, found by name since the file is hashed. */
export function plexFile(weight: string): string | null {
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

function page(res: http.ServerResponse, code: number, html: string): void {
  res.writeHead(code, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy':
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; font-src 'self'",
  });
  res.end(html);
}

function handle(req: http.IncomingMessage, res: http.ServerResponse): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  const url = new URL(req.url ?? '/', 'http://vea');
  const parts = url.pathname.split('/').filter(Boolean);
  const get = req.method === 'GET';

  // The control window's own type, so the page reads like the rest of Vea.
  if (get && parts[0] === 'font' && (parts[1] === '400' || parts[1] === '600') && parts.length === 2) {
    const file = plexFile(parts[1]);
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'max-age=604800');
    res.writeHead(200, { 'Content-Type': 'font/woff2' });
    fs.createReadStream(file).pipe(res);
    return;
  }

  if (get && parts[0] === 'pair' && parts.length === 2) {
    join(req, res, parts[1]);
    return;
  }

  const device = deviceFor(req);

  if (get && parts.length === 0) {
    if (device) page(res, 200, remotePage());
    else page(res, 401, noticePage('Este dispositivo no está conectado', 'En Vea, abra Configuración › Control remoto y escanee el código con este dispositivo.'));
    return;
  }

  if (!device) {
    res.writeHead(401).end();
    return;
  }

  if (get && parts[0] === 'events' && parts.length === 1) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      Connection: 'keep-alive',
    });
    res.write(`retry: 2000\nevent: hello\ndata: ${JSON.stringify({ name: device.name, scope: device.scope, expiresAt: device.expiresAt })}\n\n`);
    res.write(`data: ${JSON.stringify({ ...status, now: Date.now() })}\n\n`);
    streams.set(res, device.id);
    req.on('close', () => streams.delete(res));
    return;
  }

  // An iPad that asked for the desktop site said it was a Mac.
  if (req.method === 'POST' && parts[0] === 'touch' && parts.length === 1) {
    req.resume();
    if (device.kind === 'computer' && device.name.startsWith('Mac')) {
      device.kind = 'tablet';
      device.name = uniqueName('iPad');
      saveDevices();
    }
    res.writeHead(204).end();
    return;
  }

  if (req.method === 'POST' && parts[0] === 'search' && parts.length === 1) {
    void search(req, res);
    return;
  }

  if (req.method === 'POST' && parts[0] === 'send' && parts.length === 1) {
    void sendPick(req, res);
    return;
  }

  // A button (/cmd/next) or a jump (/cmd/cue/3, /cmd/slide/7).
  const command =
    parts.length === 2
      ? parts[1]
      : parts.length === 3 && (parts[1] === 'cue' || parts[1] === 'slide') && /^\d{1,3}$/.test(parts[2])
        ? `${parts[1]}:${Number(parts[2])}`
        : '';
  if (req.method === 'POST' && parts[0] === 'cmd' && command && isCommand(command)) {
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
    srv.on('error', (err) => appendErrorLog('remote server error', String(err)));
    heartbeat = setInterval(() => {
      sweep();
      for (const res of streams.keys()) res.write(': ping\n\n');
    }, 15_000);
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    appendErrorLog('remote failed to start', lastError);
    srv.close();
  }
  return remoteInfo();
}

export function stopRemote(): RemoteInfo {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  for (const res of streams.keys()) res.end();
  streams.clear();
  codes.clear();
  server?.close();
  server = null;
  port = null;
  return remoteInfo();
}
