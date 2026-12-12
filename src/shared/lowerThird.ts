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

/**
 * The designs offered, best first. Every one has its own entrance and exit.
 * 'destello' was a separate animated Clásico for one version; it reads as
 * Clásico now, which carries that animation itself.
 */
export const LOWER_THIRD_STYLES: LowerThirdStyle[] = ['clasico', 'cinta', 'doble', 'franja', 'claro', 'minimo'];

/** A stored design, as one of the offered ones. */
export function lowerThirdStyle(style: unknown): LowerThirdStyle {
  if (style === 'destello') return 'clasico';
  return LOWER_THIRD_STYLES.find((s) => s === style) ?? 'clasico';
}

/** How solid each design's panel is until the operator says otherwise. */
export const STYLE_OPACITY: Record<LowerThirdStyle, number> = {
  clasico: 0.92,
  cinta: 0.92,
  doble: 0.92,
  franja: 1,
  claro: 0.96,
  minimo: 0,
  destello: 0.92,
};

export const MIN_OPACITY = 0.3;

/** How long the longest exit takes; the page removes a layer after this. */
export const LOWER_THIRD_EXIT_MS = 750;

export interface Look {
  accent: string;
  /** The template; Clásico when missing. */
  style?: LowerThirdStyle;
  /** How solid the panel is, MIN_OPACITY–1; the design's own when missing. */
  opacity?: number;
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

/** The classes and custom properties every frame's root carries. */
function look(frame: Look, kind: string, extra = ''): string {
  const style = lowerThirdStyle(frame.style);
  const accent = /^#[0-9a-f]{3,8}$/i.test(frame.accent) ? frame.accent : '#35C6C0';
  const opacity =
    typeof frame.opacity === 'number' && Number.isFinite(frame.opacity)
      ? `;--lt-bg:${Math.min(1, Math.max(MIN_OPACITY, frame.opacity)).toFixed(2)}`
      : '';
  // data-k: two frames with the same one only change their words, without a new entrance.
  return `class="lt ${kind} lt-s-${style}" data-k="${kind}-${style}" style="--lt-accent:${accent}${opacity}${extra}"`;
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
        `<div ${look(frame, 'lt-card')}>` +
        `<div class="lt-card-title">${esc(frame.title)}</div>` +
        (frame.subtitle ? `<div class="lt-card-sub">${esc(frame.subtitle)}</div>` : '') +
        `</div>`
      );
    case 'lyrics': {
      const size = lyricSize(frame.lines);
      return (
        `<div ${look(frame, 'lt-band', `;--lt-size:${size}px`)}>` +
        (frame.caption ? `<div class="lt-caption">${esc(frame.caption)}</div>` : '') +
        `<div class="lt-lines">${frame.lines.map((line) => `<div>${esc(line)}</div>`).join('')}</div>` +
        `</div>`
      );
    }
    case 'verse':
      return (
        `<div ${look(frame, 'lt-band', `;--lt-size:${verseSize(frame.text)}px`)}>` +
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
 * them without touching its own.
 *
 * A frame is a layer. It plays its design's entrance when it gets `.lt-on`
 * and its exit when it gets `.lt-out`, and is removed LOWER_THIRD_EXIT_MS
 * later. When the next frame has the same design and kind (the next stanza,
 * another name), the new layer comes in with `.lt-swap`: the panel stays put
 * and only the words change, while the old one fades with `.lt-swapout`.
 *
 * The panel is painted by `::before`, so its opacity (`--lt-bg`) changes
 * without fading the words or the accent.
 */
export const LOWER_THIRD_CSS = `
.lt-stage{position:relative;width:${LOWER_THIRD_WIDTH}px;height:${LOWER_THIRD_HEIGHT}px;overflow:hidden;
  font-family:'IBM Plex Sans',system-ui,sans-serif;color:#fff;-webkit-font-smoothing:antialiased;
  --e:cubic-bezier(.2,.8,.2,1);--ei:cubic-bezier(.6,0,.8,.3)}
.lt-stage .lt-layer{position:absolute;inset:0}
.lt-stage .lt-layer:not(.lt-on):not(.lt-out){visibility:hidden}
.lt-stage .lt-layer.lt-swapout{opacity:0;transition:opacity .3s ease}
.lt-stage .lt{position:absolute;box-sizing:border-box;isolation:isolate}
.lt-stage .lt::before{content:'';position:absolute;inset:0;z-index:-1;border-radius:inherit;
  background:rgb(11,9,8);opacity:var(--lt-bg,.92);box-shadow:0 10px 40px rgba(0,0,0,.4)}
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

@keyframes lt-in{from{opacity:0}}
@keyframes lt-outk{to{opacity:0}}
@keyframes lt-rise{from{opacity:0;transform:translateY(22px)}}
@keyframes lt-sink{to{opacity:0;transform:translateY(16px)}}
@keyframes lt-from-left{from{opacity:0;transform:translateX(-48px)}}
@keyframes lt-to-right{to{opacity:0;transform:translateX(48px)}}
@keyframes lt-wipe-in{from{clip-path:inset(-40px 100% -40px -40px)}to{clip-path:inset(-40px -40px -40px -40px)}}
@keyframes lt-wipe-out{from{clip-path:inset(-40px -40px -40px -40px)}to{clip-path:inset(-40px -40px -40px 100%)}}
@keyframes lt-unfold{from{transform:scaleX(0)}}
@keyframes lt-fold{to{transform:scaleX(0)}}
@keyframes lt-drop{from{clip-path:inset(0 0 100% 0);transform:translateY(-12px)}to{clip-path:inset(0 0 0 0)}}
@keyframes lt-lift{from{clip-path:inset(0 0 0 0)}to{clip-path:inset(0 0 100% 0);transform:translateY(-12px)}}
@keyframes lt-hide-mid{0%,45%{opacity:1}50%,100%{opacity:0}}
@keyframes lt-sheen{0%{background-position:120% 0}28%,100%{background-position:-20% 0}}
@keyframes lt-bar{0%{transform:scaleX(0);transform-origin:left}45%{transform:scaleX(1);transform-origin:left}
  55%{transform:scaleX(1);transform-origin:right}100%{transform:scaleX(0);transform-origin:right}}
@keyframes lt-open{0%,45%{clip-path:inset(0 100% 0 0)}100%{clip-path:inset(0 0 0 0)}}
@keyframes lt-grow{from{width:0}}
@keyframes lt-shrink{to{width:0}}

/* Same design, new words: the panel stays, the words cross-fade. */
.lt-stage .lt-swap .lt,.lt-stage .lt-swap .lt::before,.lt-stage .lt-swap .lt::after{animation:none!important}
.lt-stage .lt-swap .lt>*{animation:lt-in .35s ease both!important}

/* Clásico: dark panel, accent edge. Rises in; a soft light passes now and then. */
.lt-stage .lt-on .lt-s-clasico{animation:lt-rise .55s var(--e) both}
.lt-stage .lt-on .lt-s-clasico>*{animation:lt-rise .5s var(--e) both}
.lt-stage .lt-on .lt-s-clasico>:nth-child(2){animation-delay:.12s}
.lt-stage .lt-s-clasico{overflow:hidden}
.lt-stage .lt-s-clasico::after{content:'';position:absolute;inset:0;pointer-events:none;
  background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.14) 48%,rgba(255,255,255,.04) 54%,transparent 65%);
  background-size:300% 100%;background-position:120% 0}
.lt-stage .lt-on .lt-s-clasico::after{animation:lt-sheen 8s ease-in-out .8s infinite}
.lt-stage .lt-out .lt-s-clasico{animation:lt-sink .4s var(--ei) both}

/* Cinta: an accent bar sweeps across, the panel opens behind it, the words rise. Out, the bar wipes it away. */
.lt-stage .lt-card.lt-s-cinta{border-left-width:12px}
.lt-stage .lt-s-cinta::after{content:'';position:absolute;inset:0;z-index:2;background:var(--lt-accent);
  transform:scaleX(0);transform-origin:left;pointer-events:none}
.lt-stage .lt-on .lt-s-cinta::after{animation:lt-bar .8s cubic-bezier(.7,0,.3,1) both}
.lt-stage .lt-on .lt-s-cinta::before{animation:lt-open .8s cubic-bezier(.7,0,.3,1) both}
.lt-stage .lt-on .lt-s-cinta>*{animation:lt-rise .5s var(--e) .45s both}
.lt-stage .lt-on .lt-s-cinta>:nth-child(2){animation-delay:.6s}
.lt-stage .lt-out .lt-s-cinta::after{animation:lt-bar .7s cubic-bezier(.7,0,.3,1) both}
.lt-stage .lt-out .lt-s-cinta::before,.lt-stage .lt-out .lt-s-cinta>*{animation:lt-hide-mid .7s linear both}
.lt-stage .lt-out .lt-card.lt-s-cinta{animation:lt-hide-mid .7s linear both}

/* Doble: the name on a dark panel, the role on an accent tab that drops out from under it. */
.lt-stage .lt-card.lt-s-doble{padding:20px 44px 20px 32px;border-left-width:10px;border-radius:0}
.lt-stage .lt-card.lt-s-doble .lt-card-sub{position:absolute;left:-10px;top:100%;margin:0;padding:8px 22px 9px 20px;
  background:var(--lt-accent);color:#fff;font-size:28px;font-weight:600;white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,.25)}
.lt-stage .lt-band.lt-s-doble{border-radius:0;padding-top:26px}
.lt-stage .lt-band.lt-s-doble .lt-caption{position:absolute;left:50%;bottom:100%;margin:0;transform:translateX(-50%);
  padding:7px 22px 6px;background:var(--lt-accent);color:#fff;white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,.25)}
.lt-stage .lt-on .lt-s-doble::before{animation:lt-wipe-in .5s var(--e) both}
.lt-stage .lt-on .lt-s-doble .lt-card-title,.lt-stage .lt-on .lt-s-doble .lt-lines,.lt-stage .lt-on .lt-s-doble .lt-verse{animation:lt-from-left .5s var(--e) .15s both}
.lt-stage .lt-on .lt-s-doble{animation:lt-in .2s ease both}
.lt-stage .lt-on .lt-card.lt-s-doble .lt-card-sub{animation:lt-drop .4s var(--e) .5s both}
.lt-stage .lt-on .lt-band.lt-s-doble .lt-caption{animation:lt-in .4s ease .45s both}
.lt-stage .lt-out .lt-s-doble .lt-card-sub,.lt-stage .lt-out .lt-s-doble .lt-caption{animation:lt-lift .25s var(--ei) both}
.lt-stage .lt-out .lt-s-doble::before{animation:lt-wipe-out .4s var(--ei) .15s both}
.lt-stage .lt-out .lt-s-doble .lt-card-title,.lt-stage .lt-out .lt-s-doble .lt-lines,.lt-stage .lt-out .lt-s-doble .lt-verse{animation:lt-to-right .35s var(--ei) .1s both}
.lt-stage .lt-out .lt-s-doble{animation:lt-outk .2s linear .45s both}

/* Franja: edge to edge in the accent colour, wiped in from the left and out to the right. */
.lt-stage .lt.lt-s-franja{border:0;border-radius:0;text-shadow:0 1px 2px rgba(0,0,0,.25)}
.lt-stage .lt.lt-s-franja::before{background:linear-gradient(rgba(0,0,0,.34),rgba(0,0,0,.34)) var(--lt-accent);
  opacity:var(--lt-bg,1);box-shadow:none}
.lt-stage .lt-card.lt-s-franja{left:0;right:0;bottom:90px;max-width:none;padding:20px 120px 22px}
.lt-stage .lt-card.lt-s-franja .lt-card-title{text-transform:uppercase;letter-spacing:.02em}
.lt-stage .lt-s-franja .lt-card-sub,.lt-stage .lt-s-franja .lt-caption{color:rgba(255,255,255,.88)}
.lt-stage .lt-band.lt-s-franja{width:auto;min-width:0;max-width:none;bottom:0;padding:24px 120px 34px}
.lt-stage .lt-on .lt-s-franja{animation:lt-wipe-in .6s var(--e) both}
.lt-stage .lt-on .lt-s-franja>*{animation:lt-from-left .55s var(--e) .2s both}
.lt-stage .lt-on .lt-s-franja>:nth-child(2){animation-delay:.3s}
.lt-stage .lt-out .lt-s-franja{animation:lt-wipe-out .5s var(--ei) both}

/* Claro: a white card that unfolds from its accent edge, dark type. */
.lt-stage .lt.lt-s-claro{color:#1b1816}
.lt-stage .lt.lt-s-claro::before{background:rgb(250,248,245);opacity:var(--lt-bg,.96);box-shadow:0 10px 40px rgba(0,0,0,.25);transform-origin:left}
.lt-stage .lt-s-claro .lt-card-sub,.lt-stage .lt-s-claro .lt-caption{color:#5c534d}
.lt-stage .lt-band.lt-s-claro::before{transform-origin:center}
.lt-stage .lt-on .lt-s-claro{animation:lt-in .15s ease both}
.lt-stage .lt-on .lt-s-claro::before{animation:lt-unfold .5s var(--e) both}
.lt-stage .lt-on .lt-s-claro>*{animation:lt-rise .45s var(--e) .25s both}
.lt-stage .lt-on .lt-s-claro>:nth-child(2){animation-delay:.35s}
.lt-stage .lt-out .lt-s-claro>*{animation:lt-outk .2s ease both}
.lt-stage .lt-out .lt-s-claro::before{animation:lt-fold .4s var(--ei) .1s both}
.lt-stage .lt-out .lt-s-claro{animation:lt-outk .15s linear .45s both}

/* Mínimo: no panel. The accent rule draws itself, then the words rise. */
.lt-stage .lt.lt-s-minimo{border:0;text-shadow:0 2px 6px rgba(0,0,0,.85),0 0 24px rgba(0,0,0,.6)}
.lt-stage .lt.lt-s-minimo::before{display:none}
.lt-stage .lt-card.lt-s-minimo{padding:0}
.lt-stage .lt-card.lt-s-minimo .lt-card-title{font-size:60px}
.lt-stage .lt-card.lt-s-minimo .lt-card-title::after{content:'';display:block;width:96px;height:5px;margin:14px 0 10px;
  background:var(--lt-accent);box-shadow:0 2px 6px rgba(0,0,0,.5)}
.lt-stage .lt-card.lt-s-minimo .lt-card-sub{margin-top:0;color:#fff}
.lt-stage .lt-band.lt-s-minimo .lt-caption{color:#fff;opacity:.85}
.lt-stage .lt-on .lt-s-minimo .lt-card-title::after{animation:lt-grow .5s var(--e) both}
.lt-stage .lt-on .lt-s-minimo>*{animation:lt-rise .55s var(--e) .1s both}
.lt-stage .lt-on .lt-s-minimo>:nth-child(2){animation-delay:.3s}
.lt-stage .lt-out .lt-s-minimo>*{animation:lt-sink .35s var(--ei) both}
.lt-stage .lt-out .lt-s-minimo>:nth-child(2){animation-delay:.05s}
`;
