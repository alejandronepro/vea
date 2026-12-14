// The lower thirds keep working when Vea's address changes between services.
// OBS keeps the address it was given when the scenes were picked; a new IP
// from the router or another port left it on a dead page. Vea now points the
// source at its current address every time OBS connects.
// Usage: node .devtools/obs-stale-band.mjs
import fs from 'fs';
import os from 'os';
import path from 'path';
import { _electron as electron } from 'playwright-core';
import { startFakeObs } from './fixtures/fake-obs.mjs';

const PASSWORD = 'iglesia123';
const SOURCE = 'Vea · Rótulos';
const obs = await startFakeObs({ port: 4455, password: PASSWORD, scenes: ['Cámara', 'Púlpito'] });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-stale-band-'));
const failures = [];
const expect = (ok, what) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const until = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};
const launch = async () => {
  const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
  await app.firstWindow();
  await new Promise((r) => setTimeout(r, 2500));
  const control = app.windows().find((w) => !w.url().includes('#/output'));
  await control.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  return { app, control };
};
const url = () => obs.state.inputs[SOURCE]?.settings.url ?? '';

// 1. Set up once: OBS on this computer, band in a scene.
let { app, control } = await launch();
await control.locator('header button:has-text("Transmisión")').first().click();
await control.waitForTimeout(400);
await control.click('button:has-text("En esta computadora")');
await control.waitForTimeout(600);
await control.click('button:has-text("Cambiar")');
await control.getByLabel('Contraseña', { exact: true }).first().fill(PASSWORD);
expect(await until(() => control.locator('button:has-text("Iniciar transmisión")').count()), 'connects');
await control.click('button:has-text("Configuración › Transmisión")').catch(() => {});
await control.waitForTimeout(400);
const overlay = control.locator('section:has(> header > h2:text-is("Rótulos en las escenas"))');
await overlay.locator('button:has-text("Aplicar en OBS")').click();
expect(await until(() => /^http:\/\/127\.0\.0\.1:\d+\/$/.test(url())), `band added (${url()})`);
const good = url();
await app.close();

// 2. Between services the address OBS has goes stale.
obs.state.inputs[SOURCE].settings.url = 'http://192.168.1.250:4317/k/oldkey123/';

// 3. Next service: Vea connects by itself and puts OBS back on the live address.
({ app, control } = await launch());
expect(await until(() => url() === good, 12000), `OBS source repointed (${url()})`);
const page = await fetch(url()).then((r) => r.status).catch(() => 0);
expect(page === 200, `band page answers (${page})`);
await app.close();
obs.stop();
if (failures.length) {
  console.log(`\n${failures.length} failed`);
  process.exit(1);
}
console.log('\nall passed');
