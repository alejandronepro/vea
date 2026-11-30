/** Small helpers with no domain knowledge. */

export function uid(prefix = ''): string {
  const raw =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return prefix ? `${prefix}_${raw.replace(/-/g, '').slice(0, 12)}` : raw;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** "3:07". Negative and NaN inputs render as "0:00" rather than "-1:NaN". */
export function timecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** "12:05" for a countdown, padding minutes so the display never reflows. */
export function countdownDigits(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor(total / 60) % 60;
  const s = total % 60;
  const mmss = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  // An hour or more reads as 1:05:00, never 65:00.
  return h > 0 ? `${h}:${mmss}` : mmss;
}

/**
 * When a clock time ("HH:MM") next falls, as epoch ms.
 *
 * A time only just gone stays today, so a countdown to the start of a service
 * that began five minutes ago rests on zero rather than counting to the same
 * hour tomorrow. Anything more than twelve hours gone means the next day.
 */
export function clockTarget(value: string, now = Date.now()): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;

  const target = new Date(now);
  target.setHours(hours, minutes, 0, 0);
  if (target.getTime() < now - 12 * 3_600_000) target.setDate(target.getDate() + 1);
  return target.getTime();
}

export function fileSize(bytes: number): string {
  if (!bytes) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 && unit > 0 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/**
 * Accent- and case-insensitive contains, so "cuan grande" finds
 * "¡Cuán grande es Él!" — essential when the whole hymnal is in Spanish and the
 * operator is typing fast.
 */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export function matches(haystack: string, needle: string): boolean {
  return fold(haystack).includes(fold(needle));
}

/** Move an item within an array, returning a new array. */
export function reorder<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list;
  const next = list.slice();
  const [moved] = next.splice(from, 1);
  next.splice(clamp(to, 0, next.length), 0, moved);
  return next;
}

/** Debounce trailing-edge. Returns the wrapped fn plus a `flush`. */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: A | null = null;

  const wrapped = (...args: A) => {
    pending = args;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const a = pending;
      pending = null;
      if (a) fn(...a);
    }, ms);
  };

  wrapped.flush = () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    const a = pending;
    pending = null;
    if (a) fn(...a);
  };

  return wrapped;
}

/** The modifier key as the operator's keyboard labels it: ⌘ on a Mac, Ctrl elsewhere. */
export const MOD_KEY =
  typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform) ? '⌘' : 'Ctrl';

/** Ten random letters and digits: enough that nobody on the church Wi-Fi guesses it. */
export function freshKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(bytes, (b) => abc[b % abc.length]).join('');
}
