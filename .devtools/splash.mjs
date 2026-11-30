// The opening animation: frames while it plays, then the app once it is gone.
//
//   npm run build && node .devtools/splash.mjs /tmp/shots [profile]
//
// Checks that the overlay is gone after 2.5 s, that it never takes the
// pointer, and that it is not in the output window.
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const out = process.argv[2];
const profile = process.argv[3] ?? fs.mkdtempSync(path.join(os.tmpdir(), 'vea-splash-'));
fs.mkdirSync(out, { recursive: true });

const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
// Both windows start blank; the control one is the one whose route is not
// the output's once it has loaded.
let control;
for (let i = 0; i < 200 && !control; i++) {
  for (const w of app.windows()) {
    const url = w.url();
    if (url && !url.startsWith('about:') && !url.includes('#/output')) control = w;
  }
  if (!control) await new Promise((r) => setTimeout(r, 25));
}
if (!control) throw new Error('control window never loaded');
const errors = [];
control.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
control.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

const failures = [];
await control.waitForSelector('[data-splash]', { timeout: 3000 }).catch(() => {});
const t0 = Date.now();
const hadSplash = (await control.locator('[data-splash]').count()) > 0;
for (const at of [250, 900, 1350]) {
  await control.waitForTimeout(Math.max(0, at - (Date.now() - t0)));
  await control.screenshot({ path: `${out}/splash-${at}.png` });
}
if (hadSplash) {
  const pe = await control.locator('[data-splash]').evaluate((el) => getComputedStyle(el).pointerEvents).catch(() => 'gone');
  if (pe !== 'none' && pe !== 'gone') failures.push(`overlay takes the pointer (${pe})`);
}
await control.waitForTimeout(2500);
if ((await control.locator('[data-splash]').count()) > 0) failures.push('overlay still there after 2.5 s');
await control.screenshot({ path: `${out}/app.png` });
await control.screenshot({ path: `${out}/rail.png`, clip: { x: 0, y: 0, width: 360, height: 44 } });

for (const w of app.windows().filter((w) => w.url().includes('#/output'))) {
  if ((await w.locator('[data-splash]').count()) > 0) failures.push('splash in the output window');
}

console.log(JSON.stringify({ hadSplash, failures, errors }, null, 2));
await app.close();
process.exit(failures.length ? 1 : 0);
