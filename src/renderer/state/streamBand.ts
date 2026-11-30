/**
 * The lower-thirds band and OBS: serving it, and which scenes carry it.
 *
 * Serving the band used to be a separate switch in Ajustes, so a church could
 * connect OBS and still see "OBS todavía no recibe los rótulos" on Saturday.
 * Now Vea serves it as soon as OBS answers (to the network too when OBS is on
 * another computer), and both Ajustes and the Transmisión tab read which
 * scenes carry it from here.
 */

import { create } from 'zustand';
import { obsWhere, type ObsSettings } from '../../shared/types';
import { DEFAULT_SETTINGS } from '../../shared/schema';
import { useSettings } from './settingsStore';
import { freshKey } from '../lib/util';

const LOCAL = ['localhost', '127.0.0.1', '::1'];

/** OBS is on another computer, so the band has to be reachable on the network. */
export function obsIsRemote(obs: Pick<ObsSettings, 'where' | 'host'>): boolean {
  return obsWhere(obs) !== 'here' && !LOCAL.includes(obs.host.trim().toLowerCase());
}

/** Serve the band, to the network as well when OBS is elsewhere. Does nothing when it already is. */
export async function serveBand(): Promise<void> {
  const settings = useSettings.getState().settings;
  const stream = settings.stream ?? DEFAULT_SETTINGS.stream!;
  const remote = obsIsRemote(settings.obs ?? DEFAULT_SETTINGS.obs!);
  if (stream.enabled && (!remote || stream.lan)) return;
  const lan = remote || !!stream.lan;
  const key = stream.key || freshKey();
  useSettings.getState().update({ stream: { ...stream, enabled: true, lan, key } });
  await window.vea.setStreamEnabled(true, { lan, key });
}

/** The OBS scenes that carry the band; null until OBS has said. */
export const useBandScenes = create<{ scenes: string[] | null }>(() => ({ scenes: null }));

export async function refreshBandScenes(): Promise<string[] | null> {
  const scenes = await window.vea.obsOverlayScenes().catch(() => null);
  useBandScenes.setState({ scenes });
  return scenes;
}

/** Put the band in these scenes (serving it first). */
export async function putBandInScenes(scenes: string[]): Promise<{ ok: boolean; error?: 'serve' | 'failed' }> {
  if (scenes.length > 0) await serveBand();
  const r = await window.vea.obsSetOverlayScenes(scenes);
  if (r.scenes !== undefined) useBandScenes.setState({ scenes: r.scenes });
  return r.ok ? { ok: true } : { ok: false, error: r.error ?? 'failed' };
}
