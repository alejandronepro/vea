import { useLayoutEffect, useRef, useState } from 'react';

interface AutoFitProps {
  text: string;
  /** Starting size in rem. Text only ever shrinks from here. */
  size: number;
  /** Smallest size we will shrink to before allowing overflow. */
  min?: number;
  /**
   * Largest size short text may grow to. Without it text only shrinks, so a
   * one-line verse stayed as small as a long passage and was hard to read
   * from the back pews.
   */
  max?: number;
  /**
   * 'lines' keeps every newline-separated line on one row and shrinks until
   * they all fit — how hymn stanzas are set, so the poetic line breaks survive.
   * 'wrap' lets the browser wrap a paragraph, which is right for prose verses.
   */
  mode: 'lines' | 'wrap';
  align?: 'center' | 'left' | 'right';
  /**
   * How lines align with each other inside the block, when that differs from
   * where the block sits: hymns centre a flush-left stanza.
   */
  textAlign?: 'center' | 'left' | 'right';
  /** Overrides the mode's own line spacing. */
  lineHeight?: number;
  className?: string;
  style?: React.CSSProperties;
  /** Reports the size actually used, so sibling columns can agree on one. */
  onFit?(size: number): void;
  /** Overrides the measured size — used to sync Bible columns. */
  forced?: number;
  /**
   * Anything else that changes the box the text is fitted into.
   *
   * The measurement reads the box's own width and height, which React cannot
   * see changing: a message that switches size step, alignment or panel keeps
   * the same text and the same starting size while the box under it resizes,
   * and without this the old measurement stands. A ResizeObserver would catch
   * it too, but measuring can itself resize a flexible box, and a projector is
   * the last place to risk a feedback loop.
   */
  deps?: unknown;
}

/**
 * Shrink-to-fit text.
 *
 * Measurement is a binary search rather than 1.x's fixed 0.125rem walk: it
 * settles in about six passes instead of up to fifty, which matters because
 * every slide change re-measures, and it lands on a more precise size.
 */
export function AutoFit({
  text,
  size,
  min = 0.8,
  max,
  mode,
  align = 'center',
  textAlign,
  lineHeight,
  className,
  style,
  onFit,
  forced,
  deps,
}: AutoFitProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [fitted, setFitted] = useState(size);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const node = textRef.current;
    if (!box || !node) return;

    if (forced !== undefined) {
      node.style.fontSize = `${forced}rem`;
      setFitted(forced);
      return;
    }

    if (!text.trim()) {
      node.style.fontSize = `${size}rem`;
      setFitted(size);
      return;
    }

    const maxW = box.clientWidth;
    const maxH = box.clientHeight;
    if (maxW <= 0 || maxH <= 0) return;

    const fits = (candidate: number): boolean => {
      node.style.fontSize = `${candidate}rem`;
      if (mode === 'wrap') {
        node.style.width = `${maxW}px`;
        // scrollWidth guards a single unbreakable word wider than the column.
        return node.scrollHeight <= maxH && node.scrollWidth <= maxW + 1;
      }
      node.style.width = 'max-content';
      const wide = node.scrollWidth > maxW;
      node.style.width = '';
      return !wide && node.scrollHeight <= maxH;
    };

    let best = min;
    const startFits = fits(size);
    const ceiling = max !== undefined && max > size ? max : size;
    if (startFits && ceiling === size) {
      best = size;
    } else {
      // Search upward from the starting size when it fits, downward otherwise.
      let low = startFits ? size : min;
      let high = startFits ? ceiling : size;
      if (startFits) best = size;
      // Six halvings of a ~3rem range lands within ~0.03rem, finer than the eye
      // can tell at projector distance.
      for (let pass = 0; pass < 6; pass++) {
        const mid = (low + high) / 2;
        if (fits(mid)) {
          best = mid;
          low = mid;
        } else {
          high = mid;
        }
      }
    }

    // Leave the measured size on the node rather than clearing it. React only
    // re-applies the style prop when `fitted` actually changes, so clearing it
    // after a measurement that agreed with the current state would drop the
    // text back to the inherited 16px and silently shrink every slide.
    node.style.width = '';
    node.style.fontSize = `${best}rem`;
    setFitted(best);
    onFit?.(best);
    // `onFit` is intentionally excluded: callers pass inline closures, and
    // re-measuring on every render would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, size, min, max, mode, forced, deps]);

  const resolved = forced ?? fitted;

  return (
    <div
      ref={boxRef}
      className={className}
      style={{
        display: 'flex',
        flex: '1 1 auto',
        minHeight: 0,
        minWidth: 0,
        alignItems: 'center',
        justifyContent:
          align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center',
        overflow: 'hidden',
        ...style,
      }}
    >
      <div
        ref={textRef}
        style={{
          fontSize: `${resolved}rem`,
          lineHeight: lineHeight ?? (mode === 'lines' ? 1.28 : 1.34),
          textAlign: textAlign ?? align,
          maxWidth: '100%',
        }}
      >
        {mode === 'wrap' ? (
          <p style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{text}</p>
        ) : (
          text.split('\n').map((line, index) => <Line key={index} text={line} />)
        )}
      </div>
    </div>
  );
}

/**
 * One typeset line of a stanza.
 *
 * A leading tab marks a continuation line, which the original slides indent.
 * Paired asterisks mark italic runs — the generator reserves `*` for that,
 * because hymn lyrics never contain a literal one.
 */
function Line({ text }: { text: string }) {
  const continuation = text.startsWith('\t');
  const body = continuation ? text.slice(1) : text;

  return (
    <div
      style={{
        whiteSpace: 'nowrap',
        paddingLeft: continuation ? '0.7em' : undefined,
      }}
    >
      {body ? emphasise(body) : ' '}
    </div>
  );
}

function emphasise(line: string): React.ReactNode {
  if (!line.includes('*')) return line;
  return line
    .split('*')
    .map((part, index) =>
      index % 2 === 1 ? (
        <em key={index} style={{ fontStyle: 'italic' }}>
          {part}
        </em>
      ) : (
        <span key={index}>{part}</span>
      ),
    );
}
