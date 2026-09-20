import type { MessageScrim, MessageSlideData, OutputTheme } from '../../../shared/types';
import { AutoFit } from '../AutoFit';

const SCALE = { xs: 0.5, sm: 0.7, md: 1, lg: 1.35, xl: 1.75 } as const;

/**
 * An announcement.
 *
 * Four layouts, each with a different job: full screen for something the
 * congregation should stop and read, a banner across the top for a heading
 * that must not move, a lower third for a name or a reference while something
 * else holds the screen, and a ticker for a note that must not take the screen
 * away from what is already on it.
 *
 * Everything else — where the block sits, how it is coloured, what sits behind
 * it — is the operator's to set, because an announcement is the one slide kind
 * with no source material telling it what it should look like.
 */
export function MessageSlideView({ data, theme }: { data: MessageSlideData; theme: OutputTheme }) {
  const text = data.uppercase ? data.text.toUpperCase() : data.text;
  const shadow = theme.textShadow ? '0 2px 14px rgba(0,0,0,0.62)' : undefined;
  const scale = SCALE[data.scale] ?? 1;

  const type: React.CSSProperties = {
    fontWeight: data.bold ? 600 : 400,
    fontStyle: data.italic ? 'italic' : 'normal',
    color: data.color ?? theme.textColor,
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
          ...scrimStyle(data.scrim, theme, 'rgba(0,0,0,0.78)'),
          padding: '0.7rem 0',
        }}
      >
        <div
          style={{
            display: 'inline-block',
            whiteSpace: 'nowrap',
            animation: `vea-marquee ${Math.max(4, data.tickerSeconds)}s linear infinite`,
            fontSize: `${1.5 * scale}rem`,
            ...type,
          }}
        >
          {text}
        </div>
      </div>
    );
  }

  if (data.layout === 'lower-third' || data.layout === 'banner') {
    const banner = data.layout === 'banner';
    return (
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: banner ? '7%' : undefined,
          bottom: banner ? undefined : '9%',
          display: 'flex',
          justifyContent:
            data.align === 'left' ? 'flex-start' : data.align === 'right' ? 'flex-end' : 'center',
          padding: '0 6%',
        }}
      >
        <div
          style={{
            maxWidth: '84%',
            padding: '1.1rem 2.2rem',
            ...scrimStyle(data.scrim, theme, 'rgba(0,0,0,0.72)'),
            borderLeft:
              data.scrim === 'accent' ? undefined : `3px solid ${theme.accentColor}`,
            textAlign: data.align,
            fontSize: `${(banner ? 1.8 : 2.1) * scale}rem`,
            lineHeight: data.lineHeight,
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
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent:
          data.vAlign === 'top' ? 'flex-start' : data.vAlign === 'bottom' ? 'flex-end' : 'center',
        width: '100%',
        height: '100%',
      }}
    >
      <div
        style={{
          display: 'flex',
          // A full-screen message with a panel behind it sizes the panel to the
          // words, not to the frame, or an empty box dominates the screen.
          alignSelf:
            data.align === 'left' ? 'flex-start' : data.align === 'right' ? 'flex-end' : 'center',
          maxWidth: '100%',
          maxHeight: '100%',
          padding: data.scrim === 'none' ? 0 : '1.4rem 2.4rem',
          ...(data.scrim === 'none' ? {} : scrimStyle(data.scrim, theme, 'rgba(0,0,0,0.6)')),
        }}
      >
        <AutoFit
          text={text}
          size={3.3 * scale}
          min={1}
          mode="wrap"
          align={data.align}
          lineHeight={data.lineHeight}
          style={{ width: '100%', height: '100%', ...type }}
        />
      </div>
    </div>
  );
}

/** The panel behind the words. `fallback` is what the layout used before it
 *  was the operator's choice, so an old cue still looks the way it did. */
function scrimStyle(
  scrim: MessageScrim,
  theme: OutputTheme,
  fallback: string,
): React.CSSProperties {
  switch (scrim) {
    case 'none':
      return {};
    case 'solid':
      return { background: theme.backdrop };
    case 'accent':
      return { background: theme.accentColor };
    case 'shade':
    default:
      return { background: fallback };
  }
}
