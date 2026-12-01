// 0.1.61 design pass: message preview on top, template cards, folded first
// steps, chorus repeats, presenter times, settings cards. Runs on main too.
//   xvfb-run node .devtools/design-0161.mjs <out> <profile>   (VEA_AFTER=1 asserts)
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
control.on('pageerror', (e) => errors.push(e.message));
await app.evaluate(({ BrowserWindow }) => {
  const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  c.unmaximize(); c.setSize(1366, 768); c.center();
});
const wait = (ms = 700) => control.waitForTimeout(ms);
const shot = async (name) => { await wait(); await control.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
const tryc = async (s) => {
  try { await control.locator(s).first().click({ timeout: 2500 }); return true; } catch { console.log('miss', s); return false; }
};
let failures = 0;
const expect = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) failures++; };
const after = process.env.VEA_AFTER === '1';

// 1 + 2. Mensajes with a template picked.
await tryc('nav button:has-text("Mensajes")');
await wait();
await tryc('[data-pick-list] li button:has-text("Diezmos")');
await shot('1-messages');
if (after) {
  expect(await control.locator('[data-pick-cards] li').count() >= 6, 'templates are cards');
  const box = await control.locator('[data-message-preview]').boundingBox();
  expect(!!box && box.y + box.height < 768, 'preview fully in view');
}

// 4. A hymn with a chorus, on air.
await tryc('nav button:has-text("Himnario")');
await control.locator('input').first().fill('102');
await control.keyboard.press('Enter');
await wait();
await shot('4-hymn');
if (after) expect(await control.locator('[data-chorus-repeat]').count() === 0, 'chorus repeats in full');
await tryc('button:has-text("Enviar")');
await wait(1200);
await control.keyboard.press('ArrowRight');
await control.keyboard.press('ArrowRight');
await wait(900);
// 3. First steps while on air.
await shot('3-hymn-live');
if (after) expect(await control.locator('[data-first-steps="folded"]').count() === 1, 'first steps folded on air');

// 5. Presenter.
await tryc('button:has-text("Presentador")');
await wait(1200);
await shot('5-presenter');
if (after) {
  expect(await control.locator('[data-presenter-times] > *').count() === 2, 'clock and timer under the slide');
  expect(/(AM|PM)/.test(await control.locator('[data-presenter-times]').innerText()), 'clock says AM or PM');
  await tryc('[data-presenter-times] button:has-text("Pausar")');
  await shot('5b-presenter-paused');
  expect((await control.locator('[data-timer-state]').innerText()).includes('En pausa'), 'timer says it is paused');
}
await control.keyboard.press('Escape');
await tryc('button:has-text("Terminar")');
await tryc('button:has-text("Terminar")');
await wait(600);

// 7. Programas as cards: one program with a hymn and a verse, then a second.
await tryc('button:has-text("Nuevo programa")');
await wait();
await tryc('nav button:has-text("Himnario")');
await control.locator('input').first().fill('246');
await control.keyboard.press('Enter');
await tryc('button:has-text("Al programa")');
await tryc('nav button:has-text("Biblia")');
await control.locator('[data-verse-list] li').nth(0).click().catch(() => console.log('miss verse'));
await tryc('button:has-text("Al programa")');
await wait(5500);
await tryc('button:has-text("Culto del")');
await tryc('.shadow-lift button:has-text("Nuevo programa")');
await wait();
await tryc('button:has-text("Culto del")');
await shot('7-programs');
if (after) expect(await control.locator('[data-program-cards] > div').count() >= 2, 'programs are cards');
await control.keyboard.press('Escape');

// 6. Ajustes.
await tryc('[aria-label="Ajustes"]');
await shot('6-settings');
await control.locator('nav.rule-r button', { hasText: 'Himnario' }).first().click().catch(() => console.log('miss Himnario y Biblia'));
await shot('6b-settings-library');
if (after) expect(await control.locator('[data-settings-card]').count() >= 2, 'settings in cards');

console.log('errors', JSON.stringify(errors));
await app.close();
process.exit(failures ? 1 : 0);
