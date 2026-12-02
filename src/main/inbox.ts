/**
 * Files church members send from home for a service.
 *
 * Members open the church's link (vea.valdezapps.com/enviar/#CODE), give their
 * name and the service's date, and send a presentation, video or picture. It
 * waits in the church's mailbox on Vea's server (deploy/web/inbox/inbox.py)
 * until this copy of Vea, holding the mailbox's key, fetches it into
 * `userData/received/<date>/` and deletes it there. The control window then
 * adds it to the library as a received file for that day, which is what puts
 * it under the program planned for that date.
 *
 * Fetched files wait in `pending` (on disk, in inbox.json) until the control
 * window says it has them, so one that arrives while Vea is starting is not
 * lost. VEA_INBOX_URL points it at another server for testing.
 */

import { app, net } from 'electron';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { CH, type InboxFile, type InboxInfo } from '../shared/ipc';
import { appendErrorLog } from './store';
import { getControlWindow } from './windows';

const INBOX_URL = 'https://vea.valdezapps.com/enviar/api/';
const POLL_MS = 5 * 60_000;
const EXT = new Set([
  'pptx', 'ppsx', 'pptm', 'odp', 'ppt', 'pps', 'pdf',
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'mp4', 'm4v', 'mov', 'webm',
]);

interface InboxConfig {
  key: string | null;
  church: string | null;
  code: string | null;
  lastCheck: string | null;
  pending: InboxFile[];
}

interface ServerFile {
  id: string;
  nombre: string;
  fecha: string;
  nota: string;
  archivo: string;
  tamano: number;
}

let config: InboxConfig = { key: null, church: null, code: null, lastCheck: null, pending: [] };
let lastError: string | null = null;
let busy: Promise<InboxInfo> | null = null;
let timer: NodeJS.Timeout | null = null;

function base(): string {
  const url = (process.env.VEA_INBOX_URL ?? INBOX_URL).trim();
  return url.endsWith('/') ? url : `${url}/`;
}

function configFile(): string {
  return path.join(app.getPath('userData'), 'inbox.json');
}

function save(): void {
  try {
    const file = configFile();
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(config, null, 2));
    fs.renameSync(`${file}.tmp`, file);
  } catch (err) {
    appendErrorLog('could not save inbox.json', String(err));
  }
}

function isFile(value: unknown): value is InboxFile {
  const f = value as InboxFile;
  return !!f && typeof f.id === 'string' && typeof f.path === 'string' && typeof f.name === 'string';
}

export function startInbox(): void {
  try {
    const raw = JSON.parse(fs.readFileSync(configFile(), 'utf8')) as Partial<InboxConfig>;
    config = {
      key: typeof raw.key === 'string' && raw.key ? raw.key : null,
      church: typeof raw.church === 'string' ? raw.church : null,
      code: typeof raw.code === 'string' ? raw.code : null,
      lastCheck: typeof raw.lastCheck === 'string' ? raw.lastCheck : null,
      pending: Array.isArray(raw.pending) ? raw.pending.filter(isFile) : [],
    };
  } catch {
    /* never connected */
  }
  if (config.key) schedule(15_000);
}

function schedule(ms = POLL_MS): void {
  if (timer) clearTimeout(timer);
  timer = config.key ? setTimeout(() => void checkInbox(), ms) : null;
}

export function inboxInfo(): InboxInfo {
  const link = config.code ? `${new URL('/enviar/', base()).toString()}#${config.code}` : null;
  return {
    connected: !!config.key,
    church: config.church,
    code: config.code,
    link,
    lastCheck: config.lastCheck,
    error: lastError,
    busy: !!busy,
  };
}

function tell(): void {
  getControlWindow()?.webContents.send(CH.inboxInfo, inboxInfo());
}

/** Connect with the mailbox's key: right only when the server knows it. */
export async function connectInbox(raw: unknown): Promise<InboxInfo> {
  const key = typeof raw === 'string' ? raw.replace(/\s+/g, '') : '';
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(key)) {
    lastError = 'Esa clave no está completa. Cópiela otra vez, entera.';
    return inboxInfo();
  }
  const before = { ...config };
  await busy;
  config = { ...config, key, church: null, code: null };
  const info = await checkInbox();
  if (!config.code) {
    // The server did not take it: keep what was there before.
    config = { ...before, pending: config.pending };
    save();
    schedule();
    return { ...inboxInfo(), error: info.error };
  }
  return info;
}

export function disconnectInbox(): InboxInfo {
  config = { key: null, church: null, code: null, lastCheck: null, pending: config.pending };
  lastError = null;
  save();
  schedule();
  return inboxInfo();
}

/** Files fetched and not yet in the library. */
export function inboxPending(): InboxFile[] {
  return config.pending;
}

/** The control window has these in its library now. */
export function ackInbox(ids: unknown): void {
  if (!Array.isArray(ids)) return;
  const done = new Set(ids.filter((id): id is string => typeof id === 'string'));
  const left = config.pending.filter((f) => !done.has(f.id));
  if (left.length !== config.pending.length) {
    config.pending = left;
    save();
  }
}

export function checkInbox(): Promise<InboxInfo> {
  if (!busy) {
    busy = run().finally(() => {
      busy = null;
      schedule();
      tell();
    });
    tell();
  }
  return busy;
}

async function run(): Promise<InboxInfo> {
  const key = config.key;
  if (!key) return inboxInfo();
  const headers = { 'X-Vea-Buzon': key };
  try {
    const res = await net.fetch(new URL('recibidos', base()).toString(), { headers, cache: 'no-store' });
    if (res.status === 401) {
      config.church = null;
      config.code = null;
      lastError = 'El servidor no reconoce esta clave. Pida una nueva a quien administra Vea.';
      return inboxInfo();
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = (await res.json()) as { nombre?: string; codigo?: string; archivos?: ServerFile[] };
    config.church = typeof list.nombre === 'string' ? list.nombre : '';
    config.code = typeof list.codigo === 'string' ? list.codigo : null;
    lastError = null;

    const fetched: InboxFile[] = [];
    for (const file of Array.isArray(list.archivos) ? list.archivos : []) {
      if (config.key !== key) break; // disconnected meanwhile
      const got = await fetchOne(file, headers);
      if (got) fetched.push(got);
    }
    config.lastCheck = new Date().toISOString();
    if (fetched.length > 0) {
      config.pending = [...config.pending, ...fetched];
      getControlWindow()?.webContents.send(CH.inboxFiles, fetched);
    }
  } catch (err) {
    lastError = 'No se pudo revisar el buzón. Se volverá a intentar en unos minutos.';
    appendErrorLog('inbox check failed', String(err));
  } finally {
    save();
  }
  return inboxInfo();
}

/** Download one file, then delete it on the server. Null when it could not be. */
async function fetchOne(file: ServerFile, headers: Record<string, string>): Promise<InboxFile | null> {
  if (typeof file.id !== 'string' || !/^[A-Za-z0-9_-]{16,40}$/.test(file.id)) return null;
  if (config.pending.some((f) => f.id === file.id)) return null;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(file.fecha) ? file.fecha : 'sin-fecha';
  const dir = path.join(app.getPath('userData'), 'received', day);
  const target = freePath(dir, String(file.archivo ?? ''));
  if (!target) return null;
  const partial = `${target}.part`;
  const url = new URL(`recibidos/${file.id}`, base()).toString();
  try {
    fs.mkdirSync(dir, { recursive: true });
    const res = await net.fetch(url, { headers, cache: 'no-store' });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body as never), fs.createWriteStream(partial));
    if (typeof file.tamano === 'number' && fs.statSync(partial).size !== file.tamano) {
      throw new Error('size mismatch');
    }
    fs.renameSync(partial, target);
  } catch (err) {
    fs.rmSync(partial, { force: true });
    appendErrorLog(`inbox download failed (${file.id})`, String(err));
    return null;
  }
  try {
    await net.fetch(url, { method: 'DELETE', headers });
  } catch (err) {
    // It is here; the server forgets it on its own after the date.
    appendErrorLog(`inbox delete failed (${file.id})`, String(err));
  }
  return {
    id: file.id,
    path: target,
    name: path.basename(target),
    from: String(file.nombre ?? '').slice(0, 60) || 'Miembro',
    forDate: day === 'sin-fecha' ? '' : day,
    note: String(file.nota ?? '').slice(0, 200),
  };
}

/** The file's own name, made safe for any disk, and not taken. */
function freePath(dir: string, raw: string): string | null {
  const base = path.basename(raw.replace(/\\/g, '/'));
  const ext = path.extname(base).slice(1).toLowerCase();
  if (!EXT.has(ext)) return null;
  const stem =
    base
      .slice(0, -(ext.length + 1))
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 100) || 'archivo';
  for (let n = 1; ; n++) {
    const file = path.join(dir, `${n === 1 ? stem : `${stem} (${n})`}.${ext}`);
    if (!fs.existsSync(file) && !fs.existsSync(`${file}.part`)) return file;
  }
}
