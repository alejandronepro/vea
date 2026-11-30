// Stream controls that stay in view: the strip under the monitor header
// (preview, meters, scenes, Stop) while a hymn is up, and the Transmisión
// controls popped out into their own window and docked back.
// Usage: node .devtools/stream-dock.mjs <out-dir>
// With BEFORE=1 it only takes the screenshots that exist on a build without the pop-out.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { _electron as electron } from 'playwright-core';
import { startFakeObs } from './fixtures/fake-obs.mjs';

const out = process.argv[2] ?? '/tmp/dock-shots';
const before = process.env.BEFORE === '1';
fs.mkdirSync(out, { recursive: true });

const PASSWORD = 'iglesia123';
const obs = await startFakeObs({
  password: PASSWORD,
  scenes: ['Cámara', 'Cámara + letra', 'Pantalla completa', 'Anuncios'],
});

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-dock-'));
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));

const control = app.windows().find((w) => !w.url().includes('#/output'));
const errors = [];
const watch = (win) => {
  // The sample hymn has no recording in a dev checkout; that 404 is not this test's business.
  win.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
};
app.windows().forEach(watch);
const failures = [];
const expect = (ok, what) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const until = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};

const openTab = async () => {
  await control.click('header nav button:has-text("Transmisión")');
  await control.waitForTimeout(400);
};

// Connect OBS once, in Ajustes › Transmisión.
// Before OBS has a place, Ajustes has no Transmisión section: the tab asks
// first, and picking there opens the steps in Ajustes.
const openSetup = async (where = 'En otra computadora') => {
  await control.locator('header button:has-text("Transmisión")').first().click();
  await control.waitForTimeout(400);
  const welcome = control.locator(`button:not([role="radio"]):has-text("${where}")`);
  if (await welcome.count()) {
    await welcome.first().click();
    await control.waitForTimeout(600);
    return;
  }
  await control.click('button:has-text("Ajustes › Transmisión")');
  await control.waitForTimeout(400);
  const pick = control.locator(`button[role="radio"]:has-text("${where}")`);
  if ((await pick.count()) && (await pick.getAttribute('aria-checked')) !== 'true') await pick.click();
  await control.waitForTimeout(400);
};
await openSetup();
// Fields are real <label for>s, so they are found by name.
const field = (label) => control.getByLabel(label, { exact: true }).first();
await field('Dirección de la computadora de transmisión').fill('127.0.0.1');
await field('Puerto').fill(String(obs.port));
await field('Contraseña').fill(PASSWORD);
await control.locator('button:has-text("Conectar")').first().click();
expect(await until(() => control.locator('span:text-is("Conectado")').count()), 'connects to OBS');
await control.keyboard.press('Escape');
await control.waitForTimeout(300);

// A hymn on the projector, and the stream up.
await control.click('button:has-text("Himnario")');
await control.locator('input').first().fill('246');
await control.waitForTimeout(400);
await control.click('button:has-text("Enviar")');
await control.waitForTimeout(1200);
const bar = control.locator('div:has(> div > span:text-is("OBS"))').first();
await bar.locator('button:has-text("Iniciar transmisión")').click();
// 0.1.45 checks first; the dialog's red button starts it.
await control.locator('[data-preflight] button:has-text("Iniciar transmisión")').click();
expect(await until(() => obs.state.streaming), 'stream starts from the strip');
await control.locator('button[aria-pressed]:has-text("Cámara + letra")').first().click();
await control.waitForTimeout(2500);
await control.screenshot({ path: `${out}/1-home.png` });

if (!before) {
  expect(await until(() => bar.locator('img').count()), 'strip shows the stream preview');
  expect((await bar.locator('text=Mic/Aux').count()) === 1, 'strip shows the audio meters');
  await bar.locator('[aria-label="Silenciar Mic/Aux"]').click();
  expect(await until(() => obs.state.audio.find((a) => a.name === 'Mic/Aux')?.muted), 'mute from the strip');
  await bar.locator('[aria-label="Activar sonido Mic/Aux"]').click();
  await until(() => !obs.state.audio.find((a) => a.name === 'Mic/Aux')?.muted);
}

await openTab();
await control.screenshot({ path: `${out}/2-tab.png` });

if (!before) {
  const [pop] = await Promise.all([
    app.waitForEvent('window'),
    control.click('button:has-text("Abrir en ventana")'),
  ]);
  watch(pop);
  await pop.waitForLoadState();
  await pop.setViewportSize({ width: 1000, height: 720 }).catch(() => {});
  expect(await until(() => pop.locator('button[aria-pressed]:has-text("Anuncios")').count()), 'pop-out shows the scenes');
  await pop.locator('button[aria-pressed]:has-text("Anuncios")').first().click();
  expect(await until(() => obs.state.scene === 'Anuncios'), `scene from the pop-out switches OBS (${obs.state.scene})`);
  expect(
    await until(() => control.locator('text=Los controles de la transmisión están en otra ventana.').count()),
    'tab says the controls are in another window',
  );
  await pop.waitForTimeout(1500);
  await pop.screenshot({ path: `${out}/3-popout.png` });
  await control.screenshot({ path: `${out}/4-tab-while-popped.png` });

  // A clicker pressed while the pop-out has focus still drives the slides.
  await pop.locator('body').click({ position: { x: 5, y: 700 } });
  await pop.keyboard.press('ArrowRight');
  expect(await until(() => control.locator('text=/2\\/9/').count()), 'arrow key in the pop-out advances the slide');

  await pop.close();
  expect(await until(() => control.locator('button:has-text("Abrir en ventana")').count()), 'closing the window docks the controls back');
  await control.screenshot({ path: `${out}/5-tab-docked.png` });
}

if (errors.length) console.log(`console errors:\n  ${errors.join('\n  ')}`);
await app.close();
obs.stop();
if (failures.length || errors.length) process.exit(1);
