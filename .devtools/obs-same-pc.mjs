// OBS on the same computer as Vea, against a stand-in OBS on localhost:4455.
// Picks "En esta computadora", connects by itself once the password is in,
// keeps the lower thirds off the network, shows OBS's CPU under the monitors,
// and switching to "En otra computadora" brings back the address and the USB tool.
// Usage: node .devtools/obs-same-pc.mjs <out-dir>
// With BEFORE=1 it connects by hand to localhost and only takes the screenshots.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { _electron as electron } from 'playwright-core';
import { startFakeObs } from './fixtures/fake-obs.mjs';

const out = process.argv[2] ?? '/tmp/obs-same-pc-shots';
const before = process.env.BEFORE === '1';
fs.mkdirSync(out, { recursive: true });
const SCENES = ['Cámara', 'Púlpito', 'Anuncios'];
const PASSWORD = 'iglesia123';

const obs = await startFakeObs({ port: 4455, password: PASSWORD, scenes: SCENES });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-obs-here-'));
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));
const control = app.windows().find((w) => !w.url().includes('#/output'));
await control.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
const errors = [];
for (const win of app.windows()) {
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
}
const failures = [];
const expect = (ok, what) => {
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
const openSetup = async () => {
  // The Transmisión tab's own link goes straight to its steps in Ajustes.
  await control.locator('header button:has-text("Transmisión")').first().click();
  await control.waitForTimeout(300);
  await control.click('button:has-text("Configuración › Transmisión")');
  await control.waitForTimeout(400);
};
const closeSetup = async () => {
  await control.click('[aria-label="Configuración"]');
  await control.waitForTimeout(400);
};
// Fields are real <label for>s, so they are found by name.
const field = (label) => control.getByLabel(label, { exact: true }).first();

if (before) {
  await openSetup();
  await field('Dirección de la computadora de transmisión').fill('localhost');
  await field('Contraseña').fill(PASSWORD);
  await control.locator('button:has-text("Conectar")').first().click();
  await control.waitForTimeout(2000);
  await control.screenshot({ path: `${out}/before-2-connected.png` });
  await closeSetup();
  obs.state.cpu = 86;
  await control.waitForTimeout(4000);
  await control.screenshot({ path: `${out}/before-3-home.png` });
  await app.close();
  obs.stop();
  process.exit(0);
}

// 1. Nothing chosen yet: the Transmisión tab asks only the question.
await control.locator('header button:has-text("Transmisión")').first().click();
await control.waitForTimeout(400);
expect((await control.locator('button:has-text("En esta computadora")').count()) === 1, 'asks where OBS is');
expect((await control.locator('button:has-text("En otra computadora")').count()) === 1, 'offers another computer');
expect((await control.locator('text=Dirección de la computadora de transmisión').count()) === 0, 'no address field before choosing');
await control.screenshot({ path: `${out}/after-1-choice.png` });

// 2. Same computer: picking it shows the steps right in the tab. Vea tries localhost straight away; OBS wants a password.
await control.click('button:has-text("En esta computadora")');
await control.waitForTimeout(600);
expect((await control.locator('text=Dirección de la computadora de transmisión').count()) === 0, 'no address field on this computer');
expect((await control.locator('button:has-text("Buscar OBS en la red")').count()) === 0, 'no network search on this computer');
expect((await control.locator('button:has-text("Preparar OBS aquí")').count()) === 1, 'offers to prepare OBS here');
expect((await control.locator('button:has-text("Guardar herramienta de preparación")').count()) === 0, 'no USB tool on this computer');
expect((await control.locator('text=Abrir OBS junto con Vea').count()) === 1, 'offers to open OBS with Vea');
await control.click('button:has-text("Cambiar")');
await field('Contraseña').fill(PASSWORD);
expect(await until(() => control.locator('button:has-text("Iniciar transmisión")').count()), 'connects to localhost once the password is in');
// Connected, the tab runs the stream; the rest of the steps are in Ajustes.
expect((await control.locator('[data-stream-setup]').count()) === 0, 'the tab leaves setup once OBS answers');
await openSetup();
await control.waitForTimeout(300);
await control.screenshot({ path: `${out}/after-2-here.png` });

// 3. Lower thirds into scenes: served on this computer only.
const overlay = control.locator('section:has(> header > h2:text-is("Rótulos en las escenas"))');
await overlay.locator('button:has-text("Aplicar en OBS")').click();
const has = (scene) => (obs.state.items[scene] ?? []).some((i) => i.sourceName === 'Vea · Rótulos');
expect(await until(() => has('Cámara')), 'lower thirds added');
const url = obs.state.inputs['Vea · Rótulos']?.settings.url ?? '';
expect(/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url), `lower thirds from localhost (${url})`);
const lanToggle = control.locator('text=Permitir desde otra computadora de la red');
expect((await lanToggle.count()) === 0, 'no network option for the lower thirds');
await overlay.scrollIntoViewIfNeeded();
await control.waitForTimeout(300);
await control.screenshot({ path: `${out}/after-3-overlay.png` });

// 4. Under the monitors: OBS's CPU, amber when high.
await closeSetup();
obs.state.cpu = 86;
const cpu = control.locator('text=CPU 86 %');
expect(await until(() => cpu.count(), 8000), 'shows OBS CPU under the monitors');
expect(((await cpu.first().getAttribute('class')) ?? '').includes('text-stage'), 'amber above 80 %');
await control.screenshot({ path: `${out}/after-4-home.png` });

// 5. Another computer: the address and the USB tool come back, and Vea lets go of localhost.
await openSetup();
await control.click('button[role="radio"]:has-text("En otra computadora")');
await control.waitForTimeout(600);
expect((await field('Dirección de la computadora de transmisión').count()) === 1, 'address field on another computer');
expect((await control.locator('button:has-text("Guardar herramienta de preparación")').count()) === 1, 'USB tool on another computer');
expect(await until(() => control.locator('span:text-is("Sin conectar")').count()), 'disconnects from localhost');
await control.screenshot({ path: `${out}/after-5-other.png` });

await app.close();
obs.stop();
const real = errors.filter((e) => !/Autoplay|favicon|net::ERR/.test(e));
expect(real.length === 0, `no console errors${real.length ? `: ${real.join(' | ')}` : ''}`);
console.log(failures.length ? `\n${failures.length} failed` : '\nall passed');
process.exit(failures.length ? 1 : 0);
