// Announcements ticker: write it, show it over a hymn, change it, take it off.
// Usage: node .devtools/ticker.mjs <out-dir> [user-data-dir]
import { _electron as electron } from 'playwright-core';

const out = process.argv[2];
const profile = process.argv[3];
const app = await electron.launch({ args: profile ? ['.', `--user-data-dir=${profile}`] : ['.'] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));

const windows = app.windows();
const control = windows.find((w) => !w.url().includes('#/output'));
const output = windows.find((w) => w.url().includes('#/output'));
const errors = [];
for (const win of windows) {
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
}
const shot = async (name) => {
  await control.waitForTimeout(1500);
  await control.screenshot({ path: `${out}/${name}.png` });
  if (output) await output.screenshot({ path: `${out}/${name}-out.png` });
};
const failures = [];
const expect = (ok, what) => { if (!ok) failures.push(what); console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };
const strip = () => output.locator('.ticker-crawl');

await control.click('button:has-text("Himnario")');
await control.locator('input').first().fill('246');
await control.waitForTimeout(400);
await control.click('button:has-text("Enviar")');

await control.click('button:has-text("Mensajes")');
await control.click('button[role="tab"]:has-text("Cinta de avisos")');
const box = control.locator('textarea[aria-label="Cinta de avisos"]');
await box.fill('Reunión de oración el miércoles a las 19:00\nCena de confraternidad el sábado');
await shot('t1-draft');
expect((await strip().count()) === 0, 'ticker stays off while drafting');

await control.click('button:has-text("Mostrar cinta")');
await shot('t2-on');
expect((await strip().count()) === 1, 'ticker shows over the hymn');
expect((await strip().innerText()).includes('miércoles'), 'ticker carries the notices');

await box.fill('Bautismo el próximo sábado');
await control.waitForTimeout(300);
expect((await strip().innerText()).includes('miércoles'), 'on-air ticker waits for Update');
await control.click('button:has-text("Actualizar")');
await control.click('button[role="tab"]:has-text("Arriba")');
await shot('t3-updated-top');
expect((await strip().innerText()).includes('Bautismo'), 'Update changes the ticker');

await control.click('footer button[title^="Muestra u oculta la cinta"]');
await shot('t4-off');
expect((await strip().count()) === 0, 'transport button takes it off');

console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'no console errors');
await app.close();
process.exit(failures.length || errors.length ? 1 : 0);
