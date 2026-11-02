/**
 * The page a presenter shares their laptop screen from.
 *
 * Served on the remote's HTTPS port, because browsers only share a screen from
 * a secure page. It reaches the presenter from the file-sharing page's
 * "Compartir mi pantalla" button, already signed in.
 *
 * Sharing sends the picture to Vea; it does not put it on the projector. The
 * operator decides that, as with a file, and the page says which of the two is
 * happening so the presenter is never guessing whether the room can see their
 * inbox.
 */

import { BASE_CSS, HEAD, MARK } from './remotePage';

/** `sender`: the name they gave on the file page, which this origin cannot read. */
export function screenPage(sender = ''): string {
  const esc = (v: string) => v.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return PAGE.replace('<!--SENDER-->', esc(sender.slice(0, 60)));
}

const PAGE = `<!doctype html>
<html lang="es">
<head>
${HEAD}
<title>Vea · Compartir pantalla</title>
<style>${BASE_CSS}
  body { display: flex; flex-direction: column; gap: 18px; max-width: 620px; margin: 0 auto; min-height: 100%; }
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
  button { font: inherit; border-radius: 6px; display: flex; align-items: center; justify-content: center; gap: 10px; font-weight: 600; cursor: pointer; }
  button:active { transform: scale(.985); }
  button:disabled { opacity: .45; cursor: default; transform: none; }
  .go { height: 64px; border: 0; background: var(--signal); color: #14110f; font-size: 18px; }
  .go svg { width: 22px; height: 22px; stroke: currentColor; }
  .stop { height: 52px; border: 1px solid var(--ink-500); background: var(--ink-750); color: var(--bone); font-size: 16px; }
  .stop i { width: 12px; height: 12px; border-radius: 2px; background: var(--onair); }
  .help { margin: 0; font-size: 13px; line-height: 1.55; color: var(--bone-dim); }
  .help b { color: var(--bone-soft); font-weight: 600; }
  .err { margin: 0; color: var(--onair); font-size: 14px; line-height: 1.5; }
  .opt { display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px; border: 1px solid var(--ink-600); border-radius: 6px; background: var(--ink-850); cursor: pointer; }
  .opt input { width: 18px; height: 18px; margin: 1px 0 0; accent-color: var(--signal); flex: none; }
  .opt span { display: flex; flex-direction: column; gap: 2px; font-size: 14.5px; }
  .opt small { font-size: 12.5px; color: var(--bone-dim); line-height: 1.45; }
  .conn.wait { border-color: var(--stage-edge); color: var(--stage); }
  .conn.wait i { background: var(--stage); }

  .monitor { position: relative; aspect-ratio: 16 / 9; background: #000; border: 2px solid var(--ink-600); overflow: hidden; }
  .monitor.onair { border-color: var(--onair); }
  .monitor video { width: 100%; height: 100%; object-fit: contain; display: block; }
  .tag { position: absolute; left: 10px; top: 10px; display: flex; align-items: center; gap: 6px; height: 24px; padding: 0 9px; border-radius: 4px; font-size: 11.5px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; background: rgba(20,17,15,.86); color: var(--bone-soft); border: 1px solid var(--ink-500); }
  .tag i { width: 7px; height: 7px; border-radius: 50%; background: var(--signal); }
  .monitor.onair .tag { background: var(--onair); border-color: var(--onair); color: #fff; }
  .monitor.onair .tag i { background: #fff; }
  .say { margin: 0; font-size: 15px; line-height: 1.5; color: var(--bone-soft); }
  .say.onair { color: var(--bone); }
  .foot { margin: auto 0 0; font-size: 12.5px; line-height: 1.5; color: var(--bone-dim); text-align: center; }
  [hidden] { display: none !important; }
</style>
</head>
<body>
<header>${MARK}<span class="brand">Vea</span><span class="conn" id="conn"><i></i><span id="connText">Listo</span></span></header>

<section id="ready">
  <h1>Compartir su pantalla</h1>
  <p class="lead">Vea la recibe en vivo. El operador decide cuándo mostrarla en el proyector.</p>
</section>

<label class="name" id="nameBox">Su nombre
  <input type="text" id="sender" value="<!--SENDER-->" autocomplete="name" maxlength="60" placeholder="Para que el operador sepa de quién es">
</label>

<label class="opt" id="motionBox"><input type="checkbox" id="motion">
  <span>Voy a mostrar un video<small>Más fluido (60 cuadros por segundo). Déjelo sin marcar para diapositivas: el texto se ve más nítido.</small></span>
</label>

<button type="button" class="go" id="go">
  <svg viewBox="0 0 24 24" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4" width="19" height="13" rx="1.5"/><path d="M8.5 21h7M12 17v4M12 13.5v-6M9 10l3-3 3 3"/></svg>
  Compartir pantalla
</button>
<p class="err" id="err" role="alert" hidden></p>
<p class="help" id="help">El navegador le preguntará qué compartir. Para una presentación, elija <b>la ventana</b> o <b>la pantalla completa</b>. Para un video con sonido, elija <b>la pestaña</b> y deje marcado <b>Compartir audio</b>.</p>

<section id="live" hidden aria-live="polite" style="display:flex;flex-direction:column;gap:14px">
  <div class="monitor" id="monitor">
    <video id="mine" autoplay muted playsinline></video>
    <span class="tag"><i></i><span id="tag">Compartiendo</span></span>
  </div>
  <p class="say" id="say">Vea está recibiendo su pantalla. Todavía no está en el proyector: el operador la mostrará cuando sea el momento.</p>
  <button type="button" class="stop" id="stop"><i></i>Dejar de compartir</button>
</section>

<p class="foot" id="foot">Deje esta pestaña abierta mientras comparte. Cerrarla termina la transmisión.</p>

<script>
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var stream = null, source = null, shareId = null, pcs = {}, onAir = false, stopping = false;
  var motion = false, retry = null, lostSince = 0;
  /** As long as Vea keeps a share for a page that lost it; after that the operator must send it again. */
  var GRACE = 20000;

  try { if (!$('sender').value) $('sender').value = localStorage.getItem('vea-sender') || ''; } catch (e) {}
  $('sender').addEventListener('change', function () {
    try { localStorage.setItem('vea-sender', $('sender').value.trim()); } catch (e) {}
  });

  function setConn(ok, text) {
    $('conn').className = ok ? 'conn ok' : 'conn';
    $('connText').textContent = text;
  }

  function fail(text) {
    $('err').textContent = text;
    $('err').hidden = !text;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    $('go').disabled = true;
    $('help').hidden = true;
    fail('Este navegador no puede compartir la pantalla. Abra esta página en Chrome, Edge o Firefox en una computadora.');
  }

  function showLive(live) {
    $('ready').hidden = live;
    $('nameBox').hidden = live;
    $('motionBox').hidden = live;
    $('go').hidden = live;
    $('help').hidden = live;
    $('live').hidden = !live;
  }

  function paint() {
    $('monitor').className = onAir ? 'monitor onair' : 'monitor';
    $('tag').textContent = onAir ? 'En el proyector' : 'Compartiendo';
    $('say').className = onAir ? 'say onair' : 'say';
    $('say').textContent = onAir
      ? 'Su pantalla está en el proyector. Todo lo que muestre ahora lo ve la iglesia.'
      : 'Vea está recibiendo su pantalla. Todavía no está en el proyector: el operador la mostrará cuando sea el momento.';
    document.title = (onAir ? '● ' : '') + 'Vea · Compartir pantalla';
  }

  function waitIce(pc) {
    return new Promise(function (resolve) {
      if (pc.iceGatheringState === 'complete') return resolve();
      var done = function () { if (pc.iceGatheringState === 'complete') { clearTimeout(t); resolve(); } };
      var t = setTimeout(resolve, 2500);
      pc.addEventListener('icegatheringstatechange', done);
    });
  }

  function drop(viewer) {
    var pc = pcs[viewer];
    if (!pc) return;
    delete pcs[viewer];
    try { pc.close(); } catch (e) {}
  }

  // One connection per Vea window that shows the screen: the projector gets
  // the full picture; the operator's window a small one and the sound, since
  // Vea plays every sound from there.
  function connect(viewer, quality) {
    drop(viewer);
    if (!stream) return;
    var pc = new RTCPeerConnection({ iceServers: [] });
    pcs[viewer] = pc;
    var video = stream.getVideoTracks()[0];
    if (video) {
      pc.addTransceiver(video, {
        direction: 'sendonly',
        streams: [stream],
        sendEncodings: [quality === 'monitor'
          ? { scaleResolutionDownBy: 3, maxBitrate: 500000, maxFramerate: 15 }
          : (motion ? { maxBitrate: 12000000, maxFramerate: 60 } : { maxBitrate: 8000000 })]
      });
    }
    var audio = stream.getAudioTracks()[0];
    if (audio && quality === 'monitor') pc.addTransceiver(audio, { direction: 'sendonly', streams: [stream] });
    pc.onconnectionstatechange = function () {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') { if (pcs[viewer] === pc) drop(viewer); }
    };
    pc.createOffer()
      .then(function (offer) { return pc.setLocalDescription(offer); })
      .then(function () { return waitIce(pc); })
      .then(function () {
        if (pcs[viewer] !== pc) return;
        return fetch('/screen/offer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: shareId, viewer: viewer, sdp: pc.localDescription.sdp })
        });
      })
      .catch(function () { drop(viewer); });
  }

  function answer(viewer, sdp) {
    var pc = pcs[viewer];
    if (pc) pc.setRemoteDescription({ type: 'answer', sdp: sdp }).catch(function () { drop(viewer); });
  }

  function stop(message) {
    if (stopping) return;
    stopping = true;
    if (source) { source.close(); source = null; }
    clearTimeout(retry); lostSince = 0;
    // Tell Vea now, so the projector lets go at once instead of waiting to see if the page comes back.
    if (shareId && navigator.sendBeacon) navigator.sendBeacon('/screen/stop', JSON.stringify({ id: shareId }));
    Object.keys(pcs).forEach(drop);
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null; shareId = null; onAir = false;
    $('mine').srcObject = null;
    showLive(false);
    setConn(false, 'Listo');
    fail(message || '');
    stopping = false;
  }

  function listen() {
    var name = $('sender').value.trim();
    source = new EventSource('/screen/events?name=' + encodeURIComponent(name) + (shareId ? '&resume=' + encodeURIComponent(shareId) : ''));
    source.addEventListener('start', function (e) {
      var m = {};
      try { m = JSON.parse(e.data); } catch (err) {}
      // Back too late: Vea started a new share, which the operator sends again.
      if (shareId && m.id !== shareId) { onAir = false; Object.keys(pcs).forEach(drop); }
      shareId = m.id;
      lostSince = 0;
      setConn(true, 'Conectado a Vea');
      paint();
    });
    source.addEventListener('join', function (e) {
      try { var m = JSON.parse(e.data); connect(m.viewer, m.quality); } catch (err) {}
    });
    source.addEventListener('answer', function (e) {
      try { var m = JSON.parse(e.data); answer(m.viewer, m.sdp); } catch (err) {}
    });
    source.addEventListener('leave', function (e) {
      try { drop(JSON.parse(e.data).viewer); } catch (err) {}
    });
    source.addEventListener('onair', function (e) {
      try { onAir = !!JSON.parse(e.data).onAir; paint(); } catch (err) {}
    });
    // Wi-Fi drops for a moment more often than not. Keep the screen shared
    // and come back to the same share; the projector holds the last frame.
    source.onerror = function () {
      if (source) { source.close(); source = null; }
      if (!stream) return;
      if (!lostSince) lostSince = Date.now();
      if (Date.now() - lostSince > GRACE + 40000) {
        stop('Se perdió la conexión con Vea. Revise que está en el Wi‑Fi de la iglesia y pulse Compartir pantalla otra vez.');
        return;
      }
      $('conn').className = 'conn wait';
      $('connText').textContent = 'Reconectando…';
      $('say').className = 'say';
      $('say').textContent = 'Se perdió la conexión con Vea. Siga compartiendo: se reconecta sola en cuanto vuelva el Wi‑Fi.';
      clearTimeout(retry);
      retry = setTimeout(listen, 2000);
    };
  }

  $('go').addEventListener('click', function () {
    fail('');
    motion = $('motion').checked;
    try { localStorage.setItem('vea-sender', $('sender').value.trim()); } catch (e) {}
    navigator.mediaDevices.getDisplayMedia({
      video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: motion ? 60 : 30 } },
      audio: true
    }).then(function (s) {
      stream = s;
      // Words on a slide must stay sharp: when the network or the laptop is
      // short, drop frames, not resolution. Browsers do this for a screen
      // already; this covers sources that do not say what they are.
      var track = s.getVideoTracks()[0];
      // A video is the opposite: smooth movement matters more than every pixel.
      if (track && 'contentHint' in track && (motion || !track.contentHint)) track.contentHint = motion ? 'motion' : 'detail';
      // Chrome's own "Stop sharing" bar ends the track.
      s.getVideoTracks()[0].addEventListener('ended', function () { stop(); });
      $('mine').srcObject = s;
      onAir = false;
      shareId = null;
      paint();
      showLive(true);
      listen();
    }).catch(function (err) {
      if (err && err.name === 'NotAllowedError') fail('No se compartió nada. Pulse Compartir pantalla y elija qué mostrar.');
      else fail('El navegador no pudo compartir la pantalla. Intente con Chrome o Edge.');
    });
  });
  $('stop').addEventListener('click', function () { stop(); });
  window.addEventListener('pagehide', function () {
    if (shareId && navigator.sendBeacon) navigator.sendBeacon('/screen/stop', JSON.stringify({ id: shareId }));
    if (source) source.close();
  });
})();
</script>
</body>
</html>
`;
