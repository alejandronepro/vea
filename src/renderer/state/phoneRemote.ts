/**
 * The phone remote's side of the control window.
 *
 * Main serves the page and hands each button press here, because the playback
 * engine lives in this window. A press means what the matching key means, so
 * the phone and the keyboard never disagree: Next takes a staged slide or
 * advances, Previous steps back, the item buttons move through the service,
 * and Black toggles the screen.
 */

import { useEffect } from 'react';
import type { RemoteCommand, RemoteStatus } from '../../shared/ipc';
import type { SlidePayload } from '../../shared/types';
import { useOutput } from './outputStore';
import { usePlayback } from './playbackStore';
import { takeToAir } from './actions';
import { useLibrary } from './libraryStore';
import { cueTitle } from '../domain/deck';
import { ensureDeck } from './decks';
import { isDeckFile } from '../domain/slides';
import { toast, useUi } from './uiStore';
import { t } from '../lib/i18n';

function run(command: RemoteCommand): void {
  const output = useOutput.getState();
  const playback = usePlayback.getState();
  const jump = /^(cue|slide):(\d+)$/.exec(command);
  if (jump) {
    const index = Number(jump[2]);
    if (jump[1] === 'slide') {
      if (playback.current && index < playback.current.slides.length) void playback.goToSlide(index);
    } else if (playback.live && playback.deck[index] && !playback.deck[index].skipped) {
      void playback.go(index, 0);
    }
    return;
  }
  switch (command) {
    case 'next':
      if (output.staged) void takeToAir();
      else void playback.next();
      break;
    case 'previous':
      void playback.previous();
      break;
    case 'nextCue':
      void playback.nextCue();
      break;
    case 'previousCue':
      void playback.previousCue();
      break;
    case 'black':
      output.setBlack(!output.live.black);
      break;
  }
}

/** The words on the slide, or a word for it when it has none to read. */
/** The words on a slide, where it sits in its cue, and a name for it. */
function describe(slide: SlidePayload): Pick<RemoteStatus, 'text' | 'position'> & { label: string } {
  switch (slide.kind) {
    case 'hymn': {
      const d = slide.data;
      return {
        text: d.variant === 'title' ? `${d.number} · ${d.title}` : d.content,
        position: d.total > 1 ? { index: d.index, total: d.total } : null,
        label:
          d.variant === 'title'
            ? `${d.number} · ${d.title}`
            : `${d.number} · ${d.title} — ${d.variant === 'chorus' ? 'Coro' : `Estrofa ${d.marker}`}`,
      };
    }
    case 'bible': {
      const d = slide.data;
      return {
        text: d.columns[0]?.text ?? d.reference,
        position: d.total > 1 ? { index: d.index, total: d.total } : null,
        label: d.reference,
      };
    }
    case 'deck': {
      const d = slide.data;
      return {
        text: `Diapositiva ${d.index + 1}`,
        position: d.total > 1 ? { index: d.index, total: d.total } : null,
        label: d.name,
      };
    }
    case 'message':
      return { text: slide.data.text, position: null, label: 'Mensaje' };
    case 'countdown':
      return { text: slide.data.message || 'Cuenta regresiva', position: null, label: 'Cuenta regresiva' };
    case 'media':
      return { text: `Video · ${slide.data.name}`, position: null, label: slide.data.name };
    case 'image':
      return { text: `Imagen · ${slide.data.name}`, position: null, label: slide.data.name };
    default:
      return { text: '', position: null, label: '' };
  }
}

/** The slide Next would put on screen: what is staged, else the next in the deck. */
function nextSlide(): SlidePayload | null {
  const output = useOutput.getState();
  const playback = usePlayback.getState();
  if (output.staged) return output.staged.slide;
  if (playback.upNext) return playback.upNext.slide;
  // A single pick from the library has no deck behind it, but its own slides still follow.
  const following = playback.current?.slides[playback.slideIndex + 1];
  return following && output.live.slide.kind !== 'blank' ? following : null;
}

/** The first line of a slide, for the list of slides. */
function firstLine(slide: SlidePayload): string {
  const { text, label } = describe(slide);
  const line = (slide.kind === 'hymn' && slide.data.variant === 'title' ? label : text).split('\n')[0].trim();
  return line.slice(0, 120) || label;
}

function serviceName(): string {
  const { source } = usePlayback.getState();
  if (source.kind !== 'service') return '';
  return useLibrary.getState().services.find((s) => s.id === source.serviceId)?.name ?? '';
}

function snapshot(): RemoteStatus {
  const output = useOutput.getState();
  const playback = usePlayback.getState();
  const upcoming = nextSlide();
  const described = upcoming ? describe(upcoming) : null;
  const { label: _label, ...now } = describe(output.live.slide);
  return {
    ...now,
    live: output.live.slide.kind === 'blank' ? '' : output.liveLabel,
    next: playback.upNext?.label ?? (described?.label || null),
    nextText: described ? described.text || ' ' : null,
    nextPosition: described?.position ?? null,
    staged: output.staged?.label ?? null,
    black: output.live.black,
    order: playback.live
      ? {
          title: serviceName(),
          items: playback.deck.map((cue) => ({
            title: cueTitle(cue).slice(0, 120),
            kind: cue.kind,
            skipped: !!cue.skipped,
          })),
          current: playback.cueIndex,
        }
      : null,
    slides:
      playback.current && output.live.slide.kind !== 'blank'
        ? { items: playback.current.slides.map(firstLine), current: playback.slideIndex }
        : null,
    startedAt: playback.live ? playback.startedAt : null,
    now: Date.now(),
    source: liveSource(),
  };
}

/** The file on screen, so a presenter's phone can tell it is theirs. */
function liveSource(): string | null {
  const slide = useOutput.getState().live.slide;
  if (slide.kind === 'image') return slide.data.src;
  if (slide.kind !== 'deck') return null;
  const cue = usePlayback.getState().current?.cue;
  return cue?.kind === 'slides' ? cue.ref : null;
}

/**
 * A presenter's file arrived: into the library, with who sent it, and a word
 * to the operator. Nothing goes on screen until the operator sends it.
 */
function receive(file: { path: string; name: string; from: string }): void {
  const added = useLibrary.getState().addAssets([{ path: file.path, name: file.name, receivedFrom: file.from }]);
  if (added.length === 0) return;
  const tell = () =>
    toast(`${file.from} ${t('assets.received')} ${file.name}`, {
      action: {
        label: t('assets.show'),
        run: () => {
          const ui = useUi.getState();
          ui.setTab('assets');
          ui.setPanel('assets', { mode: 'library', filter: 'received', query: '' });
        },
      },
    });
  // A presentation is turned into pictures now, so it is ready when sent; its
  // progress shows in the same place, and the notice follows once it is done.
  if (isDeckFile(file.path)) void ensureDeck(file.path).then((deck) => deck && tell());
  else tell();
}

/** Mounted once, at the App root. */
export function usePhoneRemote(): void {
  useEffect(() => {
    const api = window.vea;
    if (!api?.onRemoteCommand) return;

    let last = '';
    const report = () => {
      const status = snapshot();
      const key = JSON.stringify({ ...status, now: 0 });
      if (key === last) return;
      last = key;
      api.sendRemoteStatus(status);
    };

    report();
    const stopOutput = useOutput.subscribe(report);
    const stopPlayback = usePlayback.subscribe(report);
    const stopCommands = api.onRemoteCommand(run);
    const stopReceived = api.onRemoteReceived?.(receive) ?? (() => {});
    return () => {
      stopOutput();
      stopPlayback();
      stopCommands();
      stopReceived();
    };
  }, []);
}
