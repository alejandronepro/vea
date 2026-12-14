// Screenshots of Ajustes › Transmisión › Salida para OBS with the network on,
// for the before/after page. The cloud runs Linux, which has no firewall
// button, so in the "after" run the main process answers as Windows would:
// first blocked (someone cancelled the prompt), then fixed.
// Usage: node .devtools/firewall-shots.mjs <out-dir> [before]
import fs from 'fs';
import os from 'os';
import path from 'path';
import { _electron as electron } from 'playwright-core';

const out = process.argv[2] ?? '/tmp/firewall-shots';
const before = process.argv[3] === 'before';
const lang = process.env.SHOT_LANG ?? 'es';
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-fw-'));
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));
const control = app.windows().find((w) => !w.url().includes('#/output'));
await control.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
const errors = [];
control.on('pageerror', (e) => errors.push(e.message));

if (!before) {
  await app.evaluate(({ ipcMain }, platform) => {
    let state = { platform, state: 'blocked' };
    ipcMain.removeHandler('firewall:status');
    ipcMain.removeHandler('firewall:repair');
    ipcMain.handle('firewall:status', () => state);
    ipcMain.handle('firewall:repair', async () => {
      await new Promise((r) => setTimeout(r, 1500));
      state = { platform, state: 'open' };
      return { result: 'done', info: state };
    });
  }, process.env.SHOT_PLATFORM ?? 'win');
}

// The Transmisión tab asks where OBS is; then its setup is in Ajustes.
await control.locator('nav button:has-text("Transmisión"), header button:has-text("Transmisión")').first().click();
await control.waitForTimeout(400);
await control.click('button:has-text("En otra computadora")');
await control.waitForTimeout(500);
await control.locator('button:has-text("Configuración")').first().click();
await control.waitForTimeout(600);
const box = control.locator('section:has(> header h2:has-text("Salida para OBS"))');
await box.locator('[role="switch"]').first().click();
await control.waitForTimeout(800);
await box.locator('[role="switch"]').nth(1).click();
await control.waitForTimeout(1500);
await box.scrollIntoViewIfNeeded();
await control.waitForTimeout(300);

const shot = async (name) => {
  await control.screenshot({ path: `${out}/${name}-page.png` });
  await box.screenshot({ path: `${out}/${name}.png` });
};
if (before) {
  await shot('before');
} else {
  await control.waitForSelector('[data-firewall="blocked"]');
  await shot('after-1-blocked');
  await control.click('button:has-text("Configurar firewall de nuevo")');
  await control.waitForTimeout(400);
  await shot('after-2-waiting');
  await control.waitForSelector('[data-firewall="open"]');
  await control.waitForTimeout(300);
  await shot('after-3-done');
}
console.log(errors.length ? `page errors: ${errors.join(' | ')}` : 'no page errors');
await app.close();
