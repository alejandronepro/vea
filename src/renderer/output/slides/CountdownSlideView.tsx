import { useEffect, useState } from 'react';
import type { CountdownSlideData, OutputTheme } from '../../../shared/types';
import { countdownDigits } from '../../lib/util';

/**
 * The pre-service clock.
 *
 * It counts down to an absolute moment rather than decrementing a counter, so
 * it cannot drift, and a projector unplugged and plugged back in shows the
 * right number of minutes rather than resuming from where it was interrupted.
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

  const done = remaining <= 0;
  const shadow = theme.textShadow ? '0 3px 20px rgba(0,0,0,0.6)' : undefined;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100%',
        textAlign: 'center',
        textShadow: shadow,
      }}
    >
      {data.message && !done && (
        <p style={{ margin: '0 0 0.5rem', fontSize: '1.7rem', fontWeight: 400, opacity: 0.68 }}>
          {data.message}
        </p>
      )}

      {done && data.doneMessage ? (
        // No closing line means none was wanted: the clock simply rests on
        // zero rather than announcing something the operator did not write.
        <p style={{ margin: 0, fontSize: '3.4rem', fontWeight: 500, color: theme.accentColor }}>
          {data.doneMessage}
        </p>
      ) : (
        <p
          style={{
            margin: 0,
            fontSize: '11rem',
            fontWeight: 500,
            lineHeight: 0.92,
            letterSpacing: '-0.03em',
            fontVariantNumeric: 'tabular-nums lining-nums',
            // The last minute is the one people act on, so it changes colour.
            color: remaining <= 60_000 ? theme.accentColor : theme.textColor,
          }}
        >
          {countdownDigits(remaining)}
        </p>
      )}
    </div>
  );
}

function remainingMs(data: CountdownSlideData): number {
  if (data.frozenMs !== null) return Math.max(0, data.frozenMs);
  return Math.max(0, data.endsAt - Date.now());
}
