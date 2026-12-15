/**
 * Sunset, worked out on this computer from the church's coordinates (the
 * NOAA/SunCalc formulas, good to about a minute). The Sabbath runs from
 * Friday's sunset to Saturday's, so those are the two that matter.
 */
const rad = Math.PI / 180;
const DAY_MS = 86_400_000;
const J1970 = 2440588;
const J2000 = 2451545;
const J0 = 0.0009;
const OBLIQUITY = rad * 23.4397;

const toDays = (date: Date) => date.getTime() / DAY_MS - 0.5 + J1970 - J2000;
const fromJulian = (j: number) => new Date((j + 0.5 - J1970) * DAY_MS);

/** The moment the sun sets on `day` (local calendar day) at `lat`, `lon`; null where it never sets or rises. */
export function sunset(day: Date, lat: number, lon: number): Date | null {
  const noon = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12);
  const lw = rad * -lon;
  const phi = rad * lat;
  const d = toDays(noon);
  const n = Math.round(d - J0 - lw / (2 * Math.PI));
  const ds = J0 + lw / (2 * Math.PI) + n;
  const M = rad * (357.5291 + 0.98560028 * ds);
  const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + rad * 102.9372 + Math.PI;
  const dec = Math.asin(Math.sin(L) * Math.sin(OBLIQUITY));
  const h0 = -0.833 * rad;
  const cosW = (Math.sin(h0) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
  if (cosW < -1 || cosW > 1) return null;
  const w = Math.acos(cosW);
  const a = J0 + (w + lw) / (2 * Math.PI) + n;
  const jSet = J2000 + a + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  return fromJulian(jSet);
}

/** The coming Friday and Saturday (today counts), with their sunsets. */
export function sabbathSunsets(lat: number, lon: number, now = new Date()): { friday: Date | null; saturday: Date | null; fridayDay: Date; saturdayDay: Date } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const saturdayDay = new Date(today);
  saturdayDay.setDate(today.getDate() + ((6 - today.getDay() + 7) % 7));
  const fridayDay = new Date(saturdayDay);
  fridayDay.setDate(saturdayDay.getDate() - 1);
  return { friday: sunset(fridayDay, lat, lon), saturday: sunset(saturdayDay, lat, lon), fridayDay, saturdayDay };
}

/**
 * "18.47, -69.89", as Google Maps copies it, or a Google Maps link to the
 * church ("…/@18.47,-69.89,17z", "…?q=18.47,-69.89", "…!3d18.47!4d-69.89"),
 * which is what most people copy. Null for anything else.
 */
export function parseCoordinates(text: string): { lat: number; lon: number } | null {
  if (/^\s*https?:\/\//i.test(text)) return fromMapsLink(text.trim());
  const match = /^\s*(-?\d{1,2}(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:[.,]\d+)?)\s*$/.exec(text.replace(/°/g, ''));
  if (!match) return null;
  const lat = Number(match[1].replace(',', '.'));
  const lon = Number(match[2].replace(',', '.'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

function fromMapsLink(link: string): { lat: number; lon: number } | null {
  let url = link;
  try {
    url = decodeURIComponent(link);
  } catch {
    /* keep it as it came */
  }
  const num = '(-?\\d{1,3}\\.\\d+)';
  // The place's own pin beats the map's centre when the link has both.
  const patterns = [
    new RegExp(`!3d${num}!4d${num}`),
    new RegExp(`[?&](?:q|query|ll|center|destination)=${num},\\s*${num}`),
    new RegExp(`@${num},${num}`),
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(url);
    if (!match) continue;
    const lat = Number(match[1]);
    const lon = Number(match[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { lat, lon };
  }
  return null;
}

/** "HH:MM" for a countdown's "until" field. */
export function clockOf(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
