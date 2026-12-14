// Seventh simplicity review (0.1.43): the screens each idea changes.
//   xvfb-run node .devtools/simplify-0143.mjs <out> <profile>
// Run from the repo root of the build to shoot (main worktree or branch).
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
const errors = [];
control.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const outWin = () => app.windows().find((w) => w.url().includes('#/output'));
const shot = async (name, withOut = false) => {
  await wait();
  await control.screenshot({ path: `${out}/${name}.png` });
  if (withOut && outWin()) await outWin().screenshot({ path: `${out}/${name}-out.png` }).catch(() => {});
  console.log('shot', name);
};
const tryc = async (s) => { try { await control.locator(s).first().click({ timeout: 2500 }); return true; } catch { console.log('miss', s); return false; } };

await shot('1-idle');

// Hymn: list row hover and hymn header
await control.locator('input').first().fill('100');
await control.keyboard.press('Enter');
await control.locator('aside li, [role=listbox] li, ul li').first().hover().catch(() => {});
await shot('3-hymn');
await tryc('button:has-text("Enviar")');
await wait(1200);
await shot('5-hymn-live', true);
await control.keyboard.press('ArrowRight');
await wait(1200);
await shot('5-stanza', true);

// Fondo
await tryc('button[data-fondo-toggle]');
await tryc('[role=dialog] button:has-text("Cruz al amanecer")');
await wait(1200);
await shot('2-fondo');
await control.keyboard.press('Escape');

// Bible verse row hover
await tryc('nav button:has-text("Biblia")');
await control.locator('[data-verse-list] li').nth(1).hover().catch(() => console.log('miss verse'));
await shot('3-bible');

// Program ready, nothing on screen
await tryc('button:has-text("Terminar")');
await tryc('nav button:has-text("Himnos")');
await tryc('button:has-text("Nuevo programa")');
await control.keyboard.press('Enter');
await wait();
await control.locator('input').first().fill('100');
await control.keyboard.press('Enter');
await tryc('button:has-text("Al programa")');
await tryc('nav button:has-text("Biblia")');
await tryc('button:has-text("Al programa")');
await tryc('nav button:has-text("Anuncios")');
await control.locator('textarea').first().fill('Bienvenidos a la iglesia');
await tryc('button:has-text("Al programa")');
await wait(1500);
await shot('1-program-ready');

// Start and open presenter
if (!(await control.locator('[data-start-service]').count())) await tryc('button:has-text("Comenzar")');
else await tryc('[data-start-service]');
await wait(1500);
await shot('1-program-started');
await tryc('button:has-text("Presentador")');
await wait(1500);
await shot('4-presenter');
await control.keyboard.press('Escape');

await tryc('button[aria-label="Configuración"]');
await shot('6-topbar');
console.log('errors', errors.length, errors.slice(0, 5));
await app.close();
