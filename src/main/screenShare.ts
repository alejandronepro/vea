/**
 * A presenter's laptop screen, live on the projector.
 *
 * The presenter opens a page from the remote's server (see `remote.ts`) and
 * shares their screen. The picture goes straight from their browser to each
 * Vea window that shows it, over WebRTC on the local network; main only passes
 * the few messages that set each connection up. Nothing is sent to the
 * internet, and there is no STUN or TURN server: on one Wi-Fi network the
 * computers reach each other directly.
 *
 * A share lasts as long as the presenter's page holds its event stream open.
 * Closing the tab, pressing Stop, or Chrome's own "Stop sharing" bar ends it,
 * and every window showing it is told at once.
 */

import crypto from 'crypto';
import type http from 'http';
import type { WebContents } from 'electron';
import { CH, type ScreenShareInfo, type ScreenSignalIn } from '../shared/ipc';
import { getControlWindow } from './windows';

interface Share {
  id: string;
  deviceId: string;
  name: string;
  startedAt: number;
  presenter: http.ServerResponse;
  /** Windows showing this share, by the viewer id each chose. */
  viewers: Map<string, WebContents>;
  onAir: boolean;
}

const shares = new Map<string, Share>();

const ID = /^[A-Za-z0-9_-]{4,40}$/;
const MAX_SDP = 40_000;

export function listShares(): ScreenShareInfo[] {
  return [...shares.values()]
    .sort((a, b) => a.startedAt - b.startedAt)
    .map(({ id, name, startedAt }) => ({ id, name, startedAt }));
}

function announce(): void {
  getControlWindow()?.webContents.send(CH.screenShares, listShares());
}

function tellViewer(contents: WebContents, message: ScreenSignalIn): void {
  if (!contents.isDestroyed()) contents.send(CH.screenSignalIn, message);
}

function tellPresenter(share: Share, event: string, data: unknown): void {
  share.presenter.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/**
 * The presenter's page opened its stream: a new share. One per device, so a
 * reload replaces the old one instead of leaving a dead picture behind.
 */
export function openShare(deviceId: string, name: string, presenter: http.ServerResponse): Share {
  for (const old of [...shares.values()]) if (old.deviceId === deviceId) endShare(old.id);
  const share: Share = {
    id: crypto.randomBytes(6).toString('base64url'),
    deviceId,
    name: name.trim().slice(0, 60) || 'Presentador',
    startedAt: Date.now(),
    presenter,
    viewers: new Map(),
    onAir: false,
  };
  shares.set(share.id, share);
  tellPresenter(share, 'start', { id: share.id });
  announce();
  return share;
}

export function endShare(id: string): void {
  const share = shares.get(id);
  if (!share) return;
  shares.delete(id);
  for (const contents of new Set(share.viewers.values())) tellViewer(contents, { type: 'ended', shareId: id });
  // Every window learns at once, including ones that never joined (a monitor
  // about to mount the slide).
  const control = getControlWindow()?.webContents;
  if (control && ![...share.viewers.values()].includes(control)) tellViewer(control, { type: 'ended', shareId: id });
  if (!share.presenter.writableEnded) share.presenter.end();
  announce();
}

/** A device was removed or expired: its share ends with it. */
export function endSharesOf(deviceId: string): void {
  for (const share of [...shares.values()]) if (share.deviceId === deviceId) endShare(share.id);
}

export function endAllShares(): void {
  for (const id of [...shares.keys()]) endShare(id);
}

/** The presenter's offer for one window. Only the device that owns the share may send it. */
export function presenterOffer(deviceId: string, value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const { id, viewer, sdp } = value as Record<string, unknown>;
  if (typeof id !== 'string' || typeof viewer !== 'string' || typeof sdp !== 'string') return false;
  if (sdp.length > MAX_SDP) return false;
  const share = shares.get(id);
  if (!share || share.deviceId !== deviceId) return false;
  const contents = share.viewers.get(viewer);
  if (!contents) return false;
  tellViewer(contents, { type: 'offer', shareId: id, viewer, sdp });
  return true;
}

/** A message from a Vea window. Its arguments are untrusted like any IPC. */
export function viewerSignal(sender: WebContents, value: unknown): void {
  if (!value || typeof value !== 'object') return;
  const msg = value as Record<string, unknown>;
  const shareId = typeof msg.shareId === 'string' ? msg.shareId : '';
  const viewer = typeof msg.viewer === 'string' && ID.test(msg.viewer) ? msg.viewer : '';
  if (!viewer) return;
  const share = shares.get(shareId);
  if (!share) {
    // Shown, but already over: say so, so the window stops waiting.
    if (msg.type === 'join') tellViewer(sender, { type: 'ended', shareId });
    return;
  }

  if (msg.type === 'join') {
    const quality = msg.quality === 'monitor' ? 'monitor' : 'full';
    share.viewers.set(viewer, sender);
    sender.once('destroyed', () => {
      if (share.viewers.get(viewer) !== sender) return;
      share.viewers.delete(viewer);
      if (shares.has(share.id)) tellPresenter(share, 'leave', { viewer });
    });
    tellPresenter(share, 'join', { viewer, quality });
    return;
  }
  if (share.viewers.get(viewer) !== sender) return;
  if (msg.type === 'answer' && typeof msg.sdp === 'string' && msg.sdp.length <= MAX_SDP) {
    tellPresenter(share, 'answer', { viewer, sdp: msg.sdp });
  } else if (msg.type === 'leave') {
    share.viewers.delete(viewer);
    tellPresenter(share, 'leave', { viewer });
  }
}

/**
 * Tell each presenter whether their screen is the one on the projector, from
 * what the control window reports for the phones.
 */
export function screenOnAir(source: string | null, black: boolean): void {
  for (const share of shares.values()) {
    const onAir = source === `screen:${share.id}` && !black;
    if (onAir === share.onAir) continue;
    share.onAir = onAir;
    tellPresenter(share, 'onair', { onAir });
  }
}

/** Keep each presenter's stream from being closed by an idle network. */
export function pingPresenters(): void {
  for (const share of shares.values()) share.presenter.write(': ping\n\n');
}
