import type { MessageScrim, MessageSlideData, OutputTheme } from '../../../shared/types';
import { AutoFit } from '../AutoFit';
import { PROJECTOR_SHADOW } from './textShadow';

const SCALE = { xs: 0.5, sm: 0.7, md: 1, lg: 1.35, xl: 1.75 } as const;

/**
 * How much of the frame a full-screen message may fill, per size step.
 *
 * Size used to be a starting font size and nothing else, and a full-screen
 * message is shrunk to fit the frame — so anything longer than a line hit the
 * frame at every step and came out identical: XS and XL drew the same slide,
 * and the control looked broken. The step now also sets the box the words are
 * fitted into, which is what "smaller" has to mean once the text is the thing
 * deciding the size.
 */
const BOX = { xs: 0.44, sm: 0.6, md: 0.78, lg: 0.9, xl: 1 } as const;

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
  const shadow = theme.textShadow ? PROJECTOR_SHADOW : undefined;
  const scale = SCALE[data.scale] ?? 1;
  const box = BOX[data.scale] ?? 1;

  const type: React.CSSProperties = {
    fontWeight: data.bold ? 700 : 500,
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
          // The size step is a share of the frame, not only a font size, so a
          // long announcement still visibly changes when the step does.
          width: `${box * 100}%`,
          height: `${box * 100}%`,
          padding: data.scrim === 'none' ? 0 : '1.4rem 2.4rem',
          ...(data.scrim === 'none' ? {} : scrimStyle(data.scrim, theme, 'rgba(0,0,0,0.6)')),
        }}
      >
        <AutoFit
          text={text}
          size={3.3 * scale}
          // The floor moves with the step too. A fixed one meant every long
          // message bottomed out at the same size whatever was chosen.
          min={Math.max(0.6, 1.1 * scale)}
          mode="wrap"
          align={data.align}
          lineHeight={data.lineHeight}
          deps={`${box}|${data.align}|${data.scrim}|${data.lineHeight}|${data.bold}|${data.italic}`}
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
