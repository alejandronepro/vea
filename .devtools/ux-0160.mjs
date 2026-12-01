// 0.1.60 design pass: idle preview, program icons, presenter stanzas, stanza
// chips, toast place, text size, dark dropdowns. Runs on main too, for "before".
//   xvfb-run node .devtools/ux-0160.mjs <out> <profile>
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
control.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await app.evaluate(({ BrowserWindow }) => {
  const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  c.unmaximize(); c.setSize(1366, 768); c.center();
});
const wait = (ms = 700) => control.waitForTimeout(ms);
const shot = async (name) => {
  await wait();
  await control.screenshot({ path: `${out}/${name}.png` });
  console.log('shot', name);
};
const tryc = async (s) => {
  try { await control.locator(s).first().click({ timeout: 2500 }); return true; } catch { console.log('miss', s); return false; }
};
let failures = 0;
const expect = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) failures++; };
const after = process.env.VEA_AFTER === '1';

// 1. Idle preview: a verse selected, nothing on screen.
await tryc('nav button:has-text("Biblia")');
await control.locator('[data-verse-list] li').nth(0).click().catch(() => console.log('miss verse'));
await shot('1-bible-idle');
if (after) expect(await control.locator('[data-ghost]').count() === 1, 'monitor previews the selected verse');
if (after) expect(await control.locator('[data-send-pick]').count() === 1, 'big button sends the pick');

// 1b. Same for a hymn.
await tryc('nav button:has-text("Himnario")');
await control.locator('input').first().fill('102');
await control.keyboard.press('Enter');
await shot('1b-hymn-idle');

// 4. Hymn on air: Portada + stanza + Coro chips.
await tryc('button:has-text("Enviar")');
await wait(1200);
await control.keyboard.press('ArrowRight');
await control.keyboard.press('ArrowRight');
await shot('4-hymn-live');
if (after) {
  const title = await control.locator('[data-media-row] button').nth(2).getAttribute('title');
  expect(/—\s*\S/.test(title ?? ''), `stanza chip names its first line (${title})`);
  expect(await control.locator('[data-title-chip]').count() === 1, 'Portada chip');
}

// 3. Presenter, hymn up, no program.
await tryc('button:has-text("Presentador")');
await wait(1200);
await shot('3-presenter');
if (after) expect(await control.locator('[data-presenter-stanzas] li').count() >= 3, 'presenter lists the stanzas');
await control.keyboard.press('Escape');
await tryc('button:has-text("Terminar")');
await tryc('button:has-text("Terminar")');
await wait(600);

// 5 + 2. Program with three kinds, toast after adding, then running.
await tryc('button:has-text("Nuevo programa")');
await control.keyboard.press('Enter');
await wait();
await tryc('nav button:has-text("Himnario")');
await tryc('button:has-text("Al programa")');
await tryc('nav button:has-text("Biblia")');
await tryc('button:has-text("Al programa")');
await tryc('nav button:has-text("Mensajes")');
await control.locator('textarea').first().fill('Bienvenidos a la iglesia');
await tryc('button:has-text("Al programa")');
await shot('5-toast');
await wait(5200);
await tryc('button:has-text("Comenzar")');
await wait(1200);
await control.keyboard.press('ArrowDown');
await wait(900);
await shot('2-program-running');

// 7. Dropdowns: the hymn track picker in a narrow window, and Ajustes.
await tryc('button:has-text("Terminar")');
await tryc('button:has-text("Terminar")');
await tryc('[aria-label="Ajustes"]');
await control.locator('nav.rule-r button', { hasText: 'Pantalla' }).first().click().catch(() => console.log('miss Pantalla'));
await wait();
const font = control.locator('[data-select]').nth(1);
if (await font.count()) {
  await font.scrollIntoViewIfNeeded();
  await font.click();
  await shot('7-dropdown-open');
  expect(await control.locator('[data-select-list] [role=option]').count() > 2, 'font list opens in Vea');
  await control.keyboard.press('Escape');
  expect(await control.locator('[data-select-list]').count() === 0, 'Escape closes it');
} else {
  await control.locator('select').nth(1).scrollIntoViewIfNeeded().catch(() => undefined);
  await shot('7-dropdown-open');
}

// 6. Text size: Ctrl + from anywhere.
await control.locator('nav.rule-r button', { hasText: 'General' }).first().click().catch(() => console.log('miss General'));
await shot('6-size-setting');
await tryc('nav button:has-text("Himnario")');
await control.locator('body').click({ position: { x: 700, y: 400 } }).catch(() => undefined);
await control.keyboard.press('Control+Equal');
await shot('6-size-larger');
if (after) {
  const scale = await control.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ui-scale'));
  expect(scale.trim() === '1.14', `Ctrl + makes Vea bigger (${scale})`);
  await control.keyboard.press('Control+0');
  await wait();
}

console.log('errors', errors.filter((e) => !/404/.test(e)));
await app.close();
process.exit(failures ? 1 : 0);
