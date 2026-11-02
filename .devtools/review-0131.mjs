// The 0.1.31 review fixes, driven on a church-laptop window (1366×768):
// the Biblia tab following a service's passage, Escape leaving the screen
// alone, Vaciar with Deshacer, the hymn footer, Negro on the monitor, the
// projector button, Rótulos without OBS, solid badges, and the wide window.
// Usage: node .devtools/review-0131.mjs <app-dir> <out-dir> <user-data-dir> <background.jpg>
// Checks a build without the fixes cannot pass are reported, not fatal, so the
// same script shoots the "before" of a comparison.
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const [appDir, out, profile, bg] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
const store = path.join(profile, 'store');
fs.mkdirSync(store, { recursive: true });
fs.mkdirSync(out, { recursive: true });
const pic = path.join(profile, 'fondo.jpg');
fs.copyFileSync(bg, pic);
const now = new Date().toISOString();
const write = (k, d) => fs.writeFileSync(path.join(store, `${k}.json`), JSON.stringify({ version: 2, data: d }));
write('assets', [{ id: 'ast_bg', name: 'Fondo azul', kind: 'image', path: pic, addedAt: now }]);
write('services', [{ id: 'svc', name: 'Culto de sábado', cues: [
  { id: 'c1', kind: 'bible', label: 'Juan 3:16-18', ref: '42:3:16-18' },
  { id: 'c2', kind: 'hymn', label: 'Himno 246', ref: '246' },
  { id: 'c3', kind: 'hymn', label: 'Himno 100', ref: '100' }], createdAt: now, updatedAt: now }]);
// The Biblia tab was last left on Salmos 23, as it would be on a real Saturday.
write('ui', { tab: 'hymnal', bible: { book: 18, chapter: 23, selected: [], combine: false, panes: true } });
write('settings', { language: 'es', houseBackgroundId: 'ast_bg', openOutputOnLaunch: true });

const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`], cwd: appDir });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3500));
const control = app.windows().find((w) => !w.url().includes('#/output'));
const output = () => app.windows().find((w) => w.url().includes('#/output'));
const size = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => {
  const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  c.unmaximize(); c.setSize(w, h); c.center();
}, [w, h]);
await size(1366, 768);
await control.waitForTimeout(800);

const errors = [];
for (const w of app.windows()) {
  w.on('pageerror', (e) => errors.push(e.message));
  w.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
}
const failures = [];
const expect = (ok, what) => { if (!ok) failures.push(what); console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };
const wait = (ms = 900) => control.waitForTimeout(ms);
const shot = async (name, clip) => { await wait(); await control.screenshot({ path: `${out}/${name}.png`, clip }); console.log('shot', name); };
const outShot = async (name) => { await wait(300); await output()?.screenshot({ path: `${out}/${name}.png` }); };
const tryc = async (s, o = {}) => { try { await control.click(s, { timeout: 2500, ...o }); return true; } catch { console.log('miss', s); return false; } };
const outText = async () => (await output()?.evaluate(() => document.body.innerText).catch(() => '')) ?? '';
const RIGHT = { x: 926, y: 52, width: 440, height: 650 };

// Open the picker, then start from beside it: the picker used to stay open over the list.
await tryc('button:has-text("Culto de sábado")');
await tryc('button:has-text("Comenzar")');
await shot('12-menu', RIGHT);
expect(!(await control.locator('text=Todos los programas').isVisible().catch(() => false)), 'the program picker closes when the service starts');
await outShot('10-ref-out');

// 1. Biblia during the service.
await tryc('nav button:has-text("Biblia")');
await shot('1-bible-tab');
const heading = await control.locator('main h2').first().innerText().catch(() => '');
expect(/Juan 3/.test(heading), `Biblia opens on the passage on screen (shows "${heading}")`);
await control.locator('main h2').first().click();
await control.keyboard.press('ArrowDown');
await wait();
await shot('1-bible-arrow');
await outShot('1-bible-arrow-out');
const afterArrow = await outText();
expect(/Juan 3:17/.test(afterArrow), 'an arrow in Biblia moves through the service passage (Juan 3:17)');
expect(await control.locator('footer:has-text("programa")').count() > 0, 'the service is still running');

// 2. Escape with nothing open.
await control.keyboard.press('Escape');
await wait();
await shot('2-esc');
expect(/Juan 3/.test(await outText()), 'Escape leaves the screen alone');
if (await tryc('[aria-label="Vaciar"]')) {
  await shot('2-vaciar');
  const undo = control.locator('button:has-text("Deshacer")');
  const offered = await undo.isVisible().catch(() => false);
  expect(offered, 'Vaciar offers Deshacer');
  if (offered) {
    await undo.click();
    await wait(1200);
    expect(/Juan 3/.test(await outText()), 'Deshacer puts the passage back');
  }
}

// 3 and 9. The next item, a hymn, on the Himnario tab.
await tryc('footer button[aria-label="Siguiente"]', { clickCount: 1 });
for (let i = 0; i < 4 && !(await control.locator('footer:has-text("246")').count()); i++) {
  await tryc('footer button[aria-label="Siguiente"]');
  await wait(400);
}
await tryc('nav button:has-text("Himnario")');
await wait(2500);
await shot('3-hymn');
const send = control.locator('main button:has-text("Enviar")').last();
const box = await send.boundingBox().catch(() => null);
const pane = await control.locator('main').boundingBox();
expect(!!box && box.x + box.width <= pane.x + pane.width + 1 && box.width > 40, `hymn Enviar is whole at 1366px (${box ? Math.round(box.width) : 0}px wide)`);

// 7. Negro.
await tryc('footer button:has-text("Negro")');
await shot('7-black', RIGHT);
await tryc('footer button:has-text("Negro")');

// 5. The projector button: one click asks, it does not close.
await shot('5-header', { x: 926, y: 52, width: 440, height: 40 });
await tryc('button[aria-pressed="true"][title*="proyector"]');
await shot('5-confirm', { x: 926, y: 52, width: 440, height: 40 });
expect(!!output(), 'one click on the projector button does not close the projector');
await control.mouse.move(10, 400);
await wait(3200);

// 11. Badges over pictures.
if (await tryc('[data-fondo-toggle]')) {
  await shot('11-fondo');
  await control.keyboard.press('Escape');
}

// 12. Countdown presets.
await tryc('nav button:has-text("Mensajes")');
await tryc('main button:has-text("Cuenta regresiva")');
await shot('12-countdown');

// 4. Rótulos with OBS never set up.
await tryc('nav button:has-text("Transmisión")');
await shot('4-rotulos');

// 8. A 1080p screen.
await size(1920, 1050);
await tryc('nav button:has-text("Himnario")');
await shot('8-wide');

console.log('ERRORS', JSON.stringify(errors.slice(0, 6)));
console.log(failures.length ? `${failures.length} failed` : 'all checks passed');
await app.close();
process.exit(failures.length ? 1 : 0);
