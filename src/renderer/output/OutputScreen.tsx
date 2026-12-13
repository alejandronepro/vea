import { useEffect, useLayoutEffect, useState } from 'react';
import type { OutputState } from '../../shared/types';
import { DEFAULT_SETTINGS } from '../../shared/schema';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from './OutputCanvas';
import { DeckLinks, type DeckLinkHandler } from './slides/deckLinks';

const INITIAL: OutputState = {
  slide: { kind: 'blank', data: null },
  backdrop: null,
  backdropKind: null,
  black: false,
  freeze: false,
  theme: DEFAULT_SETTINGS.theme,
  clock: DEFAULT_SETTINGS.clock,
  ticker: DEFAULT_SETTINGS.ticker,
  revision: 0,
};

/**
 * The projector window.
 *
 * It holds no logic of its own beyond scaling: state arrives whole over IPC,
 * and on reload it asks main to replay the last one, so a crashed or restarted
 * output window comes back on the slide the service is actually on.
 */
export function OutputScreen() {
  const [state, setState] = useState<OutputState>(INITIAL);

  useEffect(() => {
    document.body.dataset.surface = 'output';

    const unsubscribe = window.vea?.onOutputState((incoming) => {
      setState((previous) => {
        // Freeze holds the picture while the operator sets up what comes next.
        // Toggles still apply, so Black and un-Freeze always work.
        if (previous.freeze && incoming.freeze) {
          return { ...previous, black: incoming.black, freeze: incoming.freeze };
        }
        return incoming;
      });
    });

    // Ask for current state rather than waiting for the next change.
    window.vea?.requestOutputState();

    // This window has no controls: a key pressed here (a clicker, after
    // someone clicked on the projector) belongs to the control window.
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      window.vea?.sendOutputKey({
        key: event.key,
        shift: event.shiftKey,
        ctrl: event.ctrlKey,
        meta: event.metaKey,
        alt: event.altKey,
      });
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      unsubscribe?.();
      delete document.body.dataset.surface;
    };
  }, []);

  const scale = useFitScale();

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#000',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          flexShrink: 0,
        }}
      >
        <DeckLinks.Provider value={PROJECTOR_LINKS}>
          <OutputCanvas state={state} />
        </DeckLinks.Provider>
      </div>
    </div>
  );
}

/**
 * A PowerPoint button clicked on the projector itself (an extended desktop
 * lets the mouse wander there) is handed to the control window, which owns
 * the deck. Nothing is drawn over the buttons: the room sees the slide.
 */
const PROJECTOR_LINKS: DeckLinkHandler = {
  visible: false,
  follow: (to) =>
    window.vea?.sendOutputKey({ key: 'DeckLink', shift: false, ctrl: false, meta: false, alt: false, link: to }),
};

/** Largest whole-canvas scale that fits the window, letterboxing the rest. */
function useFitScale(): number {
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const measure = () => {
      const w = window.innerWidth / CANVAS_WIDTH;
      const h = window.innerHeight / CANVAS_HEIGHT;
      setScale(Math.min(w, h));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  return scale;
}
