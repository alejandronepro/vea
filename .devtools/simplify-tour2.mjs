// Second pass of the simplicity review: menus, dialogs and the settings pages
// that share a name with a tab.   xvfb-run node .devtools/simplify-tour2.mjs <out> <profile>
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
const [out, profile] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3500));
const control = app.windows().find((w) => !w.url().includes('#/output'));
const wait = (ms = 800) => control.waitForTimeout(ms);
const shot = async (name) => {
  await wait();
  await control.screenshot({ path: `${out}/${name}.png` });
  fs.writeFileSync(`${out}/${name}.txt`, await control.evaluate(() => document.body.innerText));
  console.log('shot', name);
};
const tryc = async (s) => { try { await control.locator(s).first().click({ timeout: 2500 }); return true; } catch { console.log('miss', s); return false; } };
await tryc('[aria-label="Configuración"]');
const sideNav = 'main nav, div.flex.h-full > nav';
for (const [i, s] of ['Control remoto', 'Transmisión', 'Datos y copias'].entries()) {
  await control.locator('nav.rule-r button', { hasText: s }).first().click();
  await shot(`20-set-${i}`);
}
await control.locator('nav.rule-r button', { hasText: 'Control remoto' }).first().click();
await wait();
await tryc('button[role="switch"]');
await shot('21-remote-on');
await tryc('nav button:has-text("Archivos")');
await tryc('button:has-text("Añadir")');
await shot('22-add-menu');
await control.keyboard.press('Escape');
await tryc('button:has-text("Fondo")');
await shot('23-fondo');
await control.keyboard.press('Escape');
await tryc('nav button:has-text("Himnos")');
await tryc('button:has-text("Programas")');
await shot('24-programas');
await control.keyboard.press('Escape');
await app.close();
