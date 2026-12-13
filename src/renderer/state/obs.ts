/**
 * OBS on the streaming computer, as the control window sees it.
 *
 * Main keeps the connection; this mirrors its status and, with automatic
 * scenes on, picks the stream's scene from what the projector is showing:
 * a hymn can bring up "Cámara + letra", black can go back to "Cámara". It
 * switches only when the kind of thing on screen changes, so a scene the
 * operator picks by hand stays until the next hymn, passage or video.
 */

import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type { ObsAudioInput, ObsSoundPrefs, ObsStatus } from '../../shared/ipc';
import type { ObsSceneMoment, ObsSettings, OutputState } from '../../shared/types';
import { DEFAULT_SETTINGS } from '../../shared/schema';
import { useOutput } from './outputStore';
import { useSettings } from './settingsStore';
import { refreshBandScenes, serveBand, useBandScenes } from './streamBand';
import { toast } from './uiStore';
import { t } from '../lib/i18n';

export const OBS_MOMENTS: ObsSceneMoment[] = ['black', 'hymn', 'bible', 'media', 'other'];

const OFF: ObsStatus = {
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

export const useObs = create<{ status: ObsStatus; audio: ObsAudioInput[] }>(() => ({ status: OFF, audio: [] }));

export function obsSettings(): ObsSettings {
  return useSettings.getState().settings.obs ?? DEFAULT_SETTINGS.obs!;
}

/** What kind of thing the projector shows, for choosing a scene. */
export function obsMoment(live: OutputState): ObsSceneMoment {
  if (live.black) return 'black';
  switch (live.slide.kind) {
    case 'blank':
      return 'black';
    case 'hymn':
      return 'hymn';
    case 'bible':
      return 'bible';
    case 'media':
    case 'image':
    case 'screen':
      return 'media';
    default:
      return 'other';
  }
}

/**
 * A first guess at which scene goes with what, from the names a church gives
 * its scenes: one with the words ("letra", "texto") for hymns and passages,
 * the plain camera for an empty screen, the projector or full screen for
 * videos and announcements. Moments with no likely scene are left alone.
 */
export function guessScenes(scenes: string[]): Record<ObsSceneMoment, string> {
  const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const find = (...words: string[]) => scenes.find((scene) => words.some((w) => fold(scene).includes(w))) ?? '';
  const words = find('letra', 'texto', 'lyric', 'himno', 'biblia', 'verso', 'subtit');
  const full = find('pantalla', 'proyector', 'completa', 'diapositiva', 'presentacion', 'screen', 'slide', 'video');
  const camera =
    scenes.find((scene) => /^(camara|camera|cam|pulpito|predicador|principal)\b/.test(fold(scene)) && scene !== words) ??
    scenes.find((scene) => /camara|camera|pulpito/.test(fold(scene)) && scene !== words && scene !== full) ??
    '';
  const notices = find('anuncio', 'aviso', 'announce');
  return {
    black: camera,
    hymn: words,
    bible: words,
    media: full,
    other: notices || full,
  };
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const CAMERA = /camara|camera|\bcam\b|pulpito|predicador/;
const PROJECTOR = /proyector|projector|pantalla|screen|slide|diapositiva|presentacion|letra|biblia/;

/** What a scene shows, from its name: the camera, the projector, or both. */
export function sceneKind(scene: string): 'camera' | 'projector' | 'both' | 'other' {
  const name = fold(scene);
  const cam = CAMERA.test(name);
  const proj = PROJECTOR.test(name);
  return cam && proj ? 'both' : cam ? 'camera' : proj ? 'projector' : 'other';
}

/**
 * The scenes most services switch between, guessed from their names: the
 * camera, the camera with the projector, and the projector. The shortest name
 * of each kind wins, so "camera" beats "camera zoomed".
 */
export function guessFavorites(scenes: string[]): string[] {
  const pick = (kind: ReturnType<typeof sceneKind>) =>
    scenes.filter((scene) => sceneKind(scene) === kind).sort((a, b) => a.length - b.length)[0];
  return [pick('camera'), pick('both'), pick('projector')].filter((scene): scene is string => !!scene);
}

/** The scenes shown big: the operator's own choice, or the guess. */
export function favoriteScenes(scenes: string[], pinned: string[] | undefined): string[] {
  return pinned ? pinned.filter((scene) => scenes.includes(scene)) : guessFavorites(scenes);
}

/** OBS answered: setup is done, and the Transmisión tab can run the stream. */
function markReady(): void {
  const save = () => {
    const { settings, update } = useSettings.getState();
    if (settings.obs && !settings.obs.ready) update({ obs: { ...settings.obs, ready: true } });
  };
  // Written before the stored settings arrive, it would be overwritten by them.
  if (useSettings.getState().ready) return save();
  const stop = useSettings.subscribe((state) => {
    if (!state.ready) return;
    stop();
    save();
  });
}

/** How the stream's sound is handled, from the settings, for main to apply in OBS. */
export function soundPrefs(obs: ObsSettings): ObsSoundPrefs {
  return {
    listen: obs.listen !== false,
    listenMics: obs.listenMics === true,
    autoVolume: obs.autoVolume !== false,
    pick: obs.listenPick ?? {},
  };
}

/** Mounted once, at the App root: mirrors OBS and runs automatic scenes. */
export function useObsLink(): void {
  useEffect(() => {
    const api = window.vea;
    if (!api?.obsStatus) return;
    let alive = true;
    // Main applies these on every connect; send them now and whenever they change.
    let sentPrefs = '';
    const sendPrefs = () => {
      const prefs = soundPrefs(obsSettings());
      const key = JSON.stringify(prefs);
      if (key === sentPrefs || !useSettings.getState().ready) return;
      sentPrefs = key;
      void api.obsSoundPrefs?.(prefs);
    };
    sendPrefs();
    const stopPrefs = useSettings.subscribe(sendPrefs);
    void api.obsStatus().then((status) => {
      if (!alive) return;
      useObs.setState({ status });
      if (status.state === 'connected') {
        markReady();
        // Serve first, so the scene check can point OBS at the live address.
        void serveBand()
          .catch(() => {})
          .then(() => refreshBandScenes());
      }
    });
    const stopStatus = api.onObsStatus((status) => {
      const was = useObs.getState().status.state;
      useObs.setState(status.state === 'connected' ? { status } : { status, audio: [] });
      // OBS just answered: serve the band without being asked, and learn
      // which scenes carry it, so the Transmisión tab can say what is missing.
      if (status.state === 'connected' && was !== 'connected') {
        markReady();
        // Serve first, so the scene check can point OBS at the live address.
        void serveBand()
          .catch(() => {})
          .then(() => refreshBandScenes());
      }
      if (status.state !== 'connected') useBandScenes.setState({ scenes: null });
    });
    const stopAudio = api.onObsAudio?.((audio) => useObs.setState({ audio })) ?? (() => {});

    let last = obsMoment(useOutput.getState().live);
    const stopOutput = useOutput.subscribe((state) => {
      const moment = obsMoment(state.live);
      if (moment === last) return;
      last = moment;
      const obs = obsSettings();
      const status = useObs.getState().status;
      if (!obs.enabled || !obs.auto || status.state !== 'connected') return;
      // A video on the stream only stays on the stream whatever the projector does.
      if (status.video) return;
      const scene = obs.scenes[moment];
      if (scene && status.scenes.includes(scene) && status.scene !== scene) void api.obsSetScene(scene);
    });

    return () => {
      alive = false;
      stopStatus();
      stopAudio();
      stopOutput();
      stopPrefs();
    };
  }, []);
}

/**
 * OBS's picture of the scene on air, one frame a second, while anything is
 * showing it. The strip under the monitors and the Transmisión page can both be
 * up at once; they share one poll, so OBS is not asked twice a second.
 */
let shotViewers = 0;
const shotListeners = new Set<(src: string | null) => void>();
let lastShot: string | null = null;
let shotRunning = false;

async function pollShots(): Promise<void> {
  if (shotRunning) return;
  shotRunning = true;
  while (shotViewers > 0 && useObs.getState().status.state === 'connected') {
    const image = await window.vea.obsScreenshot().catch(() => null);
    if (image) {
      lastShot = image;
      shotListeners.forEach((fn) => fn(image));
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (useObs.getState().status.state !== 'connected') lastShot = null;
  shotRunning = false;
}

export function useObsShot(): string | null {
  const connected = useObs((s) => s.status.state === 'connected');
  const [src, setSrc] = useState<string | null>(connected ? lastShot : null);
  useEffect(() => {
    if (!connected) {
      setSrc(null);
      return;
    }
    shotListeners.add(setSrc);
    shotViewers += 1;
    void pollShots();
    return () => {
      shotListeners.delete(setSrc);
      shotViewers -= 1;
    };
  }, [connected]);
  return connected ? src : null;
}

/**
 * Play a video on the livestream only. The projector keeps what it shows;
 * OBS switches to Vea's video scene and back again when the video ends.
 */
export async function sendToStream(file: string, title: string): Promise<boolean> {
  const result = await window.vea.obsPlayVideo(file, title);
  if (result.ok) {
    toast(`${t('streamVideo.sent')}: ${title}`, { tone: 'good' });
    return true;
  }
  toast(t(`streamVideo.${result.error ?? 'failed'}` as const), { tone: 'warn' });
  return false;
}

/** True when OBS is connected, so Solo transmisión can be offered. */
export function useCanStream(): boolean {
  const enabled = useSettings((s) => s.settings.obs?.enabled ?? false);
  const connected = useObs((s) => s.status.state === 'connected');
  return enabled && connected;
}
