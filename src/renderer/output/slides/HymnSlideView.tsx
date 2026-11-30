import type { HymnSlideData, OutputTheme } from '../../../shared/types';
import { AutoFit } from '../AutoFit';
import { PROJECTOR_SHADOW } from './textShadow';

/**
 * A hymn slide.
 *
 * The title slide leads with the number, because that is how a hymn is called
 * for from the platform — "himno doscientos cuarenta y seis" — and it is the one
 * moment the congregation is hunting for it. Lyric slides then hold a fixed size
 * so consecutive stanzas do not breathe in and out as their line lengths change;
 * only a stanza too long for the frame is allowed to shrink.
 *
 * Each stanza is set flush left, as a hymnal prints it, and the block is
 * centred on the screen, so a short stanza never sits off to one side.
 */
export function HymnSlideView({ data, theme }: { data: HymnSlideData; theme: OutputTheme }) {
  const shadow = theme.textShadow ? PROJECTOR_SHADOW : undefined;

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
            fontWeight: 600,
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
    <div style={{ position: 'relative', display: 'flex', height: '100%', width: '100%' }}>
      <AutoFit
        text={theme.uppercase ? data.content.toUpperCase() : data.content}
        size={theme.lyricSize}
        min={theme.lyricSize * 0.52}
        mode="lines"
        textAlign="left"
        style={{ width: '100%', textShadow: shadow, fontWeight: 600 }}
      />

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
