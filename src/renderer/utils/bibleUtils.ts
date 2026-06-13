/**
 * Shared Bible utility functions for verse range parsing, display, and formatting.
 */

/**
 * Parse a verse range string (e.g., "1-4", "1,3,5", "1-4,7") into 0-based indices.
 * Returns sorted, deduplicated indices clamped to [0, maxVerse-1].
 */
export function parseVerseRange(input: string, maxVerse: number): number[] {
  const indices = new Set<number>();
  const parts = input.split(',').map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    if (part.includes('-')) {
      const segments = part.split('-');
      const start = parseInt(segments[0]);
      const end = segments[1] ? parseInt(segments[1]) : start;
      if (!isNaN(start) && start >= 1) {
        const s = Math.max(1, start);
        const e = Math.min(maxVerse, isNaN(end) ? start : Math.max(start, end));
        for (let i = s; i <= e; i++) indices.add(i - 1);
      }
    } else {
      const v = parseInt(part);
      if (!isNaN(v) && v >= 1 && v <= maxVerse) indices.add(v - 1);
    }
  }
  return [...indices].sort((a, b) => a - b);
}

/**
 * Convert 0-based indices to a compact range string (e.g., [0,1,2,4] → "1-3,5").
 */
export function indicesToRangeString(zeroBasedIndices: number[]): string {
  if (zeroBasedIndices.length === 0) return '';
  const sorted = [...new Set(zeroBasedIndices)].sort((a, b) => a - b);
  const oneBased = sorted.map((i) => i + 1);
  if (oneBased.length === 1) return String(oneBased[0]);
  const ranges: string[] = [];
  let start = oneBased[0],
    end = oneBased[0];
  for (let i = 1; i < oneBased.length; i++) {
    if (oneBased[i] === end + 1) {
      end = oneBased[i];
    } else {
      ranges.push(start === end ? String(start) : `${start}-${end}`);
      start = end = oneBased[i];
    }
  }
  ranges.push(start === end ? String(start) : `${start}-${end}`);
  return ranges.join(',');
}

/**
 * Convert a number to Unicode superscript characters.
 */
export function toSuperscript(n: number): string {
  const sup = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  return String(n)
    .split('')
    .map((d) => sup[parseInt(d)])
    .join('');
}
