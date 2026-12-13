import { useEffect } from 'react';
import { useOutput } from '../state/outputStore';
import { usePlayback } from '../state/playbackStore';
import { useSlideMedia } from '../state/slideMedia';
import { toast, useUi, type LibraryTab } from '../state/uiStore';
import { useSettings } from '../state/settingsStore';
import { t } from '../lib/i18n';
import type { UiScale } from '../../shared/types';
import { takeToAir } from '../state/actions';
import { useLibrary } from '../state/libraryStore';
import { MOD_KEY } from '../lib/util';
import { followDeckLink } from '../state/deckJump';

const SCALE_STEPS: UiScale[] = ['compact', 'normal', 'large', 'xlarge'];
const SCALE_LABELS = {
  compact: 'settings.scaleCompact',
  normal: 'settings.scaleNormal',
  large: 'settings.scaleLarge',
  xlarge: 'settings.scaleXLarge',
} as const;

const TAB_ORDER: LibraryTab[] = ['hymnal', 'bible', 'assets', 'downloads', 'messages', 'stream'];

/** True when the key should go to the field the operator is typing in. */
function isTyping(target: EventTarget | null): boolean {
  const node = target as HTMLElement | null;
  if (!node) return false;
  return (
    node.tagName === 'INPUT' ||
    node.tagName === 'TEXTAREA' ||
    node.tagName === 'SELECT' ||
    node.dataset?.select !== undefined ||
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
    // Digits typed before Enter jump to that slide, as in a PowerPoint show.
    let typed = '';
    let typedAt = 0;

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

      // Bigger or smaller text in Vea, as in a browser. The setting has been in
      // Ajustes all along, but the person who needs it most is the one least
      // likely to go looking for it there.
      if (mod && (event.key === '+' || event.key === '=' || event.key === '-' || event.key === '0')) {
        event.preventDefault();
        const settings = useSettings.getState();
        const now = SCALE_STEPS.indexOf(settings.settings.uiScale);
        const next =
          event.key === '0'
            ? SCALE_STEPS.indexOf('normal')
            : Math.max(0, Math.min(SCALE_STEPS.length - 1, now + (event.key === '-' ? -1 : 1)));
        if (next !== now) void settings.update({ uiScale: SCALE_STEPS[next] });
        toast(`${t('settings.uiScale')}: ${t(SCALE_LABELS[SCALE_STEPS[next]])}`);
        return;
      }

      if (mod && /^[1-6]$/.test(event.key)) {
        event.preventDefault();
        ui.setTab(TAB_ORDER[Number(event.key) - 1]);
        return;
      }

      if (ui.paletteOpen) return;
      if (isTyping(event.target)) return;

      // Undo and redo the last change to the programs. In a text field the
      // same keys undo the typing instead, which is why this comes after.
      const key = event.key.toLowerCase();
      if (mod && !event.altKey && (key === 'z' || key === 'y')) {
        event.preventDefault();
        const library = useLibrary.getState();
        if (key === 'y' || event.shiftKey) library.redo();
        else library.undo();
        return;
      }

      if (/^[0-9]$/.test(event.key) && !mod && !event.altKey) {
        typed = (Date.now() - typedAt < 2000 ? typed : '') + event.key;
        typedAt = Date.now();
        return;
      }
      const slideNumber = Date.now() - typedAt < 2000 ? parseInt(typed, 10) : NaN;
      typed = '';
      if (event.key === 'Enter' && Number.isInteger(slideNumber) && slideNumber > 0 && playback.current) {
        event.preventDefault();
        void playback.goToSlide(slideNumber - 1);
        return;
      }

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
          // Likewise a PowerPoint video that has started: Space pauses it.
          else if (
            output.live.slide.kind === 'deck' &&
            (output.live.slide.data.mediaControl || useSlideMedia.getState().started)
          ) {
            playback.toggleSlideMedia();
          } else void playback.next();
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
        case 'Backspace':
          event.preventDefault();
          void playback.previous();
          break;

        case 'Home':
          event.preventDefault();
          void playback.goToSlide(0);
          break;

        case 'End':
          event.preventDefault();
          if (playback.current) void playback.goToSlide(playback.current.slides.length - 1);
          break;

        // F5 is what a clicker's "start show" button sends.
        case 'F5':
          event.preventDefault();
          if (output.staged) void takeToAir();
          ui.setPresenterOpen(true);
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
        case '.':
          event.preventDefault();
          output.setBlack(!output.live.black);
          break;

        case 'f':
        case 'F':
          event.preventDefault();
          output.setFreeze(!output.live.freeze);
          break;

        case 'Escape':
          // Escape backs out one step at a time: first the presenter view, then
          // the staged slide. It never touches the screen: Escape is the key
          // people press to close things, and one stray press used to empty
          // the projector mid-service. Emptying it is the monitor's button.
          if (ui.presenterOpen) ui.setPresenterOpen(false);
          else if (output.staged) output.discard();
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
    // Keys pressed while the projector window has focus arrive here too.
    const stopForwarding = window.vea?.onOutputKey((key) => {
      if (key.key === 'DeckLink') {
        if (key.link !== undefined) followDeckLink(key.link);
        return;
      }
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: key.key,
          shiftKey: key.shift,
          ctrlKey: key.ctrl,
          metaKey: key.meta,
          altKey: key.alt,
          cancelable: true,
        }),
      );
    });
    return () => {
      window.removeEventListener('keydown', onKey);
      stopForwarding?.();
    };
  }, []);
}

export const SHORTCUTS: { keys: string[]; description: string }[] = [
  {
    keys: ['Espacio'],
    description: 'Enviar lo preparado, pausar la pista del himno o el video de la diapositiva, o pasar a la siguiente',
  },
  { keys: ['Intro'], description: 'Pasar a la siguiente diapositiva' },
  { keys: ['←', '→'], description: 'Diapositiva anterior y siguiente (también Re Pág / Av Pág del control remoto). Si la diapositiva tiene un video que espera un clic, la primera pulsación lo inicia' },
  { keys: ['Inicio', 'Fin'], description: 'Primera y última diapositiva' },
  { keys: ['N', 'Intro'], description: 'Ir a la diapositiva número N' },
  { keys: ['F5'], description: 'Abrir la vista del presentador' },
  { keys: ['↑', '↓'], description: 'Parte anterior y siguiente del programa' },
  { keys: ['B'], description: 'Poner la pantalla en negro (también el punto)' },
  { keys: ['F'], description: 'Congelar la imagen mientras preparas lo siguiente. F otra vez la suelta' },
  { keys: ['Esc'], description: 'Salir del presentador o descartar lo preparado. Nunca vacía la pantalla' },
  { keys: [MOD_KEY, 'K'], description: 'Buscar en todo' },
  { keys: [MOD_KEY, '1'], description: 'Ir a una pestaña de la biblioteca' },
  { keys: [MOD_KEY, '+'], description: 'Letra más grande en Vea (con − más pequeña, con 0 normal)' },
  { keys: ['?'], description: 'Ver estos atajos' },
];
