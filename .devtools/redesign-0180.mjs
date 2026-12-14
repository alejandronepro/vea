// 0.1.80: the whole app redesigned. Preparar / Culto, one search, Hoy, program
// kinds for any day, Anuncios cards, letter looks in Configuración, plain words.
// Runs on main too, for "before":
//   xvfb-run node .devtools/redesign-0180.mjs <out> <profile>   (VEA_AFTER=1 to assert)
import { _electron as electron } from 'playwright-core';
import fs from 'fs';

const [out, profile] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 4000));
const control = app.windows().find((w) => !w.url().includes('#/output'));
const errors = [];
control.on('pageerror', (e) => errors.push(e.message));
const [W, H] = (process.env.VEA_SIZE ?? '1366x768').split('x').map(Number);
await app.evaluate(({ BrowserWindow }, [w, h]) => {
  const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  c.unmaximize(); c.setSize(w, h); c.center();
}, [W, H]);
const wait = (ms = 700) => control.waitForTimeout(ms);
const shot = async (name) => { await wait(); await control.mouse.move(2, 400); await control.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
const tryc = async (s, timeout = 2500) => { try { await control.locator(s).first().click({ timeout }); return true; } catch { console.log('miss', s); return false; } };
let failures = 0;
const after = process.env.VEA_AFTER === '1';
const expect = (ok, what) => { if (!after) return; console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) failures++; };
const count = (s) => control.locator(s).count();
const text = (s) => control.locator(s).first().innerText().catch(() => '');
const tab = async (chip, old) => (await count(`[data-chip="${chip}"]`)) ? tryc(`[data-chip="${chip}"]`) : tryc(`nav button:has-text("${old}")`);

// 1. Hoy, on a new install.
await shot('1-hoy-empty');
expect(await count('[data-mode-switch]') === 1, 'Preparar / Culto switch');
expect(await count('[data-home]') === 1, 'opens on Hoy');
expect(await count('[data-ready-check] [data-ready]') >= 2, 'readiness as cards');

// 2. A new program for a Wednesday: kinds as cards.
if (await count('[data-new-program]')) {
  await tryc('[data-new-program]');
  await shot('2-program-kinds');
  expect(await count('[data-program-kinds] [data-kind]') === 5, 'five kinds of program');
  await tryc('[data-kind="prayer"]');
  await shot('2b-program-when');
  await tryc('[data-create-program]');
  // And the Saturday service, with its headings.
  await tryc('[data-new-program]');
  await tryc('[data-kind="divine"]');
  await tryc('[data-create-program]');
} else {
  await tryc('button:has-text("Nuevo programa")');
  await control.keyboard.press('Enter');
}
await wait();

// 3. Himnos: hymn 55, previewed.
await tab('hymnal', 'Himnario');
await control.locator('main input').first().fill('55');
await control.keyboard.press('Enter');
await wait();
await shot('3-himno');
await tryc('button:has-text("Al programa")');

// 4. Biblia: Salmos 23.
await tab('bible', 'Biblia');
await control.locator('[data-verse-list] li').nth(0).click().catch(() => console.log('miss verse'));
await shot('4-biblia');
await tryc('button:has-text("Al programa")');

// 5. Avisos.
await tab('messages', 'Mensajes');
await control.locator('main textarea').first().fill('Bienvenidos a la casa de Dios');
await shot('5-avisos');
expect(await count('[data-avisos-kinds] [data-kind]') === 4, 'avisos kinds as cards');
await tryc('button:has-text("Al programa")');
await tab('home', 'Himnario');
await wait(4000);
await shot('6-hoy-ready');

// 7. Search for everything.
await control.keyboard.press('Control+k');
await control.keyboard.type('sal 23');
await shot('7-buscar');
await control.keyboard.press('Escape');

// 8. Ajustes › Pantalla.
await tryc('button[aria-label="Configuración"], button[aria-label="Configuración"]');
await tryc('nav button:has-text("Pantalla")');
await shot('8-ajustes');
expect(await count('[data-look-presets] [data-look]') === 4, 'four letter looks');
await tryc('[data-look="big"]');
await wait();
expect(await count('[data-look="big"][aria-pressed="true"]') === 1, 'picking a look applies it');
await tryc('[data-look="classic"]');

// 9. Culto: start the program.
await tryc('[data-projector-state]');
await wait(1500);
if (await count('[data-start-program]')) { await tab('home', 'Himnario'); await tryc('[data-start-program]'); }
else await tryc('[data-start-service]');
await wait(2000);
await control.keyboard.press('ArrowRight');
await wait(1200);
await shot('9-culto');
expect(await count('[data-layout="live"]') === 1, 'starting moves to Culto');
expect(await count('[data-tally="on"]') === 1, 'red frame on air');
const box = await control.locator('[data-live-controls]').first().boundingBox().catch(() => null);
expect(!!box && box.y + box.height <= H, 'controls fit on screen in Culto');

// 10. Back to Preparar mid-service, then Culto again.
if (await count('[data-mode="prep"]')) {
  await tryc('[data-mode="prep"]');
  await shot('10-preparar-live');
  expect(await count('[data-tally="on"]') === 1, 'still on air in Preparar');
  await tryc('[data-mode="live"]');
}

const over = await control.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
expect(!over, 'no sideways scroll');
console.log('errors', errors.length, errors.slice(0, 3));
if (after) console.log(failures ? `${failures} FAILED` : 'all passed');
await app.close();
process.exit(after && failures ? 1 : 0);
