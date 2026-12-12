// 0.1.71: animated lower thirds only (entrance and exit), the preview kept in
// view while the look changes, main scenes big in the right pane too, a
// compact sound card and one switch for automatic leveling in OBS.
// Usage: node .devtools/stream-0171.mjs <out-dir>
// With BEFORE=1 it only takes the matching screenshots (for main).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { _electron as electron, chromium } from 'playwright-core';
import { startFakeObs } from './fixtures/fake-obs.mjs';

const out = process.argv[2] ?? '/tmp/st-0171';
const before = process.env.BEFORE === '1';
fs.mkdirSync(out, { recursive: true });

const obs = await startFakeObs({
  password: 'iglesia123',
  scenes: ['camera', 'camera / projector', 'camera / small projector', 'camera zoomed', 'projector', 'bullon', 'video'],
  audio: ['Mic/Aux', 'Vea · Rótulos', 'Camera', 'Browser 2'],
});
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-69-'));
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
const until = async (fn, ms = 6000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};
await app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((b) => !b.webContents.getURL().includes('#/output'));
  win.unmaximize();
  win.setContentSize(1440, 1000);
});
const tab = (name) => c.locator(`header button:has-text("${name}")`).first().click();
const box = (sel) =>
  c.evaluate((sel) => {
    const el = typeof sel === 'string' && sel.startsWith('h2:') ?
      [...document.querySelectorAll('h2')].find((e) => e.textContent.trim() === sel.slice(3))?.closest('section,div.flex-col') :
      document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.max(0, r.x - 8), y: Math.max(0, r.y - 8), width: r.width + 16, height: Math.min(r.height + 16, innerHeight - Math.max(0, r.y - 8)) };
  }, sel);

await tab('Transmisión');
await c.waitForTimeout(600);
await c.click('button:has-text("En otra computadora")').catch(() => {});
await c.waitForTimeout(600);
await tab('Transmisión');
await c.waitForTimeout(400);
const conn = c.locator('section:has-text("Conexión con OBS")').last();
await conn.locator('input').nth(0).fill('127.0.0.1');
await conn.locator('input').nth(1).fill(String(obs.port));
await conn.locator('input').nth(2).fill('iglesia123');
await conn.locator('button:has-text("Conectar")').first().click();
await until(() => c.locator('button:has-text("Iniciar transmisión")').count());
await c.waitForTimeout(1200);
await c.click('[data-band-notice] button').catch(() => {});
await c.waitForTimeout(1500);

// 1. Sound card.
const sound = c.locator('section:has(h2:has-text("Sonido de la transmisión"))').first();
await sound.scrollIntoViewIfNeeded();
await c.waitForTimeout(300);
await sound.screenshot({ path: `${out}/1-sound.png` });
if (!before) {
  await c.click('[data-obs-audio] button[role="switch"]');
  const filtered = () => Object.entries(obs.state.filters ?? {}).filter(([, list]) => list.length === 2).map(([name]) => name);
  expect(await until(() => filtered().length === 3), 'leveling adds two filters to each source with sound');
  console.log('levelled', filtered().join(' | '));
  expect(!filtered().includes('Vea · Rótulos'), 'the lower thirds are left alone');
  expect(await until(() => c.locator('[data-leveling="on"]').count()), 'the switch reads back on from OBS');
  const kinds = (obs.state.filters['Mic/Aux'] ?? []).map((f) => f.filterKind).join(',');
  expect(kinds === 'compressor_filter,limiter_filter', 'compressor, then limiter');
  await c.waitForTimeout(300);
  await sound.screenshot({ path: `${out}/1b-sound-levelled.png` });
}

// 2. Right pane strip on another tab.
await tab('Himnario');
await c.waitForTimeout(800);
const strip = await c.evaluate(() => {
  const el = document.querySelector('[data-strip-scenes]') ?? [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'camera zoomed')?.parentElement;
  const panel = el?.closest('aside') ?? el?.parentElement?.parentElement;
  const r = (panel ?? el).getBoundingClientRect();
  return { x: r.x, y: Math.max(0, r.y - 120), width: r.width, height: Math.min(r.height + 120, 1000 - Math.max(0, r.y - 120)) };
});
await c.screenshot({ path: `${out}/2-right-pane.png`, clip: strip });
if (!before) {
  const big = await c.locator('[data-strip-scenes] .grid button').evaluateAll((els) => els.map((e) => e.title));
  expect(JSON.stringify(big) === JSON.stringify(['camera', 'camera / projector', 'projector']), 'right pane shows the main scenes big');
}

// 3. Lower thirds: name up, options open, preview stays in view.
await tab('Transmisión');
await c.waitForTimeout(600);
await c.locator('input[aria-label="Nombre"]').first().fill('Pr. Daniel Rodríguez');
await c.locator('input[aria-label="Cargo o tema"]').first().fill('Predicador');
await c.click('button:has-text("Enviar nombre")');
await c.waitForTimeout(800);
await c.click('button:has-text("Más opciones")');
await c.waitForTimeout(500);
await c.evaluate(() => document.querySelector('#lt-opacity')?.scrollIntoView({ block: 'end' }));
await c.waitForTimeout(1200);
await c.screenshot({ path: `${out}/3-options.png`, clip: { x: 0, y: 52, width: 640, height: 948 } });
if (!before) {
  const visible = await c.evaluate(() => {
    const r = document.querySelector('[data-band-preview]').getBoundingClientRect();
    return r.top >= 0 && r.bottom < innerHeight && r.height > 80;
  });
  expect(visible, 'preview stays in view next to the options');
  expect((await c.locator('[data-style]').count()) === 6, 'six designs');
}

// 4. The page OBS loads: each design's entrance and exit.
const info = await c.evaluate(() => window.vea.streamInfo());
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const open = async () => {
  await page.goto(info.url);
  await page.addStyleTag({ content: 'html{background:radial-gradient(circle at 30% 35%,#c9a77a,#6b4f36 45%,#2b2119 80%)}' });
};
const at = async (name, ms, t0) => {
  const wait = t0 + ms - Date.now();
  if (wait > 0) await page.waitForTimeout(wait);
  await page.screenshot({ path: `${out}/${name}.png`, clip: { x: 0, y: 480, width: 900, height: 240 } });
};
const styles = before ? [] : ['clasico', 'cinta', 'doble', 'franja', 'claro', 'minimo'];
if (before) {
  await open();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/4-obs.png`, clip: { x: 0, y: 480, width: 900, height: 240 } });
}
for (const style of styles) {
  await c.click('button:has-text("Quitar nombre")').catch(() => {});
  await c.click(`[data-style="${style}"]`);
  await c.waitForTimeout(900);
  await open();
  await page.waitForTimeout(300);
  let t0 = Date.now();
  await c.click('button:has-text("Enviar nombre")');
  for (const ms of [120, 300, 500, 750, 1300]) await at(`5-${style}-in-${ms}`, ms, t0);
  t0 = Date.now();
  await c.click('button:has-text("Quitar nombre")');
  for (const ms of [80, 220, 380, 560]) await at(`5-${style}-out-${ms}`, ms, t0);
}
if (!before) {
  // A new name with the same design only changes the words.
  await c.click('button:has-text("Enviar nombre")');
  await page.waitForTimeout(1500);
  await c.locator('input[aria-label="Nombre"]').first().fill('Hna. Ana Martínez');
  await c.click('button:has-text("Actualizar")');
  expect(await until(() => page.evaluate(() => !!document.querySelector('.lt-swap'))), 'a new name with the same design swaps the words only');
  // The phone page shows the scenes too, keeps working.
}
await browser.close();

console.log(errors.length ? `page errors: ${errors.join(' | ')}` : 'no page errors');
await app.close();
obs.stop?.();
if (failures.length) {
  console.log(`${failures.length} failed`);
  process.exit(1);
}
process.exit(0);
