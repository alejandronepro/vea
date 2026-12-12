// 0.1.66: darker Clásico with a background slider, animated designs and
// entrances, scenes with the main ones big on top, and the ready-made cards
// out of "Más opciones". Against a stand-in OBS with a real church's scenes.
// Usage: node .devtools/lower-thirds-0166.mjs <out-dir>
// With BEFORE=1 it only takes the matching screenshots (for main).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { _electron as electron, chromium } from 'playwright-core';
import { startFakeObs } from './fixtures/fake-obs.mjs';

const out = process.argv[2] ?? '/tmp/lt-0166';
const before = process.env.BEFORE === '1';
fs.mkdirSync(out, { recursive: true });

const obs = await startFakeObs({
  password: 'iglesia123',
  scenes: ['camera', 'camera / projector', 'camera / small projector', 'camera zoomed', 'projector', 'bullon', 'video'],
  audio: ['Mic/Aux', 'Camera'],
});
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-lt-'));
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
const column = (heading) =>
  c.evaluate((heading) => {
    const h = [...document.querySelectorAll('h2')].find((e) => e.textContent.trim() === heading);
    let el = h;
    while (el && !(el.classList.contains('gap-3') && el.classList.contains('flex-col'))) el = el.parentElement;
    el ??= h.parentElement;
    el.scrollIntoView({ block: 'start' });
    const r = el.getBoundingClientRect();
    return { x: Math.max(0, r.x - 8), y: Math.max(0, r.y - 8), width: r.width + 16, height: Math.min(r.height + 16, innerHeight - r.y) };
  }, heading);
const clipShot = async (name, heading) => {
  await c.waitForTimeout(250);
  const clip = await column(heading);
  await c.waitForTimeout(250);
  await c.screenshot({ path: `${out}/${name}.png`, clip: await column(heading) });
  return clip;
};

// Connect from the tab.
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
await c.waitForTimeout(1500);

// 1. Scenes.
await clipShot('1-scenes', 'Escenas');
await c.screenshot({ path: `${out}/0-tab.png` });
if (!before) {
  const top = await c.locator('[data-scene-top] button').evaluateAll((els) => els.map((e) => e.title));
  console.log('top', top.join(' | '));
  expect(JSON.stringify(top) === JSON.stringify(['camera', 'camera / projector', 'projector']), 'camera, camera/projector, projector guessed as main scenes');
  await c.click('[data-pin-edit]');
  await c.waitForTimeout(300);
  await clipShot('1b-scenes-edit', 'Escenas');
  await c.locator('[data-scene-board] li button:has-text("camera zoomed")').click();
  await c.click('[data-pin-edit]');
  await c.waitForTimeout(300);
  const top2 = await c.locator('[data-scene-top] button').evaluateAll((els) => els.map((e) => e.title));
  expect(top2.length === 4 && top2[3] === 'camera zoomed', 'pinning adds a main scene');
  expect(obs.state.scene === 'camera', 'arranging never switched the stream');
  await clipShot('1c-scenes-pinned', 'Escenas');
  await c.locator('[data-scene-top] button[title="projector"]').click();
  expect(await until(() => obs.state.scene === 'projector'), 'a big tile switches the scene');
  await c.waitForTimeout(500);
  await clipShot('1d-scenes-projector', 'Escenas');
}

// 2. A name card, and the look.
await c.locator('input[aria-label="Nombre"]').first().fill('Pr. Daniel Rodríguez').catch(() => {});
await c.locator('button:has-text("Predicador")').first().click().catch(() => {});
await c.locator('button:has-text("Enviar nombre")').first().click().catch(() => {});
await c.waitForTimeout(800);
await clipShot('2-lower-thirds', 'Rótulos');
expect((await c.locator('h3:has-text("Ideas para escribir")').count()) === 1, 'ideas visible without Más opciones');
await c.click('button:has-text("Más opciones")');
await c.waitForTimeout(800);
await c.evaluate(() => document.querySelector('[aria-expanded="true"]')?.scrollIntoView({ block: 'start' }));
await c.waitForTimeout(800);
await c.screenshot({ path: `${out}/3-more.png` });

// 3. The page OBS loads, over a stand-in camera picture.
const info = await c.evaluate(() => window.vea.streamInfo());
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const obsShot = async (name, wait = 900) => {
  await page.goto(info.url);
  await page.addStyleTag({ content: 'html{background:radial-gradient(circle at 30% 35%,#c9a77a,#6b4f36 45%,#2b2119 80%)}' });
  await page.waitForSelector('.lt-layer');
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${out}/${name}.png` });
};
await obsShot('4-obs-current');
if (!before) {
  // Clásico at its new default, then the background slider at both ends.
  const slider = c.locator('#lt-opacity');
  for (const v of ['50', '100']) {
    await slider.evaluate((el, v) => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, v);
    await c.waitForTimeout(400);
    await obsShot(`4-obs-clasico-${v}`);
  }
  await c.click('button:has-text("Usar el del diseño")');
  for (const style of ['destello', 'cinta']) {
    await c.click(`[data-style="${style}"]`);
    await c.waitForTimeout(300);
    for (const ms of [150, 350, 550, 750, 1400]) await obsShot(`5-obs-${style}-${ms}`, ms);
  }
  await c.click(`[data-style="clasico"]`);
  await c.click('[data-motion] button:has-text("Barrido")');
  await c.waitForTimeout(300);
  for (const ms of [100, 250, 1200]) await obsShot(`6-obs-barrido-${ms}`, ms);
  await c.click('[data-motion] button:has-text("Subir")');
  await c.click(`[data-style="cinta"]`);
  await c.waitForTimeout(1600);
  await c.screenshot({ path: `${out}/3b-more-cinta.png` });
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
