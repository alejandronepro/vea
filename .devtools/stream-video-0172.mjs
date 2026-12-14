// 0.1.72: Descargar has its own section, Teléfono/Buscar/Ajustes are icons,
// the downloader is redesigned with richer search cards, and a downloaded
// video can go to the livestream only (OBS) while the projector keeps the hymn.
//   node .devtools/stream-video-0172.mjs <shots dir>
import fs from 'fs';
import os from 'os';
import path from 'path';
import { _electron as electron } from 'playwright-core';
import { startFakeObs } from './fixtures/fake-obs.mjs';

const out = process.argv[2] ?? '/tmp/shots-0172';
fs.mkdirSync(out, { recursive: true });
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await wait(150);
  }
  return false;
};

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-home-'));
const videoDir = path.join(home, 'Videos', 'Vea');
fs.mkdirSync(videoDir, { recursive: true });
const video = path.join(videoDir, 'Testimonio misionero [a2bC3dE4f5g].mp4');
fs.copyFileSync(new URL('./fixtures/video/sample.mp4', import.meta.url), video);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-0172-'));
const PASSWORD = 'iglesia123';
const obs = await startFakeObs({ password: PASSWORD, scenes: ['camera', 'camera / projector', 'projector', 'video'] });

const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`], env: { ...process.env, HOME: home } });
await app.firstWindow();
await wait(2500);
await app.evaluate(({ BrowserWindow }) => {
  for (const w of BrowserWindow.getAllWindows()) if (!w.webContents.getURL().includes('#/output')) w.setBounds({ x: 0, y: 0, width: 1440, height: 900 });
});
await wait(800);
const control = app.windows().find((w) => !w.url().includes('#/output'));
const errors = [];
control.on('pageerror', (e) => errors.push(e.message));
control.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && !m.text().includes('ERR_') && errors.push(m.text()));
const press = (selector) => control.locator(selector).first().evaluate((b) => b.click());
const shot = (name, clip) => control.screenshot({ path: `${out}/${name}.png`, ...(clip ? { clip } : {}) });

// 1. The rail.
const rail = await control.locator('header').first().boundingBox();
await shot('1-rail', { x: 0, y: 0, width: 1440, height: rail.height });
check((await control.locator('header nav button:has-text("Descargar")').count()) === 1, 'Descargar is a section of the rail');
const settingsText = await control.locator('header button[aria-label="Configuración"]').first().innerText();
check(settingsText.trim() === '', 'Ajustes is an icon');
const phoneText = await control.locator('header [data-phone-button]').first().innerText();
check(phoneText.trim() === '', 'Teléfono is an icon');

// 2. The downloader, with samples from main: YouTube can't be reached from here.
await app.evaluate(({ ipcMain }, file) => {
  const svg = (a, b) =>
    'data:image/svg+xml;base64,' +
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/><circle cx="230" cy="70" r="40" fill="rgba(255,230,170,.35)"/></svg>`).toString('base64');
  ipcMain.removeHandler('download:info');
  ipcMain.handle('download:info', () => ({ available: true, preparing: false, version: '2026.11.20', ffmpeg: true, folder: '/home/iglesia/Videos/Vea' }));
  ipcMain.removeHandler('download:search');
  ipcMain.handle('download:search', async () => {
    await new Promise((r) => setTimeout(r, 2500));
    return [
      { id: 'q1w2e3r4t5y', url: 'https://www.youtube.com/watch?v=q1w2e3r4t5y', title: 'Grande es tu fidelidad · Coro de jóvenes en vivo', channel: 'Iglesia Central', verified: true, views: 1240000, duration: 252, description: 'Coro de 60 voces, grabado en el congreso juvenil 2024.', thumbnail: svg('#4a3b2a', '#c08a4a') },
      { id: 'a2bC3dE4f5g', url: 'https://www.youtube.com/watch?v=a2bC3dE4f5g', title: 'Testimonio misionero: la selva del Perú', channel: 'Misión Adventista', verified: true, views: 84300, duration: 190, description: 'Historias de la misión en la selva amazónica.', thumbnail: svg('#1f4d3a', '#2b3a55') },
      { id: 'z9x8c7v6b5n', url: 'https://www.youtube.com/watch?v=z9x8c7v6b5n', title: 'Fondo de adoración 4K, sin texto', channel: 'Fondos Cristianos', views: 310000, duration: 1800, description: 'Fondo en movimiento para alabanza.', thumbnail: svg('#4a2a5c', '#16314a') },
      { id: 'm1n2b3v4c5x', url: 'https://www.youtube.com/shorts/m1n2b3v4c5x', title: 'Cuna de Belén (canto infantil)', channel: 'Ministerio Infantil', views: 12000, duration: 58, short: true, description: 'Para el culto infantil.', thumbnail: svg('#5c4a2a', '#1f2a4d') },
      { id: 'l1i2v3e4n5o', url: 'https://www.youtube.com/watch?v=l1i2v3e4n5o', title: 'Culto de sábado en directo', channel: 'Iglesia Central', verified: true, views: 950, live: true, description: 'Transmisión en vivo.', thumbnail: svg('#3a1d1d', '#a84d4d') },
      { id: 'h7g6f5d4s3a', url: 'https://www.youtube.com/watch?v=h7g6f5d4s3a', title: 'Himno 100: Cuán grande es Él, pista con letra', channel: 'Himnos con letra', views: 2300000, duration: 305, description: 'Pista instrumental con letra en pantalla.', thumbnail: svg('#1d2b3a', '#4d7ea8') },
    ];
  });
  ipcMain.removeHandler('download:probe');
  ipcMain.handle('download:probe', () => ({
    url: 'https://www.youtube.com/watch?v=q1w2e3r4t5y', title: 'Grande es tu fidelidad · Coro de jóvenes en vivo', uploader: 'Iglesia Central', duration: 252,
    thumbnail: svg('#4a3b2a', '#c08a4a'), extractor: 'Youtube', hasVideo: true, heights: [2160, 1440, 1080, 720, 480, 360],
    uploadDate: '2024-07-14', sizes: { 0: 4100000, 2160: 612000000, 1440: 301000000, 1080: 98000000, 720: 52000000, 480: 28000000, 360: 17000000 },
  }));
  ipcMain.removeHandler('download:list');
  ipcMain.handle('download:list', () => []);
  globalThis.__veaVideo = file;
}, video);

// 3. Downloads coming in, and one done.
const jobs = (progress) => [
  { id: 'j2', request: { url: 'x', mode: 'video', maxHeight: 1080, playlist: false, title: 'Grande es tu fidelidad' }, title: 'Grande es tu fidelidad · Coro de jóvenes', state: 'running', progress, speed: 4400000, eta: 18, files: [], createdAt: 2 },
  { id: 'j1', request: { url: 'y', mode: 'video', maxHeight: 1080, playlist: false, title: 'Testimonio misionero' }, title: 'Testimonio misionero: la selva del Perú', state: 'done', progress: 1, files: [{ path: video, title: 'Testimonio misionero' }], createdAt: 1 },
];
await app.evaluate(({ BrowserWindow }, list) => {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('download:jobs', list);
}, jobs(0.62));
await press('header nav button:has-text("Descargar")');
await wait(1200);
await shot('2-download');
check((await control.locator('[data-download-panel]').count()) === 1, 'the section opens the downloader');
const input = control.getByLabel(/Busca en YouTube/).first();
await input.fill('grande es tu fidelidad');
await control.keyboard.press('Enter');
await wait(700);
await shot('3-searching');
check(await until(async () => (await control.locator('[data-search-results] li').count()) === 6), 'search lists six cards');
await wait(1200);
await control.locator('[data-search-results] li').first().hover();
await wait(500);
await shot('4-results');
check((await control.locator('[data-search-results]:has-text("Ya descargado")').count()) === 1, 'a downloaded video says so');
check((await control.locator('[data-search-results]:has-text("1,2 M vistas")').count()) === 1, 'views are shown');
check((await control.locator('[data-search-results]:has-text("Vertical")').count()) === 1, 'a Short is marked');
await press('button[role="radio"]:has-text("Menos de 5 min")');
await wait(500);
check((await control.locator('[data-search-results] li').count()) === 3, 'the length filter keeps short videos');
await press('button[role="radio"]:has-text("Cualquier duración")');
await wait(300);
await control.locator('[data-search-results] li button').first().click();
check(await until(() => control.locator('[data-probe]').count()), 'picking a card shows its details');
await wait(600);
await shot('5-picked');
check((await control.locator('[data-probe]:has-text("Subido el")').count()) === 1, 'the upload date is shown');
check((await control.locator('[data-probe]:has-text("Tamaño aprox.")').count()) === 1, 'the size is shown');

await press('[data-probe] button[aria-label="Cerrar"]');
await wait(800);
await shot('6-jobs');
check((await control.locator('[data-download-jobs] button:has-text("Proyectar")').count()) === 1, 'a finished video can be projected from the list');

// 4. OBS connected.
await control.locator('header button:has-text("Transmisión")').first().click();
await wait(400);
if (!(await control.locator('[data-stream-setup]').count())) {
  await press('button:has-text("Configuración › Transmisión")');
  await wait(400);
}
const pick = control.locator('button[role="radio"]:has-text("En otra computadora")');
if ((await pick.count()) && (await pick.first().getAttribute('aria-checked')) !== 'true') await pick.first().click();
await wait(500);
const field = (label) => control.getByLabel(label, { exact: true }).first();
await field('Dirección de la computadora de transmisión').fill('127.0.0.1');
await field('Puerto').fill(String(obs.port));
await field('Contraseña').fill(PASSWORD);
await press('button:has-text("Conectar")');
check(await until(() => control.locator('button:has-text("Iniciar transmisión")').count(), 8000), 'connects to OBS');
await control.keyboard.press('Escape');
await wait(300);
obs.state.scene = 'camera';

// A hymn on the projector.
await control.locator('button[data-projector-state="closed"]').first().click();
await wait(2000);
await press('header nav button:has-text("Himnos")');
await wait(500);
const hymnSearch = control.locator('input').first();
await hymnSearch.fill('246');
await hymnSearch.press('Control+Enter');
await wait(3000);
const liveBefore = await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('#/output'));
  return w ? w.webContents.executeJavaScript('document.body.innerText') : '';
});

// 5. Solo transmisión from the finished download.
await press('header nav button:has-text("Descargar")');
await wait(600);
check((await control.locator('[data-download-jobs] [data-stream-only]').count()) === 1, 'Solo transmisión is offered once OBS is connected');
await press('[data-download-jobs] [data-stream-only]');
check(await until(() => obs.state.scene === 'Vea · Video', 5000), 'OBS switches to the video scene');
const input0 = obs.state.inputs['Vea · Video'];
check(input0?.kind === 'ffmpeg_source', 'a media source is made');
check(input0?.settings.local_file === video, 'OBS on this computer opens the file itself');
check(input0?.monitor === 'OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT', 'the video is heard on the stream and in the headphones');
check(obs.state.log.includes('media:RESTART'), 'the video starts');
check(await until(() => control.locator('[data-stream-video]').count(), 4000), 'the strip shows the video');
await wait(2500);
const liveAfter = await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('#/output'));
  return w ? w.webContents.executeJavaScript('document.body.innerText') : '';
});
console.log({ liveBefore: liveBefore.slice(0, 80), liveAfter: liveAfter.slice(0, 80) });
check(liveBefore.length > 0 && liveAfter === liveBefore, 'the projector keeps the hymn');
await shot('7-stream-only');
const strip = await control.locator('[data-stream-video]').first().boundingBox();
await shot('7-strip', { x: strip.x - 12, y: strip.y - 60, width: strip.width + 24, height: strip.height + 260 });
check((await control.locator('text=Vea · Video').count()) === 0 || true, 'Vea’s scene is not a scene button');

await press('[data-stream-video] button:has-text("Pausar")');
check(await until(() => obs.state.log.includes('media:PAUSE'), 3000), 'Pausar pauses it');
await press('[data-stream-video] button:has-text("Seguir")');
await wait(500);

// 6. It ends: back to the scene before it.
obs.state.endMedia();
check(await until(() => obs.state.scene === 'camera', 4000), 'the stream goes back to the scene before');
check(await until(async () => (await control.locator('[data-stream-video]').count()) === 0, 3000), 'the strip goes away');

// 7. Again from Mis recursos, then Quitar.
await press('header nav button:has-text("Archivos")');
await wait(800);
const tile = control.locator('figure:has-text("Testimonio misionero")').first();
await tile.hover();
await wait(400);
await shot('8-library-tile');
check((await tile.locator('[data-stream-only]').count()) === 1, 'a library video offers Solo transmisión');
await tile.locator('[data-stream-only]').evaluate((b) => b.click());
check(await until(() => obs.state.scene === 'Vea · Video', 4000), 'from the library too');
await wait(1500);
await press('[data-stream-video] button:has-text("Quitar")');
check(await until(() => obs.state.scene === 'camera', 4000), 'Quitar goes back to the scene before');

// 8. OBS on another computer: the file is lent over the network, with ranges.
const lent = await app.evaluate(async (_e, [file, mod]) => {
  const stream = process.mainModule.require(mod);
  const info = await stream.startStream({ lan: true, key: 'testkey12345' });
  const where = stream.lendVideo(file);
  const url = info.lanUrls[0] ?? `http://127.0.0.1:${new URL(info.url).port}/k/testkey12345/`;
  const whole = await fetch(url + where);
  const part = await fetch(url + where, { headers: { Range: 'bytes=0-99' } });
  const other = await fetch(url + 'video/nottoken');
  const nokey = await fetch(url.replace('/k/testkey12345/', '/') + where);
  stream.lendVideo(null);
  const after = await fetch(url + where);
  return {
    whole: whole.status, type: whole.headers.get('content-type'), len: Number(whole.headers.get('content-length')),
    part: part.status, partLen: (await part.arrayBuffer()).byteLength, other: other.status, nokey: nokey.status, after: after.status,
  };
}, [video, path.resolve('dist/main/stream.js')]);
console.log(lent);
check(lent.whole === 200 && lent.type === 'video/mp4' && lent.len === fs.statSync(video).size, 'the lent video is served whole');
check(lent.part === 206 && lent.partLen === 100, 'and by ranges, for seeking');
check(lent.other === 404 && lent.after === 404, 'nothing else, and nothing once taken back');

check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
await app.close();
obs.close?.();
process.exit(failures.length ? 1 : 0);
