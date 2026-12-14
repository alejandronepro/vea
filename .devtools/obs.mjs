// OBS remote control against a stand-in OBS: connect (wrong password, then
// right), scene buttons, automatic scenes for a hymn and for black, and start
// and stop the stream.
// Usage: node .devtools/obs.mjs <out-dir>
// With BEFORE=1 it only takes the screenshots that exist on a build without OBS.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { _electron as electron } from 'playwright-core';
import { startFakeObs } from './fixtures/fake-obs.mjs';

const out = process.argv[2] ?? '/tmp/obs-shots';
const before = process.env.BEFORE === '1';
fs.mkdirSync(out, { recursive: true });

const PASSWORD = 'iglesia123';
const obs = await startFakeObs({
  password: PASSWORD,
  scenes: ['Cámara', 'Cámara + letra', 'Pantalla completa', 'Anuncios'],
});

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-obs-'));
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));

const windows = app.windows();
const control = windows.find((w) => !w.url().includes('#/output'));
const errors = [];
for (const win of windows) {
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
}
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

const sendHymn = async (n) => {
  await control.click('button:has-text("Himnos")');
  await control.locator('input').first().fill(String(n));
  await control.waitForTimeout(400);
  await control.click('button:has-text("Enviar")');
  await control.waitForTimeout(1200);
};
const openMessages = async (tab) => {
  await control.click('button:has-text("Anuncios")');
  await control.click(`button[role="tab"]:has-text("${tab}")`);
  await control.waitForTimeout(400);
};
// The Transmisión tab, and its setup in Ajustes.
const openTab = async () => {
  await control.click('header nav button:has-text("Transmisión")');
  await control.waitForTimeout(400);
};
const openSetup = async (where = 'En otra computadora') => {
  await control.locator('header button:has-text("Transmisión")').first().click();
  await control.waitForTimeout(400);
  // Until OBS answers, the tab is the setup; after that it is in Ajustes.
  if (!(await control.locator('[data-stream-setup]').count())) {
    await control.click('button:has-text("Configuración › Transmisión")');
    await control.waitForTimeout(400);
  }
  const pick = control.locator(`button[role="radio"]:has-text("${where}")`);
  if ((await pick.count()) && (await pick.first().getAttribute('aria-checked')) !== 'true') await pick.first().click();
  await control.waitForTimeout(600);
};

if (before) {
  await sendHymn(246);
  await control.screenshot({ path: `${out}/before-home.png` });
  await openMessages('Transmisión');
  await control.screenshot({ path: `${out}/before-messages.png` });
  await app.close();
  obs.stop();
  process.exit(0);
}

await openTab();
await control.screenshot({ path: `${out}/0-tab-empty.png` });
await openSetup();
await control.screenshot({ path: `${out}/1-obs-empty.png` });

// Fields are real <label for>s, so they are found by name.
const field = (label) => control.getByLabel(label, { exact: true }).first();
await field('Dirección de la computadora de transmisión').fill('127.0.0.1');
await field('Puerto').fill(String(obs.port));
await field('Contraseña').fill('equivocada');
await control.click('button:has-text("Conectar")');
expect(await until(() => control.locator('text=OBS rechazó la contraseña').count()), 'wrong password is reported');
await control.screenshot({ path: `${out}/2-obs-wrong-password.png` });

await field('Contraseña').fill(PASSWORD);
await control.locator('button:has-text("Conectar")').first().click();
expect(await until(() => control.locator('span:text-is("Conectado"), button:has-text("Iniciar transmisión")').count()), 'connects with the right password');
await control.screenshot({ path: `${out}/2b-setup-connected.png` });
await openTab();
expect(await until(() => control.locator('button[aria-pressed]:has-text("Cámara + letra")').count()), 'scene buttons listed');

// A scene by hand.
await control.locator('button[aria-pressed]:has-text("Pantalla completa")').first().click();
expect(await until(() => obs.state.scene === 'Pantalla completa'), `scene button switches OBS (${obs.state.scene})`);

// Automatic scenes: hymn → Cámara + letra, black → Cámara.
await control.click('[data-auto-switch] button[role="switch"]');
await control.click('[data-auto-choose]');
const pick = async (label, scene) => {
  await control.locator(`label:has-text("${label}") [data-select]`).click();
  await control.locator('[data-select-list] [role=option]').filter({ hasText: new RegExp(`^${scene.replace(/[+]/g, '\\+')}$`) }).first().click();
};
await pick('Pantalla vacía o en negro', 'Cámara');
await pick('Himno', 'Cámara + letra');
await pick('Pasaje bíblico', 'Cámara + letra');
await control.waitForTimeout(300);
await control.screenshot({ path: `${out}/3-obs-connected.png` });
await control.keyboard.press('Escape');
await control.waitForTimeout(300);

await sendHymn(246);
expect(await until(() => obs.state.scene === 'Cámara + letra'), `hymn switches to Cámara + letra (${obs.state.scene})`);

await control.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
await control.keyboard.press('b');
expect(await until(() => obs.state.scene === 'Cámara'), `black switches to Cámara (${obs.state.scene})`);
await control.keyboard.press('b');
expect(await until(() => obs.state.scene === 'Cámara + letra'), `back from black, hymn scene again (${obs.state.scene})`);

// A slide change inside the same hymn leaves a hand-picked scene alone.
await control.locator('button[aria-pressed]:has-text("Anuncios")').first().click();
await until(() => obs.state.scene === 'Anuncios');
await control.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
await control.keyboard.press('ArrowRight');
await control.waitForTimeout(800);
expect(obs.state.scene === 'Anuncios', `next stanza keeps the hand-picked scene (${obs.state.scene})`);

// Start the stream from the bar beside the projector button.
const bar = control.locator('div:has(> div > span:text-is("OBS"))').first();
expect((await bar.count()) === 1, 'OBS bar shown under the monitor header');
await bar.locator('button:has-text("Iniciar transmisión")').click();
// 0.1.45 checks first; the dialog's red button starts it.
await control.locator('[data-preflight] button:has-text("Iniciar transmisión")').click();
expect(await until(() => obs.state.streaming), 'Start stream starts OBS');
expect(await until(() => bar.locator('text=Transmitiendo').count()), 'bar says Transmitiendo');
await control.waitForTimeout(2300);
const timer = (await bar.locator('.num').first().innerText().catch(() => '')).trim();
expect(/^0:00:0[1-9]$/.test(timer), `timer runs (${timer})`);
await control.locator('button[aria-pressed]:has-text("Cámara + letra")').first().click();
await control.waitForTimeout(400);
await control.screenshot({ path: `${out}/4-home-streaming.png` });
await openTab();
expect(await until(() => control.locator('header nav button:has-text("Transmisión") .lamp').count()), 'tab shows a lamp while streaming');
await control.screenshot({ path: `${out}/5-obs-streaming.png` });
// The tab shows all of it already, so the strip steps aside there.
expect((await bar.count()) === 0, 'strip is hidden on the Transmisión tab');
await control.click('header nav button:has-text("Himnos")');
await control.waitForTimeout(300);

// Stop asks twice.
await bar.locator('button:has-text("Detener")').click();
await control.waitForTimeout(300);
expect(obs.state.streaming, 'one press does not stop the stream');
await control.screenshot({ path: `${out}/6-stop-confirm.png` });
await bar.locator('button:has-text("¿Detener?")').click();
expect(await until(() => !obs.state.streaming), 'second press stops the stream');
expect(await until(() => bar.locator('button:has-text("Iniciar transmisión")').count()), 'bar offers Start again');

// OBS goes away and comes back: Vea reconnects by itself.
obs.stop();
expect(await until(() => control.locator('text=OBS sin conexión').count(), 3000), 'losing OBS is shown');
const again = await startFakeObs({ port: obs.port, password: PASSWORD, scenes: ['Cámara', 'Cámara + letra'] });
expect(await until(() => bar.locator('button:has-text("Iniciar transmisión")').count(), 9000), 'reconnects when OBS is back');
again.stop();

console.log(`requests: ${obs.state.log.filter((l) => !l.startsWith('GetStreamStatus')).join(', ')}`);
if (errors.length) console.log(`console errors:\n  ${errors.join('\n  ')}`);
await app.close();
if (failures.length || errors.length) process.exit(1);
