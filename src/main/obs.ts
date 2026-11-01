/**
 * OBS remote control, over obs-websocket 5 (built into OBS 28 and later).
 *
 * OBS usually runs on a separate streaming computer, so Vea connects to it over
 * the church network: start and stop the stream, and switch scenes. Nothing is
 * installed on the streaming computer beyond turning on OBS's own WebSocket
 * server (Tools › WebSocket Server Settings).
 *
 * The connection is kept up while it is wanted. If OBS is closed or the network
 * drops, Vea tries again every few seconds, so starting OBS after Vea (or
 * restarting it mid-service) needs nothing from the operator.
 */

import crypto from 'crypto';
import { CH, type ObsStatus, type ObsStreamState } from '../shared/ipc';
import { appendErrorLog } from './store';
import { getControlWindow } from './windows';

const RPC_VERSION = 1;
/** Scenes (1 << 2) and Outputs (1 << 6): enough to follow scene and stream changes. */
const EVENTS = (1 << 2) | (1 << 6);
const RETRY_MS = 4000;
const POLL_MS = 5000;
const REQUEST_TIMEOUT_MS = 6000;

interface Target {
  host: string;
  port: number;
  password: string;
}

interface Pending {
  resolve(data: Record<string, unknown>): void;
  reject(err: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

let target: Target | null = null;
let socket: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let poll: ReturnType<typeof setInterval> | null = null;
let nextId = 1;
const pending = new Map<string, Pending>();

let status: ObsStatus = idle();

function idle(): ObsStatus {
  return {
    state: 'off',
    address: null,
    scenes: [],
    scene: null,
    stream: 'stopped',
    streamStartedAt: null,
    error: null,
    version: null,
  };
}

function publish(patch: Partial<ObsStatus>): void {
  status = { ...status, ...patch };
  getControlWindow()?.webContents.send(CH.obsStatus, status);
}

export function obsStatus(): ObsStatus {
  return status;
}

/** From the control window, so checked like any other IPC argument. */
function cleanTarget(value: unknown): Target | null {
  const v = (value ?? {}) as Record<string, unknown>;
  const host = typeof v.host === 'string' ? v.host.trim().slice(0, 253) : '';
  // A host name or an address, nothing that could change the URL's shape.
  if (!/^[A-Za-z0-9.\-:[\]]+$/.test(host)) return null;
  const port = typeof v.port === 'number' && Number.isInteger(v.port) && v.port > 0 && v.port < 65536 ? v.port : 4455;
  const password = typeof v.password === 'string' ? v.password.slice(0, 256) : '';
  return { host, port, password };
}

function addressOf(t: Target): string {
  const host = t.host.includes(':') && !t.host.startsWith('[') ? `[${t.host}]` : t.host;
  return `${host}:${t.port}`;
}

export function obsConnect(value: unknown): ObsStatus {
  const next = cleanTarget(value);
  if (!next) {
    obsDisconnect();
    publish({ state: 'error', error: 'address' });
    return status;
  }
  const same =
    target && target.host === next.host && target.port === next.port && target.password === next.password;
  if (same && (status.state === 'connected' || status.state === 'connecting')) return status;
  obsDisconnect();
  target = next;
  open();
  return status;
}

export function obsDisconnect(): ObsStatus {
  target = null;
  if (retry) clearTimeout(retry);
  retry = null;
  closeSocket();
  status = idle();
  publish({});
  return status;
}

function closeSocket(): void {
  if (poll) clearInterval(poll);
  poll = null;
  for (const [, p] of pending) {
    clearTimeout(p.timer);
    p.reject(new Error('closed'));
  }
  pending.clear();
  const s = socket;
  socket = null;
  if (s) {
    s.onopen = s.onmessage = s.onerror = s.onclose = null;
    try {
      s.close();
    } catch {
      /* already closed */
    }
  }
}

function scheduleRetry(): void {
  if (!target || retry) return;
  retry = setTimeout(() => {
    retry = null;
    if (target) open();
  }, RETRY_MS);
}

function open(): void {
  if (!target) return;
  const t = target;
  const address = addressOf(t);
  publish({ state: 'connecting', address, error: status.error });
  let ws: WebSocket;
  try {
    ws = new WebSocket(`ws://${address}`);
  } catch (err) {
    publish({ state: 'error', error: 'unreachable' });
    appendErrorLog('obs connect failed', String(err));
    scheduleRetry();
    return;
  }
  socket = ws;
  let identified = false;

  ws.onmessage = (event) => {
    let message: { op?: number; d?: Record<string, unknown> };
    try {
      message = JSON.parse(String(event.data));
    } catch {
      return;
    }
    const d = message.d ?? {};
    switch (message.op) {
      case 0: // Hello
        identify(ws, t, d);
        break;
      case 2: // Identified
        identified = true;
        publish({ state: 'connected', error: null });
        void refresh();
        if (poll) clearInterval(poll);
        poll = setInterval(() => void refreshStream(), POLL_MS);
        break;
      case 5: // Event
        onEvent(String(d.eventType ?? ''), (d.eventData ?? {}) as Record<string, unknown>);
        break;
      case 7: // RequestResponse
        onResponse(d);
        break;
    }
  };

  ws.onclose = (event) => {
    if (socket !== ws) return;
    closeSocket();
    // 4009: wrong password. Trying again with the same one only fills OBS's log.
    if (event.code === 4009) {
      publish({ state: 'error', error: 'password', scenes: [], scene: null, stream: 'stopped', streamStartedAt: null });
      target = null;
      return;
    }
    if (event.code === 4010) {
      publish({ state: 'error', error: 'version', scenes: [], scene: null, stream: 'stopped', streamStartedAt: null });
      target = null;
      return;
    }
    publish({
      state: 'connecting',
      error: identified ? 'lost' : 'unreachable',
      scenes: [],
      scene: null,
      stream: 'stopped',
      streamStartedAt: null,
    });
    scheduleRetry();
  };

  ws.onerror = () => {
    /* onclose follows and decides what to do */
  };
}

function identify(ws: WebSocket, t: Target, hello: Record<string, unknown>): void {
  const identify: Record<string, unknown> = { rpcVersion: RPC_VERSION, eventSubscriptions: EVENTS };
  const auth = hello.authentication as { challenge?: string; salt?: string } | undefined;
  if (auth?.challenge && auth.salt) {
    if (!t.password) {
      // OBS asks for a password and none was given: say so instead of failing quietly.
      closeSocket();
      target = null;
      publish({ state: 'error', error: 'password' });
      return;
    }
    const secret = crypto.createHash('sha256').update(t.password + auth.salt).digest('base64');
    identify.authentication = crypto.createHash('sha256').update(secret + auth.challenge).digest('base64');
  }
  status = { ...status, version: text(hello.obsWebSocketVersion) };
  ws.send(JSON.stringify({ op: 1, d: identify }));
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value ? value.slice(0, 40) : null;
}

function request(requestType: string, requestData?: Record<string, unknown>): Promise<Record<string, unknown>> {
  const ws = socket;
  if (!ws || ws.readyState !== WebSocket.OPEN || status.state !== 'connected') {
    return Promise.reject(new Error('not connected'));
  }
  const requestId = `vea-${nextId++}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(requestId);
      reject(new Error('timeout'));
    }, REQUEST_TIMEOUT_MS);
    pending.set(requestId, { resolve, reject, timer });
    ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
  });
}

function onResponse(d: Record<string, unknown>): void {
  const id = String(d.requestId ?? '');
  const p = pending.get(id);
  if (!p) return;
  pending.delete(id);
  clearTimeout(p.timer);
  const result = (d.requestStatus ?? {}) as { result?: boolean; comment?: string; code?: number };
  if (result.result) p.resolve((d.responseData ?? {}) as Record<string, unknown>);
  else p.reject(new Error(result.comment || `OBS code ${result.code ?? '?'}`));
}

/** OBS lists scenes bottom-up; the panel wants them as OBS shows them. */
function sceneNames(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((s) => s as { sceneName?: unknown; sceneIndex?: unknown })
    .filter((s) => typeof s.sceneName === 'string')
    .sort((a, b) => Number(b.sceneIndex ?? 0) - Number(a.sceneIndex ?? 0))
    .map((s) => String(s.sceneName).slice(0, 120))
    .slice(0, 100);
}

async function refresh(): Promise<void> {
  try {
    const list = await request('GetSceneList');
    publish({
      scenes: sceneNames(list.scenes),
      scene: typeof list.currentProgramSceneName === 'string' ? list.currentProgramSceneName : null,
    });
  } catch (err) {
    appendErrorLog('obs scene list failed', String(err));
  }
  await refreshStream();
}

async function refreshStream(): Promise<void> {
  try {
    const s = await request('GetStreamStatus');
    const active = s.outputActive === true;
    const reconnecting = s.outputReconnecting === true;
    const duration = typeof s.outputDuration === 'number' ? s.outputDuration : 0;
    const stream: ObsStreamState = active ? (reconnecting ? 'reconnecting' : 'live') : busy(status.stream);
    publish({
      stream,
      // From OBS's own clock, so the timer agrees with OBS even if Vea started later.
      streamStartedAt: active ? Date.now() - duration : null,
    });
  } catch {
    /* the next poll tries again */
  }
}

/** Starting and stopping take a few seconds; keep saying so until OBS settles. */
function busy(current: ObsStreamState): ObsStreamState {
  return current === 'starting' ? 'starting' : 'stopped';
}

function onEvent(type: string, data: Record<string, unknown>): void {
  switch (type) {
    case 'CurrentProgramSceneChanged':
      publish({ scene: typeof data.sceneName === 'string' ? data.sceneName : null });
      break;
    case 'SceneListChanged':
      publish({ scenes: sceneNames(data.scenes) });
      break;
    case 'SceneNameChanged':
    case 'SceneCreated':
    case 'SceneRemoved':
      void refresh();
      break;
    case 'StreamStateChanged': {
      const state = String(data.outputState ?? '');
      const map: Record<string, ObsStreamState> = {
        OBS_WEBSOCKET_OUTPUT_STARTING: 'starting',
        OBS_WEBSOCKET_OUTPUT_STARTED: 'live',
        OBS_WEBSOCKET_OUTPUT_RECONNECTING: 'reconnecting',
        OBS_WEBSOCKET_OUTPUT_RECONNECTED: 'live',
        OBS_WEBSOCKET_OUTPUT_STOPPING: 'stopping',
        OBS_WEBSOCKET_OUTPUT_STOPPED: 'stopped',
      };
      const stream = map[state];
      if (!stream) break;
      if (state === 'OBS_WEBSOCKET_OUTPUT_STARTED') publish({ stream, streamStartedAt: Date.now() });
      else if (stream === 'stopped') publish({ stream, streamStartedAt: null });
      else publish({ stream });
      if (state === 'OBS_WEBSOCKET_OUTPUT_STARTED' || state === 'OBS_WEBSOCKET_OUTPUT_RECONNECTED') {
        void refreshStream();
      }
      break;
    }
  }
}

export async function obsSetScene(value: unknown): Promise<boolean> {
  if (typeof value !== 'string' || !value || value.length > 200) return false;
  if (!status.scenes.includes(value)) return false;
  if (status.scene === value) return true;
  try {
    await request('SetCurrentProgramScene', { sceneName: value });
    publish({ scene: value });
    return true;
  } catch (err) {
    appendErrorLog('obs scene switch failed', String(err));
    return false;
  }
}

export async function obsSetStreaming(value: unknown): Promise<ObsStatus> {
  const start = value === true;
  try {
    if (start) {
      if (status.stream === 'live' || status.stream === 'starting') return status;
      publish({ stream: 'starting', error: null });
      await request('StartStream');
    } else {
      if (status.stream === 'stopped' || status.stream === 'stopping') return status;
      publish({ stream: 'stopping', error: null });
      await request('StopStream');
    }
  } catch (err) {
    appendErrorLog(`obs ${start ? 'start' : 'stop'} stream failed`, String(err));
    publish({ error: 'stream' });
    await refreshStream();
  }
  return status;
}
