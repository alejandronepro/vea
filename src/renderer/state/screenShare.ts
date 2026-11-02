/**
 * A presenter's laptop screen, as each Vea window receives it.
 *
 * The picture is not in the output state: a MediaStream cannot cross windows.
 * The state carries the share's id, and every window that paints that slide
 * opens its own connection to the presenter's browser here, once, however many
 * monitors in it show the same share. The projector asks for the full picture;
 * the control window asks for a small one, and the sound, because Vea plays
 * every sound from the control window.
 *
 * Main only relays the handful of messages that set a connection up. There is
 * no STUN server: on one network the two computers reach each other directly.
 */

import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type { ScreenShareInfo, ScreenSignalIn } from '../../shared/ipc';
import { t } from '../lib/i18n';
import { toast, useUi } from './uiStore';

export type ScreenState = 'connecting' | 'live' | 'ended';

interface Connection {
  shareId: string;
  viewer: string;
  pc: RTCPeerConnection | null;
  stream: MediaStream | null;
  state: ScreenState;
  users: number;
  listeners: Set<() => void>;
  timer: ReturnType<typeof setTimeout> | null;
  release: ReturnType<typeof setTimeout> | null;
}

const isOutput = typeof window !== 'undefined' && window.location.hash.startsWith('#/output');
const QUALITY = isOutput ? 'full' : 'monitor';

const connections = new Map<string, Connection>();
/** Shares that are over, so a slide mounted later does not wait for them. */
const ended = new Set<string>();
let wired = false;

function viewerId(): string {
  return `v${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

function notify(conn: Connection): void {
  for (const fn of conn.listeners) fn();
}

function closePeer(conn: Connection): void {
  if (conn.timer) clearTimeout(conn.timer);
  conn.timer = null;
  conn.pc?.close();
  conn.pc = null;
}

/** Ask the presenter for a picture; again after a while if none came. */
function join(conn: Connection): void {
  closePeer(conn);
  if (conn.state === 'ended') return;
  conn.viewer = viewerId();
  window.vea.screenSignal({ type: 'join', shareId: conn.shareId, viewer: conn.viewer, quality: QUALITY });
  conn.timer = setTimeout(() => {
    if (conn.state !== 'live') join(conn);
  }, 6000);
}

function waitIce(pc: RTCPeerConnection): Promise<void> {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') return resolve();
    const timer = setTimeout(resolve, 2500);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

async function answer(conn: Connection, sdp: string): Promise<void> {
  conn.pc?.close();
  const pc = new RTCPeerConnection({ iceServers: [] });
  conn.pc = pc;
  const viewer = conn.viewer;
  const stream = new MediaStream();
  pc.ontrack = (event) => {
    stream.addTrack(event.track);
    conn.stream = stream;
    conn.state = 'live';
    notify(conn);
  };
  pc.onconnectionstatechange = () => {
    if (conn.pc !== pc) return;
    // A laptop that slept or walked out of Wi-Fi range: keep asking.
    if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
      if (conn.state === 'ended') return;
      conn.state = 'connecting';
      conn.stream = null;
      notify(conn);
      if (conn.timer) clearTimeout(conn.timer);
      conn.timer = setTimeout(() => join(conn), 1500);
    }
  };
  try {
    await pc.setRemoteDescription({ type: 'offer', sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await waitIce(pc);
    if (conn.pc !== pc || conn.viewer !== viewer) return;
    window.vea.screenSignal({ type: 'answer', shareId: conn.shareId, viewer, sdp: pc.localDescription?.sdp ?? '' });
  } catch (err) {
    console.warn('[vea] screen share could not connect', err);
  }
}

function end(shareId: string): void {
  ended.add(shareId);
  const conn = connections.get(shareId);
  if (!conn) return;
  conn.state = 'ended';
  conn.stream = null;
  closePeer(conn);
  notify(conn);
}

function onSignal(message: ScreenSignalIn): void {
  if (message.type === 'ended') {
    end(message.shareId);
    return;
  }
  const conn = connections.get(message.shareId);
  if (!conn || conn.viewer !== message.viewer) return;
  void answer(conn, message.sdp);
}

function wire(): void {
  if (wired || !window.vea?.onScreenSignal) return;
  wired = true;
  window.vea.onScreenSignal(onSignal);
}

function acquire(shareId: string): Connection {
  wire();
  let conn = connections.get(shareId);
  if (!conn) {
    conn = {
      shareId,
      viewer: '',
      pc: null,
      stream: null,
      state: ended.has(shareId) ? 'ended' : 'connecting',
      users: 0,
      listeners: new Set(),
      timer: null,
      release: null,
    };
    connections.set(shareId, conn);
    join(conn);
  }
  if (conn.release) clearTimeout(conn.release);
  conn.release = null;
  conn.users += 1;
  return conn;
}

/**
 * Let go a moment later, not at once: a share moving from Preview to Program
 * unmounts one monitor and mounts the other, and should not reconnect.
 */
function release(conn: Connection): void {
  conn.users -= 1;
  if (conn.users > 0) return;
  conn.release = setTimeout(() => {
    if (conn.users > 0) return;
    if (conn.state !== 'ended') window.vea.screenSignal({ type: 'leave', shareId: conn.shareId, viewer: conn.viewer });
    closePeer(conn);
    connections.delete(conn.shareId);
  }, 4000);
}

/** The live picture of a share, for as long as the caller is mounted. */
export function useScreenStream(shareId: string | null): { stream: MediaStream | null; state: ScreenState } {
  const [, repaint] = useState(0);
  const [conn, setConn] = useState<Connection | null>(null);

  useEffect(() => {
    if (!shareId || !window.vea?.screenSignal) return;
    const next = acquire(shareId);
    const listener = () => repaint((n) => n + 1);
    next.listeners.add(listener);
    setConn(next);
    return () => {
      next.listeners.delete(listener);
      release(next);
      setConn(null);
    };
  }, [shareId]);

  if (!shareId) return { stream: null, state: 'ended' };
  if (!conn) return { stream: null, state: ended.has(shareId) ? 'ended' : 'connecting' };
  return { stream: conn.stream, state: conn.state };
}

// ── Who is sharing (control window) ─────────────────────────────────────────

export const useScreenShares = create<{ shares: ScreenShareInfo[] }>(() => ({ shares: [] }));

/** Mounted once, at the App root: the list of shares, and a word when one starts. */
export function useScreenShareList(): void {
  useEffect(() => {
    const api = window.vea;
    if (!api?.screenList) return;
    let alive = true;
    void api.screenList().then((shares) => alive && useScreenShares.setState({ shares }));
    const stop = api.onScreenShares((shares) => {
      const before = new Set(useScreenShares.getState().shares.map((s) => s.id));
      useScreenShares.setState({ shares });
      for (const share of shares) {
        if (before.has(share.id)) continue;
        toast(`${share.name} ${t('screen.started')}`, {
          action: {
            label: t('assets.show'),
            run: () => {
              const ui = useUi.getState();
              ui.setTab('assets');
              ui.setPanel('assets', { mode: 'library' });
            },
          },
        });
      }
    });
    return () => {
      alive = false;
      stop();
    };
  }, []);
}
