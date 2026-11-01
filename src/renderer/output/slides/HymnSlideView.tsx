import type { HymnSlideData, OutputTheme } from '../../../shared/types';
import { useLayoutEffect, useRef, useState } from 'react';
import { AutoFit } from '../AutoFit';

/**
 * A hymn slide.
 *
 * The title slide leads with the number, because that is how a hymn is called
 * for from the platform — "himno doscientos cuarenta y seis" — and it is the one
 * moment the congregation is hunting for it. Lyric slides then hold a fixed size
 * so consecutive stanzas do not breathe in and out as their line lengths change;
 * only a stanza too long for the frame is allowed to shrink.
 *
 * Lyrics are set flush left from one edge for the whole hymn, placed so the
 * hymn's widest line sits centred. Every stanza starts in the same place, so
 * the eye goes back to one spot after each change instead of hunting for a
 * new centred shape.
 */
export function HymnSlideView({ data, theme }: { data: HymnSlideData; theme: OutputTheme }) {
  const shadow = theme.textShadow ? '0 2px 14px rgba(0,0,0,0.62)' : undefined;

  if (data.variant === 'title') {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100%',
          // The frame is a flex row; without a width this column shrank to its
          // text and the title slide sat in the left third of the screen.
          width: '100%',
          textAlign: 'center',
          textShadow: shadow,
        }}
      >
        <span
          style={{
            fontSize: '7.4rem',
            fontWeight: 600,
            lineHeight: 0.86,
            letterSpacing: '-0.035em',
            color: theme.accentColor,
            fontVariantNumeric: 'lining-nums tabular-nums',
          }}
        >
          {data.number}
        </span>

        <h1
          style={{
            margin: '0.34em 0 0',
            fontSize: '2.9rem',
            fontWeight: 500,
            lineHeight: 1.14,
            maxWidth: '18ch',
            letterSpacing: '-0.012em',
          }}
        >
          {data.title}
        </h1>

        {data.reference && (
          <p
            style={{
              margin: '1.1em 0 0',
              fontSize: '1.32rem',
              fontStyle: 'italic',
              opacity: 0.6,
              fontWeight: 400,
            }}
          >
            {data.reference}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        justifyContent: 'center',
        height: '100%',
        width: '100%',
      }}
    >
      <HymnMeasure lines={data.lines} size={theme.lyricSize} uppercase={theme.uppercase}>
        {(width) => (
          <AutoFit
            text={theme.uppercase ? data.content.toUpperCase() : data.content}
            size={theme.lyricSize}
            min={theme.lyricSize * 0.52}
            mode="lines"
            align={width ? 'left' : 'center'}
            deps={width}
            style={{
              width: width ? `${width}px` : '100%',
              // AutoFit grows to fill its row by default, which would undo the
              // centring of the measured column.
              flex: width ? '0 1 auto' : undefined,
              maxWidth: '100%',
              textShadow: shadow,
              fontWeight: 500,
            }}
          />
        )}
      </HymnMeasure>

      {theme.showSlideLabel && data.marker && (
        <span
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            fontSize: '0.94rem',
            fontWeight: 500,
            letterSpacing: '0.01em',
            opacity: 0.32,
            textShadow: shadow,
          }}
        >
          {data.marker}
        </span>
      )}
    </div>
  );
}

/**
 * The width of the hymn's widest line at the lyric size, measured in the real
 * font with the same rules the slide uses. Null until measured, and for slides
 * sent before lines were carried, which fall back to centred text.
 */
function HymnMeasure({
  lines,
  size,
  uppercase,
  children,
}: {
  lines?: string[];
  size: number;
  uppercase: boolean;
  children(width: number | null): React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const key = lines?.join('\n') ?? '';

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !key) {
      setWidth(null);
      return;
    }
    // A pixel of slack: sub-pixel rounding must not push the widest line
    // past the box and make AutoFit shrink it.
    const measure = () => setWidth(Math.ceil(node.scrollWidth) + 2);
    measure();
    // The face may still be loading on the first paint after launch.
    let live = true;
    void document.fonts?.ready.then(() => live && measure());
    return () => {
      live = false;
    };
  }, [key, size, uppercase]);

  return (
    <>
      {key && (
        <div
          ref={ref}
          aria-hidden
          style={{
            position: 'absolute',
            visibility: 'hidden',
            pointerEvents: 'none',
            width: 'max-content',
            fontSize: `${size}rem`,
            fontWeight: 500,
            whiteSpace: 'pre',
          }}
        >
          {lines!.map((line, index) => {
            const continuation = line.startsWith('\t');
            const text = (continuation ? line.slice(1) : line).replace(/\*/g, '');
            return (
              <div key={index} style={{ paddingLeft: continuation ? '0.7em' : undefined }}>
                {uppercase ? text.toUpperCase() : text}
              </div>
            );
          })}
        </div>
      )}
      {children(width)}
    </>
  );
}
