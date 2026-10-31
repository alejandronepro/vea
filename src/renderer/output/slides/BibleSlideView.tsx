import { useEffect, useState } from 'react';
import type { BibleSlideData, OutputTheme } from '../../../shared/types';
import { AutoFit } from '../AutoFit';

/**
 * A Bible slide, in one version or several side by side.
 *
 * Parallel columns are measured independently and then all set to the smallest
 * result, so two versions of the same verse read as one object rather than as
 * two blocks of type at different sizes.
 */
export function BibleSlideView({ data, theme }: { data: BibleSlideData; theme: OutputTheme }) {
  const shadow = theme.textShadow ? '0 2px 14px rgba(0,0,0,0.62)' : undefined;
  const columns = data.columns;
  const parallel = columns.length > 1;
  const signature = columns.map((column) => column.text).join('|');

  const [measured, setMeasured] = useState<(number | null)[]>(() => columns.map(() => null));

  useEffect(() => {
    setMeasured(columns.map(() => null));
    // Re-measure whenever the text or the number of columns changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, columns.length]);

  const allMeasured = parallel && measured.length === columns.length && measured.every((v) => v !== null);
  const shared = allMeasured ? Math.min(...(measured as number[])) : undefined;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%' }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`,
          gap: '2.6rem',
          flex: '1 1 auto',
          minHeight: 0,
        }}
      >
        {columns.map((column, index) => (
          <div
            key={column.versionId}
            style={{ display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0 }}
          >
            <AutoFit
              text={theme.uppercase ? column.text.toUpperCase() : column.text}
              size={parallel ? theme.verseSize * 0.82 : theme.verseSize}
              min={0.95}
              mode="wrap"
              style={{ width: '100%', textShadow: shadow, fontWeight: 400 }}
              forced={parallel ? shared : undefined}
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
              <p
                style={{
                  margin: '0.7rem 0 0',
                  textAlign: 'center',
                  fontSize: '0.8rem',
                  fontWeight: 500,
                  opacity: 0.34,
                  textShadow: shadow,
                }}
              >
                {column.versionLabel}
              </p>
            )}
          </div>
        ))}
      </div>

      {theme.showReference && (
        <p
          style={{
            margin: '1.4rem 0 0',
            textAlign: 'center',
            fontSize: '1.24rem',
            fontWeight: 500,
            color: theme.accentColor,
            textShadow: shadow,
          }}
        >
          {data.reference}
          {!parallel && columns[0] && (
            <span style={{ marginLeft: '0.7em', opacity: 0.45, fontWeight: 400 }}>
              {columns[0].versionLabel}
            </span>
          )}
        </p>
      )}
    </div>
  );
}
