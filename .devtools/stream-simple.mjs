// The 0.1.45 streaming simplifications against a stand-in OBS: the top bar at
// laptop widths, Ajustes › Transmisión as three steps, the band served by
// itself once OBS connects (with a one-press fix when no scene carries it),
// Diseño and Ideas behind "Más opciones", automatic scenes guessed from the
// scene names, and the check before going live.
// Usage: node .devtools/stream-simple.mjs <out-dir>
// With BEFORE=1 it only takes the matching screenshots (for main).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { _electron as electron } from 'playwright-core';
import { startFakeObs } from './fixtures/fake-obs.mjs';

const out = process.argv[2] ?? '/tmp/stream-simple';
const before = process.env.BEFORE === '1';
fs.mkdirSync(out, { recursive: true });

const obs = await startFakeObs({
  password: 'iglesia123',
  scenes: ['Cámara', 'Cámara + letra', 'Pantalla completa', 'Anuncios'],
});
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-ss-'));
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));
const c = app.windows().find((w) => !w.url().includes('#/output'));
const errors = [];
c.on('pageerror', (e) => errors.push(e.message));
const failures = [];
const expect = (ok, what) => {
  if (before) return;
  if (!ok) failures.push(what);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};
const size = (width, height = 900) => app.evaluate(({ BrowserWindow }, [w, h]) => {
  const win = BrowserWindow.getAllWindows().find((b) => !b.webContents.getURL().includes('#/output'));
  win.unmaximize();
  win.setContentSize(w, h);
}, [width, height]);
const shot = (name) => c.screenshot({ path: `${out}/${name}.png` });
const tab = (name) => c.locator(`header button:has-text("${name}")`).first().click();
/** The biggest scrolling area, scrolled by `by` pixels (or to the top with 0). */
const scroll = (by) =>
  c.evaluate((by) => {
    const el = [...document.querySelectorAll('*')]
      .filter((e) => e.scrollHeight > e.clientHeight + 20 && getComputedStyle(e).overflowY !== 'visible' && e.clientWidth > 500)
      .sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
    if (el) el.scrollTop = by === 0 ? 0 : el.scrollTop + by;
  }, by);

// 1. The top bar, where "Transmisión" ran into "Teléfono".
for (const width of [1440, 1280]) {
  await size(width);
  await c.waitForTimeout(500);
  await c.screenshot({ path: `${out}/1-bar-${width}.png`, clip: { x: 0, y: 0, width, height: 52 } });
  const overlap = await c.evaluate(() => {
    const tabs = [...document.querySelectorAll('header nav button')].map((b) => b.getBoundingClientRect());
    const phone = [...document.querySelectorAll('header button')].find((b) => b.textContent.includes('Teléfono'));
    const right = phone?.getBoundingClientRect().left ?? Infinity;
    return Math.max(...tabs.map((r) => r.right)) > right;
  });
  expect(!overlap, `tabs clear of Teléfono at ${width}px`);
}
await size(1440);
await c.waitForTimeout(400);

// 2. Ajustes › Transmisión, before and after picking "En otra computadora".
await tab('Transmisión');
await c.waitForTimeout(400);
await c.click('button:has-text("En otra computadora")');
await c.waitForTimeout(800);
await scroll(0);
await shot('2-settings-a');
await scroll(800);
await c.waitForTimeout(200);
await shot('2-settings-b');
expect((await c.locator('[data-setup-step]').count()) === 3, 'setup shows three numbered steps');
expect((await c.locator('[data-setup-step="1"][data-done="true"]').count()) === 1, 'step 1 ticked once OBS place is chosen');
expect(!(await c.locator('h2:has-text("Salida para OBS")').isVisible().catch(() => false)), 'band addresses folded away');

// 3. Connect from the tab.
await tab('Transmisión');
await c.waitForTimeout(600);
await scroll(0);
const conn = c.locator('section:has-text("Conexión con OBS")').last();
await conn.locator('input').nth(0).fill('127.0.0.1');
await conn.locator('input').nth(1).fill(String(obs.port));
await conn.locator('input').nth(2).fill('iglesia123');
await conn.locator('button:has-text("Conectar")').first().click();
await until(() => c.locator('button:has-text("Iniciar transmisión")').count());
await c.waitForTimeout(1500);
await shot('3-tab-connected');
expect(!(await c.locator('text=OBS todavía no recibe los rótulos').count()), 'band is served without a trip to Ajustes');
expect(await c.locator('[data-band-notice]').count(), 'tab says no scene carries the band yet');
expect(!(await c.locator('[data-design-dialog]').count()), 'design waits behind the Diseño button');

if (!before) {
  await c.click('[data-band-notice] button:has-text("Ponerlos en todas las escenas")');
  expect(await until(() => c.locator('[data-band-notice]').count().then((n) => n === 0)), 'one press puts the band in the scenes');
  const carried = Object.values(obs.state.items).every((items) => items.some((i) => i.sourceName === 'Vea · Rótulos'));
  expect(carried, 'every OBS scene now has the band');
  await c.waitForTimeout(400);
  await shot('3b-tab-band-in-scenes');
  await c.click('[data-design-open]');
  await c.waitForTimeout(400);
  await shot('4-more-open');
  expect(await c.locator('[data-design-dialog]').count(), 'Diseño opens the design');
  await c.keyboard.press('Escape');
  await c.waitForTimeout(300);
}

// 5. Automatic scenes.
await scroll(0);
await c.waitForTimeout(200);
await scroll(500);
await c.waitForTimeout(200);
await shot('5-auto-off');
await c.click('[data-auto-switch] button[role="switch"]');
await c.waitForTimeout(500);
await c.click('[data-auto-choose]');
await c.waitForTimeout(400);
await shot('5-auto-on');
if (!before) {
  const values = await c.locator('[data-auto-scenes] [data-select]').evaluateAll((els) => els.map((e) => e.dataset.value));
  console.log('guessed', values.join(' | '));
  expect(
    JSON.stringify(values) === JSON.stringify(['Cámara', 'Cámara + letra', 'Cámara + letra', 'Pantalla completa', 'Anuncios']),
    'automatic scenes guessed from the names',
  );
}
await c.keyboard.press('Escape');
await c.waitForTimeout(300);

// 6. Going live.
await scroll(0);
await c.locator('button:has-text("Iniciar transmisión")').first().click();
await c.waitForTimeout(1500);
await shot('6-start');
if (!before) {
  expect(await c.locator('[data-preflight]').count(), 'start asks the check first');
  expect(await until(() => c.locator('[data-check="sound"][data-ok="true"]').count()), 'check hears the microphone');
  expect(await until(() => c.locator('[data-check="dest"][data-ok="true"]').count()), 'check sees the stream key');
  expect(!obs.state.streaming, 'not streaming until confirmed');
  await c.waitForTimeout(800);
  await shot('6-start');
  await c.locator('[data-preflight] button:has-text("Iniciar transmisión")').click();
  expect(await until(() => obs.state.streaming), 'confirm starts the stream');
}
await c.waitForTimeout(2000);
await tab('Himnario');
await c.waitForTimeout(800);
await shot('7-home-streaming');

console.log(errors.length ? `page errors: ${errors.join(' | ')}` : 'no page errors');
await app.close();
obs.stop?.();
if (failures.length) {
  console.log(`${failures.length} failed`);
  process.exit(1);
}
process.exit(0);
