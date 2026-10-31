import { useEffect, useState } from 'react';
import type { ImageSlideData, MediaSlideData, OutputState } from '../../shared/types';
import { HymnSlideView } from './slides/HymnSlideView';
import { BibleSlideView } from './slides/BibleSlideView';
import { MessageSlideView } from './slides/MessageSlideView';
import { CountdownSlideView } from './slides/CountdownSlideView';
import { ImageSlideView, MediaSlideView } from './slides/MediaSlideView';
import { DeckSlideView } from './slides/DeckSlideView';

/**
 * The projected frame, at a fixed 1280x720.
 *
 * Everything that paints the screen goes through here, and the control window's
 * preview and program monitors mount the same component scaled down. That is
 * what makes preview trustworthy: it is not a picture of the slide, it is the
 * slide, at a different size.
 */
export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;

export function OutputCanvas({
  state,
  media,
}: {
  state: OutputState;
  /** Only the preview monitor passes this; see `MediaSlideView`. */
  media?: { onElement(element: HTMLMediaElement | null): void };
}) {
  const { theme, slide, backdrop, backdropKind, clock, black } = state;

  // A ticker keeps the screen from being covered, so it sits over the backdrop
  // rather than replacing what is beneath it.
  const overlay = slide.kind === 'message' && slide.data.layout !== 'full';
  // Pictures fill the frame edge to edge, with no safe area or scrim.
  const fullFrame = slide.kind === 'image' || slide.kind === 'media' || slide.kind === 'deck';

  return (
    <div
      style={{
        position: 'relative',
        width: CANVAS_WIDTH,
        height: CANVAS_HEIGHT,
        overflow: 'hidden',
        background: theme.backdrop,
        color: theme.textColor,
        fontFamily: theme.fontFamily,
        // Font size is set in rem against a root of 16px, which is fixed on the
        // canvas — so a size chosen in Settings means the same thing at every
        // projector resolution.
        fontSize: 16,
      }}
    >
      {backdrop && backdropKind === 'image' && (
        <div style={{ position: 'absolute', inset: 0 }}>
          <ImageSlideView data={backdrop as ImageSlideData} />
        </div>
      )}
      {backdrop && backdropKind === 'media' && (
        <div style={{ position: 'absolute', inset: 0 }}>
          <MediaSlideView data={backdrop as MediaSlideData} />
        </div>
      )}

      {/* A scrim under text over imagery. Without it a white lyric over a bright
          sky is unreadable from the back of the room. */}
      {backdrop && slide.kind !== 'blank' && !fullFrame && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(180deg, rgba(0,0,0,0.34) 0%, rgba(0,0,0,0.52) 100%)',
          }}
        />
      )}

      <div
        style={{
          position: 'absolute',
          inset: overlay || fullFrame ? 0 : theme.safeArea,
          display: 'flex',
        }}
      >
        <Slide state={state} media={media} />
      </div>

      {/* A presentation is the speaker's own design; nothing is drawn over it. */}
      {clock.show && slide.kind !== 'blank' && slide.kind !== 'deck' && <WallClock state={state} />}

      {/* Black is a hard cut over everything, including video and the clock. */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: '#000',
          opacity: black ? 1 : 0,
          transition: 'opacity 320ms cubic-bezier(0.2, 0, 0, 1)',
          pointerEvents: 'none',
        }}
      />
    </div>
  );
}

function Slide({
  state,
  media,
}: {
  state: OutputState;
  media?: { onElement(element: HTMLMediaElement | null): void };
}) {
  const { slide, theme } = state;
  switch (slide.kind) {
    case 'hymn':
      return <HymnSlideView data={slide.data} theme={theme} />;
    case 'bible':
      return <BibleSlideView data={slide.data} theme={theme} />;
    case 'message':
      return <MessageSlideView data={slide.data} theme={theme} />;
    case 'countdown':
      return <CountdownSlideView data={slide.data} theme={theme} />;
    case 'media':
      return <MediaSlideView data={slide.data} control={media} />;
    case 'image':
      return <ImageSlideView data={slide.data} />;
    case 'deck':
      return <DeckSlideView data={slide.data} />;
    case 'blank':
      return null;
  }
}

const CLOCK_POSITION = {
  'top-left': { top: 22, left: 26 },
  'top-right': { top: 22, right: 26 },
  'bottom-left': { bottom: 22, left: 26 },
  'bottom-right': { bottom: 22, right: 26 },
  'bottom-center': { bottom: 22, left: '50%', transform: 'translateX(-50%)' },
} as const;

function WallClock({ state }: { state: OutputState }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(id);
  }, []);

  return (
    <div
      style={{
        position: 'absolute',
        ...CLOCK_POSITION[state.clock.position],
        fontSize: '1.05rem',
        fontWeight: 500,
        opacity: 0.4,
        fontVariantNumeric: 'tabular-nums',
        textShadow: state.theme.textShadow ? '0 2px 10px rgba(0,0,0,0.7)' : undefined,
      }}
    >
      {now.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}
    </div>
  );
}
