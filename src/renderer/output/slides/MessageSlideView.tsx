import type { MessageSlideData, OutputTheme } from '../../../shared/types';
import { AutoFit } from '../AutoFit';

const SCALE = { sm: 0.66, md: 1, lg: 1.5 } as const;

/**
 * An announcement.
 *
 * Three layouts, each with a different job: full screen for something the
 * congregation should stop and read, a lower third for a name or a reference
 * while something else holds the screen, and a ticker for a note that must not
 * take the screen away from what is already on it.
 */
export function MessageSlideView({ data, theme }: { data: MessageSlideData; theme: OutputTheme }) {
  const text = data.uppercase ? data.text.toUpperCase() : data.text;
  const shadow = theme.textShadow ? '0 2px 14px rgba(0,0,0,0.62)' : undefined;

  const type: React.CSSProperties = {
    fontWeight: data.bold ? 600 : 400,
    fontStyle: data.italic ? 'italic' : 'normal',
    textShadow: shadow,
  };

  if (data.layout === 'ticker') {
    return (
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          overflow: 'hidden',
          background: 'rgba(0,0,0,0.78)',
          padding: '0.7rem 0',
        }}
      >
        <div
          style={{
            display: 'inline-block',
            whiteSpace: 'nowrap',
            animation: 'vea-marquee 18s linear infinite',
            fontSize: `${1.5 * SCALE[data.scale]}rem`,
            ...type,
          }}
        >
          {text}
        </div>
      </div>
    );
  }

  if (data.layout === 'lower-third') {
    return (
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: '9%',
          display: 'flex',
          justifyContent: 'center',
          padding: '0 6%',
        }}
      >
        <div
          style={{
            maxWidth: '80%',
            padding: '1.1rem 2.2rem',
            background: 'rgba(0,0,0,0.72)',
            borderLeft: `3px solid ${theme.accentColor}`,
            textAlign: 'center',
            fontSize: `${2.1 * SCALE[data.scale]}rem`,
            lineHeight: 1.22,
            whiteSpace: 'pre-wrap',
            ...type,
          }}
        >
          {text}
        </div>
      </div>
    );
  }

  return (
    <AutoFit
      text={text}
      size={3.3 * SCALE[data.scale]}
      min={1}
      mode="wrap"
      style={{ width: '100%', height: '100%', ...type }}
    />
  );
}
