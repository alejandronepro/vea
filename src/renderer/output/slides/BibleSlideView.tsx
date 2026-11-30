import { useEffect, useState } from 'react';
import type { BibleSlideData, OutputTheme } from '../../../shared/types';
import { AutoFit } from '../AutoFit';
import { PROJECTOR_SHADOW } from './textShadow';

/**
 * A Bible slide, in one version or several.
 *
 * Several versions sit one above the other by default ("stacked"): each gets
 * the full width, so a long verse in two languages stays as large as it can.
 * Side by side ("columns") is the alternative. Either way the blocks are
 * measured independently and then all set to the smallest result, so two
 * versions of the same verse read as one object rather than as two blocks of
 * type at different sizes. Each block carries its own reference, in its own
 * language, so the English reader sees "John 3:16" rather than "Juan 3:16".
 */
export function BibleSlideView({ data, theme }: { data: BibleSlideData; theme: OutputTheme }) {
  const shadow = theme.textShadow ? PROJECTOR_SHADOW : undefined;
  const columns = data.columns;
  const parallel = columns.length > 1;
  const stacked = parallel && theme.bibleLayout !== 'columns';
  const signature = columns.map((column) => column.text).join('|');

  const [measured, setMeasured] = useState<(number | null)[]>(() => columns.map(() => null));

  useEffect(() => {
    setMeasured(columns.map(() => null));
    // Re-measure whenever the text, the number of blocks or the layout changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, columns.length, stacked]);

  const allMeasured = parallel && measured.length === columns.length && measured.every((v) => v !== null);
  const shared = allMeasured ? Math.min(...(measured as number[])) : undefined;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%' }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: stacked ? 'minmax(0, 1fr)' : `repeat(${columns.length}, minmax(0, 1fr))`,
          gridTemplateRows: stacked ? `repeat(${columns.length}, minmax(0, 1fr))` : 'minmax(0, 1fr)',
          gap: stacked ? '1.6rem' : '2.6rem',
          flex: '1 1 auto',
          minHeight: 0,
        }}
      >
        {columns.map((column, index) => (
          <div
            key={column.versionId}
            style={{
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              minWidth: 0,
              // A hairline between stacked versions, so the eye finds where the
              // second language starts without reading the caption.
              borderTop:
                stacked && index > 0 ? `1px solid ${hexAlpha(theme.textColor, 0.16)}` : undefined,
              paddingTop: stacked && index > 0 ? '1.4rem' : undefined,
            }}
          >
            <AutoFit
              text={theme.uppercase ? column.text.toUpperCase() : column.text}
              size={parallel && !stacked ? theme.verseSize * 0.82 : theme.verseSize}
              min={0.95}
              // A short verse grows to fill the screen, up to about half again.
              max={(parallel && !stacked ? theme.verseSize * 0.82 : theme.verseSize) * 1.6}
              mode="wrap"
              style={{
                width: '100%',
                textShadow: shadow,
                // Read from the back of the room over a photo: 400 was thin.
                fontWeight: 500,
                // The first version leads; the others read as its companion.
                opacity: parallel && index > 0 ? 0.84 : undefined,
              }}
              forced={parallel ? shared : undefined}
              deps={stacked}
              onFit={
                parallel
                  ? (value) =>
                      setMeasured((prev) => {
                        if (prev[index] !== null) return prev;
                        const next = [...prev];
                        next[index] = value;
                        return next;
                      })
                  : undefined
              }
            />
            {parallel && (
              <Caption
                reference={theme.showReference ? (column.reference ?? data.reference) : null}
                label={column.versionLabel}
                accent={theme.accentColor}
                shadow={shadow}
              />
            )}
          </div>
        ))}
      </div>

      {theme.showReference && !parallel && (
        <p
          style={{
            margin: '1.4rem 0 0',
            textAlign: 'center',
            // Read from the back row, over a photo: it was 1.24rem with the
            // version at 45% opacity, which a busy background swallowed.
            fontSize: '1.6rem',
            fontWeight: 600,
            color: theme.accentColor,
            textShadow: shadow ?? '0 1px 8px rgba(0,0,0,0.55)',
          }}
        >
          {data.reference}
          {columns[0] && (
            <span style={{ marginLeft: '0.7em', color: hexAlpha(theme.textColor, 0.82), fontWeight: 400 }}>
              {columns[0].versionLabel}
            </span>
          )}
        </p>
      )}
    </div>
  );
}

/** "Juan 3:16 RVR1960" under one version's text. */
function Caption({
  reference,
  label,
  accent,
  shadow,
}: {
  reference: string | null;
  label: string;
  accent: string;
  shadow: string | undefined;
}) {
  return (
    <p
      style={{
        margin: '0.7rem 0 0',
        textAlign: 'center',
        fontSize: '1.4rem',
        fontWeight: 600,
        textShadow: shadow ?? '0 1px 8px rgba(0,0,0,0.55)',
        flex: '0 0 auto',
      }}
    >
      {reference && <span style={{ color: accent }}>{reference}</span>}
      <span style={{ marginLeft: reference ? '0.7em' : 0, opacity: 0.82, fontWeight: 400 }}>
        {label}
      </span>
    </p>
  );
}

/** `#rrggbb` → `rgba(...)`; anything else passes through unchanged. */
function hexAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
