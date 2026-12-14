// The 0.1.36 simplicity changes on a fresh install at laptop size: first
// steps, Transmisión's one question, the Teléfono dialog, the Añadir menu,
// the screen settings in words and the search word.
//   xvfb-run node .devtools/simplify-after.mjs <out> <profile>
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
const [out, profile] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3500));
const c = app.windows().find((w) => !w.url().includes('#/output'));
await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  w.unmaximize(); w.setSize(1366, 768); w.center();
});
const errors = [];
c.on('pageerror', (e) => errors.push(e.message));
c.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
const failures = [];
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) failures.push(what); };
const wait = (ms = 800) => c.waitForTimeout(ms);
const shot = async (n) => { await wait(); await c.screenshot({ path: `${out}/${n}.png` }); console.log('shot', n); };

await shot('a-first-run');
const create = c.locator('button:has-text("Nuevo programa")').first();
const box = await create.boundingBox();
const bar = await c.evaluate(() => innerHeight - 64);
check(box && box.y + box.height < bar, `"Nuevo programa" is above the bottom bar (${box?.y})`);
check(await c.locator('text=Primeros pasos').isVisible(), 'first steps show on a new install');
check(await c.locator('header button:has-text("Buscar")').isVisible(), 'search says Buscar');
check(await c.locator('header button:has-text("Teléfono")').isVisible(), 'the Teléfono button is in the title bar');

await c.locator('nav button:has-text("Transmisión")').first().click();
await shot('b-stream');
check(await c.locator('text=¿Transmiten el culto en vivo?').isVisible(), 'Transmisión asks one question first');
check(!(await c.locator('text=Dirección de la computadora de transmisión').isVisible()), 'no address form before setup');

await c.locator('header button:has-text("Teléfono")').click();
await shot('c-phone-pick');
await c.locator('button:has-text("Pasar diapositivas desde mi teléfono")').click();
await wait(2000);
await shot('c-phone-remote');
check(await c.locator('[role="dialog"] [role="img"] svg, [role="dialog"] svg').first().isVisible().catch(() => false), 'the remote code shows in the dialog');
await c.locator('button:has-text("Atrás")').click();
await c.locator('button:has-text("Recibir archivos o la pantalla")').click();
await wait(2000);
await shot('c-phone-share');
await c.keyboard.press('Escape');
await wait(400);

await c.locator('nav button:has-text("Archivos")').first().click();
await c.locator('button[aria-haspopup="menu"]').first().click();
await shot('d-add-menu');
await c.keyboard.press('Escape');

await c.locator('[aria-label="Configuración"]').click();
await c.locator('nav.rule-r button', { hasText: 'Pantalla' }).first().click();
// Taller for this one shot, so the sliders show under the sticky preview.
const size = (h) => app.evaluate(({ BrowserWindow }, h) => {
  BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output')).setSize(1366, h);
}, h);
await size(1000);
await wait(600);
await c.evaluate(() => document.evaluate("//*[text()='Espacio en los bordes']", document, null, 9, null).singleNodeValue.scrollIntoView({ block: 'center' }));
await shot('e-type');
await size(768);
check(!(await c.evaluate(() => /\d rem|\d px|#[0-9A-F]{6}/.test(document.body.innerText))), 'no rem, px or hex codes on Pantalla');

await c.locator('nav.rule-r button', { hasText: 'Control remoto' }).first().click();
await shot('f-remote-settings');

// "No transmitimos" puts the tab away; Ajustes brings it back.
await c.locator('nav button:has-text("Transmisión")').first().click();
await c.locator('button:has-text("No transmitimos")').click();
await wait(600);
check(!(await c.locator('header nav button:has-text("Transmisión")').isVisible()), 'the tab hides');
await shot('g-hidden');
await c.locator('[aria-label="Configuración"]').click();
await c.locator('nav.rule-r button', { hasText: 'Transmisión' }).first().click();
await shot('g-settings-stream');
await c.locator('[role="switch"][aria-label="Mostrar la pestaña Transmisión"]').click();
await wait(400);
check(await c.locator('header nav button:has-text("Transmisión")').isVisible(), 'Ajustes brings the tab back');

// Picking where OBS is opens the steps and the tab turns into the controls.
await c.locator('header nav button:has-text("Transmisión")').click();
await c.locator('button:has-text("En esta computadora")').first().click();
await wait(600);
await c.locator('header nav button:has-text("Transmisión")').click();
await shot('h-stream-here');
check(await c.locator('text=Rótulos').first().isVisible(), 'after the choice the tab shows the lower thirds');

console.log('ERRORS:', errors.length ? JSON.stringify(errors.slice(0, 6)) : 'none');
await app.close();
process.exit(failures.length ? 1 : 0);
