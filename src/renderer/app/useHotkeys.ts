import { useEffect } from 'react';
import { useOutput } from '../state/outputStore';
import { usePlayback } from '../state/playbackStore';
import { useUi, type LibraryTab } from '../state/uiStore';
import { clearScreen, takeToAir } from '../state/actions';
import { MOD_KEY } from '../lib/util';

const TAB_ORDER: LibraryTab[] = ['hymnal', 'bible', 'assets', 'messages', 'timer'];

/** True when the key should go to the field the operator is typing in. */
function isTyping(target: EventTarget | null): boolean {
  const node = target as HTMLElement | null;
  if (!node) return false;
  return (
    node.tagName === 'INPUT' ||
    node.tagName === 'TEXTAREA' ||
    node.tagName === 'SELECT' ||
    node.isContentEditable
  );
}

/**
 * Global keyboard control.
 *
 * The bindings a live operator uses are the ones that work with the hands off
 * the mouse and the eyes on the platform: space to advance, arrows to step,
 * B to kill the screen. Anything destructive needs a modifier or a button.
 */
export function useHotkeys(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      const ui = useUi.getState();
      const output = useOutput.getState();
      const playback = usePlayback.getState();

      // Search is reachable from anywhere, including from inside a text field.
      if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        ui.togglePalette();
        return;
      }

      if (mod && /^[1-5]$/.test(event.key)) {
        event.preventDefault();
        ui.setTab(TAB_ORDER[Number(event.key) - 1]);
        return;
      }

      if (ui.paletteOpen) return;
      if (isTyping(event.target)) return;

      switch (event.key) {
        case ' ':
          event.preventDefault();
          // Space means "go": take what is staged, or advance what is live.
          if (output.staged) {
            void takeToAir();
            break;
          }
          // With a recording loaded, the music is what advances the slides, so
          // the thing an operator reaches for mid-hymn is the pause — not a
          // Next that would only fight the follower. Enter still steps.
          if (playback.audio.hasTrack) playback.toggleTrack();
          else void playback.next();
          break;

        case 'Enter':
          event.preventDefault();
          if (output.staged) void takeToAir();
          else void playback.next();
          break;

        case 'ArrowRight':
        case 'PageDown':
          event.preventDefault();
          void playback.next();
          break;

        case 'ArrowLeft':
        case 'PageUp':
          event.preventDefault();
          void playback.previous();
          break;

        case 'ArrowDown':
          event.preventDefault();
          void playback.nextCue();
          break;

        case 'ArrowUp':
          event.preventDefault();
          void playback.previousCue();
          break;

        case 'b':
        case 'B':
          event.preventDefault();
          output.setBlack(!output.live.black);
          break;

        case 'f':
        case 'F':
          event.preventDefault();
          output.setFreeze(!output.live.freeze);
          break;

        case 'Escape':
          // Escape backs out one step at a time: first the staged slide, then
          // the screen. It never stops a running service — that needs a button.
          if (output.staged) output.discard();
          else if (output.live.slide.kind !== 'blank') clearScreen();
          break;

        case '?':
          event.preventDefault();
          ui.setShortcutsOpen(true);
          break;

        default:
          break;
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export const SHORTCUTS: { keys: string[]; description: string }[] = [
  {
    keys: ['Espacio'],
    description: 'Enviar lo preparado, pausar la pista del himno, o pasar a la siguiente',
  },
  { keys: ['Intro'], description: 'Pasar a la siguiente diapositiva' },
  { keys: ['←', '→'], description: 'Diapositiva anterior y siguiente' },
  { keys: ['↑', '↓'], description: 'Elemento anterior y siguiente del programa' },
  { keys: ['B'], description: 'Poner la pantalla en negro' },
  { keys: ['F'], description: 'Congelar la imagen' },
  { keys: ['Esc'], description: 'Descartar lo preparado, luego vaciar la pantalla' },
  { keys: [MOD_KEY, 'K'], description: 'Buscar en todo' },
  { keys: [MOD_KEY, '1'], description: 'Ir a una pestaña de la biblioteca' },
  { keys: ['?'], description: 'Ver estos atajos' },
];
