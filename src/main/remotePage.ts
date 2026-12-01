/**
 * The remote's pages, as strings: one file each, no requests beyond Vea's own,
 * because the church Wi-Fi may have no internet.
 *
 * One layout bends to three kinds of screen. A phone in the hand gets one
 * column with Next under the thumb. A tablet on a music stand, or a laptop at
 * the sound desk, gets the screen on the left and the buttons on the right,
 * and a computer also takes the same keys as Vea itself. Colour means state as
 * in the control window: red on air, amber staged, teal the operator's own.
 */

export const HEAD = `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#14110f">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Vea">`;

export const BASE_CSS = `
  @font-face { font-family: 'IBM Plex Sans'; font-weight: 400; font-display: swap; src: url('/font/400') format('woff2'); }
  @font-face { font-family: 'IBM Plex Sans'; font-weight: 600; font-display: swap; src: url('/font/600') format('woff2'); }
  :root {
    --ink-900:#14110f; --ink-850:#191614; --ink-800:#1f1b19; --ink-750:#272220; --ink-700:#322c28; --ink-600:#3d3632; --ink-500:#564d47;
    --bone:#efe9e1; --bone-soft:#c2b8ae; --bone-dim:#8d827a; --bone-faint:#645b55;
    --onair:#ff4a35; --onair-edge:rgba(255,74,53,.45);
    --stage:#f5a623; --stage-soft:rgba(245,166,35,.13); --stage-edge:rgba(245,166,35,.42);
    --signal:#38c7c0; --signal-soft:rgba(56,199,192,.14); --signal-edge:rgba(56,199,192,.42);
    --font:'IBM Plex Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    --mono:ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
    color-scheme: dark;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; height: 100%; background: var(--ink-900); color: var(--bone); font: 400 15px/1.35 var(--font); }
  body { padding: max(10px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
  .mark { width: 24px; height: 24px; flex: none; }
`;

export const MARK = `<svg class="mark" viewBox="0 0 1024 1024" aria-hidden="true">
  <rect x="16" y="16" width="992" height="992" rx="200" fill="#272220"/>
  <g transform="translate(512 500) scale(1.24) translate(-512 -493)">
    <path d="M492 790 L492 500 C430 440 330 400 210 392 L292 700 C380 708 450 740 492 790 Z" fill="#efe9e1"/>
    <path d="M532 790 L532 500 C594 440 694 400 814 392 L732 700 C644 708 574 740 532 790 Z" fill="#efe9e1"/>
    <path d="M512 196 C566 262 590 330 556 392 C540 420 526 436 512 448 C498 436 484 420 468 392 C434 330 458 262 512 196 Z" fill="#f5a623"/>
  </g>
</svg>`;

/** A page with one message: not joined yet, or the code ran out. */
export function noticePage(title: string, body: string): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<!doctype html>
<html lang="es"><head>${HEAD}<title>Vea · Control remoto</title>
<style>${BASE_CSS}
  body { display: flex; align-items: center; justify-content: center; }
  main { max-width: 420px; display: flex; flex-direction: column; gap: 14px; align-items: flex-start; }
  h1 { margin: 0; font-size: 21px; font-weight: 600; text-wrap: balance; }
  p { margin: 0; color: var(--bone-soft); line-height: 1.5; }
</style></head>
<body><main>${MARK}<h1>${esc(title)}</h1><p>${esc(body)}</p></main></body></html>`;
}

export function remotePage(): string {
  return PAGE;
}

const PAGE = `<!doctype html>
<html lang="es">
<head>
${HEAD}
<title>Vea · Control remoto</title>
<style>${BASE_CSS}
  body { display: flex; flex-direction: column; gap: 12px; user-select: none; -webkit-user-select: none; }

  header { display: flex; align-items: center; gap: 9px; height: 36px; flex: none; }
  .brand { font-weight: 600; font-size: 16px; letter-spacing: -.01em; }
  .sub { color: var(--bone-dim); font-size: 14px; }
  .stagelink { height: 26px; display: inline-flex; align-items: center; padding: 0 10px; border-radius: 999px; border: 1px solid var(--ink-600); color: var(--bone-soft); font-size: 12.5px; text-decoration: none; }
  .stagelink:hover { border-color: var(--ink-500); color: var(--bone); }
  .clock { margin-left: auto; display: flex; align-items: baseline; gap: 12px; font-family: var(--mono); font-variant-numeric: tabular-nums; }
  .time { font-size: 15px; color: var(--bone); }
  .elapsed { font-size: 12.5px; color: var(--bone-dim); }
  .elapsed b { font-weight: 500; color: var(--bone-soft); }
  .conn { display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--ink-600); color: var(--bone-dim); font-size: 12.5px; white-space: nowrap; }
  .conn i { width: 7px; height: 7px; border-radius: 50%; background: var(--bone-faint); }
  .conn.ok { border-color: var(--signal-edge); color: var(--signal); }
  .conn.ok i { background: var(--signal); }

  /* One column on a phone; screen beside buttons when there is room. */
  .app { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 12px; }
  .view { display: flex; flex-direction: column; gap: 10px; min-width: 0; }

  .monitor { container-type: inline-size; position: relative; width: 100%; aspect-ratio: 16 / 9; background: #000; border: 1px solid var(--ink-600); display: flex; align-items: center; justify-content: center; padding: 9% 6% 6%; overflow: hidden; }
  .monitor.on { border-color: var(--onair-edge); box-shadow: 0 0 0 1px var(--onair-edge); }
  .screen { color: #f6f3ee; font-weight: 600; font-size: 19px; font-size: clamp(16px, 5.4cqi, 46px); line-height: 1.28; text-align: center; white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  .screen.empty { color: var(--bone-faint); font-weight: 400; font-size: 15px; font-size: clamp(14px, 3.8cqi, 26px); }
  .badge { position: absolute; top: 8px; left: 8px; display: flex; align-items: center; gap: 5px; height: 20px; padding: 0 7px; border-radius: 4px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; background: var(--ink-800); color: var(--bone-dim); }
  .badge i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
  .on .badge { background: var(--onair); color: #fff; }
  .count { position: absolute; top: 9px; right: 10px; font: 500 12px var(--mono); color: var(--bone-dim); }
  .bar { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: var(--ink-750); }
  .bar b { display: block; height: 100%; width: 0; background: var(--onair); transition: width .2s ease-out; }

  .line { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
  .line .v { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--bone-soft); font-size: 14px; }

  /* Up next. On a phone, one line: the words that come next. */
  .upnext { display: flex; min-width: 0; padding: 8px 10px; border: 1px solid var(--ink-600); border-radius: 4px; background: var(--ink-850); }
  .upnext .mini, .upnext .label { display: none; }
  .upinfo { display: flex; align-items: baseline; gap: 10px; min-width: 0; flex: 1; }
  .upinfo .k { flex: none; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--bone-faint); }
  .upinfo .v { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--bone-soft); }
  .upnext.staged { border-color: var(--stage-edge); background: var(--stage-soft); }
  .upnext.staged .k, .upnext.staged .v { color: var(--stage); }
  .upnext.end .v { color: var(--bone-faint); }
  .mini { container-type: inline-size; position: relative; aspect-ratio: 16 / 9; background: #000; border: 1px solid var(--ink-600); align-items: center; justify-content: center; padding: 11% 6% 6%; overflow: hidden; }
  .mini .screen { color: var(--bone-soft); font-size: clamp(12px, 6cqi, 30px); -webkit-line-clamp: 3; }
  .mini .screen.empty { font-size: clamp(12px, 4.4cqi, 18px); }
  .upnext.staged .mini { border-color: var(--stage); }
  .upnext.staged .mini .badge { background: var(--stage); color: #1a1205; }
  .later { display: none; }
  [hidden] { display: none !important; }

  .controls { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: minmax(120px, 1fr) 68px 52px 52px; gap: 8px; }
  button { font: inherit; color: var(--bone); background: var(--ink-750); border: 1px solid var(--ink-600); border-radius: 6px; touch-action: manipulation; display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 600; cursor: pointer; transition: background .08s, transform .08s; min-width: 0; }
  button:active, button.hit { background: var(--ink-700); transform: scale(.985); }
  button:focus-visible { outline: 2px solid var(--signal); outline-offset: 2px; }
  button:disabled { opacity: .4; cursor: default; }
  button svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; flex: none; }
  #next { grid-column: 1 / -1; font-size: 26px; background: var(--signal-soft); border-color: var(--signal-edge); }
  #next svg { width: 30px; height: 30px; color: var(--signal); }
  #next:active, #next.hit { background: rgba(56,199,192,.24); }
  #next.take { background: var(--stage-soft); border-color: var(--stage); color: var(--stage); }
  #next.take svg { color: var(--stage); }
  #previous { grid-column: 1 / -1; font-size: 19px; }
  .item { font-size: 14px; font-weight: 500; color: var(--bone-soft); white-space: nowrap; gap: 5px; }
  .item svg { width: 18px; height: 18px; }
  #black { grid-column: 1 / -1; font-size: 15px; background: var(--ink-850); color: var(--bone-soft); }
  #black.on { background: #000; border-color: var(--onair); color: var(--onair); }
  /* Buttons that change more than one slide must be held, so a stray thumb cannot fire them. */
  button.hold { position: relative; overflow: hidden; }
  button.hold::after { content: ''; position: absolute; left: 0; bottom: 0; height: 3px; width: 0; background: var(--bone-soft); }
  button.hold.holding::after { width: 100%; transition: width .6s linear; }
  #black.hold.holding::after { background: var(--onair); }
  .item { margin-top: 10px; }
  .toast { position: fixed; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom)); transform: translateX(-50%); max-width: calc(100% - 32px); padding: 10px 14px; border-radius: 6px; background: var(--ink-700); border: 1px solid var(--ink-500); color: var(--bone); font-size: 14px; text-align: center; box-shadow: 0 6px 24px rgba(0,0,0,.4); z-index: 5; }
  .list li .go { display: none; flex: none; height: 26px; padding: 0 10px; border-radius: 4px; background: var(--signal); color: #0b1f1e; font-size: 13px; font-weight: 600; align-items: center; }
  .list li.pick { background: var(--signal-soft); border-left-color: var(--signal); }
  .list li.pick .go { display: flex; }
  .list li.pick .kd { display: none; }
  kbd { display: none; font: 500 11px var(--mono); color: var(--bone-faint); border: 1px solid var(--ink-600); border-radius: 3px; padding: 1px 5px; }

  .side { display: contents; }
  .panel { display: none; }
  .tabs { display: flex; align-items: center; gap: 2px; padding: 3px; border-bottom: 1px solid var(--ink-600); }
  .tabs button { height: 30px; padding: 0 12px; border: 0; border-radius: 4px; background: none; color: var(--bone-dim); font-size: 13.5px; font-weight: 500; }
  .tabs button[aria-selected="true"] { background: var(--signal-soft); color: var(--signal); }
  .ptitle { margin-left: auto; padding-right: 8px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; color: var(--bone-faint); }
  .list { list-style: none; margin: 0; padding: 4px; overflow-y: auto; flex: 1 1 auto; min-height: 0; overscroll-behavior: contain; }
  .list li { display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 6px 10px; border-radius: 4px; border-left: 3px solid transparent; cursor: pointer; }
  .list li:active { background: var(--ink-700); }
  .list .n { flex: none; width: 22px; text-align: right; font: 500 12px var(--mono); color: var(--bone-faint); font-variant-numeric: tabular-nums; }
  .list .t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--bone-soft); font-size: 14.5px; }
  .list .kd { flex: none; font-size: 11px; letter-spacing: .05em; text-transform: uppercase; color: var(--bone-faint); }
  .list li.now { background: rgba(255,74,53,.10); border-left-color: var(--onair); }
  .list li.now .t { color: var(--bone); font-weight: 600; }
  .list li.now .n { color: var(--onair); }
  .list li.done .t { color: var(--bone-dim); }
  .list li.skip { cursor: default; }
  .list li.skip .t { text-decoration: line-through; color: var(--bone-faint); }
  .pempty { margin: 0; padding: 18px 16px; color: var(--bone-faint); font-size: 14px; line-height: 1.5; }

  footer { flex: none; display: flex; justify-content: space-between; gap: 12px; font-size: 12.5px; color: var(--bone-faint); }
  footer span:last-child { text-align: right; }

  /* Search: a bar on the phone that opens a sheet; a tab beside the order where there is room. */
  .find { flex: none; height: 44px; justify-content: flex-start; gap: 9px; padding: 0 13px; background: var(--ink-850); border-color: var(--signal-edge); color: var(--bone-dim); font-size: 15px; font-weight: 400; }
  .find svg { color: var(--signal); width: 19px; height: 19px; }
  .sheet { position: fixed; inset: 0; z-index: 4; display: flex; flex-direction: column; background: var(--ink-900); padding: max(10px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
  .search { display: flex; flex-direction: column; gap: 10px; flex: 1 1 auto; min-height: 0; min-width: 0; }
  .sbar { display: flex; align-items: center; gap: 6px; flex: none; }
  .input { flex: 1; min-width: 0; display: flex; align-items: center; gap: 9px; height: 46px; padding: 0 12px; border-radius: 6px; border: 1px solid var(--signal-edge); background: var(--ink-850); }
  .input:focus-within { border-color: var(--signal); }
  .input svg { width: 19px; height: 19px; flex: none; fill: none; stroke: var(--signal); stroke-width: 2.2; stroke-linecap: round; }
  .input input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: none; color: var(--bone); font: 400 16px var(--font); -webkit-appearance: none; appearance: none; }
  .input input::placeholder { color: var(--bone-faint); }
  .input input::-webkit-search-cancel-button { display: none; }
  #closeSearch { flex: none; height: 46px; padding: 0 12px; background: none; border: 0; color: var(--bone-soft); font-weight: 500; }
  .results { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 6px; padding-bottom: 60px; }
  .results .group { margin: 6px 2px 0; font-size: 11px; font-weight: 600; letter-spacing: .07em; text-transform: uppercase; color: var(--bone-faint); }
  .results .pempty { padding: 6px 2px; }
  .hits { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
  .hits li { display: flex; flex-direction: column; gap: 2px; padding: 9px 10px; border-radius: 4px; border-left: 3px solid transparent; cursor: pointer; min-width: 0; }
  .hits li:active { background: var(--ink-750); }
  .hits .top { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
  .hits .n { flex: none; min-width: 30px; text-align: right; font: 500 13px var(--mono); color: var(--bone-dim); font-variant-numeric: tabular-nums; }
  .hits .t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; color: var(--bone); }
  .hits mark { background: none; color: var(--signal); font-weight: 600; }
  .hits .s { padding-left: 40px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; color: var(--bone-dim); }
  .hits .vh .s { padding-left: 0; white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .hits li.pick { background: var(--signal-soft); border-left-color: var(--signal); }
  .hits li.pick .s { white-space: normal; }
  .hits .send { display: none; flex-wrap: wrap; gap: 8px; padding: 10px 0 2px 40px; }
  .hits .vh .send { padding-left: 0; }
  .hits li.pick .send { display: flex; }
  .seg { display: flex; flex: 1 1 100%; min-width: 0; padding: 0; border: 1px solid var(--ink-600); border-radius: 4px; overflow: hidden; background: var(--ink-850); }
  .seg button { flex: 1; min-width: 0; height: 36px; border: 0; border-radius: 0; background: none; color: var(--bone-dim); font-size: 12.5px; font-weight: 500; }
  .seg button + button { border-left: 1px solid var(--ink-600); }
  .seg button[aria-pressed="true"] { background: var(--ink-700); color: var(--bone); font-weight: 600; }
  .go2 { flex: none; height: 38px; padding: 0 14px; border-radius: 4px; border: 0; background: var(--signal); color: #0b1f1e; font-size: 14.5px; }
  .go2 svg { width: 16px; height: 16px; }
  .go2:active { background: #2fb0aa; }
  .hits .go2 { flex: 1; height: 42px; justify-content: center; }
  .passage { display: flex; flex-direction: column; gap: 9px; padding: 12px; border-radius: 6px; border: 1px solid var(--signal-edge); background: var(--signal-soft); }
  .passage .ref { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  .passage .ref b { font-size: 16px; font-weight: 600; }
  .chip { font-size: 10.5px; font-weight: 600; letter-spacing: .05em; padding: 2px 6px; border-radius: 3px; border: 1px solid var(--ink-500); color: var(--bone-soft); }
  .passage p { margin: 0; font-size: 14.5px; line-height: 1.5; color: var(--bone); display: -webkit-box; -webkit-line-clamp: 7; -webkit-box-orient: vertical; overflow: hidden; }
  .passage .go2 { height: 42px; }
  .slot { flex: 1 1 auto; min-height: 0; display: flex; padding: 8px; }
  .slot #closeSearch { display: none; }

  .clock, .elapsed { white-space: nowrap; }
  @media (max-width: 420px) { .sub, .brand { display: none; } header { gap: 8px; } .stagelink { padding: 0 9px; } }

  /* Tablets, laptops, and phones turned sideways. */
  @media (min-width: 720px), (orientation: landscape) and (min-width: 560px) {
    .app { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(280px, 1fr); gap: 18px; align-items: stretch; width: 100%; max-width: 1360px; margin: 0 auto; }
    header, footer { width: 100%; max-width: 1360px; margin: 0 auto; }
    .view { justify-content: flex-start; }
    /* Beside the screens: the service order above, the buttons below. */
    .side { display: flex; flex-direction: column; gap: 12px; min-height: 0; min-width: 0; }
    .panel { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 140px; border: 1px solid var(--ink-600); border-radius: 6px; background: var(--ink-850); overflow: hidden; }
    .item { margin-top: 0; }
    .controls { flex: none; row-gap: 18px; grid-template-columns: 1fr 1fr 1fr; grid-template-rows: 104px 52px; grid-template-areas: "prev next next" "pcue ncue black"; }
    #next { grid-area: next; font-size: 24px; }
    #previous { grid-area: prev; font-size: 17px; }
    .item.pc { grid-area: pcue; }
    .item.nc { grid-area: ncue; }
    #black { grid-area: black; font-size: 14px; }
    .item { font-size: 13px; white-space: normal; text-align: center; line-height: 1.2; }
    .line .v { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    /* Room for the slide itself, beside its name: the presenter view's "next". */
    .view { gap: 12px; }
    .upnext { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 14px; align-items: start; padding: 0; border: 0; background: none; margin-top: auto; }
    .upnext.staged { background: none; }
    .upnext .mini { display: flex; }
    .upnext .words { display: none; }
    .upnext .label { display: -webkit-box; white-space: normal; -webkit-line-clamp: 3; -webkit-box-orient: vertical; line-height: 1.4; }
    .upnext { align-items: stretch; }
    .upinfo { flex-direction: column; gap: 6px; padding: 10px 0 2px; border-top: 1px solid var(--ink-600); }
    /* The small screen already says "Sigue" and its number; the name only matters when it is another item. */
    .upnext:not(.staged) .upinfo > .k, .upnext:not(.staged) .label { display: none; }
    .later { display: flex; flex-direction: column; gap: 6px; width: 100%; min-width: 0; min-height: 0; overflow: hidden; }
    .upnext.staged .later { margin-top: auto; padding-top: 10px; }
    .later ol { min-width: 0; list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
    .later li { color: var(--bone-faint); font-size: 15px; line-height: 1.5; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .later li.cue { color: var(--bone-soft); }
    .later li.cue::before { content: '↳ '; color: var(--bone-faint); }
  }
  @media (min-width: 1000px) {
    body { gap: 18px; padding-top: max(18px, env(safe-area-inset-top)); }
    #next { font-size: 28px; }
    .controls { grid-template-rows: 120px 56px; }
    .line.live .v { font-size: 16px; }
  }
  /* A phone on its side: little height, so everything tightens. */
  @media (orientation: landscape) and (max-height: 520px) {
    body { gap: 8px; padding-top: max(8px, env(safe-area-inset-top)); padding-bottom: max(8px, env(safe-area-inset-bottom)); }
    header { height: 28px; }
    footer { display: none; }
    .panel { display: none; }
    .side { gap: 0; }
    .controls { flex: 1 1 auto; grid-template-columns: 1fr 1fr; grid-template-rows: minmax(0, 1fr) 52px 42px 42px; grid-template-areas: "next next" "prev prev" "pcue ncue" "black black"; gap: 6px; }
    #next { font-size: 22px; }
    .item { white-space: nowrap; margin-top: 4px; }
    .view { gap: 8px; }
    .upnext { display: flex; margin-top: 0; padding: 6px 10px; border: 1px solid var(--ink-600); border-radius: 4px; background: var(--ink-850); }
    .upnext.staged { background: var(--stage-soft); border-color: var(--stage-edge); }
    .upnext .mini, .upnext .label { display: none; }
    .upnext .words { display: block; }
    .upinfo { flex-direction: row; padding: 0; border-top: 0; }
    .later { display: none; }
    .line.live { display: none !important; }
  }
  /* Where the side panel shows, search is its tab; on a phone on its side, the bar again. */
  @media (min-width: 720px), (orientation: landscape) and (min-width: 560px) {
    .find { display: none; }
  }
  @media (orientation: landscape) and (max-height: 520px) {
    .find { display: flex; height: 38px; margin-bottom: 6px; }
  }
  /* A mouse and keyboard: show the keys that do the same thing. */
  @media (hover: hover) and (pointer: fine) {
    kbd { display: inline-block; }
    button:hover:not(:disabled) { border-color: var(--ink-500); }
    #next:hover:not(:disabled) { border-color: var(--signal); }
  }
</style>
</head>
<body>
  <header>
    ${MARK}
    <span class="brand">Vea</span><span class="sub">Control remoto</span>
    <a class="stagelink" href="/escenario" title="Letra grande, sin botones, para una tableta en el púlpito">Escenario</a>
    <span class="clock"><span class="elapsed" id="elapsed" hidden></span><span class="time" id="time"></span></span>
    <span class="conn" id="conn" role="status"><i></i><span id="connText">Conectando…</span></span>
  </header>

  <div class="app">
    <div class="view">
      <div class="monitor" id="monitor">
        <span class="badge"><i></i><span id="badgeText">Vacía</span></span>
        <span class="count" id="count"></span>
        <div class="screen empty" id="screen">Nada en pantalla</div>
        <div class="bar"><b id="bar"></b></div>
      </div>
      <div class="line live" id="liveRow" hidden><span class="v" id="live"></span></div>
      <!-- What Next will show, as the presenter view shows it: the slide itself where there is room, one line on a phone. -->
      <div class="upnext" id="upnext" hidden>
        <div class="mini" id="mini">
          <span class="badge"><span id="upBadge">Sigue</span></span>
          <span class="count" id="nextCount"></span>
          <div class="screen" id="nextScreen"></div>
        </div>
        <div class="upinfo">
          <span class="k" id="upKey">Sigue</span>
          <span class="v words" id="upWords"></span>
          <span class="v label" id="upLabel"></span>
          <div class="later" id="upLater" hidden><span class="k">Después</span><ol id="laterList"></ol></div>
        </div>
      </div>
    </div>

    <div class="side">
    <button class="find" id="find" type="button"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg><span>Buscar himno o versículo</span></button>
    <!-- The service order, or the slides of what is on screen: where the person holding this is in the whole service. -->
    <section class="panel" id="panel">
      <div class="tabs" role="tablist">
        <button role="tab" id="tabOrder" data-tab="order">Programa</button>
        <button role="tab" id="tabSlides" data-tab="slides">Diapositivas</button>
        <button role="tab" id="tabSearch" data-tab="search">Buscar<kbd>/</kbd></button>
        <span class="ptitle" id="ptitle"></span>
      </div>
      <ol class="list" id="list"></ol>
      <p class="pempty" id="pempty" hidden></p>
      <div class="slot" id="slot" hidden></div>
    </section>
    <div class="controls">
      <button id="next" data-cmd="next"><span id="nextText">Siguiente</span><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg><kbd>→</kbd></button>
      <button id="previous" data-cmd="previous"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>Anterior<kbd>←</kbd></button>
      <button class="item pc hold" data-cmd="previousCue" data-hint="Mantén presionado para volver a la parte anterior del programa"><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>Parte anterior</button>
      <button class="item nc hold" data-cmd="nextCue" data-hint="Mantén presionado para pasar a la siguiente parte del programa">Parte siguiente<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>
      <button id="black" class="hold" data-cmd="black" data-hint="Mantén presionado para poner la pantalla en negro"><span id="blackText">Pantalla en negro</span><kbd>B</kbd></button>
    </div>
    </div>
  </div>

  <div class="sheet" id="sheet" hidden>
    <div class="search" id="searchBox">
      <div class="sbar">
        <label class="input"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg><input id="q" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Número, título o cita" aria-label="Buscar himno o versículo"></label>
        <button id="closeSearch" type="button">Cerrar</button>
      </div>
      <div class="results" id="results"></div>
    </div>
  </div>

  <div class="toast" id="toast" role="status" hidden></div>
  <footer><span id="who"></span><span id="until"></span></footer>

<script>
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var connected = false;
  var source = null;
  var retry = null;

  function setConn(ok, label) {
    connected = ok;
    $('conn').className = 'conn' + (ok ? ' ok' : '');
    $('connText').textContent = label;
    var buttons = document.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) buttons[i].disabled = !ok;
  }

  function show(s) {
    last = s;
    if (s.now) offset = s.now - Date.now();
    startedAt = s.startedAt;
    tick();
    renderPanel(s);
    var on = !!s.live && !s.black;
    $('monitor').className = 'monitor' + (on ? ' on' : '');
    $('badgeText').textContent = s.black ? 'Negro' : on ? 'En pantalla' : 'Vacía';
    $('screen').textContent = s.black ? 'Pantalla en negro' : (s.live ? (s.text || s.live) : 'Nada en pantalla');
    $('screen').className = 'screen' + (on && s.text ? '' : ' empty');
    var p = s.position;
    $('count').textContent = p ? (p.index + 1) + ' / ' + p.total : '';
    $('bar').style.width = p && on ? ((p.index + 1) / p.total * 100) + '%' : '0';

    $('liveRow').hidden = !s.live;
    $('live').textContent = s.live || '';
    var staged = !!s.staged;
    var words = s.nextText && s.nextText.trim();
    var end = !staged && s.nextText === null;
    $('upnext').hidden = !s.live && !staged;
    $('upnext').className = 'upnext' + (staged ? ' staged' : end ? ' end' : '');
    $('upBadge').textContent = staged ? 'Preparado' : 'Sigue';
    $('upKey').textContent = staged ? 'Preparado' : 'Sigue';
    $('nextScreen').textContent = end ? 'No hay más diapositivas' : (words || s.next || '');
    $('nextScreen').className = 'screen' + (end || !words ? ' empty' : '');
    $('upWords').textContent = end ? 'No hay más diapositivas' : (words || s.staged || s.next || '');
    $('upLabel').textContent = staged ? s.staged : end ? 'Fin de esta parte del programa' : (s.next || s.live || '');
    // What comes after the next slide: the following lines, then the next item.
    var later = [];
    if (!staged && s.slides) {
      for (var li = s.slides.current + 2; li < s.slides.items.length && later.length < 6; li++) later.push({ text: s.slides.items[li] });
    }
    if (!staged && s.order && later.length < 6) {
      for (var oi = s.order.current + 1; oi < s.order.items.length; oi++) {
        if (!s.order.items[oi].skipped) { later.push({ text: s.order.items[oi].title, cue: true }); break; }
      }
    }
    var ll = $('laterList');
    ll.textContent = '';
    later.forEach(function (x) { var li = document.createElement('li'); li.textContent = x.text; if (x.cue) li.className = 'cue'; ll.appendChild(li); });
    $('upLater').hidden = !later.length;
    var q = s.nextPosition;
    $('nextCount').textContent = q && !end ? (q.index + 1) + ' / ' + q.total : '';

    $('next').className = s.staged ? 'take' : '';
    $('nextText').textContent = s.staged ? 'Enviar a pantalla' : 'Siguiente';
    $('black').classList.toggle('on', !!s.black);
    $('blackText').textContent = s.black ? 'Quitar el negro' : 'Pantalla en negro';
  }

  var KIND = { hymn: 'Himno', bible: 'Biblia', message: 'Mensaje', countdown: 'Reloj', media: 'Video', image: 'Imagen', slides: 'Presentación', service: 'Programa' };
  var chosenTab = null;
  var shownTab = null;
  var listKey = '';
  var last = null;

  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }

  function renderPanel(s) {
    var tab = chosenTab || (s.order ? 'order' : 'slides');
    if (tab === 'order' && !s.order && !chosenTab) tab = 'slides';
    $('tabOrder').setAttribute('aria-selected', tab === 'order');
    $('tabSlides').setAttribute('aria-selected', tab === 'slides');
    $('tabSearch').setAttribute('aria-selected', tab === 'search');
    $('slot').hidden = tab !== 'search';
    $('list').hidden = tab === 'search';
    if (tab === 'search') { $('pempty').hidden = true; $('ptitle').textContent = ''; shownTab = tab; return; }
    $('ptitle').textContent = tab === 'order' && s.order ? s.order.title : '';

    var data = tab === 'order' ? s.order : s.slides;
    $('pempty').hidden = !!(data && data.items.length);
    $('pempty').textContent = tab === 'order'
      ? 'No hay un programa en curso. Las diapositivas de lo que está en pantalla están en la otra pestaña.'
      : 'Nada en pantalla.';
    if (!data) { $('list').innerHTML = ''; listKey = ''; shownTab = tab; return; }

    var key = tab + JSON.stringify(data.items);
    if (key !== listKey) {
      listKey = key;
      $('list').innerHTML = data.items.map(function (item, i) {
        var title = tab === 'order' ? item.title : item;
        var kind = tab === 'order' ? (KIND[item.kind] || '') : '';
        var skip = tab === 'order' && item.skipped;
        return '<li data-i="' + i + '"' + (skip ? ' class="skip"' : '') + '><span class="n">' + (i + 1) + '</span><span class="t">' + esc(title) + '</span>' + (kind ? '<span class="kd">' + kind + '</span>' : '') + '<span class="go">Ir</span></li>';
      }).join('');
    }
    var rows = $('list').children;
    var moved = shownTab !== tab;
    for (var i = 0; i < rows.length; i++) {
      var was = rows[i].classList.contains('now');
      var now = i === data.current;
      rows[i].classList.toggle('now', now);
      rows[i].classList.toggle('done', i < data.current);
      if (now && (!was || moved)) rows[i].scrollIntoView({ block: 'nearest' });
    }
    shownTab = tab;
  }

  document.querySelector('.tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-tab]');
    if (!b) return;
    chosenTab = b.getAttribute('data-tab');
    if (last) renderPanel(last);
    if (chosenTab === 'search') { placeSearch(); $('q').focus(); }
  });

  // A list scrolls under the thumb, so a tap only picks a row; a second tap on it goes.
  var pickTimer = null;
  function clearPick() {
    var rows = $('list').querySelectorAll('li.pick');
    for (var i = 0; i < rows.length; i++) rows[i].classList.remove('pick');
  }
  $('list').addEventListener('click', function (e) {
    var li = e.target.closest('li[data-i]');
    if (!li || li.classList.contains('skip') || li.classList.contains('now') || !connected) return;
    if (li.classList.contains('pick')) {
      clearPick();
      var tab = $('tabOrder').getAttribute('aria-selected') === 'true' ? 'cue' : 'slide';
      send(tab + '/' + li.getAttribute('data-i'));
      return;
    }
    clearPick();
    li.classList.add('pick');
    clearTimeout(pickTimer);
    pickTimer = setTimeout(clearPick, 5000);
  });

  var offset = 0;
  var startedAt = null;
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function tick() {
    var now = new Date(Date.now() + offset);
    $('time').textContent = now.getHours() + ':' + two(now.getMinutes());
    if (startedAt) {
      var secs = Math.max(0, Math.floor((now.getTime() - startedAt) / 1000));
      var h = Math.floor(secs / 3600), m = Math.floor(secs / 60) % 60;
      $('elapsed').innerHTML = 'Culto <b>' + (h ? h + ':' + two(m) : m) + ':' + two(secs % 60) + '</b>';
    }
    $('elapsed').hidden = !startedAt;
  }
  setInterval(tick, 1000);
  tick();

  function describe(d) {
    $('who').textContent = d.name;
    if (d.scope === 'always') $('until').textContent = 'Conectado siempre';
    else if (d.scope === 'day') {
      $('until').textContent = 'Conectado hoy';
    } else $('until').textContent = 'Conectado hasta que se cierre Vea';
  }

  function unpaired(text) {
    if (source) source.close();
    clearTimeout(retry);
    setConn(false, 'Desconectado');
    $('screen').className = 'screen empty';
    $('screen').textContent = text;
    $('monitor').className = 'monitor';
    $('badgeText').textContent = 'Sin acceso';
    $('count').textContent = '';
    $('bar').style.width = '0';
    $('liveRow').hidden = true;
    $('upnext').hidden = true;
    $('who').textContent = '';
    $('until').textContent = '';
  }

  function listen() {
    clearTimeout(retry);
    source = new EventSource('/events');
    source.onopen = function () { setConn(true, 'Conectado'); };
    source.addEventListener('hello', function (e) { try { describe(JSON.parse(e.data)); } catch (err) {} });
    source.addEventListener('bye', function (e) {
      unpaired(e.data === 'expired'
        ? 'El acceso de este dispositivo terminó. Escanee el código nuevo en Vea.'
        : 'Este dispositivo fue quitado en Vea. Escanee el código para conectarlo de nuevo.');
    });
    source.onmessage = function (e) {
      if (!connected) setConn(true, 'Conectado');
      try { show(JSON.parse(e.data)); } catch (err) {}
    };
    source.onerror = function () {
      source.close();
      setConn(false, 'Sin conexión');
      // Vea closed, or the device lost its access? Ask before trying again.
      fetch('/', { method: 'GET', cache: 'no-store' })
        .then(function (r) {
          if (r.status === 401) unpaired('Este dispositivo ya no está conectado. Escanee el código en Vea.');
          else retry = setTimeout(listen, 2000);
        })
        .catch(function () { retry = setTimeout(listen, 3000); });
    };
  }

  function send(cmd) {
    if (!connected) return;
    if (navigator.vibrate) navigator.vibrate(12);
    fetch('/cmd/' + cmd, { method: 'POST' })
      .then(function (r) {
        if (r.status === 401) unpaired('Este dispositivo ya no está conectado. Escanee el código en Vea.');
        else if (!r.ok) setConn(false, 'Vea no respondió');
      })
      .catch(function () { setConn(false, 'Sin conexión'); });
  }

  var toastTimer = null;
  function toast(text) {
    $('toast').textContent = text;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $('toast').hidden = true; }, 2200);
  }

  document.addEventListener('click', function (e) {
    var button = e.target.closest && e.target.closest('button[data-cmd]');
    if (!button || button.disabled || button.classList.contains('hold')) return;
    send(button.getAttribute('data-cmd'));
  });

  // Held buttons: next or previous item, and black. Lifting the black is safe,
  // so that one tap still undoes it.
  var held = null;
  var holdTimer = null;
  function release(fired) {
    if (!held) return;
    held.classList.remove('holding');
    if (!fired) toast(held.getAttribute('data-hint'));
    held = null;
    clearTimeout(holdTimer);
  }
  document.addEventListener('pointerdown', function (e) {
    var button = e.target.closest && e.target.closest('button.hold');
    if (!button || button.disabled) return;
    if (button.id === 'black' && button.classList.contains('on')) { send('black'); return; }
    held = button;
    button.classList.add('holding');
    holdTimer = setTimeout(function () {
      var b = held;
      held = null;
      if (!b) return;
      b.classList.remove('holding');
      if (navigator.vibrate) navigator.vibrate([12, 40, 12]);
      send(b.getAttribute('data-cmd'));
    }, 600);
  });
  ['pointerup', 'pointercancel'].forEach(function (type) {
    document.addEventListener(type, function () { if (held) release(false); });
  });
  document.addEventListener('pointerout', function (e) { if (held && e.target === held && !held.contains(e.relatedTarget)) release(false); });
  document.addEventListener('contextmenu', function (e) { if (e.target.closest && e.target.closest('button.hold')) e.preventDefault(); });

  // The same keys as in Vea, for a laptop at the sound desk or a clicker.
  var KEYS = { ArrowRight: 'next', PageDown: 'next', ' ': 'next', Enter: 'next', ArrowLeft: 'previous', PageUp: 'previous', ArrowDown: 'nextCue', ArrowUp: 'previousCue', b: 'black', B: 'black', '.': 'black' };
  var BUTTONS = { next: 'next', previous: 'previous', black: 'black' };
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target && e.target.id === 'q') {
      if (e.key === 'Escape') { e.preventDefault(); if (!$('sheet').hidden) closeSheet(); else $('q').blur(); }
      if (e.key === 'Enter') { e.preventDefault(); $('q').blur(); }
      return;
    }
    if (e.key === '/') { e.preventDefault(); openSearch(); return; }
    var cmd = KEYS[e.key];
    if (!cmd) return;
    e.preventDefault();
    if (e.repeat) return;
    send(cmd);
    var b = BUTTONS[cmd] && $(BUTTONS[cmd]);
    if (b) { b.classList.add('hit'); setTimeout(function () { b.classList.remove('hit'); }, 120); }
  });


  // ── Search and send ───────────────────────────────────────────────────────
  // The control window answers, from the same hymnal and Bibles as Vea itself.
  var WIDE = window.matchMedia('(min-width: 720px), (orientation: landscape) and (min-width: 560px)');
  var SHORT = window.matchMedia('(orientation: landscape) and (max-height: 520px)');
  var TRACKS = [['none', 'Solo letra'], ['instrumental', 'Instrumental'], ['sung', 'Cantado']];
  var ARROW = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';
  var searchSeq = 0;
  var searchTimer = null;
  var found = null;
  var track = null;

  function wide() { return WIDE.matches && !SHORT.matches; }
  function placeSearch() {
    var home = wide() ? $('slot') : $('sheet');
    if ($('searchBox').parentNode !== home) home.appendChild($('searchBox'));
    if (wide()) $('sheet').hidden = true;
  }
  function openSearch() {
    if (wide()) {
      chosenTab = 'search';
      if (last) renderPanel(last);
    } else {
      $('sheet').hidden = false;
    }
    placeSearch();
    // Focus inside the tap itself, or a phone will not raise its keyboard.
    $('q').focus();
    $('q').select();
    if (!found) renderResults();
  }
  function closeSheet() {
    $('sheet').hidden = true;
    $('q').blur();
  }
  [WIDE, SHORT].forEach(function (m) {
    var on = function () { placeSearch(); if (!wide() && chosenTab === 'search') { chosenTab = null; if (last) renderPanel(last); } };
    if (m.addEventListener) m.addEventListener('change', on); else if (m.addListener) m.addListener(on);
  });
  $('find').addEventListener('click', openSearch);
  $('closeSearch').addEventListener('click', closeSheet);

  function post(path, body) {
    return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) {
      if (r.status === 401) { unpaired('Este dispositivo ya no está conectado. Escanee el código en Vea.'); throw new Error('401'); }
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
  }

  $('q').addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 180);
  });

  function runSearch() {
    var q = $('q').value.trim();
    var seq = ++searchSeq;
    if (!q) { found = null; renderResults(); return; }
    post('/search', { q: q }).then(function (res) {
      if (seq !== searchSeq) return;
      found = res; found.query = q;
      if (track === null) track = res.track;
      renderResults();
    }).catch(function (err) {
      if (seq !== searchSeq || String(err.message) === '401') return;
      found = { error: true };
      renderResults();
    });
  }

  function mark(text, q) {
    var i = q && !/^\\d+$/.test(q) ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
  }

  function segment() {
    return '<div class="seg" role="group" aria-label="Pista">' + TRACKS.map(function (t) {
      return '<button type="button" data-track="' + t[0] + '" aria-pressed="' + (t[0] === track) + '">' + t[1] + '</button>';
    }).join('') + '</div>';
  }

  function renderResults() {
    var box = $('results');
    if (!found) {
      box.innerHTML = '<p class="pempty">Escriba el número de un himno, unas palabras del título o una cita como Juan 3:16.</p>';
      return;
    }
    if (found.error) {
      box.innerHTML = '<p class="pempty">Vea no respondió. Revise que siga abierto e intente otra vez.</p>';
      return;
    }
    var q = found.query;
    var html = '';
    if (found.passage) {
      var p = found.passage;
      html += '<p class="group">Biblia</p><div class="passage" data-ref="' + esc(p.ref) + '"><div class="ref"><b>' + esc(p.label) + '</b>' +
        found.versions.map(function (v) { return '<span class="chip">' + esc(v) + '</span>'; }).join('') + '</div>' +
        '<p>' + esc(p.text) + '</p><button type="button" class="go2" data-send="bible">Enviar ' + esc(p.label) + ARROW + '</button></div>';
    }
    if (found.hymns.length) {
      html += '<p class="group">Himnos</p><ul class="hits">' + found.hymns.map(function (h) {
        return '<li data-number="' + h.number + '"><div class="top"><span class="n">' + h.number + '</span><span class="t">' + mark(h.title, q) + '</span></div>' +
          (h.line ? '<span class="s">' + mark(h.line, q) + '</span>' : '') +
          '<div class="send">' + segment() + '<button type="button" class="go2" data-send="hymn">Enviar' + ARROW + '</button></div></li>';
      }).join('') + '</ul>';
    }
    if (found.verses.length) {
      html += '<p class="group">Versículos</p><ul class="hits">' + found.verses.map(function (v) {
        return '<li class="vh" data-ref="' + esc(v.ref) + '"><div class="top"><span class="t">' + esc(v.label) + '</span></div><span class="s">' + mark(v.text, q) + '</span>' +
          '<div class="send"><button type="button" class="go2" data-send="bible">Enviar ' + esc(v.label) + ARROW + '</button></div></li>';
      }).join('') + '</ul>';
    }
    if (!html) html = '<p class="pempty">No se encontró «' + esc(q) + '». Pruebe con el número del himno o una cita como Sal 23.</p>';
    box.innerHTML = html;
    box.scrollTop = 0;
  }

  $('results').addEventListener('click', function (e) {
    var t = e.target.closest('[data-track]');
    if (t) {
      track = t.getAttribute('data-track');
      var all = $('results').querySelectorAll('[data-track]');
      for (var i = 0; i < all.length; i++) all[i].setAttribute('aria-pressed', all[i].getAttribute('data-track') === track);
      return;
    }
    var go = e.target.closest('[data-send]');
    if (go) {
      if (go.disabled) return;
      var holder = go.closest('[data-ref], [data-number]');
      var pick = go.getAttribute('data-send') === 'hymn'
        ? { kind: 'hymn', number: Number(holder.getAttribute('data-number')), track: track || 'none' }
        : { kind: 'bible', ref: holder.getAttribute('data-ref') };
      sendPick(pick, go);
      return;
    }
    // A list scrolls under the thumb, so a tap only picks a row; Enviar sends it.
    var li = e.target.closest('.hits li');
    if (!li) return;
    var was = li.classList.contains('pick');
    var picked = $('results').querySelectorAll('.hits li.pick');
    for (var j = 0; j < picked.length; j++) picked[j].classList.remove('pick');
    if (!was) li.classList.add('pick');
  });

  function sendPick(pick, button) {
    if (!connected) return;
    if (navigator.vibrate) navigator.vibrate(12);
    button.disabled = true;
    post('/send', pick).then(function (r) {
      button.disabled = false;
      if (r.result === 'failed') { toast('No se pudo enviar. Intente otra vez.'); return; }
      if (!wide()) closeSheet();
      toast(r.result === 'staged' ? 'Preparado: ' + r.label + '. Toque Enviar a pantalla.' : 'En pantalla: ' + r.label);
    }).catch(function (err) {
      button.disabled = false;
      if (String(err.message) !== '401') toast('Vea no respondió. Intente otra vez.');
    });
  }
  placeSearch();

  // An iPad asking for the desktop site says it is a Mac; touch gives it away.
  if (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) {
    fetch('/touch', { method: 'POST' }).catch(function () {});
  }

  setConn(false, 'Conectando…');
  listen();
})();
</script>
</body>
</html>
`;
