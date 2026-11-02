// Drives live screen sharing end to end: a presenter's laptop joins with the
// address and PIN, opens the secure page from "Compartir mi pantalla", shares
// a screen, the operator sees it live in Recursos and sends it, the projector
// shows the moving picture, the presenter is told it is on the projector, and
// stopping takes it off.
//   xvfb-run node .devtools/screen-share.mjs <shots dir> <profile dir>
//
// The shared "screen" is a canvas drawn like a sermon slide, so screenshots
// show something real; everything after getDisplayMedia — the secure page,
// the WebRTC connection to each Vea window, the sound — is the real path.
import { _electron as electron, chromium } from 'playwright-core';
import fs from 'fs';

const [out, profile] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn().catch(() => false)) return true;
    await wait(250);
  }
  return false;
};

const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await wait(2500);
const control = app.windows().find((w) => !w.url().includes('#/output'));
let output = app.windows().find((w) => w.url().includes('#/output'));
if (!output) {
  await control.evaluate(() => window.vea.openOutput());
  await until(async () => !!(output = app.windows().find((w) => w.url().includes('#/output'))));
  await wait(1500);
}
const press = (selector) => control.locator(selector).first().evaluate((b) => b.click());

await press('button:has-text("Recursos")');
await wait(500);
await control.screenshot({ path: `${out}/0-control-before.png` });

await control.evaluate(() => window.vea.setRemoteEnabled(true));
const pairing = await control.evaluate(() => window.vea.remoteShare(true));
const typed = `http://${pairing.typed?.[0] ?? ''}`;
check(/^\d{4}$/.test(pairing.pin ?? ''), 'the presenter code has a PIN');

// Straight to Vea on the local network, as on a church laptop, not through a proxy.
const browser = await chromium.launch({ executablePath: process.env.PHONE_CHROME || undefined, args: ['--no-proxy-server'] });

// A phone gets no screen button: phones cannot share a screen from a browser.
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: IPHONE });
const phone = await phoneCtx.newPage();
await phone.goto(pairing.urls[0]);
await wait(800);
check(await phone.locator('#screenGo').count() === 0, 'a phone is not offered screen sharing');

// The presenter's laptop.
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, userAgent: WINDOWS, ignoreHTTPSErrors: true });
await ctx.addInitScript(() => {
  // Keep hold of the page's event streams, so the test can cut one as a Wi-Fi drop would.
  const Native = window.EventSource;
  window.__streams = [];
  window.EventSource = function (url, init) {
    const es = new Native(url, init);
    window.__streams.push(es);
    return es;
  };
  window.EventSource.prototype = Native.prototype;
});
await ctx.addInitScript(() => {
  if (!window.isSecureContext || !navigator.mediaDevices) return;
  window.__realDisplayMedia = typeof navigator.mediaDevices.getDisplayMedia === 'function';
  navigator.mediaDevices.getDisplayMedia = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    const g = canvas.getContext('2d');
    let tick = 0;
    const draw = () => {
      tick++;
      const grad = g.createLinearGradient(0, 0, 1920, 1080);
      grad.addColorStop(0, '#0f2a44');
      grad.addColorStop(1, '#1d4e6b');
      g.fillStyle = grad;
      g.fillRect(0, 0, 1920, 1080);
      g.fillStyle = '#f4d58d';
      g.fillRect(160, 300, 12, 360);
      g.fillStyle = '#ffffff';
      g.font = '600 96px sans-serif';
      g.fillText('La gracia que transforma', 210, 420);
      g.font = '400 56px sans-serif';
      g.fillStyle = '#cfe0ee';
      g.fillText('Efesios 2:8-10', 210, 520);
      g.font = '400 40px sans-serif';
      g.fillText('“Porque por gracia sois salvos por medio de la fe”', 210, 620);
      g.fillStyle = 'rgba(255,255,255,.7)';
      g.font = '400 32px sans-serif';
      g.fillText('Pastor Ruiz', 210, 960);
      g.fillText('3 / 12', 1640, 960);
      // Something always moves, as on a real screen, so frames keep coming.
      g.fillStyle = '#f4d58d';
      g.fillRect(0, 1072, ((tick % 200) / 200) * 1920, 8);
    };
    draw();
    setInterval(draw, 100);
    const stream = canvas.captureStream(15);
    // A tab's sound: a quiet tone.
    const audio = new AudioContext();
    const osc = audio.createOscillator();
    const dest = audio.createMediaStreamDestination();
    osc.connect(dest);
    osc.start();
    stream.addTrack(dest.stream.getAudioTracks()[0]);
    return stream;
  };
});
const laptop = await ctx.newPage();
await laptop.goto(`${typed}`);
await laptop.fill('input[name=pin]', pairing.pin);
await laptop.click('button[type=submit]');
await wait(1200);
check(await laptop.locator('#screenGo').count() === 1, 'a laptop is offered "Compartir mi pantalla"');
check(!(await laptop.evaluate(() => window.isSecureContext)), 'the file page is plain http, so it cannot share by itself');
await laptop.screenshot({ path: `${out}/1-laptop-share-page.png`, fullPage: true });

// Security: no device, no screen; a ticket works once.
const anon = await browser.newContext({ ignoreHTTPSErrors: true });
const stranger = await anon.newPage();
await stranger.goto(`${typed.replace('/subir', '')}/subir`);
const status = (p, opts) => stranger.evaluate(([p, o]) => fetch(p, o).then((r) => r.status), [p, opts]);
check((await status('/screen/open', { method: 'POST' })) === 401, 'a stranger cannot ask for the secure page');
check((await status('/screen/offer', { method: 'POST', body: '{}' })) === 401, 'a stranger cannot send an offer');
const ticketUrl = await laptop.evaluate(() => fetch('/screen/open', { method: 'POST' }).then((r) => r.json()).then((b) => b.url));
check(/^https:\/\/[^/]+:\d+\/pantalla\?t=/.test(ticketUrl), 'the plain page hands over an https address with a ticket');
await stranger.goto(ticketUrl);
const reused = await stranger.goto(ticketUrl).then((r) => r.status());
check(reused === 410, 'a ticket works only once');

// The real button: to the secure page, carrying the name typed here.
await laptop.fill('#sender', 'Pastor Ruiz');
await laptop.click('#screenGo');
await laptop.waitForURL(/https:.*\/pantalla$/, { timeout: 10000 });
check(await laptop.evaluate(() => window.isSecureContext), 'the screen page is a secure context');
check(await laptop.evaluate(() => window.__realDisplayMedia === true), 'the browser offers getDisplayMedia there');
await laptop.screenshot({ path: `${out}/2-laptop-screen-ready.png` });

check((await laptop.inputValue('#sender')) === 'Pastor Ruiz', 'the secure page already knows the presenter’s name');
check(await laptop.locator('#motion').count() === 1, 'the presenter can ask for smooth video');
await laptop.click('#go');
check(await until(() => laptop.locator('#live').isVisible()), 'sharing shows the presenter their own picture');
check(await until(() => laptop.locator('#connText:has-text("Conectado")').count().then((n) => n === 1)), 'the presenter page is connected to Vea');

// The operator: a notice, and the live tile in Recursos.
check(await until(() => control.locator('text=Pastor Ruiz comparte su pantalla').count().then((n) => n > 0)), 'the operator is told who is sharing');
check(await until(() => control.locator('section[aria-label="Pantallas compartidas"]').count().then((n) => n === 1)), 'Recursos lists the shared screen');
const tileLive = await until(() =>
  control.locator('section[aria-label="Pantallas compartidas"] video').first().evaluate((v) => v.videoWidth > 0 && !v.paused),
  20000,
);
check(tileLive, 'the tile shows the live picture');
await wait(800);
await control.screenshot({ path: `${out}/3-control-receiving.png` });

// Nothing on the projector until the operator sends it.
check(await laptop.locator('#tag:has-text("Compartiendo")').count() === 1, 'the presenter is told it is not on the projector yet');
await laptop.screenshot({ path: `${out}/4-laptop-sharing.png` });

await control.locator('section[aria-label="Pantallas compartidas"] button:has-text("Enviar")').first().click();
await wait(1500);
const staged = await control.evaluate(() => document.body.innerText.includes('Preparada'));
if (staged) {
  await control.screenshot({ path: `${out}/5-control-staged.png` });
  await control.keyboard.press('Enter');
}
const onProjector = await until(
  () => output.evaluate(() => [...document.querySelectorAll('video')].some((v) => v.srcObject && v.videoWidth >= 1280 && !v.paused)),
  20000,
);
check(onProjector, 'the projector shows the full-size live picture');
const sizes = await output.evaluate(() => [...document.querySelectorAll('video')].filter((v) => v.srcObject).map((v) => `${v.videoWidth}x${v.videoHeight}`));
console.log('projector video', sizes);
check(await until(() => laptop.locator('#tag:has-text("En el proyector")').count().then((n) => n === 1)), 'the presenter is told it is on the projector');
const sound = await until(() =>
  control.evaluate(() => {
    const a = document.querySelector('audio[data-screen-sound]');
    return !!a && !!a.srcObject && a.srcObject.getAudioTracks().length > 0 && !a.paused;
  }),
);
check(sound, 'the tab’s sound plays from the control window while on air');
await wait(1000);
await control.screenshot({ path: `${out}/6-control-onair.png` });
await output.screenshot({ path: `${out}/7-projector.png` });
await laptop.screenshot({ path: `${out}/8-laptop-onair.png` });

// The operator sees how far behind the picture runs, measured on the projector.
const readout = await until(() =>
  control.locator('section[aria-label="Pantallas compartidas"] span:has-text("Retraso")').first().textContent().then((t) => /≈\d+ ms · \d+ fps/.test(t)),
);
check(readout, 'the tile shows the delay and frame rate');
console.log('readout', await control.locator('section[aria-label="Pantallas compartidas"] span:has-text("Retraso")').first().textContent().catch(() => ''));
await control.screenshot({ path: `${out}/6b-control-readout.png` });

// The presenter's connection to Vea drops for a few seconds: the page keeps
// sharing, comes back to the same share, and the projector never lets go.
const before = (await control.evaluate(() => window.vea.screenList()))[0]?.id;
await ctx.setOffline(true);
await laptop.evaluate(() => window.__streams.forEach((es) => { if (es.readyState !== 2) { es.close(); es.onerror?.(new Event('error')); } }));
check(await until(() => laptop.locator('#connText:has-text("Reconectando")').count().then((n) => n === 1)), 'a drop shows "Reconectando…" to the presenter');
await laptop.screenshot({ path: `${out}/8b-laptop-reconnecting.png` });
await wait(5000);
check(
  await output.evaluate(() => [...document.querySelectorAll('video')].some((v) => v.srcObject && !v.paused && v.videoWidth > 0)),
  'the projector keeps the picture during the drop',
);
await ctx.setOffline(false);
check(await until(() => laptop.locator('#connText:has-text("Conectado a Vea")').count().then((n) => n === 1), 20000), 'the presenter page reconnects by itself');
const afterId = (await control.evaluate(() => window.vea.screenList()))[0]?.id;
check(!!before && afterId === before, 'it is the same share, so the operator does not send it again');
check(await until(() => laptop.locator('#tag:has-text("En el proyector")').count().then((n) => n === 1)), 'the presenter is told again that it is on the projector');

// Stopping takes it off: the projector goes to black, the tile disappears.
await laptop.click('#stop');
check(await until(() => control.locator('section[aria-label="Pantallas compartidas"]').count().then((n) => n === 0)), 'the tile disappears when the presenter stops');
check(
  await until(() => output.evaluate(() => ![...document.querySelectorAll('video')].some((v) => v.srcObject))),
  'the projector stops showing the picture',
);
await wait(800);
await control.screenshot({ path: `${out}/9-control-stopped.png` });
await output.screenshot({ path: `${out}/10-projector-stopped.png` });
await laptop.screenshot({ path: `${out}/11-laptop-stopped.png` });

// What a presenter meets the first time: the certificate warning, explained on the page before it.
const fresh = await browser.newContext({ viewport: { width: 1280, height: 800 }, userAgent: WINDOWS });
const warn = await fresh.newPage();
await warn.goto(ticketUrl).catch(() => {});
await wait(800);
await warn.screenshot({ path: `${out}/12-browser-warning.png` }).catch(() => {});

await browser.close();
await app.close();
if (failures.length) {
  console.log(`\n${failures.length} failed`);
  process.exit(1);
}
console.log('\nall passed');
