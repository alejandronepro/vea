import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type {
  ImageSlideData,
  MediaSlideData,
  OutputState,
  OutputTheme,
  TickerSettings,
} from '../../shared/types';
import { HymnSlideView } from './slides/HymnSlideView';
import { BibleSlideView } from './slides/BibleSlideView';
import { MessageSlideView } from './slides/MessageSlideView';
import { CountdownSlideView } from './slides/CountdownSlideView';
import { ImageSlideView, MediaSlideView } from './slides/MediaSlideView';
import { DeckSlideView } from './slides/DeckSlideView';
import { ScreenSlideView } from './slides/ScreenSlideView';
import { CustomSlideView } from './slides/CustomSlideView';
import { EffectLayer } from './EffectLayer';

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
  const fullFrame =
    slide.kind === 'image' ||
    slide.kind === 'media' ||
    slide.kind === 'deck' ||
    slide.kind === 'screen' ||
    slide.kind === 'custom';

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

      {/* The effect falls over the background and behind the words. */}
      {state.effect && (
        <EffectLayer effect={state.effect} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} />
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
      {clock.show && slide.kind !== 'blank' && slide.kind !== 'deck' && slide.kind !== 'screen' && (
        <WallClock state={state} />
      )}

      {/* The ticker is the operator's own overlay, switched on by hand, so it
          rides over every kind of slide — a presentation included. */}
      {state.ticker?.show && tickerLines(state.ticker.text).length > 0 && (
        <TickerStrip ticker={state.ticker} theme={theme} />
      )}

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
    case 'screen':
      return <ScreenSlideView data={slide.data} />;
    case 'custom':
      // Keyed by the slide, so a clip starts from the top each time it comes up.
      return <CustomSlideView key={`${slide.data.id}-${slide.data.index}`} data={slide.data} theme={theme} />;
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

/** Pixels per second the ticker crawls at. Speed, not a time per pass, so a
 *  long list of notices reads at the same pace as a short one. */
const TICKER_SPEED = { slow: 70, normal: 110, fast: 160 } as const;

/** The ticker's notices, one per non-empty line. */
export function tickerLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function TickerStrip({ ticker, theme }: { ticker: TickerSettings; theme: OutputTheme }) {
  const lines = tickerLines(ticker.text);
  const key = lines.join('\n');
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    setWidth(ref.current?.offsetWidth ?? 0);
  }, [key]);

  // One pass is the strip's width plus the words' own: the text enters at the
  // right edge and leaves fully past the left before the next pass starts.
  const pps = TICKER_SPEED[ticker.speed] ?? TICKER_SPEED.normal;
  const seconds = Math.max(4, (CANVAS_WIDTH + width) / pps);
  const top = ticker.position === 'top';
  const label = ticker.label?.trim();
  const accent = theme.accentColor;
  const shadow = theme.textShadow ? '0 2px 8px rgba(0,0,0,0.55)' : undefined;

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: top ? 0 : undefined,
        bottom: top ? undefined : 0,
        height: 68,
        display: 'flex',
        alignItems: 'stretch',
        background: top
          ? 'linear-gradient(0deg, rgba(10,10,12,0.82), rgba(10,10,12,0.94))'
          : 'linear-gradient(180deg, rgba(10,10,12,0.82), rgba(10,10,12,0.94))',
        boxShadow: `${top ? 'inset 0 -2px 0' : 'inset 0 2px 0'} ${accent}`,
        backdropFilter: 'blur(6px)',
        color: theme.textColor,
      }}
    >
      {/* The heading holds still while the notices move, so the room knows
          what the moving words are before reading them. */}
      {label && (
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            display: 'flex',
            alignItems: 'center',
            padding: '0 28px 0 34px',
            background: accent,
            color: '#0b0b0d',
            fontSize: '1.35rem',
            fontWeight: 800,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
            clipPath: 'polygon(0 0, 100% 0, calc(100% - 16px) 100%, 0 100%)',
          }}
        >
          {label}
        </div>
      )}

      <div
        style={{
          position: 'relative',
          flex: 1,
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          // The words fade in and out at the ends rather than being cut off.
          maskImage: 'linear-gradient(90deg, transparent 0, #000 48px, #000 calc(100% - 48px), transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(90deg, transparent 0, #000 48px, #000 calc(100% - 48px), transparent 100%)',
        }}
      >
        <div
          // Keyed on the words so a change restarts the crawl from the edge
          // instead of jumping mid-pass.
          key={key}
          className="ticker-crawl"
          style={{
            display: 'inline-block',
            whiteSpace: 'nowrap',
            // Padded by the strip's own width, so the words enter at its edge.
            paddingLeft: '100%',
            animation: `vea-crawl ${seconds}s linear infinite`,
            ['--crawl' as string]: `${seconds}s`,
          }}
        >
          <div
            ref={ref}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              fontSize: '2rem',
              fontWeight: 600,
              lineHeight: 1,
              textShadow: shadow,
            }}
          >
            {lines.map((line, index) => (
              <span key={index} style={{ display: 'inline-flex', alignItems: 'center' }}>
                {index > 0 && (
                  <span
                    aria-hidden
                    style={{
                      display: 'inline-block',
                      width: 10,
                      height: 10,
                      margin: '0 34px',
                      background: accent,
                      transform: 'rotate(45deg)',
                    }}
                  />
                )}
                {line}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
