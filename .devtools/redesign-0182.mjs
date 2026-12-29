// 0.1.82: the whole interface redrawn. Floating panes on a lit floor, a new
// typeface, cards with depth, sliding selections, and motion that says where
// things come from. Same places and same words as 0.1.81.
// Runs on main too, for "before":
//   xvfb-run -s "-screen 0 1440x900x24" node .devtools/redesign-0182.mjs <out> <profile>   (VEA_AFTER=1 to assert)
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

/** Out of Configuración or Transmisión, back to Hoy. Before 0.1.82 the only way out was a search. */
const home = async () => {
  if (await count('[data-chip="home"]')) return tryc('[data-chip="home"]');
  if (await count('[data-settings-back]')) await tryc('[data-settings-back]');
  else {
    await control.keyboard.press('Control+k');
    await control.keyboard.type('55');
    await wait(400);
    await control.keyboard.press('Enter');
    await wait(400);
    await control.keyboard.press('Escape');
  }
  await wait(300);
  return tryc('[data-chip="home"]');
};

// 1. Hoy, on a new install.
await shot('01-hoy-empty');
expect(await count('.pane') === 3, 'three floating panes in Preparar');
expect(await count('.app-floor') === 1, 'the lit floor');
const font = await control.evaluate(() => getComputedStyle(document.body).fontFamily);
expect(/Figtree/.test(font), `panel typeface (${font.slice(0, 30)})`);

// 2. A new program: kinds as cards, then its day.
await tryc('[data-new-program]');
await shot('02-program-kinds');
await tryc('[data-kind="divine"]');
await shot('03-program-when');
await tryc('[data-create-program]');
await wait();

// 3. Himnos: hymn 55, previewed.
await tab('hymnal', 'Himnario');
await shot('04-himnos-start');
await control.locator('main input').first().fill('55');
await control.keyboard.press('Enter');
await wait();
await shot('05-himno');
const chips = await control.locator('[data-library-chips]').evaluate((el) => el.scrollWidth <= el.clientWidth + 1).catch(() => null);
expect(chips === true, 'library tabs fit without scrolling');
await tryc('button:has-text("Al programa")');

// 4. Biblia: Salmos 23.
await tab('bible', 'Biblia');
await control.locator('[data-verse-list] li').nth(0).click().catch(() => console.log('miss verse'));
await shot('06-biblia');
await tryc('button:has-text("Al programa")');

// 5. Anuncios, and the countdown.
await tab('messages', 'Mensajes');
await control.locator('main textarea').first().fill('Bienvenidos a la casa de Dios');
await shot('07-anuncios');
await tryc('button:has-text("Al programa")');
if (await tryc('[data-avisos-kinds] [data-kind="timer"], button:has-text("Cuenta regresiva")')) await shot('08-cuenta-regresiva');

// 6. Archivos and Descargar.
await tab('assets', 'Recursos');
await shot('09-archivos');
await tab('downloads', 'Descargar');
await shot('10-descargar');

// 7. Hoy, with a program ready.
await tab('home', 'Himnario');
await wait(4000);
await shot('11-hoy-ready');

// 8. Search for everything.
await control.keyboard.press('Control+k');
await wait(500);
await control.keyboard.type('sal 23', { delay: 40 });
await shot('12-buscar');
await control.keyboard.press('Escape');

// 9. Teléfono.
if (await tryc('[data-phone-button]')) { await shot('13-telefono'); await control.keyboard.press('Escape'); }

// 10. Transmisión.
if (await tryc('[data-stream-button]')) {
  await shot('14-transmision');
  if (after) { await tryc('[data-stream-button]'); expect(await count('[data-library-chips]') === 1, 'pressing Transmisión again goes back'); }
}

// 12. Presentar: start the program.
await tryc('[data-projector-state]');
await wait(1500);
await tryc('[data-start-program]');
await wait(2000);
await control.keyboard.press('ArrowRight');
await wait(1200);
await shot('19-presentar');
expect(await count('[data-layout="live"]') === 1, 'starting moves to Presentar');
expect(await count('[data-tally="on"]') === 1, 'red frame on air');
expect(await count('.app-floor[data-onair="true"]') === 1, 'the floor turns warm on air');
const box = await control.locator('[data-live-controls]').first().boundingBox().catch(() => null);
expect(!!box && box.y + box.height <= H, 'controls fit on screen in Presentar');
if (await tryc('[data-slide-grid-open]')) { await shot('20-ver-todas'); await control.keyboard.press('Escape'); }
if (await tryc('[data-fondo-toggle]')) { await shot('21-fondo'); await tryc('[data-fondo-toggle]'); }

// 13. Back to Preparar mid-service.
await tryc('[data-mode="prep"]');
await tab('hymnal', 'Himnario');
await shot('22-preparar-live');
expect(await count('[data-tally="on"]') === 1, 'still on air in Preparar');

// 11. Configuración: Pantalla, then General in the light theme.
await tryc('button[aria-label="Configuración"]');
await tryc('nav button:has-text("Pantalla")');
await shot('15-config-pantalla');
await tryc('nav button:has-text("General")');
await shot('16-config-general');
expect(await count('[data-settings-back]') === 1, 'Configuración has a way back');
await tryc('button:has-text("Clara")');
await shot('17-config-clara');
// Before 0.1.82 there was no way back from here but a search.
if (await count('[data-settings-back]')) {
  await home();
  await shot('18-hoy-clara');
  await tryc('button[aria-label="Configuración"]');
  await tryc('nav button:has-text("General")');
}
await tryc('button:has-text("Oscura")');


const over = await control.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
expect(!over, 'no sideways scroll');
console.log('errors', errors.length, errors.slice(0, 3));
if (after) console.log(failures ? `${failures} FAILED` : 'all passed');
await app.close();
process.exit(after && failures ? 1 : 0);
