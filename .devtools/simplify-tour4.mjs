// Fifth simplicity review: every surface on a fresh install at 1366×768.
//   xvfb-run node .devtools/simplify-tour4.mjs <out> <profile>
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
  fs.writeFileSync(`${out}/${name}.txt`, await control.evaluate(() => document.body.innerText));
  const o = app.windows().find((w) => w.url().includes('#/output'));
  if (o) await o.screenshot({ path: `${out}/${name}-out.png` }).catch(() => {});
  console.log('shot', name);
};
const tryc = async (s) => { try { await control.locator(s).first().click({ timeout: 2500 }); return true; } catch { console.log('miss', s); return false; } };
await shot('00-first');
for (const [i, tab] of ['Himnario', 'Biblia', 'Recursos', 'Mensajes', 'Transmisión'].entries()) {
  await tryc(`nav button:has-text("${tab}")`);
  await shot(`1${i}-${tab}`);
  if (tab === 'Biblia') {
    await control.locator('[data-verse-list] li').nth(0).click().catch(() => console.log('miss verse'));
    await shot('11b-Biblia-verse');
  }
}
await tryc('nav button:has-text("Himnos")');
await tryc('button:has-text("Programas")');
await shot('20-programas');
await control.keyboard.press('Escape');
await tryc('button[aria-label="Configuración"], button:has-text("Configuración")');
await shot('30-settings');
const secs = await control.locator('[role=dialog] nav button, [role=dialog] [role=tab]').allInnerTexts().catch(() => []);
console.log('sections', secs);
for (const [i, s] of secs.entries()) {
  await tryc(`[role=dialog] button:has-text("${s.trim()}")`);
  await shot(`3${i + 1}-settings-${i}`);
}
await control.keyboard.press('Escape');
await control.keyboard.press('?');
await shot('40-shortcuts');
await control.keyboard.press('Escape');
for (const [i, s] of ['Pantalla', 'Himnario y Biblia', 'Datos y copias'].entries()) {
  await tryc('[aria-label="Configuración"]');
  await control.locator('nav.rule-r button', { hasText: s }).first().click().catch(() => console.log('miss', s));
  await shot(`5${i}-settings`);
  await control.mouse.wheel(0, 3000); await shot(`5${i}-settings-b`);
}
// live flow
await tryc('nav button:has-text("Himnos")');
await control.locator('input').first().fill('100');
await control.keyboard.press('Enter');
await shot('60-hymn-picked');
await tryc('button:has-text("Enviar")');
await wait(1500);
await shot('61-hymn-live');
await control.keyboard.press('ArrowRight');
await shot('62-hymn-next');
await tryc('button:has-text("Fondo")');
await shot('63-fondo');
await tryc('[role=dialog] button:has-text("Cruz al amanecer")');
await control.locator('[role=dialog] figure').first().hover().catch(() => console.log('miss figure'));
await shot('63a-fondo-hover');
await tryc('[role=dialog] button:has-text("Añadir imagen")');
await shot('63b-fondo-menu');
await control.keyboard.press('Escape');
await tryc('button:has-text("Presentador")');
await wait(1500);
for (const w of app.windows()) console.log('win', w.url());
await shot('64-presenter');
await control.keyboard.press('Escape');
await tryc('button:has-text("Nuevo programa")');
await shot('70-new-program');
await control.keyboard.press('Enter');
await shot('71-program');
await tryc('nav button:has-text("Biblia")');
await shot('72-bible-with-program');
await tryc('button:has-text("Al programa")');
await shot('73-added');
await tryc('nav button:has-text("Anuncios")');
await control.locator('textarea').first().fill('Bienvenidos a la iglesia');
await shot('74-msg');
await tryc('button:has-text("Al programa")');
await shot('75-msg-added');
await tryc('button:has-text("Comenzar")');
await wait(1500);
await shot('76-started');
await control.keyboard.press('ArrowDown');
await shot('77-next-item');
await tryc('button:has-text("Terminar")');
await shot('78-ended');
await app.close();
