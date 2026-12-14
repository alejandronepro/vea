// Before/after shots for 0.1.37: the same steps on main and on the branch.
//   xvfb-run node .devtools/simplify-0137.mjs <out> <profile>
// Run from the app's root (a worktree of main for the "before" shots).
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
const [out, profile] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3500));
const control = app.windows().find((w) => !w.url().includes('#/output'));
const errors = [];
control.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const size = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => {
  const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  c.unmaximize(); c.setContentSize(w, h); c.center();
}, [w, h]);
const wait = (ms = 800) => control.waitForTimeout(ms);
const shot = async (name) => { await wait(); await control.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
const tryc = async (s) => { try { await control.locator(s).first().click({ timeout: 2500 }); return true; } catch { console.log('miss', s); return false; } };

await size(1280, 720);
await shot('a-home');
await tryc('button:has-text("Nuevo programa")');
await control.locator('input').first().fill('100');
await control.keyboard.press('Enter');
await shot('b-hymn-program');
await tryc('main button:has-text("Enviar")');
await wait(1200);
await control.keyboard.press('ArrowRight');
await shot('c-live');
await control.keyboard.press('f');
await shot('d-freeze');
await control.keyboard.press('f');
await tryc('button:has-text("Teléfono")');
await tryc('button:has-text("guardados"), button:has-text("Control remoto")');
await shot('e-phone-devices');
await control.keyboard.press('Escape');
await wait(400);
await tryc('[aria-label="Configuración"]');
await shot('f-settings');
await tryc('nav button:has-text("Himnos")');
await size(1093, 614);
await shot('g-narrow-hymn');
await tryc('nav button:has-text("Biblia")');
await shot('h-narrow-bible');
console.log('console errors:', errors.length, errors.slice(0, 5));
await app.close();
