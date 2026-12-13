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
import fs from 'fs';
import net from 'net';
import path from 'path';
import { CH, type ObsVideo, type ObsVideoError, type ObsAudioInput, type ObsServiceInfo, type ObsSoundKind, type ObsSoundPrefs, type ObsStatus, type ObsStreamState } from '../shared/ipc';
import { lanAddresses } from './remote';
import { appendErrorLog } from './store';
import { lendVideo, onStalePage, stalePages, streamInfo } from './stream';
import { mimeFor } from './protocols';
import { isAllowedPath } from './paths';
import { getControlWindow } from './windows';

const RPC_VERSION = 1;
/**
 * Scenes (1 << 2), Inputs (1 << 3) for mute changes, Outputs (1 << 6) for the
 * stream, MediaInputs (1 << 8) for a stream-only video ending, and InputVolumeMeters (1 << 16) for the sound meters.
 */
const EVENTS = (1 << 2) | (1 << 3) | (1 << 6) | (1 << 8) | (1 << 16);
const RETRY_MS = 4000;
const POLL_MS = 3000;
/** The lower thirds' Browser source in OBS. Found by this name, so the operator should not rename it. */
export const OVERLAY_SOURCE = 'Vea · Rótulos';
const YOUTUBE_SERVER = 'rtmp://a.rtmp.youtube.com/live2';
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
    bitrateKbps: null,
    dropped: null,
    cpu: null,
    video: null,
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
  endVideo(false);
  resetAudio();
  lastBytes = null;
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
        void refresh().then(() => loadKinds());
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
      cpu: null,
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
    // Vea's own video scene is switched to by Solo transmisión, not picked by hand.
    .filter((s) => typeof s.sceneName === 'string' && s.sceneName !== VIDEO_SCENE)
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
      ...health(active, s),
    });
  } catch {
    /* the next poll tries again */
  }
  try {
    // Mostly for OBS on this computer, where it shares the processor with Vea's videos.
    const stats = await request('GetStats');
    const cpu = typeof stats.cpuUsage === 'number' && Number.isFinite(stats.cpuUsage) ? Math.round(stats.cpuUsage) : null;
    if (cpu !== status.cpu) publish({ cpu: cpu === null ? null : Math.max(0, Math.min(100, cpu)) });
  } catch {
    /* older OBS, or a moment of lag */
  }
}

let lastBytes: { bytes: number; at: number } | null = null;

/** Upload rate and dropped frames, from two readings of OBS's counters. */
function health(active: boolean, s: Record<string, unknown>): Pick<ObsStatus, 'bitrateKbps' | 'dropped'> {
  if (!active) {
    lastBytes = null;
    return { bitrateKbps: null, dropped: null };
  }
  const bytes = typeof s.outputBytes === 'number' ? s.outputBytes : null;
  const skipped = typeof s.outputSkippedFrames === 'number' ? s.outputSkippedFrames : 0;
  const total = typeof s.outputTotalFrames === 'number' ? s.outputTotalFrames : 0;
  const now = Date.now();
  let bitrateKbps = status.bitrateKbps;
  if (bytes !== null) {
    if (lastBytes && bytes >= lastBytes.bytes && now > lastBytes.at) {
      bitrateKbps = Math.round(((bytes - lastBytes.bytes) * 8) / (now - lastBytes.at));
    }
    lastBytes = { bytes, at: now };
  }
  return { bitrateKbps, dropped: total > 0 ? Math.min(1, skipped / total) : null };
}

/** Starting and stopping take a few seconds; keep saying so until OBS settles. */
function busy(current: ObsStreamState): ObsStreamState {
  return current === 'starting' ? 'starting' : 'stopped';
}

function onEvent(type: string, data: Record<string, unknown>): void {
  switch (type) {
    case 'InputVolumeMeters':
      onMeters(data.inputs);
      break;
    case 'InputMuteStateChanged': {
      const entry = audio.get(String(data.inputName ?? ''));
      if (entry) {
        entry.muted = data.inputMuted === true;
        audioDirty = true;
      }
      break;
    }
    case 'InputVolumeChanged':
      onVolume(data);
      break;
    case 'InputNameChanged':
    case 'InputRemoved':
      resetAudio();
      break;
    case 'CurrentProgramSceneChanged': {
      const scene = typeof data.sceneName === 'string' ? data.sceneName : null;
      publish({ scene });
      // The operator switched away in OBS or in Vea: the video is off the stream.
      if (status.video && scene !== VIDEO_SCENE && !switching) endVideo(false);
      break;
    }
    case 'MediaInputPlaybackEnded':
      if (data.inputName === VIDEO_SOURCE && status.video) endVideo(true);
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


// ── Sound ────────────────────────────────────────────────────────────────────
// OBS sends every source's level about twenty times a second. The control
// window gets them at most ten times a second, which is plenty for a meter and
// keeps IPC quiet.

const AUDIO_MS = 100;
/** A source that stops sending levels (removed, or hidden from every scene) leaves the list. */
const AUDIO_STALE_MS = 3000;

interface AudioEntry {
  level: number;
  muted: boolean;
  seen: number;
  /** Plays on OBS's monitor; null until asked. */
  monitored: boolean | null;
  /** Carries Vea's leveling filters, as last read from OBS. */
  levelled: boolean;
  /** Monitoring and old leveling settings checked since this connection began. */
  synced: boolean;
  /** Automatic volume: loudness readings (dB) in the current window. */
  samples: number[];
  windowStart: number;
  /** The volume Vea last set, to tell its own change from the operator's. */
  lastSetDb: number | null;
}

const audio = new Map<string, AudioEntry>();
let audioDirty = false;
let audioTimer: ReturnType<typeof setInterval> | null = null;

function resetAudio(): void {
  audio.clear();
  kinds.clear();
  audioDirty = true;
  flushAudio();
  if (audioTimer) clearInterval(audioTimer);
  audioTimer = null;
}

/** −60 dB and below is silence, 0 dB is full scale. */
function meterLevel(peak: number): number {
  if (!(peak > 0)) return 0;
  const db = 20 * Math.log10(peak);
  return Math.max(0, Math.min(1, (db + 60) / 60));
}

function onMeters(value: unknown): void {
  if (!Array.isArray(value)) return;
  const now = Date.now();
  let unknown = false;
  for (const raw of value.slice(0, 40)) {
    const input = raw as { inputName?: unknown; inputLevelsMul?: unknown };
    if (typeof input.inputName !== 'string' || !input.inputName) continue;
    const name = input.inputName.slice(0, 120);
    let peak = 0;
    let magnitude = 0;
    if (Array.isArray(input.inputLevelsMul)) {
      for (const channel of input.inputLevelsMul) {
        // [magnitude, peak, input peak]: the second is what OBS's own meter
        // shows; the first, an average, is what loudness is judged by.
        if (!Array.isArray(channel)) continue;
        if (typeof channel[1] === 'number') peak = Math.max(peak, channel[1]);
        if (typeof channel[0] === 'number') magnitude = Math.max(magnitude, channel[0]);
      }
    }
    let entry = audio.get(name);
    if (entry) {
      entry.level = meterLevel(peak);
      entry.seen = now;
    } else {
      entry = {
        level: meterLevel(peak),
        muted: false,
        seen: now,
        monitored: null,
        levelled: false,
        synced: false,
        samples: [],
        windowStart: now,
        lastSetDb: null,
      };
      audio.set(name, entry);
      void request('GetInputMute', { inputName: name })
        .then((r) => {
          const e = audio.get(name);
          if (e) e.muted = r.inputMuted === true;
        })
        .catch(() => {});
      if (!kinds.has(name)) unknown = true;
      else queueSound(() => syncSource(name));
    }
    autoVolume(name, entry, magnitude, now);
  }
  if (unknown) scheduleKinds();
  audioDirty = true;
  if (!audioTimer) audioTimer = setInterval(flushAudio, AUDIO_MS);
}

function flushAudio(): void {
  if (!audioDirty) return;
  audioDirty = false;
  const now = Date.now();
  const list: ObsAudioInput[] = [];
  for (const [name, e] of audio) {
    if (now - e.seen > AUDIO_STALE_MS) audio.delete(name);
    else
      list.push({
        name,
        level: e.level,
        muted: e.muted,
        kind: kindOf(name),
        monitored: e.monitored ?? undefined,
        autoDb: autoOffset(name),
      });
  }
  getControlWindow()?.webContents.send(CH.obsAudio, list);
}

/**
 * What each source is, from its OBS kind. Microphones, the church mixer and
 * cameras with sound are the room ('mic'); capturing this computer's own
 * output is 'loop'; everything else (videos, music, browser pages) is 'media'.
 */
const kinds = new Map<string, ObsSoundKind>();
const MIC_KIND = /input_capture|dshow_input|av_capture_input|v4l2_input|jack_input|decklink|ndi_source|alsa_input|pulse_input|coreaudio_input/;
const LOOP_KIND = /output_capture|process_output|application_audio|sck_audio|desktop|screen_capture|monitor_capture|window_capture/;

function kindFrom(inputKind: string): ObsSoundKind {
  return MIC_KIND.test(inputKind) ? 'mic' : LOOP_KIND.test(inputKind) ? 'loop' : 'media';
}

/** Before OBS says, a guess from the name, so leveling still treats a mic as a mic. */
function kindOf(name: string): ObsSoundKind | undefined {
  const known = kinds.get(name);
  if (known) return known;
  const n = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/mic|aux|consola|mixer|mezcl|pulpito/.test(n)) return 'mic';
  if (/escritorio|desktop/.test(n)) return 'loop';
  return undefined;
}

let kindsTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleKinds(): void {
  if (kindsTimer) return;
  kindsTimer = setTimeout(() => {
    kindsTimer = null;
    void loadKinds();
  }, 800);
}

async function loadKinds(): Promise<void> {
  try {
    const r = await request('GetInputList');
    const list = Array.isArray(r.inputs) ? (r.inputs as { inputName?: unknown; inputKind?: unknown }[]) : [];
    for (const input of list.slice(0, 400)) {
      if (typeof input.inputName !== 'string') continue;
      kinds.set(input.inputName.slice(0, 120), kindFrom(String(input.inputKind ?? '')));
    }
  } catch {
    /* older OBS: names are guessed */
  }
  for (const name of audio.keys()) queueSound(() => syncSource(name));
  audioDirty = true;
}

/** Sound changes run one at a time, so two never race on the same source. */
let soundQueue: Promise<void> = Promise.resolve();
function queueSound(job: () => Promise<void>): void {
  soundQueue = soundQueue.then(job).catch((err) => appendErrorLog('obs sound failed', String(err)));
}

// ── Hearing the stream ───────────────────────────────────────────────────────
// OBS can play a source on its monitor (the speakers or headphones chosen in
// OBS) as well as sending it to the stream. Vea turns that on for what goes
// out (videos, music, recorded hymns) so the operator hears what the people at
// home hear. Microphones stay off unless asked: the room already hears them,
// and played again they echo. This computer's own sound captured back is
// never monitored: it would feed itself.

let prefs: ObsSoundPrefs = { listen: true, listenMics: false, autoVolume: true, pick: {} };

const MONITOR_ON = 'OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT';
const MONITOR_OFF = 'OBS_MONITORING_TYPE_NONE';

function wantMonitor(name: string, kind: ObsSoundKind): boolean {
  if (kind === 'loop') return false;
  if (name in prefs.pick) return prefs.pick[name];
  return prefs.listen && (kind !== 'mic' || prefs.listenMics);
}

async function applyMonitor(name: string): Promise<void> {
  const e = audio.get(name);
  const kind = kinds.get(name);
  if (!e || !kind || name === OVERLAY_SOURCE) return;
  const want = wantMonitor(name, kind);
  const r = await request('GetInputAudioMonitorType', { inputName: name });
  const current = String(r.monitorType ?? MONITOR_OFF);
  const on = current !== MONITOR_OFF;
  // Left alone when it already agrees, so "Monitor only" set in OBS stays.
  if (on !== want) await request('SetInputAudioMonitorType', { inputName: name, monitorType: want ? MONITOR_ON : MONITOR_OFF });
  e.monitored = want;
  audioDirty = true;
}

/** Once per source per connection: monitoring, and leveling filters from older Vea versions brought up to date. */
async function syncSource(name: string): Promise<void> {
  const e = audio.get(name);
  if (!e || e.synced || !kinds.has(name) || name === OVERLAY_SOURCE) return;
  e.synced = true;
  await applyMonitor(name).catch((err) => appendErrorLog('obs monitor failed', `${name}: ${String(err)}`));
  const names = await filterNames(name).catch(() => [] as string[]);
  if (names.some((n) => n === COMPRESSOR.filterName || n === LIMITER.filterName)) await levelSource(name, true, names);
  else e.levelled = false;
}

export function obsSoundPrefs(value: unknown): void {
  const v = (value ?? {}) as Record<string, unknown>;
  const pick: Record<string, boolean> = {};
  if (v.pick && typeof v.pick === 'object') {
    for (const [name, on] of Object.entries(v.pick as Record<string, unknown>).slice(0, 100)) {
      if (typeof on === 'boolean' && name.length <= 120) pick[name] = on;
    }
  }
  prefs = { listen: v.listen !== false, listenMics: v.listenMics === true, autoVolume: v.autoVolume !== false, pick };
  if (status.state !== 'connected') return;
  for (const name of audio.keys()) queueSound(() => applyMonitor(name).catch(() => {}));
}

// ── Leveling ─────────────────────────────────────────────────────────────────

/**
 * Sound leveling for the stream. A voice that drops to a whisper and then a
 * choir at full voice is what makes a church stream hard to listen to: the
 * quiet parts are lost and the loud parts crackle. OBS has the tools built in;
 * Vea adds them as filters, named so it can find them again.
 *
 * Microphones and the mixer get a gentle compressor, slow enough not to pump
 * with a congregation singing, then a limiter. Videos, music and recorded
 * hymns are mixed already, so they get the limiter alone. Each limiter stops at
 * −6 dB, so a microphone and a hymn at their loudest together still stay
 * under full scale.
 */
interface VeaFilter {
  filterName: string;
  filterKind: string;
  filterSettings: Record<string, number>;
}
const COMPRESSOR: VeaFilter = {
  filterName: 'Vea · Nivelador',
  filterKind: 'compressor_filter',
  filterSettings: { ratio: 3, threshold: -18, attack_time: 10, release_time: 120, output_gain: 3 },
};
const LIMITER: VeaFilter = {
  filterName: 'Vea · Limitador',
  filterKind: 'limiter_filter',
  filterSettings: { threshold: -6, release_time: 60 },
};

function filtersFor(name: string): VeaFilter[] {
  return kindOf(name) === 'mic' ? [COMPRESSOR, LIMITER] : [LIMITER];
}

/** The sources with sound, from OBS's meters, except Vea's own lower thirds. */
function soundSources(): string[] {
  return [...audio.keys()].filter((name) => name !== OVERLAY_SOURCE);
}

async function filterNames(source: string): Promise<string[]> {
  const r = await request('GetSourceFilterList', { sourceName: source });
  const list = Array.isArray(r.filters) ? (r.filters as { filterName?: unknown }[]) : [];
  return list.map((f) => String(f.filterName ?? ''));
}

/** Puts one source's leveling filters in the shape above, or takes them away. */
async function levelSource(source: string, on: boolean, names?: string[]): Promise<void> {
  let have = names ?? (await filterNames(source));
  const want = on ? filtersFor(source) : [];
  for (const filter of [COMPRESSOR, LIMITER]) {
    if (have.includes(filter.filterName) && !want.includes(filter)) {
      await request('RemoveSourceFilter', { sourceName: source, filterName: filter.filterName });
    }
  }
  // The compressor must come before the limiter. Added to a source that has
  // the limiter already, it would land after it, so the limiter goes and comes back.
  if (want.includes(COMPRESSOR) && !have.includes(COMPRESSOR.filterName) && have.includes(LIMITER.filterName)) {
    await request('RemoveSourceFilter', { sourceName: source, filterName: LIMITER.filterName });
    have = have.filter((n) => n !== LIMITER.filterName);
  }
  for (const filter of want) {
    if (have.includes(filter.filterName)) {
      await request('SetSourceFilterSettings', {
        sourceName: source,
        filterName: filter.filterName,
        filterSettings: filter.filterSettings,
        overlay: true,
      });
    } else {
      await request('CreateSourceFilter', { sourceName: source, ...filter });
    }
  }
  const e = audio.get(source);
  if (e) e.levelled = on;
}

export async function obsLeveling(): Promise<string[] | null> {
  if (status.state !== 'connected') return null;
  try {
    const on: string[] = [];
    for (const source of soundSources()) {
      const names = await filterNames(source);
      const levelled = filtersFor(source).every((f) => names.includes(f.filterName));
      const e = audio.get(source);
      if (e) e.levelled = levelled;
      if (levelled) on.push(source);
    }
    return on;
  } catch {
    return null;
  }
}

export async function obsSetLeveling(value: unknown): Promise<{ ok: boolean; sources: string[] }> {
  const on = value === true;
  let ok = true;
  await new Promise<void>((resolve) =>
    queueSound(async () => {
      for (const source of soundSources()) {
        try {
          await levelSource(source, on);
        } catch (err) {
          ok = false;
          appendErrorLog('obs leveling failed', `${source}: ${String(err)}`);
        }
      }
      resolve();
    }),
  );
  return { ok, sources: (await obsLeveling()) ?? [] };
}

// ── Automatic volume ─────────────────────────────────────────────────────────
// The compressor evens out a voice, but a microphone set too low stays too
// low. With leveling on, Vea listens to each microphone for ten seconds at a
// time, only while someone is speaking or singing, and moves its volume one
// dB toward an even level: what an attentive operator does, slowly and
// without forgetting. It never goes more than 10 dB from where it started,
// and a change the operator makes in OBS becomes the new starting point.

const AGC_WINDOW_MS = 10_000;
/** Average loudness Vea aims for, in dBFS, and how far off is still fine. */
const AGC_TARGET = -20;
const AGC_SLACK = 4;
/** Quieter than this is silence between words, not a quiet voice. */
const AGC_GATE = -50;
const AGC_RANGE = 10;

/** Where each microphone's volume stood before Vea moved it. Kept across reconnects. */
const agcBase = new Map<string, number>();
const agcNow = new Map<string, number>();

function autoOffset(name: string): number | undefined {
  const base = agcBase.get(name);
  const now = agcNow.get(name);
  if (base === undefined || now === undefined) return undefined;
  const off = Math.round(now - base);
  return off === 0 ? undefined : off;
}

function autoVolume(name: string, e: AudioEntry, magnitude: number, now: number): void {
  if (!prefs.autoVolume || !e.levelled || e.muted || kindOf(name) !== 'mic') {
    e.samples = [];
    e.windowStart = now;
    return;
  }
  e.samples.push(magnitude > 0 ? 20 * Math.log10(magnitude) : -100);
  if (now - e.windowStart < AGC_WINDOW_MS) return;
  const voiced = e.samples.filter((db) => db > AGC_GATE).sort((a, b) => a - b);
  const enough = voiced.length > 20 && voiced.length >= e.samples.length * 0.4;
  e.samples = [];
  e.windowStart = now;
  if (!enough) return;
  const median = voiced[Math.floor(voiced.length / 2)];
  if (Math.abs(AGC_TARGET - median) <= AGC_SLACK) return;
  const step = median < AGC_TARGET ? 1 : -1;
  queueSound(() => nudge(name, step));
}

async function nudge(name: string, step: number): Promise<void> {
  const e = audio.get(name);
  if (!e) return;
  const r = await request('GetInputVolume', { inputName: name });
  const current = typeof r.inputVolumeDb === 'number' && Number.isFinite(r.inputVolumeDb) ? r.inputVolumeDb : null;
  if (current === null) return;
  let base = agcBase.get(name);
  // First time, or the operator moved it since: start from where it is.
  if (base === undefined || (e.lastSetDb !== null && Math.abs(current - e.lastSetDb) > 0.05) || Math.abs(current - base) > AGC_RANGE) {
    base = current;
    agcBase.set(name, base);
  }
  const next = Math.max(base - AGC_RANGE, Math.min(base + AGC_RANGE, Math.round(current) + step));
  if (next === Math.round(current) || next > 20) return;
  e.lastSetDb = next;
  await request('SetInputVolume', { inputName: name, inputVolumeDb: next });
  agcNow.set(name, next);
  audioDirty = true;
}

/** The operator moved a fader in OBS: that is the new starting point. */
function onVolume(data: Record<string, unknown>): void {
  const name = String(data.inputName ?? '');
  const db = data.inputVolumeDb;
  const e = audio.get(name);
  if (!e || typeof db !== 'number') return;
  if (e.lastSetDb !== null && Math.abs(db - e.lastSetDb) <= 0.05) return;
  agcBase.set(name, db);
  agcNow.set(name, db);
  e.lastSetDb = null;
  audioDirty = true;
}

export async function obsSetMute(input: unknown, muted: unknown): Promise<boolean> {
  if (typeof input !== 'string' || !audio.has(input)) return false;
  try {
    await request('SetInputMute', { inputName: input, inputMuted: muted === true });
    const e = audio.get(input);
    if (e) e.muted = muted === true;
    audioDirty = true;
    flushAudio();
    return true;
  } catch (err) {
    appendErrorLog('obs mute failed', String(err));
    return false;
  }
}

// ── What the stream shows ────────────────────────────────────────────────────

/** The scene on the stream, small enough to ask for every second. */
export async function obsScreenshot(): Promise<string | null> {
  if (status.state !== 'connected' || !status.scene) return null;
  try {
    const r = await request('GetSourceScreenshot', {
      sourceName: status.scene,
      imageFormat: 'jpg',
      imageWidth: 640,
      imageCompressionQuality: 70,
    });
    const data = r.imageData;
    return typeof data === 'string' && data.startsWith('data:image/') && data.length < 4_000_000 ? data : null;
  } catch {
    return null;
  }
}

// ── Finding OBS ──────────────────────────────────────────────────────────────

const FIND_TIMEOUT_MS = 500;
const FIND_PARALLEL = 96;

function portOpen(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    const done = (ok: boolean) => {
      sock.removeAllListeners();
      sock.destroy();
      resolve(ok);
    };
    sock.setTimeout(FIND_TIMEOUT_MS, () => done(false));
    sock.once('connect', () => done(true));
    sock.once('error', () => done(false));
  });
}

/**
 * Every computer on this computer's networks that answers on OBS's port. A
 * church network is a /24 from the router, so that is what is searched: 254
 * addresses, a few seconds.
 */
export async function obsFind(value: unknown): Promise<string[]> {
  const port = typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 65536 ? value : 4455;
  const own = lanAddresses();
  const hosts: string[] = [];
  for (const ip of own.slice(0, 3)) {
    const prefix = ip.split('.').slice(0, 3).join('.');
    for (let i = 1; i < 255; i++) {
      const host = `${prefix}.${i}`;
      if (!own.includes(host) && !hosts.includes(host)) hosts.push(host);
    }
  }
  const found: string[] = [];
  if (await portOpen('127.0.0.1', port)) found.push('localhost');
  let next = 0;
  const worker = async () => {
    while (next < hosts.length) {
      const host = hosts[next++];
      if (await portOpen(host, port)) found.push(host);
    }
  };
  await Promise.all(Array.from({ length: FIND_PARALLEL }, worker));
  return found.slice(0, 10);
}

// ── Stream key ───────────────────────────────────────────────────────────────

function describeService(r: Record<string, unknown>): ObsServiceInfo {
  const settings = (r.streamServiceSettings ?? {}) as Record<string, unknown>;
  const key = typeof settings.key === 'string' ? settings.key : '';
  const where = `${String(settings.service ?? '')} ${String(settings.server ?? '')}`.toLowerCase();
  const platform: ObsServiceInfo['platform'] = !key
    ? 'none'
    : where.includes('youtube')
      ? 'youtube'
      : where.includes('facebook')
        ? 'facebook'
        : 'other';
  return { platform, keyTail: key.slice(-4) };
}

export async function obsService(): Promise<ObsServiceInfo | null> {
  try {
    return describeService(await request('GetStreamServiceSettings'));
  } catch {
    return null;
  }
}

/**
 * Point the main stream at YouTube. A YouTube service OBS already has (picked
 * from its list, perhaps with a signed-in account) keeps its settings and only
 * gets the key; anything else becomes a plain RTMP server.
 */
export async function obsSetYoutubeKey(
  value: unknown,
): Promise<{ ok: boolean; error?: 'live' | 'key' | 'failed'; service?: ObsServiceInfo | null }> {
  const key = typeof value === 'string' ? value.trim() : '';
  if (!/^[A-Za-z0-9_-]{4,120}$/.test(key)) return { ok: false, error: 'key' };
  if (status.stream !== 'stopped') return { ok: false, error: 'live' };
  try {
    const current = await request('GetStreamServiceSettings');
    const type = String(current.streamServiceType ?? '');
    const settings = (current.streamServiceSettings ?? {}) as Record<string, unknown>;
    const youtube = type === 'rtmp_common' && /youtube/i.test(String(settings.service ?? ''));
    await request('SetStreamServiceSettings', {
      streamServiceType: youtube ? 'rtmp_common' : 'rtmp_custom',
      streamServiceSettings: youtube ? { ...settings, key } : { server: YOUTUBE_SERVER, key, use_auth: false },
    });
    return { ok: true, service: await obsService() };
  } catch (err) {
    appendErrorLog('obs stream key failed', String(err));
    return { ok: false, error: 'failed' };
  }
}

// ── Lower thirds in the scenes ───────────────────────────────────────────────

interface SceneItem {
  sceneItemId: number;
  sourceName: string;
}

async function sceneItems(scene: string): Promise<SceneItem[]> {
  const r = await request('GetSceneItemList', { sceneName: scene });
  if (!Array.isArray(r.sceneItems)) return [];
  return r.sceneItems
    .map((i) => i as { sceneItemId?: unknown; sourceName?: unknown })
    .filter((i) => typeof i.sceneItemId === 'number' && typeof i.sourceName === 'string')
    .map((i) => ({ sceneItemId: i.sceneItemId as number, sourceName: i.sourceName as string }));
}

export async function obsOverlayScenes(): Promise<string[] | null> {
  if (status.state !== 'connected') return null;
  try {
    const carrying: string[] = [];
    for (const scene of status.scenes) {
      if ((await sceneItems(scene)).some((i) => i.sourceName === OVERLAY_SOURCE)) carrying.push(scene);
    }
    if (carrying.length > 0) await keepOverlayAddress();
    return carrying;
  } catch {
    return null;
  }
}

/**
 * Point OBS's lower-thirds source at Vea's address as it is today. The address
 * was written into OBS once, when the scenes were picked; a new IP from the
 * router or another port since then leaves the source on a dead page, and the
 * band silently stops showing.
 */
async function keepOverlayAddress(): Promise<void> {
  const url = overlayUrl();
  if (!url) return;
  try {
    const r = await request('GetInputSettings', { inputName: OVERLAY_SOURCE });
    const current = (r.inputSettings as { url?: unknown } | undefined)?.url;
    if (current === url) {
      if (stalePages() > 0) await reloadOverlayPage();
      return;
    }
    await request('SetInputSettings', { inputName: OVERLAY_SOURCE, inputSettings: { url } });
    appendErrorLog('obs lower thirds address updated', url.replace(/\/k\/[^/]+\//, '/k/…/'));
  } catch (err) {
    appendErrorLog('obs lower thirds address check failed', String(err));
  }
}

let lastReload = 0;

/**
 * Ask OBS to reload the lower-thirds page, skipping its cache. Used when the
 * page OBS holds came from an older Vea. At most every half minute, so a page
 * that keeps reconnecting can never make OBS reload in a loop.
 */
async function reloadOverlayPage(): Promise<void> {
  if (Date.now() - lastReload < 30_000) return;
  try {
    await request('PressInputPropertiesButton', { inputName: OVERLAY_SOURCE, propertyName: 'refreshnocache' });
    lastReload = Date.now();
    appendErrorLog('obs lower thirds page reloaded', 'it came from an older Vea');
  } catch {
    // Not connected, or no such source: nothing to reload.
  }
}

onStalePage(() => void reloadOverlayPage());

/** The lower-thirds address as the computer running OBS reaches it. */
function overlayUrl(): string | null {
  const info = streamInfo();
  if (!info.url) return null;
  const host = target?.host ?? '';
  const local = host === 'localhost' || host === '127.0.0.1' || host === '::1' || lanAddresses().includes(host);
  if (local) return info.url;
  if (!info.lan || info.lanUrls.length === 0) return null;
  // The address on the same network as OBS, when this computer is on several.
  const prefix = host.split('.').slice(0, 3).join('.') + '.';
  return info.lanUrls.find((u) => u.startsWith(`http://${prefix}`)) ?? info.lanUrls[0];
}

/**
 * Put Vea's lower thirds in exactly these scenes, on top of everything else,
 * and take them out of the rest. Nothing else in a scene is touched. One
 * Browser source is shared by every scene, so the band does not reload when
 * the scene changes.
 */
export async function obsSetOverlayScenes(
  value: unknown,
): Promise<{ ok: boolean; error?: 'serve' | 'failed'; scenes?: string[] | null }> {
  const wanted = Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string' && status.scenes.includes(v))
    : [];
  const url = overlayUrl();
  if (wanted.length > 0 && !url) return { ok: false, error: 'serve' };
  try {
    let exists = true;
    try {
      await request('GetInputSettings', { inputName: OVERLAY_SOURCE });
    } catch {
      exists = false;
    }
    const video = await request('GetVideoSettings').catch(() => ({}) as Record<string, unknown>);
    const width = typeof video.baseWidth === 'number' ? video.baseWidth : 1920;
    const height = typeof video.baseHeight === 'number' ? video.baseHeight : 1080;
    const browser = { url, width: 1920, height: 1080, reroute_audio: false, shutdown: false };

    for (const scene of status.scenes) {
      const items = await sceneItems(scene);
      const here = items.filter((i) => i.sourceName === OVERLAY_SOURCE);
      const want = wanted.includes(scene);
      if (!want) {
        for (const item of here) await request('RemoveSceneItem', { sceneName: scene, sceneItemId: item.sceneItemId });
        continue;
      }
      if (here.length > 0) continue;
      let id: unknown;
      if (!exists) {
        const made = await request('CreateInput', {
          sceneName: scene,
          inputName: OVERLAY_SOURCE,
          inputKind: 'browser_source',
          inputSettings: browser,
          sceneItemEnabled: true,
        });
        exists = true;
        id = made.sceneItemId;
      } else {
        const made = await request('CreateSceneItem', { sceneName: scene, sourceName: OVERLAY_SOURCE, sceneItemEnabled: true });
        id = made.sceneItemId;
      }
      // The page is 1920 × 1080; fit it to whatever canvas this OBS uses.
      if (typeof id === 'number') {
        await request('SetSceneItemTransform', {
          sceneName: scene,
          sceneItemId: id,
          sceneItemTransform: {
            positionX: 0,
            positionY: 0,
            alignment: 5,
            boundsType: 'OBS_BOUNDS_SCALE_INNER',
            boundsAlignment: 0,
            boundsWidth: width,
            boundsHeight: height,
          },
        }).catch(() => {});
      }
    }
    // Vea's address can change (a new key, another network): keep OBS on the current one.
    if (exists && url) await request('SetInputSettings', { inputName: OVERLAY_SOURCE, inputSettings: browser });
    if (exists && wanted.length === 0) await request('RemoveInput', { inputName: OVERLAY_SOURCE }).catch(() => {});
    return { ok: true, scenes: await obsOverlayScenes() };
  } catch (err) {
    appendErrorLog('obs lower thirds setup failed', String(err));
    return { ok: false, error: 'failed', scenes: await obsOverlayScenes() };
  }
}

// ── A video on the stream only ─────────────────────────────────────────────

/** Vea's own scene and player in OBS, found by name. Nothing of the church's is touched. */
const VIDEO_SCENE = 'Vea · Video';
const VIDEO_SOURCE = 'Vea · Video';
const VIDEO_POLL_MS = 1000;
let videoPoll: ReturnType<typeof setInterval> | null = null;
/** True while Vea itself is changing scenes for the video, so the change does not end it. */
let switching = false;

/** OBS runs on this computer, so it can open the file itself. */
function obsIsLocal(): boolean {
  const host = target?.host ?? '';
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || lanAddresses().includes(host);
}

function setVideo(patch: Partial<ObsVideo> | null): void {
  publish({ video: patch && status.video ? { ...status.video, ...patch } : (patch as ObsVideo | null) });
}

/**
 * Put a video on the stream and leave the projector alone: Vea's player in
 * its own scene, full canvas, heard on the stream and in the operator's
 * headphones. When it ends the stream goes back to the scene it was on.
 */
export async function obsPlayVideo(
  rawFile: unknown,
  rawTitle: unknown,
): Promise<{ ok: boolean; error?: ObsVideoError }> {
  if (status.state !== 'connected') return { ok: false, error: 'offline' };
  if (typeof rawFile !== 'string' || !rawFile) return { ok: false, error: 'file' };
  const file = path.resolve(rawFile);
  const type = mimeFor(file);
  if (!type || !/^(video|audio)\//.test(type) || !isAllowedPath(file) || !fs.existsSync(file)) {
    return { ok: false, error: 'file' };
  }
  const title = typeof rawTitle === 'string' && rawTitle ? rawTitle.slice(0, 200) : path.basename(file);

  let settings: Record<string, unknown>;
  if (obsIsLocal()) {
    lendVideo(null);
    settings = { is_local_file: true, local_file: file };
  } else {
    const base = overlayUrl();
    if (!base) return { ok: false, error: 'serve' };
    const lent = lendVideo(file)!;
    settings = { is_local_file: false, input: base.replace(/\/?$/, '/') + lent, seekable: true };
  }
  Object.assign(settings, { looping: false, restart_on_activate: true, close_when_inactive: true, clear_on_media_end: true });

  const returnTo = status.video?.returnTo ?? (status.scene !== VIDEO_SCENE ? status.scene : null);
  try {
    // Already there after the first time: OBS refuses, which is fine.
    await request('CreateScene', { sceneName: VIDEO_SCENE }).catch(() => {});
    let exists = true;
    try {
      await request('GetInputSettings', { inputName: VIDEO_SOURCE });
    } catch {
      exists = false;
    }
    if (exists) {
      await request('SetInputSettings', { inputName: VIDEO_SOURCE, inputSettings: settings, overlay: true });
      if (!(await sceneItems(VIDEO_SCENE)).some((i) => i.sourceName === VIDEO_SOURCE)) {
        await request('CreateSceneItem', { sceneName: VIDEO_SCENE, sourceName: VIDEO_SOURCE, sceneItemEnabled: true });
      }
    } else {
      await request('CreateInput', {
        sceneName: VIDEO_SCENE,
        inputName: VIDEO_SOURCE,
        inputKind: 'ffmpeg_source',
        inputSettings: settings,
        sceneItemEnabled: true,
      });
    }
    await fitVideo();
    // Heard at home and in the operator's headphones, like the church's own media source.
    await request('SetInputAudioMonitorType', {
      inputName: VIDEO_SOURCE,
      monitorType: 'OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT',
    }).catch(() => {});

    publish({ video: { title, state: 'loading', cursor: null, duration: null, returnTo } });
    switching = true;
    try {
      await request('SetCurrentProgramScene', { sceneName: VIDEO_SCENE });
      publish({ scene: VIDEO_SCENE });
    } finally {
      switching = false;
    }
    await request('TriggerMediaInputAction', {
      inputName: VIDEO_SOURCE,
      mediaAction: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART',
    }).catch(() => {});
    if (videoPoll) clearInterval(videoPoll);
    videoPoll = setInterval(() => void pollVideo(), VIDEO_POLL_MS);
    return { ok: true };
  } catch (err) {
    appendErrorLog('obs stream video failed', String(err));
    endVideo(false);
    return { ok: false, error: 'failed' };
  }
}

/** Fill the canvas, whatever size this OBS uses. */
async function fitVideo(): Promise<void> {
  const video = await request('GetVideoSettings').catch(() => ({}) as Record<string, unknown>);
  const width = typeof video.baseWidth === 'number' ? video.baseWidth : 1920;
  const height = typeof video.baseHeight === 'number' ? video.baseHeight : 1080;
  for (const item of await sceneItems(VIDEO_SCENE)) {
    if (item.sourceName !== VIDEO_SOURCE) continue;
    await request('SetSceneItemTransform', {
      sceneName: VIDEO_SCENE,
      sceneItemId: item.sceneItemId,
      sceneItemTransform: {
        positionX: 0,
        positionY: 0,
        alignment: 5,
        boundsType: 'OBS_BOUNDS_SCALE_INNER',
        boundsAlignment: 0,
        boundsWidth: width,
        boundsHeight: height,
      },
    }).catch(() => {});
  }
}

async function pollVideo(): Promise<void> {
  if (!status.video) return;
  try {
    const r = await request('GetMediaInputStatus', { inputName: VIDEO_SOURCE });
    const state = String(r.mediaState ?? '');
    const ms = (v: unknown) => (typeof v === 'number' && v >= 0 ? v / 1000 : null);
    if (!status.video) return;
    if (state === 'OBS_MEDIA_STATE_ENDED') {
      endVideo(true);
      return;
    }
    setVideo({
      state: state === 'OBS_MEDIA_STATE_PAUSED' ? 'paused' : state === 'OBS_MEDIA_STATE_PLAYING' ? 'playing' : status.video.state,
      cursor: ms(r.mediaCursor),
      duration: ms(r.mediaDuration),
    });
  } catch {
    // A missed reading; the next one will do.
  }
}

/** Forget the video; with `goBack`, put the stream back on the scene before it. */
function endVideo(goBack: boolean): void {
  if (videoPoll) clearInterval(videoPoll);
  videoPoll = null;
  const was = status.video;
  if (!was) return;
  lendVideo(null);
  setVideo(null);
  if (goBack && was.returnTo && status.scene === VIDEO_SCENE && status.scenes.includes(was.returnTo)) {
    void obsSetScene(was.returnTo);
  }
}

export async function obsVideoAction(action: unknown): Promise<void> {
  if (!status.video) return;
  const actions: Record<string, string> = {
    pause: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PAUSE',
    play: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PLAY',
    stop: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_STOP',
  };
  const mediaAction = typeof action === 'string' ? actions[action] : undefined;
  if (!mediaAction) return;
  try {
    // Off the stream first, so nobody at home sees the player go black.
    if (action === 'stop') endVideo(true);
    await request('TriggerMediaInputAction', { inputName: VIDEO_SOURCE, mediaAction });
    if (action !== 'stop') setVideo({ state: action === 'pause' ? 'paused' : 'playing' });
  } catch (err) {
    appendErrorLog('obs stream video control failed', String(err));
  }
}
