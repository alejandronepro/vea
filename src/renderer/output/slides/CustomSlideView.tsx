import type { CustomBackground, CustomSlideData, OutputTheme } from '../../../shared/types';
import { assetUrl } from '../../lib/assetUrl';
import { AutoFit } from '../AutoFit';
import { MediaSlideView } from './MediaSlideView';
import { PROJECTOR_SHADOW } from './textShadow';
import { useStillMedia } from './deckMedia';

/** The margin a custom slide keeps its words inside, in canvas pixels. */
const PAD = 72;

/**
 * A slide made in the slide builder.
 *
 * It paints the whole frame itself, background included, so a set made for a
 * baptism looks the same whatever the house background happens to be. The
 * layouts are fixed: the operator picks one and fills in the words, and the
 * spacing, sizes and alignment come from here.
 *
 * Under `StillMedia` (Preview, the builder, thumbnails) a clip is shown
 * silent and still, so only the screen itself ever plays its sound.
 */
export function CustomSlideView({ data, theme }: { data: CustomSlideData; theme: OutputTheme }) {
  const still = useStillMedia();
  const shadow = theme.textShadow ? PROJECTOR_SHADOW : undefined;
  const color = data.textColor ?? theme.textColor;
  const title = data.title.trim();
  const text = data.text.trim();
  const align = data.align;
  const justify = align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';

  const titleStyle: React.CSSProperties = { fontWeight: 700, color, textShadow: shadow };
  const textStyle: React.CSSProperties = { fontWeight: 500, color, textShadow: shadow };

  // The title and the text are fitted into boxes of their own, and each hugs
  // the bar between them — the title sits on it, the text hangs from it — so
  // the two read as one block whatever their lengths.
  const words = (titleSize: number, bodySize: number, titleShare: string) => (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: justify,
        gap: 26,
        width: '100%',
        height: '100%',
        minHeight: 0,
      }}
    >
      {title && (
        <AutoFit
          text={title}
          size={titleSize}
          min={1.4}
          mode="wrap"
          align={align}
          lineHeight={1.12}
          deps={`${align}|${data.layout}|${text.length > 0}`}
          style={{
            width: '100%',
            flex: text ? `0 0 ${titleShare}` : '1 1 auto',
            alignItems: text ? 'flex-end' : 'center',
            ...titleStyle,
          }}
        />
      )}
      {title && text && (
        <span
          aria-hidden
          style={{ width: 96, height: 4, flexShrink: 0, background: theme.accentColor, borderRadius: 2 }}
        />
      )}
      {text && (
        <AutoFit
          text={text}
          size={bodySize}
          min={1}
          mode="wrap"
          align={align}
          lineHeight={1.34}
          deps={`${align}|${data.layout}|${title.length > 0}`}
          style={{
            width: '100%',
            flex: '1 1 0',
            minHeight: 0,
            alignItems: title ? 'flex-start' : 'center',
            ...textStyle,
          }}
        />
      )}
    </div>
  );

  let body: React.ReactNode = null;
  switch (data.layout) {
    case 'title':
      body = <div style={{ position: 'absolute', inset: PAD, display: 'flex' }}>{words(5.2, 2.2, '52%')}</div>;
      break;
    case 'title-text':
      body = <div style={{ position: 'absolute', inset: PAD, display: 'flex' }}>{words(3.6, 2.6, '26%')}</div>;
      break;
    case 'image-text':
      body = (
        <div style={{ position: 'absolute', inset: PAD, display: 'flex', gap: 56, alignItems: 'center' }}>
          <div style={{ flex: '0 0 48%', height: '100%', display: 'flex', alignItems: 'center' }}>
            {data.media ? (
              <img
                src={assetUrl(data.media)}
                alt=""
                draggable={false}
                style={{
                  width: '100%',
                  maxHeight: '100%',
                  objectFit: 'contain',
                  boxShadow: '0 12px 40px rgba(0,0,0,0.45)',
                }}
              />
            ) : (
              <Placeholder />
            )}
          </div>
          <div style={{ flex: 1, minWidth: 0, height: '100%', display: 'flex' }}>{words(3.2, 2.2, '36%')}</div>
        </div>
      );
      break;
    case 'image':
      body = (
        <>
          {data.media ? (
            <img
              src={assetUrl(data.media)}
              alt=""
              draggable={false}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <div style={{ position: 'absolute', inset: PAD }}>
              <Placeholder />
            </div>
          )}
          {(title || text) && <Caption title={title} text={text} align={align} style={titleStyle} />}
        </>
      );
      break;
    case 'video':
      body = data.media ? (
        <div style={{ position: 'absolute', inset: 0 }}>
          {still ? (
            <video
              src={assetUrl(data.media)}
              muted
              preload="metadata"
              style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000' }}
            />
          ) : (
            <MediaSlideView
              data={{
                src: data.media,
                name: data.name,
                loop: false,
                muted: false,
                volume: 1,
                commandId: 1,
                command: 'play',
                seekTo: null,
              }}
            />
          )}
        </div>
      ) : (
        <div style={{ position: 'absolute', inset: PAD }}>
          <Placeholder />
        </div>
      );
      break;
  }

  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      {data.layout !== 'video' && <Background background={data.background} />}
      {body}
    </div>
  );
}

/** What fills the frame behind the words. */
function Background({ background }: { background: CustomBackground }) {
  switch (background.kind) {
    case 'color':
      return <div style={{ position: 'absolute', inset: 0, background: background.color ?? '#000' }} />;
    case 'image':
      return background.src ? (
        <>
          <img
            src={assetUrl(background.src)}
            alt=""
            draggable={false}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          />
          <Shade />
        </>
      ) : null;
    case 'video':
      return background.src ? (
        <>
          <video
            src={assetUrl(background.src)}
            muted
            loop
            autoPlay
            playsInline
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          />
          <Shade />
        </>
      ) : null;
    case 'none':
    default:
      // Over the house background: the same shade every slide with words gets.
      return <Shade />;
  }
}

/** Darkens a picture just enough that white words over a bright sky still read. */
function Shade() {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: 'linear-gradient(180deg, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0.46) 100%)',
      }}
    />
  );
}

/** A title and a line over a full-frame picture, in a band at the foot. */
function Caption({
  title,
  text,
  align,
  style,
}: {
  title: string;
  text: string;
  align: CustomSlideData['align'];
  style: React.CSSProperties;
}) {
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        padding: `56px ${PAD}px 48px`,
        background: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.72) 100%)',
        textAlign: align,
      }}
    >
      {title && <div style={{ fontSize: '3rem', lineHeight: 1.12, ...style }}>{title}</div>}
      {text && (
        <div style={{ fontSize: '1.8rem', lineHeight: 1.3, marginTop: title ? 10 : 0, ...style, fontWeight: 500 }}>
          {text}
        </div>
      )}
    </div>
  );
}

/** Where the picture goes, before one is chosen. Only the builder ever shows it. */
function Placeholder() {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        minHeight: 200,
        border: '3px dashed rgba(255,255,255,0.28)',
        background: 'rgba(255,255,255,0.04)',
      }}
    />
  );
}
