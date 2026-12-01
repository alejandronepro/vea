/**
 * The stage screen.
 *
 * A tablet on the pulpit, or a TV facing the platform, joined like any other
 * remote. It has no buttons: the preacher and the singers read what is on the
 * projector behind them, what comes next, the time, and how long this part
 * of the service has been going, in letters big enough to read from a step
 * back. Tapping it fills the screen.
 */

import { BASE_CSS, HEAD } from './remotePage';

export function stagePage(): string {
  return PAGE;
}

const PAGE = `<!doctype html>
<html lang="es">
<head>
${HEAD}
<title>Vea · Escenario</title>
<style>${BASE_CSS}
  html, body { background: #000; }
  body { display: flex; flex-direction: column; gap: 2.2vh; height: 100%; overflow: hidden; user-select: none; -webkit-user-select: none; cursor: default; }

  /* Three readouts on one grid: the label row and the number row line up across all of them. */
  header { flex: none; display: flex; align-items: flex-end; gap: clamp(18px, 4vw, 56px); font-variant-numeric: tabular-nums; min-width: 0; }
  .timer { display: flex; flex-direction: column; gap: .6vh; min-width: 0; }
  .timer .k { font-size: clamp(12px, 1.9vh, 22px); line-height: 1; color: var(--bone-dim); text-transform: uppercase; letter-spacing: .08em; white-space: nowrap; }
  .timer .v { font: 600 clamp(26px, 5.4vh, 72px)/1 var(--font); letter-spacing: -.02em; color: var(--bone-soft); white-space: nowrap; }
  .timer.clock .v { color: var(--bone); }
  .timer.since .v { color: var(--bone); }

  .part { flex: none; display: flex; align-items: baseline; gap: 12px; font-size: clamp(14px, 2.6vh, 30px); color: var(--bone-soft); min-width: 0; }
  .part .title { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .part b { color: var(--bone); font-weight: 600; }
  .part .pos { color: var(--bone-dim); margin-left: .6em; font-variant-numeric: tabular-nums; }
  .state { flex: none; display: flex; align-items: center; gap: .5em; color: var(--bone-dim); white-space: nowrap; }
  .state i { width: .7em; height: .7em; border-radius: 50%; background: var(--ink-600); }
  .state.on { color: var(--onair); }
  .state.on i { background: var(--onair); box-shadow: 0 0 .8em var(--onair-edge); }
  .state.off i { background: transparent; border: 2px solid var(--bone-faint); }

  main { flex: 1 1 0; min-height: 0; min-width: 0; display: flex; align-items: center; border-top: 2px solid var(--onair); border-bottom: 1px solid var(--ink-700); padding: 2vh 0; }
  main.idle { border-top-color: var(--ink-600); }
  #now { width: 100%; font-weight: 600; line-height: 1.18; white-space: pre-line; text-wrap: balance; overflow: hidden; }
  main.idle #now { color: var(--bone-faint); font-weight: 400; }

  .next { flex: none; display: flex; gap: 1.6vw; align-items: baseline; max-height: 24vh; overflow: hidden; min-width: 0; }
  .next .k { flex: none; font-size: clamp(13px, 2.2vh, 26px); line-height: 1; color: var(--stage); text-transform: uppercase; letter-spacing: .08em; font-weight: 600; }
  .next .v { min-width: 0; font-size: clamp(18px, 4.4vh, 56px); line-height: 1.2; color: var(--bone-soft); white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }

  /* A phone upright: the label sits over the words, so they start at the same edge as everything else. */
  @media (max-width: 600px) {
    body { gap: 14px; }
    header { justify-content: space-between; gap: 12px; }
    .next { flex-direction: column; gap: 6px; }
    .next .v { -webkit-line-clamp: 2; font-size: 20px; }
  }
  /* A phone on its side: one header row, one line of what comes next. */
  @media (orientation: landscape) and (max-height: 500px) {
    body { gap: 8px; }
    header { gap: 28px; }
    .timer .v { font-size: 26px; }
    .timer .k { font-size: 11px; }
    .part { font-size: 15px; }
    main { padding: 6px 0; }
    .next .k { font-size: 12px; }
    .next .v { font-size: 18px; -webkit-line-clamp: 1; white-space: normal; }
    .hint { display: none; }
  }

  .conn { position: fixed; left: 50%; bottom: 3vh; transform: translateX(-50%); padding: 8px 16px; border-radius: 999px; background: var(--ink-800); border: 1px solid var(--ink-600); color: var(--bone-soft); font-size: 15px; }
  /* In the flow, under Sigue, so it never covers words; it goes after a few seconds. */
  .hint { flex: none; align-self: flex-end; margin-top: -1vh; font-size: 12.5px; color: var(--bone-faint); }
  .hint a { color: var(--bone-dim); }
  .hint[hidden], .conn[hidden], .timer[hidden] { display: none; }
</style>
</head>
<body>
  <header>
    <div class="timer clock"><span class="k">Hora</span><span class="v" id="time">--:--</span></div>
    <div class="timer since" id="partBox" hidden><span class="k">Esta parte</span><span class="v" id="partTime"></span></div>
    <div class="timer" id="cultoBox" hidden><span class="k">Culto</span><span class="v" id="cultoTime"></span></div>
  </header>
  <div class="part"><span class="title" id="part"></span><span class="state" id="state"><i></i><span id="stateText">Conectando…</span></span></div>
  <main id="main" class="idle"><div id="now">Nada en pantalla</div></main>
  <div class="next" id="nextRow" hidden><span class="k">Sigue</span><span class="v" id="next"></span></div>
  <div class="conn" id="conn" hidden>Sin conexión con Vea. Reintentando…</div>
  <div class="hint" id="hint">Toque para pantalla completa · <a href="/">Volver al control</a></div>
<script>
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var offset = 0, startedAt = null, partAt = null;

  function two(n) { return (n < 10 ? '0' : '') + n; }
  function span(ms) {
    var secs = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(secs / 3600), m = Math.floor(secs / 60) % 60;
    return (h ? h + ':' + two(m) : m) + ':' + two(secs % 60);
  }
  function tick() {
    var now = Date.now() + offset;
    var d = new Date(now);
    $('time').textContent = d.getHours() + ':' + two(d.getMinutes());
    $('partBox').hidden = !partAt;
    if (partAt) $('partTime').textContent = span(now - partAt);
    $('cultoBox').hidden = !startedAt;
    if (startedAt) $('cultoTime').textContent = span(now - startedAt);
  }
  setInterval(tick, 1000);
  tick();

  /* The words fill the space between the header and Sigue: as big as they fit. */
  function fit() {
    var box = $('main'), el = $('now');
    // Bounded by width too, so a narrow phone breaks lines, not words.
    var max = Math.min(box.clientHeight * 0.42, box.clientWidth * 0.16, 150), min = 18;
    var lo = min, hi = max;
    el.style.fontSize = hi + 'px';
    if (el.scrollHeight <= box.clientHeight - 8 && el.scrollWidth <= el.clientWidth) return;
    for (var i = 0; i < 12; i++) {
      var mid = (lo + hi) / 2;
      el.style.fontSize = mid + 'px';
      if (el.scrollHeight <= box.clientHeight - 8 && el.scrollWidth <= el.clientWidth) lo = mid; else hi = mid;
    }
    el.style.fontSize = lo + 'px';
  }
  window.addEventListener('resize', fit);

  function show(s) {
    if (s.now) offset = s.now - Date.now();
    startedAt = s.startedAt;
    partAt = s.partStartedAt || null;
    var on = !!s.live && !s.black;
    $('state').className = 'state' + (s.black ? ' off' : on ? ' on' : '');
    $('stateText').textContent = s.black ? 'Pantalla en negro' : on ? 'En pantalla' : 'Pantalla vacía';
    $('main').className = on && s.text ? '' : 'idle';
    $('now').textContent = s.black ? 'Pantalla en negro' : s.live ? (s.text || s.live) : 'Nada en pantalla';

    var order = s.order;
    var item = order && order.items[order.current];
    var title = item ? item.title : (s.live || '').replace(/\\s*\\(\\d+\\/\\d+\\)$/, '');
    var p = s.position;
    $('part').innerHTML = '';
    if (title) {
      var b = document.createElement('b');
      b.textContent = title;
      $('part').appendChild(b);
      if (p && p.total > 1) {
        var pos = document.createElement('span');
        pos.className = 'pos';
        pos.textContent = (p.index + 1) + ' de ' + p.total;
        $('part').appendChild(pos);
      }
    }

    var words = s.nextText && s.nextText.trim();
    var label = s.staged || s.next;
    $('nextRow').hidden = !(words || label);
    $('next').textContent = words || label || '';
    fit();
    tick();
  }

  var source = null;
  function connect() {
    if (source) source.close();
    source = new EventSource('/events');
    source.onopen = function () { $('conn').hidden = true; };
    source.onmessage = function (e) {
      try { show(JSON.parse(e.data)); } catch (err) { /* a frame that is not ours */ }
    };
    source.onerror = function () { $('conn').hidden = false; };
  }
  connect();

  /* A tablet left on the pulpit should not go to sleep mid-sermon. */
  var lock = null;
  function wake() {
    if (!('wakeLock' in navigator) || lock) return;
    navigator.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener('release', function () { lock = null; }); }).catch(function () {});
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(); });
  wake();

  var hintTimer = setTimeout(function () { $('hint').hidden = true; }, 8000);
  document.body.addEventListener('click', function (e) {
    if (e.target && e.target.tagName === 'A') return;
    wake();
    var el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(function () {});
    else if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen();
    $('hint').hidden = false;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { $('hint').hidden = true; }, 4000);
  });
})();
</script>
</body>
</html>`;
