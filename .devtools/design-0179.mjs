// 0.1.79: hymn pick previews, live status on the caption line, next slide
// inside Siguiente, grey monitor while the projector is closed.
// Runs on main too, for "before":
//   xvfb-run node .devtools/design-0179.mjs <out> <profile>   (VEA_AFTER=1 to assert)
import { _electron as electron } from 'playwright-core';
import fs from 'fs';

const [out, profile] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 4000));
const control = app.windows().find((w) => !w.url().includes('#/output'));
const errors = [];
control.on('pageerror', (e) => errors.push(e.message));
const size = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => {
  const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  c.unmaximize(); c.setSize(w, h); c.center();
}, [w, h]);
await size(1366, 768);
const wait = (ms = 700) => control.waitForTimeout(ms);
const shot = async (name) => { await wait(); await control.mouse.move(2, 400); await control.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
const tryc = async (s) => { try { await control.locator(s).first().click({ timeout: 2500 }); return true; } catch { console.log('miss', s); return false; } };
let failures = 0;
const after = process.env.VEA_AFTER === '1';
const expect = (ok, what) => { if (!after) return; console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) failures++; };
const text = (s) => control.locator(s).first().innerText().catch(() => '');
const count = (s) => control.locator(s).count();

// 5. Projector closed at start: no red.
await shot('1-start');
expect(await count('[data-tally="on"]') === 0, 'no red frame while the projector is closed');
expect((await text('[data-monitor-state]').catch(() => '')) === '' && await count('[data-monitor-state="closed"]') === 1, 'monitor says closed');
expect((await control.locator('header').first().innerText()).includes('Proyector cerrado') || (await control.content()).includes('Proyector cerrado'), '"Proyector cerrado" shown');
expect((await text('[data-live-status]')).includes('Así se verá'), 'caption says when it will show');

// 1. A hymn picked previews like a verse.
await tryc('nav button:has-text("Himnario")');
await control.locator('input').first().fill('102');
await wait();
await control.locator('li:has-text("Cordero de Dios")').first().click().catch(() => console.log('miss row'));
await shot('2-hymn-pick');
expect(await count('[data-ghost]') === 1, 'monitor previews the picked hymn');
expect((await text('[data-send-pick]')).includes('102'), 'big button sends the hymn');

// Projector open: red again once something is up.
await tryc('[data-projector-state]');
await wait(1500);
await tryc('[data-send-pick]');
await wait(1200);
await shot('3-hymn-live');
expect(await count('[data-tally="on"]') === 1, 'red frame once the projector is open and a hymn is up');
await tryc('button:has-text("Terminar")');
await tryc('button:has-text("Terminar")');
await wait(1200);
await shot('3b-after-end');
expect((await text('[data-live-status]')).includes('Solo el fondo'), 'Solo el fondo after Terminar');

// 4. A program: hymn, a verse and a long message.
await tryc('button:has-text("Nuevo programa")');
await control.keyboard.press('Enter');
await wait();
await tryc('nav button:has-text("Himnario")');
await control.locator('input').first().fill('102');
await control.keyboard.press('Enter');
await wait();
await tryc('button:has-text("Al programa")');
await tryc('nav button:has-text("Biblia")');
await control.locator('[data-verse-list] li').nth(0).click().catch(() => console.log('miss verse'));
await tryc('button:has-text("Al programa")');
await tryc('nav button:has-text("Mensajes")');
await control.locator('textarea').first().fill('Bienvenidos a la casa de Dios en este hermoso sábado de comunión y alabanza');
await tryc('button:has-text("Al programa")');
await wait(5000);
await tryc('[data-start-service]');
await wait(1500);
await shot('4-live-title');
await control.keyboard.press('ArrowRight');
await wait(900);
await shot('5-live-stanza');
expect((await text('[data-live-status]')).includes('Programa 1 de 3'), 'caption line says Programa 1 de 3');
expect(await count('[data-elapsed]') === 1, 'clock on the caption line');
expect((await text('[data-next-sub]')) === 'Coro', `Siguiente names the next part (${await text('[data-next-sub]')})`);
expect(!(await control.locator('[data-next]').isVisible().catch(() => false)), 'no separate SIGUIENTE line on a laptop');

// Text fits: the caption and the status never overlap, at three widths.
const fits = async (label) => {
  const cap = await control.locator('[data-monitor-caption] p').first().boundingBox();
  const st = await control.locator('[data-live-status]').first().boundingBox();
  const sub = control.locator('[data-next-sub]').first();
  const subOk = (await sub.count()) === 0 || await sub.evaluate((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).textOverflow === 'ellipsis');
  expect(!!cap && !!st && cap.x + cap.width <= st.x + 1 && subOk, `caption and status fit (${label})`);
};
await fits('1366');
// Last slide of the hymn, then into the long message.
for (let i = 0; i < 5; i++) { await control.keyboard.press('ArrowRight'); await wait(250); }
await shot('6-live-next-item');
for (let i = 0; i < 2; i++) { await control.keyboard.press('ArrowRight'); await wait(400); }
await shot('7-live-long-message');
await fits('long message');
await size(1100, 700);
await shot('8-narrow');
await fits('1100');
await size(1920, 1050);
await shot('9-wide');

console.log('ERRORS', errors.length ? errors.slice(0, 5) : 'none');
console.log(after ? (failures ? `${failures} FAILED` : 'ALL OK') : 'before run (no asserts)');
await app.close();
process.exit(failures ? 1 : 0);
