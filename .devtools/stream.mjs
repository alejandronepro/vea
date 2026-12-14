// Livestream lower thirds: turn on the OBS page, follow a hymn and a passage,
// put up a name card, and look at the page OBS would load.
// Usage: node .devtools/stream.mjs <out-dir>
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { _electron as electron } from 'playwright-core';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const out = process.argv[2] ?? '/tmp/stream-shots';
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-stream-'));
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));

const windows = app.windows();
const control = windows.find((w) => !w.url().includes('#/output'));
const errors = [];
for (const win of windows) {
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  win.on('response', (r) => r.status() >= 400 && console.log(`  (${r.status()} ${r.url()})`));
}
const failures = [];
const expect = (ok, what) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

// The page OBS loads, over a stand-in for the camera.
const browser = await chromium.launch();
const obs = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const obsShot = async (name) => {
  await obs.waitForTimeout(900);
  await obs.screenshot({ path: `${out}/${name}.png` });
};
const band = () => obs.frameLocator('iframe').locator('.lt-layer.lt-on').last();

// The tab and the setup: Transmisión in the title rail, and Ajustes › Transmisión.
const openTab = async () => {
  await control.click('header nav button:has-text("Transmisión")');
  await control.waitForTimeout(400);
};
const openSetup = async () => {
  await control.click('[aria-label="Configuración"]');
  await control.locator('nav button:has-text("Transmisión")').last().click();
  await control.waitForTimeout(400);
};
await openTab();
await control.screenshot({ path: `${out}/1-off.png` });
expect((await control.locator('text=OBS todavía no recibe los rótulos.').count()) === 1, 'tab says the band is not served yet');
await openSetup();
await control.screenshot({ path: `${out}/1b-setup.png` });

await control.click('button[role="switch"][aria-label="Servir los rótulos en esta computadora"]');
await control.waitForTimeout(800);
const url = (await control.locator('code').first().innerText()).trim();
expect(/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url), `OBS address shown (${url})`);

await obs.setContent(`<body style="margin:0;background:
  radial-gradient(ellipse 30% 45% at 50% 60%, #8a6a52 0%, transparent 70%),
  radial-gradient(ellipse 60% 40% at 50% 100%, #3b2a20 0%, transparent 80%),
  linear-gradient(180deg,#4b4038,#2a221d)">
  <iframe src="${url}" style="border:0;width:1920px;height:1080px;background:transparent" allowtransparency></iframe></body>`);
await obs.waitForTimeout(1500);
expect((await band().count()) === 0, 'band empty with nothing on screen');

// A hymn: title card first, then the stanza.
await control.click('button:has-text("Himnos")');
await control.locator('input').first().fill('246');
await control.waitForTimeout(400);
await control.click('button:has-text("Enviar")');
await control.waitForTimeout(1500);
await openTab();
await obsShot('2-obs-hymn-title');
const title = await band().innerText().catch(() => '');
expect(/Himno 246/.test(title), `hymn title card on the stream (${title.replace(/\n/g, ' / ')})`);

await control.locator('body').click({ position: { x: 5, y: 300 } }).catch(() => {});
await control.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
await control.keyboard.press('ArrowRight');
await control.waitForTimeout(800);
await obsShot('3-obs-hymn-stanza');
await control.screenshot({ path: `${out}/3-control-hymn.png` });
const lyrics = await band().innerText().catch(() => '');
expect(lyrics.split('\n').length >= 3, `stanza lyrics on the stream (${lyrics.split('\n').length} lines)`);

// Black empties the band.
await control.keyboard.press('b');
await control.waitForTimeout(700);
expect((await band().count()) === 0, 'Black empties the band');
await control.keyboard.press('b');

// A passage.
await control.keyboard.press(`${mod}+k`);
await control.waitForTimeout(400);
await control.keyboard.type('juan 3:16');
await control.waitForTimeout(800);
await control.keyboard.press('Enter');
await control.waitForTimeout(1500);
await control.screenshot({ path: `${out}/4-control-verse.png` });
if (await control.locator('.fixed.inset-0.z-50').count()) await control.keyboard.press('Escape');
await obsShot('4-obs-verse');
const verse = await band().innerText().catch(() => '');
expect(/Juan 3:16/i.test(verse), `verse on the stream (${verse.slice(0, 60).replace(/\n/g, ' / ')}…)`);

// A name card wins over the passage.
await openTab();
await control.fill('input[aria-label="Nombre"]', 'Pr. Daniel Rodríguez');
await control.fill('input[aria-label="Cargo o tema"]', 'Predicador · “Una esperanza viva”');
await control.waitForTimeout(400);
await control.screenshot({ path: `${out}/5-control-draft.png` });
await control.click('button:has-text("Guardar")');
await control.click('button:has-text("Enviar nombre")');
await control.waitForTimeout(600);
await control.screenshot({ path: `${out}/6-control-card.png` });
await obsShot('6-obs-card');
const card = await band().innerText().catch(() => '');
expect(card.includes('Daniel Rodríguez'), 'name card on the stream');

await control.click('button:has-text("Quitar nombre")');
await control.waitForTimeout(800);
expect(/Juan 3:16/i.test(await band().innerText().catch(() => '')), 'taking the name off goes back to the passage');

// Another computer on the network: a keyed address, and nothing without the key.
await openSetup();
await control.click('button[role="switch"][aria-label="Permitir desde otra computadora de la red"]');
await control.waitForTimeout(1000);
const codes = await control.locator('code').allInnerTexts();
const lanUrl = codes.find((c) => /\/k\/[a-z0-9]+\/$/.test(c.trim()))?.trim();
expect(!!lanUrl || codes.length === 1, `network address shown (${lanUrl ?? 'no network in this container'})`);
if (lanUrl) {
  const ok = await fetch(lanUrl).then((r) => r.status).catch((e) => String(e));
  expect(ok === 200, `streaming PC loads the keyed address (${ok})`);
  const bare = lanUrl.replace(/k\/[a-z0-9]+\/$/, '');
  const denied = await fetch(bare).then((r) => r.status).catch((e) => String(e));
  expect(denied === 403, `network address without the key is refused (${denied})`);
  await obs.goto('about:blank');
  await obs.setContent(`<body style="margin:0;background:linear-gradient(180deg,#4b4038,#2a221d)"><iframe src="${lanUrl}" style="border:0;width:1920px;height:1080px"></iframe></body>`);
  await obs.waitForTimeout(1500);
  expect((await band().innerText().catch(() => '')).includes('Juan 3:16') || (await band().count()) > 0, 'band reaches the streaming PC');
}
await control.screenshot({ path: `${out}/7-control-lan.png` });

// Templates.
await openTab();
for (const [label, file] of [['Claro', 'claro'], ['Franja', 'franja'], ['Mínimo', 'minimo']]) {
  await control.click(`button[aria-pressed]:has-text("${label}")`);
  await control.click('button:has-text("Momento de oración")');
  await control.click('button:has-text("Enviar nombre")');
  await obsShot(`8-obs-card-${file}`);
  await control.click('button:has-text("Quitar nombre")');
  await obsShot(`8-obs-verse-${file}`);
}
await control.click('button:has-text("Momento de oración")');
await control.screenshot({ path: `${out}/9-control-templates.png` });
await control.click('button[aria-pressed]:has-text("Clásico")');

console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'no console errors');
await browser.close();
await app.close();
fs.rmSync(profile, { recursive: true, force: true });
process.exit(failures.length || errors.length ? 1 : 0);
