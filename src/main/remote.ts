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
import https from 'https';
import tls from 'tls';
import os from 'os';
import path from 'path';
import {
  CH,
  REMOTE_COMMANDS,
  type GuestStatus,
  type RemoteCommand,
  type RemoteDevice,
  type RemoteReceived,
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
import { pinPage, sharePage } from './sharePage';
import { screenPage } from './screenPage';
import { stagePage } from './stagePage';
import {
  endAllShares,
  endSharesOf,
  openShare,
  presenterLeft,
  stopShare,
  pingPresenters,
  presenterOffer,
  screenOnAir,
} from './screenShare';
import { tlsFor } from './tlsCert';

/** Fixed when free, so the address saved on a tablet keeps working. */
const PREFERRED_PORT = 4316;
/**
 * The same pages over HTTPS, for sharing a screen: browsers only allow it from
 * a secure page. The plain port stays for everything else, so sending a file
 * never meets a certificate warning.
 */
const PREFERRED_TLS_PORT = 4317;
/** Set on the HTTPS port only, from a one-time ticket the plain page hands over. */
const SCREEN_COOKIE = 'vea_screen';
/** How long a code on screen lets new devices join. */
const PAIRING_MS = 10 * 60_000;
const COOKIE = 'vea_device';
const SCOPES: RemoteScope[] = ['service', 'day', 'always'];
/** A sermon PowerPoint with video in it can be large; a phone on Wi-Fi sends 200 MB in about a minute. */
const MAX_UPLOAD = 200 * 1024 * 1024;
/** What a presenter can send: what Vea can show as slides or a picture. */
const SHARE_EXT = new Set(['pdf', 'pptx', 'ppt', 'pptm', 'ppsx', 'pps', 'odp', 'jpg', 'jpeg', 'png', 'webp', 'gif']);

let server: http.Server | null = null;
let port: number | null = null;
let tlsServer: https.Server | null = null;
let tlsPort: number | null = null;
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
  partStartedAt: null,
  now: 0,
  source: null,
};
/** What was on screen when `partStartedAt` was set. */
let partKey = '';
let heartbeat: ReturnType<typeof setInterval> | null = null;

// ── Devices ─────────────────────────────────────────────────────────────────

interface Device extends Omit<RemoteDevice, 'online'> {
  /** sha256 of the cookie, so the file on disk cannot be replayed. */
  tokenHash: string;
}

/** Files presenters sent today, by path, and the device that sent each. */
const received = new Map<string, { deviceId: string; name: string; at: number }>();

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
            ...(d.role === 'guest'
              ? { role: 'guest' as const, canPage: d.canPage === true, sender: typeof d.sender === 'string' ? d.sender.slice(0, 60) : undefined }
              : {}),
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
  endSharesOf(id);
  for (const [token, owner] of screenSessions) if (owner === id) screenSessions.delete(token);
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

function cookieToken(req: http.IncomingMessage, name = COOKIE): string | null {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=') || null;
  }
  return null;
}

// ── Screen sessions ─────────────────────────────────────────────────────────

/**
 * The HTTPS page is another origin to the browser, so the device's cookie may
 * not reach it. The plain page asks for a ticket, good once and for a minute,
 * and opens the secure page with it; that page trades it for a cookie of its
 * own, which lasts until Vea or the browser closes.
 */
const tickets = new Map<string, { deviceId: string; expiresAt: number }>();
/** sha256 of each screen cookie → device id. */
const screenSessions = new Map<string, string>();

function deviceFor(req: http.IncomingMessage): Device | null {
  const token = cookieToken(req);
  const screen = cookieToken(req, SCREEN_COOKIE);
  let device: Device | undefined;
  if (token) {
    const h = hash(token);
    device = allDevices().find((d) => d.tokenHash === h);
  }
  if (!device && screen) {
    const id = screenSessions.get(hash(screen));
    device = id ? allDevices().find((d) => d.id === id) : undefined;
  }
  if (!device || expired(device)) return null;
  device.lastSeen = Date.now();
  return device;
}

/** The secure page's address on the same IP the presenter typed. */
function secureUrl(req: http.IncomingMessage, device: Device): string | null {
  if (!tlsServer || tlsPort === null) return null;
  const now = Date.now();
  for (const [t, entry] of tickets) if (entry.expiresAt <= now) tickets.delete(t);
  const ticket = crypto.randomBytes(18).toString('base64url');
  tickets.set(ticket, { deviceId: device.id, expiresAt: now + 60_000 });
  const typed = String(req.headers.host ?? '').replace(/:\d+$/, '');
  const known = [...lanAddresses(), 'localhost', '127.0.0.1'];
  const host = known.includes(typed) ? typed : lanAddresses()[0] ?? 'localhost';
  return `https://${host}:${tlsPort}/pantalla?t=${ticket}`;
}

/** GET /pantalla?t=…: a ticket from the plain page becomes this page's cookie. */
function redeem(res: http.ServerResponse, ticket: string): void {
  const entry = tickets.get(ticket);
  tickets.delete(ticket);
  const device = entry && entry.expiresAt > Date.now() ? allDevices().find((d) => d.id === entry.deviceId) : undefined;
  if (!device || expired(device)) {
    page(res, 410, noticePage('Este enlace ya venció', 'Vuelva a la página de Vea en la otra pestaña y pulse “Compartir mi pantalla” otra vez.'));
    return;
  }
  const token = crypto.randomBytes(24).toString('base64url');
  screenSessions.set(hash(token), device.id);
  // Lax, not Strict: the presenter arrives from the plain page, which to the
  // browser is another site, and a Strict cookie set on that arrival would be
  // withheld from the redirect it is set on.
  res.writeHead(303, {
    'Set-Cookie': `${SCREEN_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax`,
    Location: '/pantalla',
  });
  res.end();
}

function publicDevice(d: Device): RemoteDevice {
  const { tokenHash: _hash, ...rest } = d;
  return { ...rest, online: [...streams.values()].includes(d.id) };
}

// ── Pairing ─────────────────────────────────────────────────────────────────

/**
 * A code joins a device as a remote, or as a guest: a presenter who may only
 * send files, and page through them while one is on screen if the operator
 * allowed it.
 */
interface Code {
  scope: RemoteScope;
  role: 'control' | 'guest';
  canPage: boolean;
  expiresAt: number;
  /** Guest codes only: four digits a presenter types on a laptop, which has no camera to scan with. */
  pin?: string;
  /** Wrong PINs typed against this code; at PIN_TRIES it is withdrawn and a new one shown. */
  misses?: number;
}
const codes = new Map<string, Code>();
const PIN_TRIES = 5;

function freshPin(): string {
  const taken = new Set([...codes.values()].map((c) => c.pin));
  for (;;) {
    const pin = String(crypto.randomInt(0, 10_000)).padStart(4, '0');
    if (!taken.has(pin)) return pin;
  }
}

function freshCode(
  scope: RemoteScope,
  role: Code['role'] = 'control',
  canPage = false,
): { code: string; expiresAt: number; pin?: string } {
  const now = Date.now();
  for (const [code, entry] of codes) {
    if (entry.expiresAt <= now) codes.delete(code);
    // Reuse a code with time left, so the one on screen keeps matching.
    else if (
      entry.scope === scope &&
      entry.role === role &&
      entry.canPage === canPage &&
      entry.expiresAt - now > 2 * 60_000
    )
      return { code, expiresAt: entry.expiresAt, pin: entry.pin };
  }
  const code = crypto.randomBytes(6).toString('base64url');
  const expiresAt = now + PAIRING_MS;
  const pin = role === 'guest' ? freshPin() : undefined;
  codes.set(code, { scope, role, canPage, expiresAt, pin });
  return { code, expiresAt, pin };
}

export function pairDevice(scope: unknown): RemotePairing | null {
  if (!server || port === null) return null;
  if (!SCOPES.includes(scope as RemoteScope)) return null;
  const s = scope as RemoteScope;
  const { code, expiresAt } = freshCode(s);
  return { scope: s, expiresAt, urls: lanAddresses().map((ip) => `http://${ip}:${port}/pair/${code}`) };
}

/** A code for a presenter's phone: send files today, and nothing else. */
export function pairGuest(canPage: unknown): RemotePairing | null {
  if (!server || port === null) return null;
  const { code, expiresAt, pin } = freshCode('day', 'guest', canPage === true);
  const ips = lanAddresses();
  return {
    scope: 'day',
    expiresAt,
    urls: ips.map((ip) => `http://${ip}:${port}/pair/${code}`),
    pin,
    typed: ips.map((ip) => `${ip}:${port}/subir`),
  };
}

/** POST /subir with `pin=1234`: the guest code with that PIN, if it is still up. */
function typedPin(req: http.IncomingMessage, res: http.ServerResponse): void {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (chunk: string) => {
    body += chunk;
    if (body.length > 200) req.destroy();
  });
  req.on('end', () => {
    const pin = (new URLSearchParams(body).get('pin') ?? '').replace(/\D/g, '');
    const now = Date.now();
    const found = [...codes.entries()].find(([, c]) => c.pin === pin && c.expiresAt > now);
    if (found) {
      join(req, res, found[0]);
      return;
    }
    // Every wrong PIN counts against every code on screen, so guessing gets
    // a few tries at most before the operator's screen shows a new one.
    for (const [code, c] of codes) {
      if (!c.pin) continue;
      c.misses = (c.misses ?? 0) + 1;
      if (c.misses >= PIN_TRIES) codes.delete(code);
    }
    page(res, 401, pinPage('Ese código no es el que muestra Vea. Revise los cuatro números en la pantalla del operador.'));
  });
}

function join(req: http.IncomingMessage, res: http.ServerResponse, code: string, landing: '/' | '/escenario' = '/'): void {
  const entry = codes.get(code);
  if (!entry || entry.expiresAt <= Date.now()) {
    page(res, 410, noticePage('Este código ya venció', 'En Vea, abra Configuración › Control remoto y escanee el código nuevo.'));
    return;
  }

  // Scanning again from a device that already joined updates it instead of
  // adding a second copy.
  // A remote that scans a presenter's code stays a remote: it can already do
  // more than a guest.
  const existing = deviceFor(req);
  if (existing && entry.role === 'guest' && existing.role !== 'guest') {
    res.writeHead(303, { Location: '/' });
    res.end();
    return;
  }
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
    ...(entry.role === 'guest' ? { role: 'guest' as const, canPage: entry.canPage, sender: existing?.sender } : {}),
  };
  allDevices().push(device);
  saveDevices();

  // The cookie outlives the device on purpose for 'service': Vea forgets the
  // device when it closes, which is what actually ends it.
  const maxAge =
    entry.scope === 'day' ? Math.ceil((endOfToday() - now) / 1000) : 400 * 24 * 3600;
  res.writeHead(303, {
    'Set-Cookie': `${COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict`,
    Location: entry.role === 'guest' ? '/' : landing,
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
  const nextOrder = order(v.order);
  const live = text(v.live);
  // A part starts when the program moves to another item, or, outside a
  // program, when something else goes on screen. Paging through a hymn's
  // stanzas is the same part.
  const key = nextOrder ? `${nextOrder.title}\u0000${nextOrder.current}` : live.replace(/\s*\(\d+\/\d+\)$/, '');
  if (key !== partKey) {
    partKey = key;
    status.partStartedAt = key ? Date.now() : null;
  }
  status = {
    live,
    text: text(v.text, 600),
    position: place(v.position),
    next: typeof v.next === 'string' ? text(v.next) : null,
    nextText: typeof v.nextText === 'string' ? text(v.nextText, 600) : null,
    nextPosition: place(v.nextPosition),
    staged: typeof v.staged === 'string' ? text(v.staged) : null,
    black: v.black === true,
    order: nextOrder,
    slides: slides(v.slides),
    startedAt: typeof v.startedAt === 'number' ? v.startedAt : null,
    partStartedAt: status.partStartedAt,
    now: typeof v.now === 'number' ? v.now : Date.now(),
    source: typeof v.source === 'string' ? v.source.slice(0, 2000) : null,
  };
  broadcast();
  screenOnAir(status.source, status.black);
}

/** What a remote shows: everything but the path of the file on screen. */
function controlFrame(): string {
  const { source: _source, ...rest } = status;
  return `data: ${JSON.stringify({ ...rest, now: Date.now() })}\n\n`;
}

/**
 * What a presenter's page shows: their own files, and where their file is when
 * it is the one on screen. Nothing of the rest of the service.
 */
function guestFrame(device: Device): string {
  const sent = [...received.entries()]
    .filter(([, r]) => r.deviceId === device.id)
    .sort((a, b) => a[1].at - b[1].at)
    .map(([, r]) => r.name);
  const mine = !!status.source && received.get(status.source)?.deviceId === device.id;
  const frame: GuestStatus = {
    sent,
    mine,
    title: mine ? status.live.replace(/\s*\(\d+\/\d+\)$/, '') : '',
    position: mine ? status.position : null,
    black: mine && status.black,
    canPage: mine && device.canPage === true,
  };
  return `data: ${JSON.stringify(frame)}\n\n`;
}

function frameFor(id: string): string | null {
  const device = allDevices().find((d) => d.id === id);
  if (!device) return null;
  return device.role === 'guest' ? guestFrame(device) : controlFrame();
}

function broadcast(): void {
  const control = controlFrame();
  for (const [res, id] of streams) {
    const device = allDevices().find((d) => d.id === id);
    if (device) res.write(device.role === 'guest' ? guestFrame(device) : control);
  }
}

function owns(device: Device): boolean {
  return !!status.source && received.get(status.source)?.deviceId === device.id;
}

// ── Files from presenters ───────────────────────────────────────────────────

function receivedDir(): string {
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return path.join(app.getPath('userData'), 'received', day);
}

/** The file's own name, made safe for any disk, and not taken. */
function freePath(dir: string, raw: string): string | null {
  const base = path.basename(raw.replace(/\\/g, '/'));
  const ext = path.extname(base).slice(1).toLowerCase();
  if (!SHARE_EXT.has(ext)) return null;
  const stem =
    base
      .slice(0, -(ext.length + 1))
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 100) || 'archivo';
  for (let n = 1; ; n++) {
    const file = path.join(dir, `${n === 1 ? stem : `${stem} (${n})`}.${ext}`);
    if (!fs.existsSync(file)) return file;
  }
}

function header(req: http.IncomingMessage, name: string, max: number): string {
  const raw = req.headers[name];
  if (typeof raw !== 'string') return '';
  try {
    return decodeURIComponent(raw).trim().slice(0, max);
  } catch {
    return '';
  }
}

function reply(res: http.ServerResponse, code: number, body: Record<string, unknown>): void {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

/** POST /upload: the body is the file, its name and the sender's in headers. */
function upload(req: http.IncomingMessage, res: http.ServerResponse, device: Device): void {
  const control = getControlWindow();
  if (!control) {
    req.resume();
    reply(res, 503, { error: 'Vea no está listo. Intente de nuevo en un momento.' });
    return;
  }
  const length = Number(req.headers['content-length']);
  if (!Number.isFinite(length) || length <= 0) {
    req.resume();
    reply(res, 411, { error: 'El archivo está vacío.' });
    return;
  }
  if (length > MAX_UPLOAD) {
    req.resume();
    reply(res, 413, { error: 'El archivo pasa de 200 MB. Guárdelo como PDF o envíe las imágenes por separado.' });
    return;
  }
  const name = header(req, 'x-file-name', 200);
  const dir = receivedDir();
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (err) {
    req.resume();
    appendErrorLog('could not create received folder', String(err));
    reply(res, 500, { error: 'Vea no pudo guardar el archivo.' });
    return;
  }
  const target = freePath(dir, name);
  if (!target) {
    req.resume();
    reply(res, 415, { error: 'Vea muestra PDF, PowerPoint e imágenes (JPG, PNG). Este archivo no es de ese tipo.' });
    return;
  }

  const sender = header(req, 'x-sender', 60);
  if (sender && sender !== device.sender) {
    device.sender = sender;
    saveDevices();
  }

  const partial = `${target}.part`;
  const out = fs.createWriteStream(partial, { flags: 'wx' });
  let got = 0;
  let failed = false;
  const fail = (code: number, message: string) => {
    if (failed) return;
    failed = true;
    out.destroy();
    fs.rm(partial, { force: true }, () => {});
    if (!res.headersSent) reply(res, code, { error: message });
  };
  req.on('data', (chunk: Buffer) => {
    got += chunk.length;
    if (got > length || got > MAX_UPLOAD) {
      fail(413, 'El archivo es más grande de lo que dijo el teléfono.');
      req.destroy();
    }
  });
  req.on('aborted', () => fail(400, 'Se cortó el envío.'));
  out.on('error', (err) => {
    appendErrorLog('could not save received file', String(err));
    fail(500, 'Vea no pudo guardar el archivo.');
  });
  out.on('finish', () => {
    if (failed) return;
    if (got !== length) {
      fail(400, 'Se cortó el envío.');
      return;
    }
    try {
      fs.renameSync(partial, target);
    } catch (err) {
      appendErrorLog('could not save received file', String(err));
      fail(500, 'Vea no pudo guardar el archivo.');
      return;
    }
    const shown = path.basename(target);
    received.set(target, { deviceId: device.id, name: shown, at: Date.now() });
    const file: RemoteReceived = { path: target, name: shown, from: device.sender || device.name };
    getControlWindow()?.webContents.send(CH.remoteReceived, file);
    reply(res, 200, { name: shown });
    for (const [stream, id] of streams) if (id === device.id) stream.write(guestFrame(device));
  });
  req.pipe(out);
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
function readJson(req: http.IncomingMessage, max = 2048): Promise<unknown> {
  return new Promise((resolve) => {
    let body = '';
    let tooBig = false;
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => {
      // Read to the end and drop it, so the phone still gets an answer.
      if (tooBig) return;
      body += chunk;
      if (body.length > max) {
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
    join(req, res, parts[1], url.searchParams.get('to') === 'escenario' ? '/escenario' : '/');
    return;
  }

  // A laptop has no camera to scan with: it types the address and the PIN.
  if (parts[0] === 'subir' && parts.length === 1) {
    if (get) {
      if (deviceFor(req)) {
        res.writeHead(303, { Location: '/' });
        res.end();
      } else page(res, 200, pinPage());
      return;
    }
    if (req.method === 'POST') {
      typedPin(req, res);
      return;
    }
  }

  if (get && parts[0] === 'pantalla' && parts.length === 1 && url.searchParams.has('t')) {
    redeem(res, url.searchParams.get('t') ?? '');
    return;
  }

  const device = deviceFor(req);

  if (get && parts[0] === 'pantalla' && parts.length === 1) {
    if (device && req.socket instanceof tls.TLSSocket) page(res, 200, screenPage(device.sender ?? ''));
    else if (device) {
      // Typed without https: send them to the secure page with a ticket.
      const to = secureUrl(req, device);
      res.writeHead(to ? 303 : 503, to ? { Location: to } : {});
      res.end();
    } else page(res, 401, noticePage('Esta computadora no está conectada', 'En Vea, el operador abre Recursos › Añadir › Desde un teléfono. Escriba aquí la dirección y el código que aparecen.'));
    return;
  }

  // The stage screen: what is on the projector, big, with no buttons.
  if (get && parts[0] === 'escenario' && parts.length === 1) {
    if (device && device.role !== 'guest') page(res, 200, stagePage());
    else page(res, 401, noticePage('Esta pantalla no está conectada', 'En Vea, abra Configuración › Control remoto y escanee el código con este dispositivo. Después abra Escenario.'));
    return;
  }

  if (get && parts.length === 0) {
    if (device) page(res, 200, device.role === 'guest' ? sharePage(device.kind === 'computer') : remotePage());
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
    res.write(
      `retry: 2000\nevent: hello\ndata: ${JSON.stringify({ name: device.name, scope: device.scope, expiresAt: device.expiresAt, sender: device.sender ?? '' })}\n\n`,
    );
    res.write(frameFor(device.id) ?? controlFrame());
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

  if (req.method === 'POST' && parts[0] === 'upload' && parts.length === 1) {
    upload(req, res, device);
    return;
  }

  // A presenter's screen: the ticket for the secure page, the stream that is
  // the share, and the offers that set up each window's picture.
  if (parts[0] === 'screen' && parts.length === 2) {
    if (req.method === 'POST' && parts[1] === 'open') {
      req.resume();
      // The name typed on the file page, which the secure page cannot read.
      const typed = (url.searchParams.get('name') ?? '').trim().slice(0, 60);
      if (typed && typed !== device.sender) {
        device.sender = typed;
        saveDevices();
      }
      const to = secureUrl(req, device);
      if (to) json(res, { url: to });
      else reply(res, 503, { error: 'Vea no pudo abrir la conexión segura. Pida al operador que reinicie Vea.' });
      return;
    }
    if (get && parts[1] === 'events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive' });
      const name = (url.searchParams.get('name') ?? '').trim() || device.sender || device.name;
      if (url.searchParams.get('name')?.trim() && name !== device.sender) {
        device.sender = name.slice(0, 60);
        saveDevices();
      }
      const share = openShare(device.id, name, res, url.searchParams.get('resume') ?? '');
      req.on('close', () => {
        if (!res.writableEnded) res.end();
        presenterLeft(share.id, res);
      });
      return;
    }
    if (req.method === 'POST' && parts[1] === 'stop') {
      void readJson(req).then((body) => {
        stopShare(device.id, (body as Record<string, unknown> | null)?.id);
        res.writeHead(204).end();
      });
      return;
    }
    if (req.method === 'POST' && parts[1] === 'offer') {
      void readJson(req, 64_000).then((body) => {
        res.writeHead(presenterOffer(device.id, body) ? 204 : 409).end();
      });
      return;
    }
  }

  // A presenter moves only their own file, only while it is on screen, and
  // only if the operator said so when showing the code.
  if (device.role === 'guest') {
    req.resume();
    const step = req.method === 'POST' && parts[0] === 'cmd' && parts.length === 2 ? parts[1] : '';
    if (step !== 'next' && step !== 'previous') {
      res.writeHead(404).end();
      return;
    }
    if (!device.canPage || !owns(device) || !status.position) {
      res.writeHead(403).end();
      return;
    }
    // A slide of the file on screen, never the next item: the end of their
    // presentation is where the operator takes over.
    const { index: at, total } = status.position;
    const to = step === 'next' ? at + 1 : at - 1;
    const control = getControlWindow();
    if (!control) {
      res.writeHead(503).end();
      return;
    }
    if (to >= 0 && to < total) control.webContents.send(CH.remoteCommand, `slide:${to}`);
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
      pingPresenters();
    }, 15_000);
    await startTls();
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    appendErrorLog('remote failed to start', lastError);
    srv.close();
  }
  return remoteInfo();
}

/** The HTTPS port, for screen sharing. Vea works without it; only that feature waits. */
async function startTls(): Promise<void> {
  const ips = lanAddresses();
  let srv: https.Server;
  try {
    srv = https.createServer(tlsFor(ips), handle);
  } catch (err) {
    appendErrorLog('remote https could not start', String(err));
    return;
  }
  // A browser that has not accepted the certificate yet drops the connection;
  // that is not Vea's error to log.
  srv.on('tlsClientError', () => {});
  try {
    let bound: number;
    try {
      bound = await listen(srv as unknown as http.Server, PREFERRED_TLS_PORT);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw err;
      bound = await listen(srv as unknown as http.Server, 0);
    }
    tlsServer = srv;
    tlsPort = bound;
    srv.on('error', (err) => appendErrorLog('remote https error', String(err)));
  } catch (err) {
    appendErrorLog('remote https failed to start', String(err));
    srv.close();
  }
}

export function stopRemote(): RemoteInfo {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  endAllShares();
  tickets.clear();
  screenSessions.clear();
  tlsServer?.close();
  tlsServer = null;
  tlsPort = null;
  for (const res of streams.keys()) res.end();
  streams.clear();
  codes.clear();
  server?.close();
  server = null;
  port = null;
  return remoteInfo();
}
