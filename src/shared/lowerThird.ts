/**
 * Lower thirds for the livestream.
 *
 * The stream does not get the projector's picture: a full screen of lyrics
 * over the camera hides the preacher. It gets a band across the bottom of a
 * transparent page, which OBS lays over the camera as a Browser source.
 *
 * The control window decides what the band says (a frame), main serves it,
 * and both the OBS page and the preview in the control window paint it with
 * the markup and CSS below, so the preview is the band and not a picture of it.
 */

import type { LowerThirdStyle } from './types';

export type { LowerThirdStyle };

export const LOWER_THIRD_STYLES: LowerThirdStyle[] = ['clasico', 'claro', 'franja', 'minimo'];

interface Look {
  accent: string;
  /** The template; the classic dark band when missing. */
  style?: LowerThirdStyle;
}

export type LowerThirdFrame =
  | { kind: 'none' }
  /** A name card: the speaker, or a hymn's title before its first stanza. */
  | ({ kind: 'card'; title: string; subtitle: string } & Look)
  /** The lyrics on the projector, with the hymn they belong to. */
  | ({ kind: 'lyrics'; lines: string[]; caption: string } & Look)
  /** The passage on the projector, with its reference. */
  | ({ kind: 'verse'; text: string; reference: string } & Look);

export const NO_LOWER_THIRD: LowerThirdFrame = { kind: 'none' };

/** The page OBS loads is 1920×1080; set the Browser source to that size. */
export const LOWER_THIRD_WIDTH = 1920;
export const LOWER_THIRD_HEIGHT = 1080;

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function styleClass(style: LowerThirdStyle | undefined): string {
  return `lt-s-${style && LOWER_THIRD_STYLES.includes(style) ? style : 'clasico'}`;
}

function colour(value: string): string {
  return /^#[0-9a-f]{3,8}$/i.test(value) ? value : '#35C6C0';
}

/**
 * Type size from how much there is to read, so a long stanza still fits the
 * band and a two-line chorus is not lost in it. Worked out from the words
 * rather than measured, so the OBS page and the preview always agree.
 */
function lyricSize(lines: string[]): number {
  const longest = Math.max(1, ...lines.map((line) => line.length));
  const byLines = lines.length <= 2 ? 50 : lines.length <= 3 ? 44 : lines.length <= 4 ? 38 : 32;
  // About 0.5em per character of Plex Sans, inside a 1560px measure.
  const byWidth = Math.floor(1560 / (longest * 0.5));
  return Math.max(26, Math.min(byLines, byWidth));
}

function verseSize(text: string): number {
  const n = text.length;
  return n <= 90 ? 46 : n <= 160 ? 40 : n <= 260 ? 34 : n <= 380 ? 29 : 25;
}

/** Inner markup for one frame; empty for none. Every string is escaped. */
export function lowerThirdMarkup(frame: LowerThirdFrame): string {
  switch (frame.kind) {
    case 'card':
      return (
        `<div class="lt lt-card ${styleClass(frame.style)}" style="--lt-accent:${colour(frame.accent)}">` +
        `<div class="lt-card-title">${esc(frame.title)}</div>` +
        (frame.subtitle ? `<div class="lt-card-sub">${esc(frame.subtitle)}</div>` : '') +
        `</div>`
      );
    case 'lyrics': {
      const size = lyricSize(frame.lines);
      return (
        `<div class="lt lt-band ${styleClass(frame.style)}" style="--lt-accent:${colour(frame.accent)};--lt-size:${size}px">` +
        (frame.caption ? `<div class="lt-caption">${esc(frame.caption)}</div>` : '') +
        `<div class="lt-lines">${frame.lines.map((line) => `<div>${esc(line)}</div>`).join('')}</div>` +
        `</div>`
      );
    }
    case 'verse':
      return (
        `<div class="lt lt-band ${styleClass(frame.style)}" style="--lt-accent:${colour(frame.accent)};--lt-size:${verseSize(frame.text)}px">` +
        `<div class="lt-caption">${esc(frame.reference)}</div>` +
        `<div class="lt-verse">${esc(frame.text)}</div>` +
        `</div>`
      );
    default:
      return '';
  }
}

/**
 * Styles for the band, scoped under `.lt-stage` so the control window can use
 * them without touching its own. A layer fades in when `.lt-on` is added.
 */
export const LOWER_THIRD_CSS = `
.lt-stage{position:relative;width:${LOWER_THIRD_WIDTH}px;height:${LOWER_THIRD_HEIGHT}px;overflow:hidden;
  font-family:'IBM Plex Sans',system-ui,sans-serif;color:#fff;-webkit-font-smoothing:antialiased}
.lt-stage .lt-layer{position:absolute;inset:0;opacity:0;transform:translateY(14px);
  transition:opacity .35s ease,transform .35s ease}
.lt-stage .lt-layer.lt-on{opacity:1;transform:none}
.lt-stage .lt{position:absolute;box-sizing:border-box;background:rgba(14,12,11,.84);
  box-shadow:0 10px 40px rgba(0,0,0,.35)}
.lt-stage .lt-card{left:96px;bottom:104px;max-width:1100px;padding:22px 40px 24px 36px;
  border-left:8px solid var(--lt-accent);border-radius:0 6px 6px 0}
.lt-stage .lt-card-title{font-size:56px;font-weight:600;line-height:1.1;letter-spacing:-.01em}
.lt-stage .lt-card-sub{margin-top:8px;font-size:32px;line-height:1.2;color:var(--lt-accent);font-weight:400}
.lt-stage .lt-band{left:0;right:0;bottom:64px;margin:0 auto;width:fit-content;min-width:1040px;max-width:1680px;padding:22px 72px 26px;
  border-top:6px solid var(--lt-accent);border-radius:0 0 6px 6px;text-align:center}
.lt-stage .lt-caption{font-size:22px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;
  color:var(--lt-accent);margin-bottom:10px}
.lt-stage .lt-lines{font-size:var(--lt-size);line-height:1.24;font-weight:400}
.lt-stage .lt-verse{font-size:var(--lt-size);line-height:1.3;font-weight:400;
  display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden}

/* Claro: a white card, dark type, the accent as the rule. */
.lt-stage .lt.lt-s-claro{background:rgba(250,248,245,.96);color:#1b1816;box-shadow:0 10px 40px rgba(0,0,0,.25)}
.lt-stage .lt-s-claro .lt-card-sub{color:#5c534d}
.lt-stage .lt-s-claro .lt-caption{color:#5c534d}

/* Franja: edge to edge in the accent colour, like a broadcast strap. */
.lt-stage .lt.lt-s-franja{background:linear-gradient(rgba(0,0,0,.34),rgba(0,0,0,.34)) var(--lt-accent);color:#fff;box-shadow:none;border:0;border-radius:0;
  text-shadow:0 1px 2px rgba(0,0,0,.25)}
.lt-stage .lt-card.lt-s-franja{left:0;right:0;bottom:90px;max-width:none;padding:20px 120px 22px}
.lt-stage .lt-card.lt-s-franja .lt-card-title{text-transform:uppercase;letter-spacing:.02em}
.lt-stage .lt-s-franja .lt-card-sub,.lt-stage .lt-s-franja .lt-caption{color:rgba(255,255,255,.88)}
.lt-stage .lt-band.lt-s-franja{width:auto;min-width:0;max-width:none;bottom:0;padding:24px 120px 34px}

/* Mínimo: no panel, only type with a soft shadow and a short accent rule. */
.lt-stage .lt.lt-s-minimo{background:transparent;box-shadow:none;border:0;
  text-shadow:0 2px 6px rgba(0,0,0,.85),0 0 24px rgba(0,0,0,.6)}
.lt-stage .lt-card.lt-s-minimo{padding:0 0 0 0}
.lt-stage .lt-card.lt-s-minimo .lt-card-title{font-size:60px}
.lt-stage .lt-card.lt-s-minimo .lt-card-title::after{content:'';display:block;width:96px;height:5px;margin:14px 0 10px;
  background:var(--lt-accent);box-shadow:0 2px 6px rgba(0,0,0,.5)}
.lt-stage .lt-card.lt-s-minimo .lt-card-sub{margin-top:0;color:#fff}
.lt-stage .lt-band.lt-s-minimo .lt-caption{color:#fff;opacity:.85}
`;
