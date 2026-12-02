/**
 * Hymn history: which hymns were on the screen on which days.
 *
 * A hymn counts once it reaches the screen, from a program or picked by hand,
 * and once per day. Choosing a hymn without sending it does not count.
 */
import { useLibrary, localDay } from './libraryStore';
import { usePlayback } from './playbackStore';

/** Four weeks: a hymn sung in the last month is flagged when planned again. */
export const REPEAT_DAYS = 28;

let last: string | null = null;
usePlayback.subscribe((state) => {
  const hymn = state.current?.hymn?.number;
  if (!hymn) {
    last = null;
    return;
  }
  const key = `${hymn}:${localDay()}`;
  if (key === last) return;
  last = key;
  useLibrary.getState().noteHymnSung(hymn);
});

/** Days since `day` ("YYYY-MM-DD"), counted on the calendar. */
export function daysSince(day: string, now = new Date()): number {
  const [y, m, d] = day.split('-').map(Number);
  const then = new Date(y, (m || 1) - 1, d || 1);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today.getTime() - then.getTime()) / 86_400_000);
}

/** The last day a hymn was sung before today, if any. */
export function lastSung(dates: Record<string, string[]> | undefined, number: number): string | null {
  const today = localDay();
  return (dates?.[String(number)] ?? []).find((day) => day !== today) ?? null;
}

/** The last day before today, but only when it falls inside the repeat window. */
export function recentRepeat(dates: Record<string, string[]> | undefined, number: number): string | null {
  const day = lastSung(dates, number);
  return day && daysSince(day) <= REPEAT_DAYS ? day : null;
}

/** "23 nov", in the app's language. */
export function shortDay(day: string, language: 'es' | 'en'): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(language, { day: 'numeric', month: 'short' });
}

/** "hace 2 semanas" / "2 weeks ago". */
export function ago(day: string, language: 'es' | 'en'): string {
  const days = daysSince(day);
  const rtf = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  if (days < 7) return rtf.format(-days, 'day');
  if (days < 60) return rtf.format(-Math.round(days / 7), 'week');
  return rtf.format(-Math.round(days / 30), 'month');
}

/** Every day in the history, newest first, with the hymns sung on it. */
export function historyByDay(dates: Record<string, string[]> | undefined): { day: string; hymns: number[] }[] {
  const byDay = new Map<string, number[]>();
  for (const [number, days] of Object.entries(dates ?? {})) {
    for (const day of days) byDay.set(day, [...(byDay.get(day) ?? []), Number(number)]);
  }
  return [...byDay.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([day, hymns]) => ({ day, hymns }));
}
