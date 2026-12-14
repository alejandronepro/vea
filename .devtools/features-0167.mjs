// 0.1.67: a presentation's programa row appears at once with its progress,
// "Ver todas" opens a grid of every slide, the downloader searches YouTube,
// and the stream buttons in the right pane are a size up.
//   node .devtools/features-0167.mjs <shots dir>
// With BEFORE=1 it takes only the screenshots a 0.1.66 build can show.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { _electron as electron } from 'playwright-core';
import { startFakeObs } from './fixtures/fake-obs.mjs';

const out = process.argv[2] ?? '/tmp/shots-0167';
const before = process.env.BEFORE === '1';
fs.mkdirSync(out, { recursive: true });
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 60000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await wait(150);
  }
  return false;
};

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-home-'));
fs.copyFileSync(new URL('./fixtures/slides/sample.pptx', import.meta.url), path.join(home, 'Informe misionero.pptx'));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-0167-'));
const PASSWORD = 'iglesia123';
const obs = await startFakeObs({ password: PASSWORD, scenes: ['Púlpito', 'Diapositivas', 'Coro'] });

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
control.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
const press = (selector) => control.locator(selector).first().evaluate((b) => b.click());
const shot = (name) => control.screenshot({ path: `${out}/${name}.png` });

// 1. A PowerPoint dragged into a new programa.
await press('button:has-text("Himnos")');
await press('button:has-text("Nuevo programa")');
await wait(500);
await press('button:has-text("Archivos")');
await wait(400);
await press('button[aria-haspopup="menu"]');
await press('[role="menuitem"][title="Explorar el equipo"]');
await wait(900);
const source = control.locator('figure:has-text("Informe misionero")').first();
const target = control.locator('[data-cue-drop]');
const from = await source.boundingBox();
const to = await target.boundingBox();
await control.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
await control.mouse.down();
await control.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 4 });
await control.mouse.move(to.x + to.width / 2, to.y + to.height - 20, { steps: 12 });
await wait(200);
await control.mouse.up();
await wait(250);
await shot('1-dropped');
const rows = () => control.locator('[data-cue-drop] li');
if (!before) {
  check((await rows().count()) === 1, 'the presentation row is there at once');
  check((await control.locator('[data-deck-progress]').count()) === 1, 'the row shows its progress');
}
check(await until(async () => (await rows().count()) === 1 && (await control.locator('[data-deck-progress]').count()) === 0), 'the deck finishes');
await wait(400);
await shot('2-ready');

// 2. Send it and open "Ver todas".
await rows().first().locator('button').first().click();
await wait(1500);
await control.keyboard.press('ArrowRight');
await wait(600);
await shot('3-deck-live');
if (!before) {
  await press('[data-slide-grid-open]');
  await wait(1200);
  await shot('4-grid');
  check((await control.locator('[data-slide-grid] button').count()) >= 3, 'the grid shows every slide');
  await control.locator('[data-slide-grid] button').nth(2).click();
  await wait(800);
  check((await control.locator('[data-slide-grid]').count()) === 0, 'picking a slide closes the grid');
}

// 3. The downloader, searching for words.
// No downloader tools in a cloud container: main says they are ready.
await app.evaluate(({ ipcMain }) => {
  ipcMain.removeHandler('download:info');
  ipcMain.handle('download:info', () => ({ available: true, preparing: false, version: '2026.11.20', ffmpeg: true, folder: '/home/iglesia/Descargas/Vea' }));
});
if (!before) {
  // YouTube can't be reached from here: main answers the search with samples.
  await app.evaluate(({ ipcMain }) => {
    const svg = (a, b) =>
      'data:image/svg+xml;base64,' +
      Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/></svg>`).toString('base64');
    ipcMain.removeHandler('download:search');
    ipcMain.handle('download:search', () => [
      { id: 'a1', url: 'https://www.youtube.com/watch?v=a1', title: 'Grande es tu fidelidad · Coro de jóvenes', channel: 'Iglesia Central', duration: 252, thumbnail: svg('#4a3b2a', '#c08a4a') },
      { id: 'a2', url: 'https://www.youtube.com/watch?v=a2', title: 'Grande es tu fidelidad (pista con letra)', channel: 'Himnos con letra', duration: 228, thumbnail: svg('#1d2b3a', '#4d7ea8') },
      { id: 'a3', url: 'https://www.youtube.com/watch?v=a3', title: 'Great is thy faithfulness, choir', channel: 'Hymn Channel', duration: 302, thumbnail: svg('#2a3a2a', '#7aa86d') },
    ]);
  });
}
await press('button:has-text("Archivos")');
await wait(300);
if (await control.locator('button:has-text("Mis recursos")').count()) await press('button:has-text("Mis recursos")');
await wait(300);
await press('button:has-text("Descargar videos")');
await wait(1200);
await shot('5-download');
if (!before) {
  const input = control.getByLabel(/Busca en YouTube/).first();
  await input.fill('grande es tu fidelidad');
  await wait(300);
  await control.keyboard.press('Enter');
  check(await until(async () => (await control.locator('[data-search-results] li').count()) === 3, 5000), 'search lists results');
  await wait(800);
  await shot('6-search');
}

// 4. OBS connected and streaming: the strip in the right pane.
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
await press('button:has-text("Himnos")');
await wait(500);
await control.locator('div:has(> div > span:text-is("OBS"))').first().locator('button:has-text("Iniciar transmisión")').click();
await control.locator('[data-preflight] button:has-text("Iniciar transmisión")').click();
check(await until(() => obs.state.streaming, 5000), 'stream starts from the strip');
await wait(2000);
await shot('7-obs');
const pane = await control.locator('div:has(> div > span:text-is("OBS"))').first().boundingBox();
await control.screenshot({ path: `${out}/7-obs-strip.png`, clip: { x: pane.x - 8, y: pane.y - 50, width: pane.width + 16, height: pane.height + 330 } });

check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
await app.close();
obs.close?.();
process.exit(failures.length ? 1 : 0);
