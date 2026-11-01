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

function run(command: RemoteCommand): void {
  const output = useOutput.getState();
  const playback = usePlayback.getState();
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
function describe(slide: SlidePayload): Pick<RemoteStatus, 'text' | 'position'> {
  switch (slide.kind) {
    case 'hymn': {
      const d = slide.data;
      return {
        text: d.variant === 'title' ? `${d.number} · ${d.title}` : d.content,
        position: d.total > 1 ? { index: d.index, total: d.total } : null,
      };
    }
    case 'bible': {
      const d = slide.data;
      return {
        text: d.columns[0]?.text ?? d.reference,
        position: d.total > 1 ? { index: d.index, total: d.total } : null,
      };
    }
    case 'deck': {
      const d = slide.data;
      return { text: `Diapositiva ${d.index + 1}`, position: d.total > 1 ? { index: d.index, total: d.total } : null };
    }
    case 'message':
      return { text: slide.data.text, position: null };
    case 'countdown':
      return { text: slide.data.message || 'Cuenta regresiva', position: null };
    case 'media':
      return { text: `Video · ${slide.data.name}`, position: null };
    case 'image':
      return { text: `Imagen · ${slide.data.name}`, position: null };
    default:
      return { text: '', position: null };
  }
}

function snapshot(): RemoteStatus {
  const output = useOutput.getState();
  const playback = usePlayback.getState();
  return {
    ...describe(output.live.slide),
    live: output.live.slide.kind === 'blank' ? '' : output.liveLabel,
    next: playback.upNext?.label ?? null,
    staged: output.staged?.label ?? null,
    black: output.live.black,
  };
}

/** Mounted once, at the App root. */
export function usePhoneRemote(): void {
  useEffect(() => {
    const api = window.vea;
    if (!api?.onRemoteCommand) return;

    let last = '';
    const report = () => {
      const status = snapshot();
      const key = JSON.stringify(status);
      if (key === last) return;
      last = key;
      api.sendRemoteStatus(status);
    };

    report();
    const stopOutput = useOutput.subscribe(report);
    const stopPlayback = usePlayback.subscribe(report);
    const stopCommands = api.onRemoteCommand(run);
    return () => {
      stopOutput();
      stopPlayback();
      stopCommands();
    };
  }, []);
}
