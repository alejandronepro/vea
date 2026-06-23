import { useEffect, useState, useRef, useLayoutEffect, useCallback } from 'react';
import { assetUrl, assetKind } from '../utils/assetUrl';
import type {
  PresentationPayload,
  ClockSettings,
  HymnPayloadData,
  BiblePayloadData,
  MessagePayloadData,
  CountdownPayloadData,
  BackgroundPayloadData,
  MediaPayloadData,
} from '../../shared/types';

// Hymn lyric typography — FIXED size + centered zone so every slide's text is
// identical in size and placement (consistent over custom per-hymn backgrounds).
const HYMN_FONT_REM = 2.75;   // fixed lyric font size (tweak here to taste)
const HYMN_MAX_WIDTH = '86%'; // safe-area width; long lines wrap within this
const HYMN_TEXT_SHADOW = '0 2px 8px rgba(0,0,0,0.75)'; // legibility over images

type PresentationRendererProps = {
  payload: PresentationPayload | null;
  clockSettings?: ClockSettings;
  hymnFontSize?: number;
  className?: string;
};

export function PresentationRenderer({
  payload,
  clockSettings = { show: false, position: 'bottom-left' },
  hymnFontSize,
  className,
}: PresentationRendererProps) {
  const [clock, setClock] = useState('');

  useEffect(() => {
    const iv = setInterval(() => {
      setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 1000);
    return () => clearInterval(iv);
  }, []);

  const clockPos = {
    'top-left':      'top-4 left-4',
    'top-right':     'top-4 right-4',
    'bottom-left':   'bottom-4 left-4',
    'bottom-right':  'bottom-4 right-4',
    'bottom-center': 'bottom-4 left-1/2 -translate-x-1/2',
  }[clockSettings.position] || 'bottom-4 left-4';

  if (!payload || payload.type === 'clear') {
    return <div className={`h-full w-full bg-black ${className || ''}`} />;
  }

  const hideClockForTicker = payload.type === 'message' && payload.data.mode === 'ticker';

  return (
    <div
      className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-black text-white ${className || ''}`}
      style={{ WebkitFontSmoothing: 'antialiased', textRendering: 'geometricPrecision' }}
    >
      {clockSettings.show && !hideClockForTicker && (
        <div className={`absolute ${clockPos} z-50 rounded-lg bg-black/40 px-3 py-1 text-lg font-medium text-white/80 backdrop-blur-sm`}>
          {clock}
        </div>
      )}

      {payload.type === 'hymn'       && <HymnSlide      data={payload.data} fontSize={hymnFontSize} />}
      {payload.type === 'bible'      && <BibleSlide      data={payload.data} />}
      {payload.type === 'message'    && <MessageOverlay  data={payload.data} />}
      {payload.type === 'countdown'  && <CountdownOverlay data={payload.data} />}
      {payload.type === 'background' && <BackgroundSlide data={payload.data} />}
      {payload.type === 'media'      && <MediaSlide      data={payload.data} />}
    </div>
  );
}

// Parse inline *italic* runs in a hymn line. `*` is reserved as the italic
// delimiter in slideTexts (hymn lyrics never contain a literal asterisk).
// Text between paired asterisks is rendered italic; odd-index split parts are
// the italic runs. Degrades gracefully on an unbalanced `*`.
function renderInlineItalics(line: string) {
  if (!line.includes('*')) return line;
  return line.split('*').map((part, i) =>
    i % 2 === 1
      ? <span key={i} style={{ fontStyle: 'italic' }}>{part}</span>
      : <span key={i}>{part}</span>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// AutoFitText
//
// wrap=false (default) — hymn stanzas:
//   Each \n-separated line is rendered with white-space:nowrap.
//   Font shrinks until every line fits horizontally AND all lines fit vertically.
//
// wrap=true — Bible verse paragraphs:
//   Text wraps naturally at the container width (normal word-wrap).
//   Font is maximised so the wrapped block fills the available height.
//   This produces large, readable verse text rather than tiny single-line text.
// ─────────────────────────────────────────────────────────────────────────────
function AutoFitText({
  text,
  italic,
  align,
  valign = 'center',
  className,
  wrap = false,
  maxSize = 8,
  forceFontSize,
  onFontSize,
}: {
  text: string;
  italic?: boolean;
  align?: 'left' | 'center';
  valign?: 'center' | 'top';
  className?: string;
  wrap?: boolean;
  maxSize?: number;
  /** Override the auto-calculated font size (rem) */
  forceFontSize?: number;
  /** Callback fired with the auto-calculated optimal font size (rem) */
  onFontSize?: (size: number) => void;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner || !text.trim()) return;

    // If forced from outside, just apply that size
    if (forceFontSize !== undefined) {
      inner.style.fontSize = `${forceFontSize}rem`;
      inner.style.width = '';
      return;
    }

    const maxW = outer.clientWidth;
    const maxH = outer.clientHeight;
    if (!maxW || !maxH) return;

    let size = maxSize;     // rem — caller controls the max
    const minSize = 0.75;
    const step    = 0.125;

    while (size > minSize) {
      inner.style.fontSize = `${size}rem`;

      if (wrap) {
        // Constrain to container width → text wraps naturally → only check height
        inner.style.width = `${maxW}px`;
        const fitsH = inner.scrollHeight <= maxH;
        const fitsW = inner.scrollWidth  <= maxW; // safeguard for very long single words
        if (fitsH && fitsW) break;
      } else {
        // Each logical line must fit on one row
        inner.style.width = 'max-content';
        const fitsW = inner.scrollWidth <= maxW;
        inner.style.width = '';
        const fitsH = inner.scrollHeight <= maxH;
        if (fitsW && fitsH) break;
      }
      size -= step;
    }

    inner.style.width = ''; // always reset after measuring
    onFontSize?.(size);
  }, [text, wrap, maxSize, forceFontSize]);

  const textAlign    = align === 'left' ? 'text-left'    : 'text-center';
  const justifyClass = align === 'left' ? 'justify-start' : 'justify-center';
  const itemsClass   = valign === 'top' ? 'items-start pt-6' : 'items-center';

  return (
    <div
      ref={outerRef}
      className={`flex w-full flex-1 min-h-0 ${itemsClass} ${justifyClass} overflow-hidden ${className || ''}`}
    >
      <div
        ref={innerRef}
        className={`${textAlign} leading-snug ${italic ? 'italic text-indigo-200' : ''}`}
        style={{ fontSize: '8rem' }}
      >
        {wrap ? (
          // Paragraph mode — browser word-wraps; pre-wrap preserves \n line breaks
          // so each logical hymn line starts on its own row and wraps naturally.
          <p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{text}</p>
        ) : (
          // Stanza mode — each \n line is its own no-wrap row.
          // `\t` prefix = indented continuation; inline `*…*` runs = italic
          // (matches the original Letra slides, which italicize some punctuation).
          text.split('\n').map((line, i) => {
            const isContinuation = line.startsWith('\t');
            const displayLine    = isContinuation ? line.substring(1) : line;
            return (
              <div
                key={i}
                style={{ whiteSpace: 'nowrap', ...(isContinuation ? { paddingLeft: '0.6em' } : undefined) }}
              >
                {displayLine ? renderInlineItalics(displayLine) : ' '}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Slides
// ─────────────────────────────────────────────────────────────────────────────

function HymnSlide({ data, fontSize }: { data: HymnPayloadData; fontSize?: number }) {
  const lyricRem = fontSize ?? data._hymnFontSize ?? HYMN_FONT_REM;
  if (data.slideType === 'title') {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center text-center">
        <div className="flex items-center gap-6">
          <span className="text-4xl font-light text-white/40">{data.number}</span>
          <div className="h-20 w-px bg-white/20" />
          <h1 className="text-5xl font-bold text-left">{data.title}</h1>
        </div>
        {data.bibleReference && (
          <p className="mt-6 text-xl font-light italic text-white/50">{data.bibleReference}</p>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden">
      {data.content && (
        // FIXED font size + centered safe-area zone → identical size/placement on every
        // slide. pre-wrap keeps the (<=2) poetic line breaks AND word-wraps any long line
        // within the max-width, at the same size (no per-slide inflation).
        <div
          style={{
            maxWidth: HYMN_MAX_WIDTH,
            fontSize: `${lyricRem}rem`,
            lineHeight: 1.25,
            textAlign: 'center',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            textShadow: HYMN_TEXT_SHADOW,
          }}
        >
          {data.content}
        </div>
      )}
      <div className="absolute bottom-1 right-4 text-sm font-medium text-white/20">
        {data.slideLabel}
      </div>
    </div>
  );
}

function BibleSlide({ data }: { data: BiblePayloadData }) {
  const versions   = [...data.versions];
  const isSingle   = versions.length === 1;
  const reference  = data.localizedReference || data.reference || data.label || '';

  if (isSingle) {
    return (
      <div className="flex h-full w-full flex-col overflow-hidden px-4">
        {/* wrap=true, maxSize=2.5rem — consistent medium-large for all verse lengths */}
        <AutoFitText text={versions[0].text} align="center" wrap maxSize={2.5} className="flex-1 min-h-0" />
        <div className="flex-shrink-0 py-3 text-center">
          <p className="text-2xl font-semibold text-indigo-300">{reference}</p>
          <p className="text-sm font-medium uppercase tracking-widest text-white/30">
            {versions[0].versionName}
          </p>
        </div>
      </div>
    );
  }

  // Two or three versions side by side — sync font size so columns align
  return <BibleMultiVersionSlide versions={versions} reference={reference} />;
}

// Two-version side-by-side Bible slide with synced font size so both columns
// are the same size and vertically centered at the same height.
function BibleMultiVersionSlide({
  versions,
  reference,
}: {
  versions: { versionName: string; text: string }[];
  reference: string;
}) {
  const [sizes, setSizes] = useState<(number | null)[]>(() => versions.map(() => null));
  const allMeasured = sizes.every((s) => s !== null);
  const sharedSize = allMeasured ? Math.min(...(sizes as number[])) : undefined;

  const handleSize = useCallback((idx: number, size: number) => {
    setSizes((prev) => {
      if (prev[idx] === size) return prev;
      const next = [...prev];
      next[idx] = size;
      return next;
    });
  }, []);

  // Reset sizes when text changes
  useEffect(() => {
    setSizes(versions.map(() => null));
  }, [versions.map((v) => v.text).join('|')]);

  const colClass = versions.length === 2 ? 'grid-cols-2' : 'grid-cols-3';

  return (
    <div className="flex h-full w-full flex-col overflow-hidden px-4">
      <div className={`grid ${colClass} flex-1 min-h-0 gap-8`}>
        {versions.map((v, i) => (
          <div key={i} className="flex min-h-0 flex-col">
            {/* Measuring pass — invisible until shared size is known, then swapped */}
            <AutoFitText
              text={v.text}
              align="center"
              wrap
              maxSize={2.5}
              onFontSize={!allMeasured ? (s) => handleSize(i, s) : undefined}
              forceFontSize={allMeasured ? sharedSize : undefined}
              className={`flex-1 min-h-0 ${!allMeasured ? 'invisible' : ''}`}
            />
            <p className="flex-shrink-0 pb-1 text-center text-xs font-semibold uppercase tracking-wider text-white/25">
              {v.versionName}
            </p>
          </div>
        ))}
      </div>
      <div className="flex-shrink-0 py-2 text-center">
        <p className="text-lg font-semibold text-indigo-300">{reference}</p>
      </div>
    </div>
  );
}

function MessageOverlay({ data }: { data: MessagePayloadData }) {
  const fSize      = data.fontSize === 'small' ? 'text-3xl' : data.fontSize === 'large' ? 'text-7xl' : 'text-5xl';
  const tickerSize = data.fontSize === 'small' ? 'text-lg'  : data.fontSize === 'large' ? 'text-4xl' : 'text-2xl';
  const style      = `${data.bold ? 'font-bold' : 'font-medium'} ${data.italic ? 'italic' : ''} ${data.uppercase ? 'uppercase' : ''}`;

  if (data.mode === 'ticker') {
    return (
      <div className="absolute bottom-0 left-0 right-0 overflow-hidden bg-black/80 py-3">
        <div className="vea-ticker-wrap">
          <span className={`vea-ticker-text ${tickerSize} ${style}`}>{data.text}</span>
        </div>
      </div>
    );
  }

  if (data.mode === 'lower-third') {
    return (
      <div className="absolute bottom-12 left-0 right-0 flex justify-center px-12">
        <div className="rounded-xl bg-black/70 px-10 py-5 text-center backdrop-blur-sm">
          <p className={`${fSize} ${style} leading-tight`}>{data.text}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="text-center">
      <p className={`${fSize} ${style} leading-tight`}>{data.text}</p>
    </div>
  );
}

function CountdownOverlay({ data }: { data: CountdownPayloadData }) {
  const initialSeconds = (data.minutes || 5) * 60;
  const [seconds, setSeconds] = useState(data.seconds ?? initialSeconds);
  const [paused,  setPaused]  = useState(data.paused ?? false);

  useEffect(() => {
    if (data.action === 'pause')  setPaused(true);
    if (data.action === 'resume') setPaused(false);
    if (data.action === 'reset')  { setSeconds(initialSeconds); setPaused(false); }
  }, [data.action, data._ts]);

  useEffect(() => {
    if (paused) return;
    const interval = setInterval(() => {
      setSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [paused]);

  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;

  return (
    <div className="text-center">
      <p className="text-[120px] font-bold tabular-nums tracking-wider">
        {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
      </p>
      {paused && seconds > 0 && <p className="mt-4 text-2xl text-amber-300">Paused</p>}
      {seconds === 0           && <p className="mt-4 text-2xl text-indigo-300">Service begins now</p>}
    </div>
  );
}

function BackgroundSlide({ data }: { data: BackgroundPayloadData }) {
  const raw = data.src || '';
  const url = assetUrl(raw);
  const kind = raw ? assetKind(raw) : 'other';
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (data.videoPaused) v.pause();
    else v.play().catch(() => {});
  }, [data.videoPaused]);

  if (url && kind === 'video') return <video ref={videoRef} src={url} autoPlay loop muted playsInline className="h-full w-full object-cover" />;
  if (url && kind === 'image') return <img src={url} alt={data.name} className="h-full w-full object-cover" draggable={false} />;
  // PDFs render in Chromium's built-in viewer; fit the page to the screen.
  if (url && kind === 'pdf') return <iframe src={`${url}#toolbar=0&navpanes=0&view=FitH`} title={data.name} className="h-full w-full border-0 bg-white" />;
  if (url && kind === 'pptx') return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-white/40">
      <p className="text-xl">{data.name || 'Presentation'}</p>
      <p className="text-sm">PowerPoint no se puede proyectar directamente — exporta a PDF.</p>
    </div>
  );
  return (
    <div className="flex h-full w-full items-center justify-center">
      <p className="text-xl text-white/30">{data.name || 'Background'}</p>
    </div>
  );
}

function MediaSlide({ data }: { data: MediaPayloadData }) {
  const [paused, setPaused] = useState(false);
  const [volume, setVolume] = useState<number>(typeof data.volume === 'number' ? data.volume : 80);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const src     = data.src || '';
  const isAudio = data.format === 'audio' || /\.(mp3|wav|m4a|aac|ogg)$/i.test(src);
  const youtubeMatch = src.match(/[?&]v=([a-zA-Z0-9_-]{11})|youtu\.be\/([a-zA-Z0-9_-]{11})/);
  const youtubeId    = youtubeMatch?.[1] || youtubeMatch?.[2];
  const getMedia     = () => (isAudio ? audioRef.current : videoRef.current);

  useEffect(() => {
    const media = getMedia();
    if (!media) return;
    media.volume = Math.max(0, Math.min(1, volume / 100));
  }, [volume]);

  useEffect(() => {
    if (!data?.action) return;
    const media = getMedia();
    if (!media) return;
    if (data.action === 'pause')   { media.pause(); setPaused(true); }
    if (data.action === 'resume')  { media.play().catch(() => undefined); setPaused(false); }
    if (data.action === 'restart') { media.currentTime = 0; media.play().catch(() => undefined); setPaused(false); }
    if (data.action === 'seek'   && typeof data.seconds === 'number') {
      media.currentTime = Math.max(0, media.currentTime + data.seconds);
    }
    if (data.action === 'volume' && typeof data.volume === 'number') setVolume(data.volume);
  }, [data?.action, data?.seconds, data?.volume]);

  if (youtubeId) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center">
        <iframe
          src={`https://www.youtube.com/embed/${youtubeId}?autoplay=1&controls=1&rel=0`}
          title={data?.name || 'YouTube Media'}
          className="h-[70vh] w-[80vw] rounded-xl border border-white/10"
          allow="autoplay; encrypted-media"
          allowFullScreen
        />
      </div>
    );
  }

  return (
    <div className="flex h-full w-full items-center justify-center">
      {isAudio ? (
        <div className="w-[70vw] rounded-xl border border-white/10 bg-white/5 p-8 text-center">
          <p className="mb-4 text-lg text-white/80">{data?.name || 'Audio'}</p>
          <audio ref={audioRef} src={src} autoPlay controls className="w-full" />
        </div>
      ) : (
        <video ref={videoRef} src={src} autoPlay controls className="max-h-[88vh] max-w-[92vw] rounded-xl" />
      )}
      {paused && <div className="absolute bottom-8 rounded bg-black/50 px-3 py-1 text-sm text-white/80">Paused</div>}
    </div>
  );
}
