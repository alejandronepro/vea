/**
 * The page a presenter gets after scanning the operator's "Desde un teléfono"
 * code: send a PDF, a PowerPoint or pictures to Vea, and, when one of their
 * files is on screen and the operator allowed it, page through it.
 *
 * It sends files and nothing else. What goes on the projector, and when, stays
 * with the operator; the page says so, so the presenter is not left wondering
 * why their slides did not appear the moment the upload finished.
 */

import { BASE_CSS, HEAD, MARK } from './remotePage';

/** `screen`: the device is a computer, which can also share its screen. */
export function sharePage(screen = false): string {
  return PAGE.replace('<!--SCREEN-->', screen ? SCREEN : '');
}

/**
 * The way to the screen-sharing page. It lives on the secure port, so the
 * browser warns about the certificate on the way there; the card says so
 * first, in the browser's own words, so the warning reads as a step rather
 * than as a problem.
 */
const SCREEN = `<section class="screen">
  <div class="srow">
    <svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4" width="19" height="13" rx="1.5"/><path d="M8.5 21h7M12 17v4"/></svg>
    <span class="smeta"><b>¿Prefiere mostrar su pantalla?</b><span>Para una presentación que no se puede enviar, un sitio web o un video.</span></span>
  </div>
  <button type="button" class="sgo" id="screenGo">Compartir mi pantalla</button>
  <p class="snote">El navegador dirá que <b>la conexión no es privada</b>. Es normal: es la conexión directa con Vea en esta red. Pulse <b>Configuración avanzada</b> y luego <b>Acceder</b> (en otros navegadores, <b>Continuar</b>).</p>
  <p class="snote err" id="screenErr" hidden></p>
</section>`;

/**
 * For a laptop, which cannot scan: type the four numbers on the operator's
 * screen. Shown before the device has joined, so it carries nothing of Vea.
 */
export function pinPage(error = ''): string {
  const esc = (v: string) => v.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<!doctype html>
<html lang="es"><head>${HEAD}<title>Vea · Enviar archivos</title>
<style>${BASE_CSS}
  body { display: flex; align-items: center; justify-content: center; }
  form { width: 100%; max-width: 380px; display: flex; flex-direction: column; gap: 16px; }
  h1 { margin: 0; font-size: 22px; font-weight: 600; text-wrap: balance; }
  p { margin: 0; color: var(--bone-soft); line-height: 1.5; }
  .err { color: var(--onair); }
  input { height: 64px; border: 1px solid var(--ink-500); border-radius: 6px; background: var(--ink-750); color: var(--bone); text-align: center; font: 600 34px var(--mono); letter-spacing: .4em; padding-left: .4em; }
  input:focus { outline: 2px solid var(--signal-edge); outline-offset: 1px; }
  button { height: 48px; border: 0; border-radius: 6px; background: var(--signal); color: #14110f; font: 600 16px var(--font); cursor: pointer; }
</style></head>
<body><form method="post" action="/subir">${MARK}
  <h1>Enviar archivos a Vea</h1>
  <p>Escriba los cuatro números que aparecen en la pantalla del operador.</p>
  ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
  <input name="pin" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{4}" maxlength="4" required autofocus aria-label="Código de cuatro números">
  <button type="submit">Continuar</button>
</form></body></html>`;
}

const PAGE = `<!doctype html>
<html lang="es">
<head>
${HEAD}
<title>Vea · Enviar archivos</title>
<style>${BASE_CSS}
  body { display: flex; flex-direction: column; gap: 18px; max-width: 560px; margin: 0 auto; min-height: 100%; }
  header { display: flex; align-items: center; gap: 9px; height: 36px; flex: none; }
  .brand { font-weight: 600; font-size: 16px; letter-spacing: -.01em; }
  .conn { margin-left: auto; display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--ink-600); color: var(--bone-dim); font-size: 12.5px; white-space: nowrap; }
  .conn i { width: 7px; height: 7px; border-radius: 50%; background: var(--bone-faint); }
  .conn.ok { border-color: var(--signal-edge); color: var(--signal); }
  .conn.ok i { background: var(--signal); }
  h1 { margin: 0; font-size: 22px; font-weight: 600; text-wrap: balance; }
  .lead { margin: 6px 0 0; color: var(--bone-soft); line-height: 1.5; font-size: 14px; }
  label.name { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--bone-soft); }
  input[type=text] { height: 46px; border: 1px solid var(--ink-600); border-radius: 4px; background: var(--ink-750); color: var(--bone); padding: 0 12px; font: 400 16px var(--font); }
  input[type=text]:focus { outline: 2px solid var(--signal-edge); outline-offset: 1px; }
  button { font: inherit; color: var(--bone); background: var(--ink-750); border: 1px solid var(--ink-600); border-radius: 6px; touch-action: manipulation; display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 600; cursor: pointer; min-width: 0; }
  button:active { background: var(--ink-700); transform: scale(.985); }
  button:disabled { opacity: .45; cursor: default; transform: none; }
  .pick { flex-direction: column; gap: 6px; min-height: 124px; border: 1.5px dashed var(--ink-500); background: var(--ink-800); padding: 16px; }
  .pick b { font-size: 17px; font-weight: 600; }
  .pick span { font-size: 12.5px; font-weight: 400; color: var(--bone-dim); }
  .pick svg { width: 28px; height: 28px; stroke: var(--signal); }
  .k { font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--bone-faint); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  li { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid var(--ink-600); border-radius: 6px; background: var(--ink-800); }
  .row { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .ext { flex: none; width: 38px; height: 38px; border-radius: 4px; background: var(--ink-700); color: var(--bone-soft); font-size: 11px; font-weight: 600; display: flex; align-items: center; justify-content: center; text-transform: uppercase; }
  .meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .fname { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
  .state { font-size: 12.5px; color: var(--bone-dim); }
  .state.ok { color: #5fb97a; }
  .state.err { color: var(--onair); }
  .track { height: 4px; border-radius: 2px; background: var(--ink-700); overflow: hidden; }
  .track b { display: block; height: 100%; width: 0; background: var(--signal); transition: width .15s linear; }
  .x { flex: none; width: 44px; height: 44px; border: 0; background: transparent; color: var(--bone-dim); font-size: 20px; font-weight: 400; }
  body.drag .pick { border-color: var(--signal); background: var(--signal-soft); }
  .foot { margin: auto 0 0; font-size: 12.5px; line-height: 1.5; color: var(--bone-dim); text-align: center; }

  .present { display: flex; flex-direction: column; gap: 12px; padding: 14px; border: 1px solid var(--onair-edge); border-radius: 6px; background: var(--ink-850); }
  .onair { align-self: flex-start; display: flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px; border-radius: 4px; background: var(--onair); color: #fff; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; }
  .onair i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
  .ptitle { font-size: 18px; font-weight: 600; overflow-wrap: anywhere; }
  .pos { font-size: 14px; color: var(--bone-soft); }
  .pos b { font-family: var(--mono); font-weight: 500; color: var(--bone); }
  .steps { display: grid; grid-template-columns: 1fr 2fr; gap: 10px; }
  .steps button { height: 112px; font-size: 17px; }
  .steps #next { background: var(--signal); border-color: var(--signal); color: #14110f; font-size: 20px; }
  .steps #next:active { background: #57ded7; }
  .note { margin: 0; font-size: 12.5px; color: var(--bone-dim); line-height: 1.5; }
  .screen { display: flex; flex-direction: column; gap: 12px; padding: 14px; border: 1px solid var(--ink-600); border-radius: 6px; background: var(--ink-850); }
  .srow { display: flex; gap: 12px; align-items: flex-start; }
  .srow svg { width: 26px; height: 26px; stroke: var(--signal); flex: none; margin-top: 1px; }
  .smeta { display: flex; flex-direction: column; gap: 3px; }
  .smeta b { font-size: 15px; font-weight: 600; }
  .smeta span { font-size: 13px; color: var(--bone-dim); line-height: 1.45; }
  .sgo { height: 46px; border-color: var(--signal-edge); color: var(--signal); font-size: 15px; }
  .snote { margin: 0; font-size: 12.5px; line-height: 1.55; color: var(--bone-dim); }
  .snote b { color: var(--bone-soft); font-weight: 600; }
  .snote.err { color: var(--onair); }
  [hidden] { display: none !important; }
</style>
</head>
<body>
<header>${MARK}<span class="brand">Vea</span><span class="conn" id="conn"><i></i><span id="connText">Conectando…</span></span></header>

<section class="present" id="present" hidden aria-live="polite">
  <span class="onair"><i></i>En pantalla</span>
  <div class="ptitle" id="ptitle"></div>
  <div class="pos" id="pos" hidden>Diapositiva <b id="at">1</b> de <b id="of">1</b></div>
  <div class="steps" id="steps" hidden>
    <button type="button" id="prev">‹ Anterior</button>
    <button type="button" id="next">Siguiente ›</button>
  </div>
  <p class="note" id="pnote">Solo mueve su archivo. El operador puede retomar el control en cualquier momento.</p>
</section>

<section id="intro">
  <h1>Enviar archivos a la pantalla</h1>
  <p class="lead">El operador los recibe en Vea y decide cuándo mostrarlos.</p>
</section>

<label class="name">Su nombre
  <input type="text" id="sender" autocomplete="name" maxlength="60" placeholder="Para que el operador sepa de quién es">
</label>

<button type="button" class="pick" id="pick">
  <svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>
  <b id="pickText">Elegir archivos</b>
  <span>PDF, PowerPoint o imágenes · hasta 200 MB</span>
</button>
<input type="file" id="file" multiple hidden accept=".pdf,.ppt,.pptx,.pptm,.pps,.ppsx,.odp,.jpg,.jpeg,.png,.webp,.gif,application/pdf,image/jpeg,image/png,image/webp,image/gif">

<!--SCREEN-->

<section id="sentBox" hidden>
  <div class="k" style="margin-bottom:8px">Enviados</div>
  <ul id="list"></ul>
</section>

<p class="foot" id="foot">Deje esta página abierta: cuando su archivo esté en pantalla, aquí aparecen los botones para pasar las diapositivas.</p>

<script>
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var MAX = 200 * 1024 * 1024;
  var OK = /\\.(pdf|pptx?|pptm|ppsx?|odp|jpe?g|png|webp|gif)$/i;
  var queue = [], busy = false, current = null, known = [], listed = {}, source = null, retry = null, gone = false;

  try { $('sender').value = localStorage.getItem('vea-sender') || ''; } catch (e) {}
  $('sender').addEventListener('change', function () {
    try { localStorage.setItem('vea-sender', $('sender').value.trim()); } catch (e) {}
  });

  function setConn(ok, text) {
    $('conn').className = ok ? 'conn ok' : 'conn';
    $('connText').textContent = text;
  }

  function extOf(name) { var m = /\\.([a-z0-9]+)$/i.exec(name); return m ? m[1].slice(0, 4) : ''; }

  function row(name) {
    var li = document.createElement('li');
    li.innerHTML = '<div class="row"><span class="ext"></span><span class="meta"><span class="fname"></span><span class="state"></span></span></div>';
    li.querySelector('.ext').textContent = extOf(name);
    li.querySelector('.fname').textContent = name;
    $('list').appendChild(li);
    $('sentBox').hidden = false;
    return li;
  }

  function setState(li, text, tone) {
    var s = li.querySelector('.state');
    s.textContent = text;
    s.className = 'state' + (tone ? ' ' + tone : '');
  }

  function addProgress(li, onCancel) {
    var track = document.createElement('div');
    track.className = 'track';
    track.innerHTML = '<b></b>';
    li.appendChild(track);
    var x = document.createElement('button');
    x.type = 'button'; x.className = 'x'; x.setAttribute('aria-label', 'Cancelar'); x.textContent = '×';
    x.onclick = onCancel;
    li.querySelector('.row').appendChild(x);
    return { bar: track.querySelector('b'), done: function () { track.remove(); x.remove(); } };
  }

  function enqueue(files) {
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var li = row(f.name);
      if (!OK.test(f.name)) { setState(li, 'Vea muestra PDF, PowerPoint e imágenes. Este no.', 'err'); continue; }
      if (f.size > MAX) { setState(li, 'Pasa de 200 MB. Guárdelo como PDF.', 'err'); continue; }
      if (f.size === 0) { setState(li, 'El archivo está vacío.', 'err'); continue; }
      setState(li, 'En espera');
      queue.push({ file: f, li: li });
    }
    pump();
  }

  function pump() {
    if (busy || !queue.length) return;
    busy = true;
    var job = queue.shift();
    var xhr = new XMLHttpRequest();
    current = xhr;
    var ui = addProgress(job.li, function () { xhr.abort(); });
    setState(job.li, 'Enviando… 0%');
    xhr.upload.onprogress = function (e) {
      if (!e.lengthComputable) return;
      var pct = Math.floor(e.loaded / e.total * 100);
      ui.bar.style.width = pct + '%';
      setState(job.li, 'Enviando… ' + pct + '%');
    };
    var finish = function (text, tone) {
      ui.done(); setState(job.li, text, tone);
      busy = false; current = null; pump();
    };
    xhr.onload = function () {
      var body = {};
      try { body = JSON.parse(xhr.responseText); } catch (e) {}
      if (xhr.status === 200) {
        if (body.name) {
          job.li.querySelector('.fname').textContent = body.name;
          // Vea's own update can arrive before this answer; keep one row.
          if (listed[body.name]) { listed[body.name].remove(); delete listed[body.name]; }
          if (known.indexOf(body.name) === -1) known.push(body.name);
        }
        finish('Recibido. El operador lo verá en Vea.', 'ok');
      } else if (xhr.status === 401) {
        finish('Este teléfono ya no está conectado. Escanee el código otra vez.', 'err');
      } else {
        finish(body.error || 'No se pudo enviar. Intente de nuevo.', 'err');
      }
    };
    xhr.onerror = function () { finish('Se perdió la conexión. Revise que está en el Wi‑Fi de la iglesia.', 'err'); };
    xhr.onabort = function () { finish('Cancelado'); };
    xhr.open('POST', '/upload');
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(job.file.name));
    xhr.setRequestHeader('X-Sender', encodeURIComponent($('sender').value.trim()));
    xhr.send(job.file);
  }

  $('pick').addEventListener('click', function () { if (!gone) $('file').click(); });

  if ($('screenGo')) $('screenGo').addEventListener('click', function () {
    if (gone) return;
    try { localStorage.setItem('vea-sender', $('sender').value.trim()); } catch (e) {}
    $('screenGo').disabled = true;
    fetch('/screen/open?name=' + encodeURIComponent($('sender').value.trim()), { method: 'POST' })
      .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
      .then(function (r) {
        if (r.ok && r.body.url) { location.href = r.body.url; return; }
        throw new Error(r.body.error || '');
      })
      .catch(function (err) {
        $('screenGo').disabled = false;
        $('screenErr').textContent = (err && err.message) || 'No se pudo abrir. Revise que está en el Wi‑Fi de la iglesia.';
        $('screenErr').hidden = false;
      });
  });

  // On a laptop, files can be dropped anywhere on the page.
  var depth = 0, pickLabel = 'Elegir archivos';
  document.addEventListener('dragenter', function (e) { if (gone) return; e.preventDefault(); depth++; document.body.classList.add('drag'); });
  document.addEventListener('dragleave', function () { if (--depth <= 0) { depth = 0; document.body.classList.remove('drag'); } });
  document.addEventListener('dragover', function (e) { e.preventDefault(); });
  document.addEventListener('drop', function (e) {
    e.preventDefault();
    depth = 0;
    document.body.classList.remove('drag');
    if (gone || !e.dataTransfer) return;
    var files = Array.prototype.slice.call(e.dataTransfer.files || []);
    if (files.length) enqueue(files);
  });
  if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    pickLabel = 'Elegir o arrastrar archivos';
    $('pickText').textContent = pickLabel;
  }
  $('file').addEventListener('change', function () {
    var files = Array.prototype.slice.call($('file').files || []);
    $('file').value = '';
    if (files.length) enqueue(files);
  });

  // Files sent before a reload are listed by Vea, so they are not lost from view.
  function showSent(names) {
    names.forEach(function (n) {
      if (known.indexOf(n) !== -1) return;
      known.push(n);
      if (busy) { listed[n] = row(n); setState(listed[n], 'Recibido', 'ok'); return; }
      setState(row(n), 'Recibido', 'ok');
    });
  }

  function show(s) {
    showSent(s.sent || []);
    var mine = !!s.mine;
    $('present').hidden = !mine;
    $('intro').hidden = mine;
    $('foot').hidden = mine;
    $('pickText').textContent = mine || known.length ? 'Enviar otro archivo' : pickLabel;
    if (!mine) return;
    $('ptitle').textContent = s.title || '';
    $('pos').hidden = !s.position;
    if (s.position) { $('at').textContent = s.position.index + 1; $('of').textContent = s.position.total; }
    $('steps').hidden = !s.canPage || !s.position;
    if (s.position) {
      $('prev').disabled = s.position.index <= 0;
      $('next').disabled = s.position.index + 1 >= s.position.total;
    }
    $('pnote').textContent = s.canPage
      ? (s.position && s.position.index + 1 >= s.position.total
          ? 'Es la última diapositiva. El operador sigue desde aquí.'
          : 'Solo mueve su archivo. El operador puede retomar el control en cualquier momento.')
      : 'El operador pasa las diapositivas.';
  }

  function step(cmd) {
    fetch('/cmd/' + cmd, { method: 'POST' }).catch(function () {});
    if (navigator.vibrate) navigator.vibrate(8);
  }
  $('next').addEventListener('click', function () { step('next'); });
  $('prev').addEventListener('click', function () { step('previous'); });
  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.tagName === 'INPUT') return;
    if ($('steps').hidden) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); step('next'); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); step('previous'); }
  });

  function unpaired(text) {
    gone = true;
    if (source) source.close();
    clearTimeout(retry);
    setConn(false, 'Sin acceso');
    $('present').hidden = true;
    $('intro').hidden = false;
    $('pick').disabled = true;
    if ($('screenGo')) $('screenGo').disabled = true;
    $('foot').hidden = false;
    $('foot').textContent = text;
  }

  function listen() {
    clearTimeout(retry);
    source = new EventSource('/events');
    source.onopen = function () { setConn(true, 'Conectado'); };
    source.addEventListener('hello', function (e) {
      try {
        var h = JSON.parse(e.data);
        if (h.sender && !$('sender').value) $('sender').value = h.sender;
      } catch (err) {}
    });
    source.addEventListener('bye', function () {
      unpaired('Este teléfono ya no puede enviar archivos. Pida al operador el código nuevo.');
    });
    source.onmessage = function (e) { setConn(true, 'Conectado'); try { show(JSON.parse(e.data)); } catch (err) {} };
    source.onerror = function () {
      source.close();
      setConn(false, 'Sin conexión');
      fetch('/', { cache: 'no-store' })
        .then(function (r) {
          if (r.status === 401) unpaired('Este teléfono ya no puede enviar archivos. Pida al operador el código nuevo.');
          else retry = setTimeout(listen, 2000);
        })
        .catch(function () { retry = setTimeout(listen, 3000); });
    };
  }

  listen();
})();
</script>
</body>
</html>
`;
