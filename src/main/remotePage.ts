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

const HEAD = `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#14110f">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Vea">`;

const BASE_CSS = `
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

const MARK = `<svg class="mark" viewBox="0 0 1024 1024" aria-hidden="true">
  <rect x="16" y="16" width="992" height="992" rx="200" fill="#272220"/>
  <rect x="150" y="170" width="724" height="70" rx="16" fill="#f6f3ee"/>
  <path d="M170 300 L360 300 L512 650 L664 300 L854 300 L590 840 L434 840 Z" fill="#e6ded5"/>
  <circle cx="512" cy="852" r="66" fill="#ff4a35"/>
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
  .conn { margin-left: auto; display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--ink-600); color: var(--bone-dim); font-size: 12.5px; white-space: nowrap; }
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
  kbd { display: none; font: 500 11px var(--mono); color: var(--bone-faint); border: 1px solid var(--ink-600); border-radius: 3px; padding: 1px 5px; }

  footer { flex: none; display: flex; justify-content: space-between; gap: 12px; font-size: 12.5px; color: var(--bone-faint); }
  footer span:last-child { text-align: right; }

  /* Tablets, laptops, and phones turned sideways. */
  @media (min-width: 720px), (orientation: landscape) and (min-width: 560px) {
    .app { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(280px, 1fr); gap: 18px; align-items: stretch; width: 100%; max-width: 1360px; margin: 0 auto; }
    header, footer { width: 100%; max-width: 1360px; margin: 0 auto; }
    .view { justify-content: flex-start; }
    .controls { grid-template-rows: minmax(140px, 1fr) 84px 60px 60px; }
    .line .v { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    /* Room for the slide itself, beside its name: the presenter view's "next". */
    .view { gap: 12px; }
    .upnext { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 14px; align-items: start; padding: 0; border: 0; background: none; margin-top: auto; }
    .upnext.staged { background: none; }
    .upnext .mini { display: flex; }
    .upnext .words { display: none; }
    .upnext .label { display: -webkit-box; white-space: normal; -webkit-line-clamp: 3; -webkit-box-orient: vertical; line-height: 1.4; }
    .upinfo { flex-direction: column; gap: 6px; padding-top: 4px; }
  }
  @media (min-width: 1000px) {
    body { gap: 18px; padding-top: max(18px, env(safe-area-inset-top)); }
    #next { font-size: 30px; }
    .line.live .v { font-size: 16px; }
  }
  /* A phone on its side: little height, so everything tightens. */
  @media (orientation: landscape) and (max-height: 520px) {
    body { gap: 8px; padding-top: max(8px, env(safe-area-inset-top)); padding-bottom: max(8px, env(safe-area-inset-bottom)); }
    header { height: 28px; }
    footer { display: none; }
    .controls { grid-template-rows: minmax(0, 1fr) 52px 42px 42px; gap: 6px; }
    #next { font-size: 22px; }
    .view { gap: 8px; }
    .upnext { display: flex; margin-top: 0; padding: 6px 10px; border: 1px solid var(--ink-600); border-radius: 4px; background: var(--ink-850); }
    .upnext.staged { background: var(--stage-soft); border-color: var(--stage-edge); }
    .upnext .mini, .upnext .label { display: none; }
    .upnext .words { display: block; }
    .upinfo { flex-direction: row; padding-top: 0; }
    .line.live { display: none !important; }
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
        </div>
      </div>
    </div>

    <div class="controls">
      <button id="next" data-cmd="next"><span id="nextText">Siguiente</span><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg><kbd>→</kbd></button>
      <button id="previous" data-cmd="previous"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>Anterior<kbd>←</kbd></button>
      <button class="item" data-cmd="previousCue"><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>Elemento anterior</button>
      <button class="item" data-cmd="nextCue">Elemento siguiente<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>
      <button id="black" data-cmd="black"><span id="blackText">Pantalla en negro</span><kbd>B</kbd></button>
    </div>
  </div>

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
    $('upLabel').textContent = staged ? s.staged : end ? 'Fin de este elemento' : (s.next || s.live || '');
    var q = s.nextPosition;
    $('nextCount').textContent = q && !end ? (q.index + 1) + ' / ' + q.total : '';

    $('next').className = s.staged ? 'take' : '';
    $('nextText').textContent = s.staged ? 'Enviar a pantalla' : 'Siguiente';
    $('black').className = s.black ? 'on' : '';
    $('blackText').textContent = s.black ? 'Quitar el negro' : 'Pantalla en negro';
  }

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

  document.addEventListener('click', function (e) {
    var button = e.target.closest && e.target.closest('button[data-cmd]');
    if (button && !button.disabled) send(button.getAttribute('data-cmd'));
  });

  // The same keys as in Vea, for a laptop at the sound desk or a clicker.
  var KEYS = { ArrowRight: 'next', PageDown: 'next', ' ': 'next', Enter: 'next', ArrowLeft: 'previous', PageUp: 'previous', ArrowDown: 'nextCue', ArrowUp: 'previousCue', b: 'black', B: 'black', '.': 'black' };
  var BUTTONS = { next: 'next', previous: 'previous', black: 'black' };
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var cmd = KEYS[e.key];
    if (!cmd) return;
    e.preventDefault();
    if (e.repeat) return;
    send(cmd);
    var b = BUTTONS[cmd] && $(BUTTONS[cmd]);
    if (b) { b.classList.add('hit'); setTimeout(function () { b.classList.remove('hit'); }, 120); }
  });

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
