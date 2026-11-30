import { useEffect, useState, type CSSProperties } from 'react';
import type { CountdownSlideData, OutputTheme } from '../../../shared/types';
import { DEFAULT_COUNTDOWN_STYLE } from '../../../shared/schema';
import { countdownDigits } from '../../lib/util';
import { PROJECTOR_SHADOW } from './textShadow';

/**
 * The pre-service clock.
 *
 * It counts down to an absolute moment rather than decrementing a counter, so
 * it cannot drift, and a projector unplugged and plugged back in shows the
 * right number of minutes rather than resuming from where it was interrupted.
 *
 * Everything about how it looks — where it sits, what colour it is, how big,
 * whether the caption reads above or below — arrives on the payload, because a
 * countdown is often the only thing on the screen for twenty minutes and the
 * one place a church's own look has to land.
 */
export function CountdownSlideView({
  data,
  theme,
}: {
  data: CountdownSlideData;
  theme: OutputTheme;
}) {
  const [remaining, setRemaining] = useState(() => remainingMs(data));

  useEffect(() => {
    setRemaining(remainingMs(data));
    if (data.frozenMs !== null) return;

    // Faster than one second so the digits turn over close to the real moment
    // rather than up to a second late.
    const id = setInterval(() => setRemaining(remainingMs(data)), 200);
    return () => clearInterval(id);
  }, [data.endsAt, data.frozenMs]);

  const style = { ...DEFAULT_COUNTDOWN_STYLE, ...stripUndefined(data) };
  const done = remaining <= 0;
  const shadow = theme.textShadow ? PROJECTOR_SHADOW : undefined;
  const last = remaining <= 60_000;

  const caption = data.message && !done && (
    <p
      style={{
        margin: style.messagePlacement === 'above' ? '0 0 0.5rem' : '0.75rem 0 0',
        fontSize: `${1.7 * style.scale}rem`,
        fontWeight: 400,
        opacity: 0.68,
      }}
    >
      {data.message}
    </p>
  );

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: FLEX_X[style.align],
        justifyContent: FLEX_Y[style.vAlign],
        // The canvas already holds the safe area around the slide, and its box
        // is a flex row: without a width the clock shrinks to its digits and
        // sits at the left however it is aligned.
        height: '100%',
        width: '100%',
        textAlign: style.align,
        textShadow: shadow,
      }}
    >
      <div style={scrimStyle(style.scrim, theme)}>
        {style.messagePlacement === 'above' && caption}

        {done && data.doneMessage ? (
          // No closing line means none was wanted: the clock simply rests on
          // zero rather than announcing something the operator did not write.
          <p
            style={{
              margin: 0,
              fontSize: `${3.4 * style.scale}rem`,
              fontWeight: 500,
              color: style.color ?? theme.accentColor,
            }}
          >
            {data.doneMessage}
          </p>
        ) : (
          <p
            style={{
              margin: 0,
              fontSize: `${11 * style.scale}rem`,
              fontWeight: 500,
              lineHeight: 0.92,
              letterSpacing: '-0.03em',
              fontVariantNumeric: 'tabular-nums lining-nums',
              // The last minute is the one people act on, so it changes colour.
              color: last
                ? (style.warnColor ?? theme.accentColor)
                : (style.color ?? theme.textColor),
            }}
          >
            {countdownDigits(remaining)}
          </p>
        )}

        {style.messagePlacement === 'below' && caption}
      </div>
    </div>
  );
}

const FLEX_X = { left: 'flex-start', center: 'center', right: 'flex-end' } as const;
const FLEX_Y = { top: 'flex-start', middle: 'center', bottom: 'flex-end' } as const;

/** The panel behind the clock. Same vocabulary as a message's scrim. */
function scrimStyle(
  scrim: NonNullable<CountdownSlideData['scrim']>,
  theme: OutputTheme,
): CSSProperties {
  if (scrim === 'none') return {};
  return {
    padding: '1.4rem 2.2rem',
    borderRadius: '0.6rem',
    background:
      scrim === 'shade'
        ? 'rgba(0,0,0,0.45)'
        : scrim === 'solid'
          ? theme.backdrop
          : theme.accentColor,
  };
}

/**
 * Drop the keys a payload left undefined.
 *
 * Spreading the payload straight over the defaults would put `undefined` back
 * where a default belongs, which is exactly what happens to a cue saved before
 * any of these fields existed.
 */
function stripUndefined<T extends object>(value: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined) out[key] = entry;
  }
  return out as Partial<T>;
}

function remainingMs(data: CountdownSlideData): number {
  if (data.frozenMs !== null) return Math.max(0, data.frozenMs);
  return Math.max(0, data.endsAt - Date.now());
}
