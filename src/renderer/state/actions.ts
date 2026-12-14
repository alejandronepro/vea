/**
 * The verbs the library panels call.
 *
 * Panels never touch the output store directly. They describe a cue and say
 * "send it" or "add it", and this module applies the one rule that decides what
 * that means: in preview-first mode a send stages, otherwise it goes to air.
 */

import type { Asset, Cue, EffectFrame, EffectSettings, Service } from '../../shared/types';
import { cueTitle, expandCues } from '../domain/deck';
import { t } from '../lib/i18n';
import { stopTrack } from './hymnAudio';
import { useLibrary } from './libraryStore';
import { useOutput } from './outputStore';
import { usePlayback } from './playbackStore';
import { currentSettings, useSettings } from './settingsStore';
import { toast, useUi } from './uiStore';

/**
 * Put a cue on the screen, or into Preview when the operator works that way.
 * Returns what actually happened, so a caller can word its own feedback.
 */
export async function sendCue(cue: Cue, slideIndex = 0): Promise<'sent' | 'staged'> {
  note(cue);

  if (!currentSettings().previewFirst) {
    await usePlayback.getState().quickSend(cue, slideIndex);
    return 'sent';
  }

  const prepared = await usePlayback.getState().prepare(cue, slideIndex);
  if (!prepared) return 'sent';

  useOutput.getState().stage({ ...prepared, cue, slideIndex });
  return 'staged';
}

/**
 * Put the staged slide on air.
 *
 * A staged cue is handed to the playback engine rather than painted directly,
 * so taking a hymn starts its recording and leaves the transport able to step
 * through its stanzas — the same state as sending it straight to air.
 */
export async function takeToAir(): Promise<void> {
  const staged = useOutput.getState().take();
  if (!staged) return;

  if (staged.cue) await usePlayback.getState().quickSend(staged.cue, staged.slideIndex);
  else useOutput.getState().send(staged.slide, staged.label);
}

/**
 * Blank the screen, and stop whatever is playing behind it.
 *
 * Clearing used to leave the hymn's recording running under an empty screen,
 * which is the loudest mistake this app can make in a quiet room. A quick pick
 * has no deck to return to, so clearing it ends it outright; a running service
 * keeps its place in the rundown and only loses the screen.
 */
export function clearScreen(): void {
  const playback = usePlayback.getState();
  // What was up, so the toast can put it back: an emptied screen is one click
  // from where it was, not a hunt through the library mid-service.
  const was = playback.current
    ? { cue: playback.current.cue, live: playback.live, cueIndex: playback.cueIndex, slideIndex: playback.slideIndex }
    : null;
  if (!playback.live) playback.stop();
  else {
    stopTrack();
    useOutput.getState().clear();
  }
  if (!was) return;
  toast(t('monitor.cleared'), {
    action: {
      label: t('common.undo'),
      run: () => {
        const now = usePlayback.getState();
        if (was.live && now.live) void now.go(was.cueIndex, was.slideIndex);
        else void now.quickSend(was.cue, was.slideIndex);
      },
    },
  });
}

/**
 * Go to one slide of a cue, reusing the deck when that cue is already running.
 *
 * Clicking a line of the hymn on screen used to go through `sendCue`, which
 * rebuilt the deck from scratch: the recording stopped and restarted from zero,
 * and the follower — reading a track that was now at 0:00 — immediately dragged
 * the screen back to the first slide. The line the operator asked for flashed
 * up and vanished. When the cue is the one already playing this is a seek, not
 * a send, so the music keeps its place and moves to meet the slide.
 */
export async function sendCueSlide(cue: Cue, slideIndex: number): Promise<void> {
  const playback = usePlayback.getState();
  const running = playback.current?.cue;
  if (running && running.kind === cue.kind && running.ref === cue.ref) {
    await playback.goToSlide(slideIndex);
    return;
  }
  await sendCue(cue, slideIndex);
}

/** Stage explicitly, whatever the mode — used by "prepare" affordances. */
export async function stageCue(cue: Cue, slideIndex = 0): Promise<void> {
  const prepared = await usePlayback.getState().prepare(cue, slideIndex);
  if (!prepared) return;
  useOutput.getState().stage({ ...prepared, cue, slideIndex });
}

/** Append to the open service, telling the operator which one received it. */
export function addCueToService(cue: Cue): boolean {
  const serviceId = useLibrary.getState().activeServiceId;
  if (!serviceId) {
    toast(t('service.noneSelected'), { tone: 'warn' });
    return false;
  }
  insertCues(serviceId, [cue]);
  return true;
}

/**
 * Put cues into a service at a position (the end when none is given), with the
 * same confirmation and undo as the button. Dragging onto the rundown uses it.
 */
export function insertCues(serviceId: string, cues: Cue[], at?: number): void {
  if (cues.length === 0) return;
  const library = useLibrary.getState();
  library.addCues(serviceId, cues, at);

  const what = cues.length === 1 ? cueTitle(cues[0]) : `${cues.length} ${t('service.items')}`;
  toast(`${what} → ${t('service.added')}`, {
    tone: 'good',
    action: {
      label: t('common.undo'),
      run: () => cues.forEach((cue) => library.removeCue(serviceId, cue.id)),
    },
  });
}

/**
 * Start the open service from the top, or from a given cue.
 *
 * `from` counts rows of the rundown, and a row can be a whole nested service,
 * so it is translated into the flat deck the engine runs: the position the
 * chosen row's first cue ends up at once everything is expanded.
 */
export async function startService(serviceId: string, from = 0): Promise<void> {
  const library = useLibrary.getState();
  const service = library.services.find((s) => s.id === serviceId);
  if (!service || service.cues.length === 0) return;

  const deck = expandCues(service.cues, library.services);
  if (deck.length === 0) return;
  const start = expandCues(service.cues.slice(0, from), library.services).length;

  library.noteService(serviceId);
  applyServiceBackground(service);
  // Starting a program is the move into Culto: the screen comes to the front.
  useUi.getState().setMode('live');
  await usePlayback.getState().start(deck, { kind: 'service', serviceId }, start);
}

/**
 * Go back to where a service was when Vea closed: the same item, the same
 * slide, with its background, and the hymn's recording from that stanza.
 */
export async function resumeService(serviceId: string, cueIndex: number, slideIndex: number): Promise<boolean> {
  const library = useLibrary.getState();
  const service = library.services.find((s) => s.id === serviceId);
  if (!service) return false;
  const deck = expandCues(service.cues, library.services);
  if (deck.length === 0) return false;

  library.setActiveService(serviceId);
  applyServiceBackground(service);
  useUi.getState().setMode('live');
  const index = Math.min(Math.max(0, cueIndex), deck.length - 1);
  await usePlayback.getState().start(deck, { kind: 'service', serviceId }, index, slideIndex);
  return true;
}

/** Put one library image or video behind the slides. */
export function showBackground(asset: Asset): void {
  const output = useOutput.getState();
  if (asset.kind === 'video') {
    output.setBackdrop(
      {
        src: asset.path,
        name: asset.name,
        loop: true,
        muted: true,
        volume: 0,
        commandId: Date.now(),
        command: 'play',
        seekTo: null,
      },
      'media',
    );
  } else if (asset.kind === 'image') {
    output.setBackdrop({ src: asset.path, name: asset.name, fit: 'cover' }, 'image');
  }
}

function assetById(id: string | null | undefined): Asset | null {
  if (!id) return null;
  const asset = useLibrary.getState().assets.find((item) => item.id === id);
  return asset && (asset.kind === 'image' || asset.kind === 'video') ? asset : null;
}

/** The background a service brought with it, so the next service can replace it. */
let serviceBackdropSrc: string | null = null;

/** Vea's own picture, used when the computer's wallpaper cannot be read. */
export const DEFAULT_BACKGROUND_TEMPLATE = 'cruz-amanecer';

/**
 * Put the house background behind the slides, if nothing else is already there.
 *
 * It runs at startup too, so the projector opens on a picture rather than on
 * black: an empty screen reads as "something is broken" to the room. With none
 * chosen yet, that is the computer's own desktop wallpaper, so the projector
 * looks like the rest of the church's screens from the first launch. Choosing
 * Sin fondo in the Fondo menu is what keeps the screen black. Black stays what
 * the Black button does.
 */
export async function applyHouseBackground(): Promise<void> {
  const current = useOutput.getState().live.backdrop;
  if (current && current.src !== serviceBackdropSrc) return;

  const settings = currentSettings();
  let asset = assetById(settings.houseBackgroundId);
  // 0.1.76 put up Vea's own cross before it knew the wallpaper was wanted.
  // That was Vea's choice, not the operator's, so it gives way once.
  const leftByVea =
    !!asset && settings.houseBackgroundAuto === undefined && isTemplatePath(asset.path, DEFAULT_BACKGROUND_TEMPLATE);
  if (leftByVea) {
    const wallpaper = await importDesktopWallpaper(true);
    if (wallpaper) asset = wallpaper;
    // Asked once: a computer whose wallpaper cannot be read keeps the cross.
    else useSettings.getState().update({ houseBackgroundAuto: true });
  }
  if (!asset && !settings.houseBackgroundOff) asset = await defaultBackground();
  if (!asset) return;
  // The picture is copied while this waits; the operator may have put up
  // another in the meantime, and that one wins.
  const now = useOutput.getState().live.backdrop;
  if (now && now !== current) return;
  serviceBackdropSrc = null;
  showBackground(asset);
}

/**
 * Copy the computer's desktop wallpaper into the library and make it the house
 * background. `auto` marks it as Vea's pick rather than the operator's.
 */
export async function importDesktopWallpaper(auto = false): Promise<Asset | null> {
  const result = await window.vea?.importWallpaper();
  if (!result?.ok) return null;
  const asset = addPicture(result.path, t('assets.wallpaper'));
  if (asset) useSettings.getState().update({ houseBackgroundId: asset.id, houseBackgroundOff: false, houseBackgroundAuto: auto });
  return asset;
}

/** The wallpaper, or Vea's own picture when the wallpaper cannot be read. */
async function defaultBackground(): Promise<Asset | null> {
  const wallpaper = await importDesktopWallpaper(true);
  if (wallpaper) return wallpaper;
  const result = await window.vea?.installTemplateBackground(DEFAULT_BACKGROUND_TEMPLATE);
  if (!result?.ok) return null;
  const asset = addPicture(result.path, t('bgTemplate.cruzAmanecer'));
  if (asset) useSettings.getState().update({ houseBackgroundId: asset.id, houseBackgroundAuto: true });
  return asset;
}

function addPicture(path: string, name: string): Asset | null {
  const library = useLibrary.getState();
  return library.assets.find((item) => item.path === path) ?? library.addAssets([{ path, name }])[0] ?? null;
}

/** A template's copy lives at `<userData>/backgrounds/<id>.jpg`. */
function isTemplatePath(path: string, id: string): boolean {
  return path.replace(/\\/g, '/').endsWith(`/backgrounds/${id}.jpg`);
}

/**
 * The background for a service that is starting: its own when it has one,
 * otherwise the house background. A service's own background replaces whatever
 * is up; it is part of how that service was planned to look.
 */
function applyServiceBackground(service: Service): void {
  const own = assetById(service.backgroundId);
  if (own) {
    showBackground(own);
    serviceBackdropSrc = own.path;
    return;
  }
  void applyHouseBackground();
}

/** The overlay effect as the output window paints it, or null when it cannot. */
function effectFrame(effect: EffectSettings): EffectFrame | null {
  if (!effect.show) return null;
  if (effect.kind !== 'video') return { kind: effect.kind };
  const asset = assetById(effect.assetId);
  return asset && asset.kind === 'video' ? { kind: 'video', src: asset.path } : null;
}

/** Change the overlay effect, save the choice, and put it on the screen. */
export function setEffect(patch: Partial<EffectSettings>): void {
  const effect = { ...currentSettings().effect, ...patch };
  useSettings.getState().update({ effect });
  useOutput.getState().setEffect(effectFrame(effect));
}

function note(cue: Cue): void {
  const library = useLibrary.getState();
  if (cue.kind === 'hymn') library.noteHymn(parseInt(cue.ref, 10));
  if (cue.kind === 'bible') library.noteBible(cue.ref);
}
