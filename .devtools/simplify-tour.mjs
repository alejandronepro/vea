// Shoots every surface of a fresh install at 1366×768 for a simplicity review.
//   xvfb-run node .devtools/simplify-tour.mjs <out> <profile>
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
const [out, profile] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3500));
const control = app.windows().find((w) => !w.url().includes('#/output'));
await app.evaluate(({ BrowserWindow }) => {
  const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  c.unmaximize(); c.setSize(1366, 768); c.center();
});
const wait = (ms = 800) => control.waitForTimeout(ms);
const shot = async (name) => {
  await wait();
  await control.screenshot({ path: `${out}/${name}.png` });
  const text = await control.evaluate(() => document.body.innerText);
  fs.writeFileSync(`${out}/${name}.txt`, text);
  console.log('shot', name);
};
const tryc = async (s) => { try { await control.locator(s).first().click({ timeout: 2500 }); return true; } catch { console.log('miss', s); return false; } };
await shot('00-first-run');
for (const [n, label] of [['01-himnario', 'Himnario'], ['02-biblia', 'Biblia'], ['03-recursos', 'Recursos'], ['04-mensajes', 'Mensajes'], ['05-transmision', 'Transmisión']]) {
  await tryc(`nav button:has-text("${label}")`);
  await shot(n);
}
await tryc('nav button:has-text("Anuncios")');
await tryc('main button:has-text("Cuenta regresiva")');
await shot('04b-countdown');
await tryc('nav button:has-text("Archivos")');
for (const b of ['Recibir', 'Compartir', 'Agregar', 'Descargar', 'Efectos']) {
  if (await tryc(`main button:has-text("${b}")`)) { await shot(`03-${b}`); await control.keyboard.press('Escape'); await wait(400); }
}
await tryc('[aria-label="Configuración"]');
for (const [i, s] of ['General', 'Pantalla', 'Himnario y Biblia', 'Control remoto', 'Transmisión', 'Datos y copias'].entries()) {
  await tryc(`aside button:has-text("${s}"), nav button:has-text("${s}")`);
  await shot(`10-settings-${i}`);
  await control.mouse.wheel(0, 2000); await shot(`10-settings-${i}b`);
}
await app.close();
