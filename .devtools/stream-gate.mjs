// The Transmisión tab cannot be skipped past its setup: until OBS answers,
// the tab is the setup steps, and leaving them does not reveal the lower
// thirds and scenes. Once OBS connects, the tab runs the stream.
//   xvfb-run node .devtools/stream-gate.mjs <out-dir>
// With BEFORE=1 it only takes the matching screenshots (for main).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { _electron as electron } from 'playwright-core';
import { startFakeObs } from './fixtures/fake-obs.mjs';

const out = process.argv[2] ?? '/tmp/stream-gate';
const before = process.env.BEFORE === '1';
fs.mkdirSync(out, { recursive: true });

const obs = await startFakeObs({ password: 'iglesia123', scenes: ['Cámara', 'Pantalla completa'] });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-gate-'));
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));
const c = app.windows().find((w) => !w.url().includes('#/output'));
await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((b) => !b.webContents.getURL().includes('#/output'));
  w.unmaximize();
  w.setContentSize(1366, 768);
});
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
const shot = async (name) => {
  await c.waitForTimeout(600);
  await c.screenshot({ path: `${out}/${name}.png` });
  console.log('shot', name);
};
const tab = (name) => c.locator(`header button:has-text("${name}")`).first().click();
const lowerThirds = () => c.locator('text=Seguir la pantalla').count();

// 1. First visit.
await tab('Transmisión');
await shot('1-first');

// 2. Pick "En otra computadora".
await c.click('button:has-text("En otra computadora")');
await shot('2-picked');
expect((await c.locator('[data-stream-setup] [data-setup-step]').count()) === 3, 'the three steps stay in the tab');

// 3. Walk away without connecting, then come back.
await c.keyboard.press('Escape');
await tab('Himnario');
await c.waitForTimeout(400);
await tab('Transmisión');
await shot('3-back-unconnected');
expect((await c.locator('[data-stream-setup]').count()) === 1, 'back on the tab, the setup is still there');
expect((await lowerThirds()) === 0, 'no lower thirds before OBS is connected');

// 4. Connect.
const conn = c.locator('section:has-text("Conexión con OBS")').last();
await conn.locator('input').nth(0).fill('127.0.0.1');
await conn.locator('input').nth(1).fill(String(obs.port));
await conn.locator('input').nth(2).fill('iglesia123');
await conn.locator('button:has-text("Conectar")').first().click();
expect(await until(() => c.locator('button:has-text("Iniciar transmisión")').count()), 'connecting opens the stream controls');
await shot('4-connected');
expect((await lowerThirds()) > 0, 'lower thirds once OBS is connected');

// 5. Ready is remembered: with OBS gone, the tab keeps its controls.
await c.evaluate(() => window.vea.obsDisconnect());
await c.waitForTimeout(800);
expect((await c.locator('[data-stream-setup]').count()) === 0, 'a later disconnect does not send the tab back to setup');
await shot('5-disconnected');

if (errors.length) failures.push(`page errors: ${errors.join(' | ')}`);
await app.close();
await obs.close?.();
if (!before) console.log(failures.length ? `${failures.length} FAILED` : 'all ok');
process.exit(failures.length ? 1 : 0);
