// 0.1.62 start screen: what Vea opens to, new and returning. Runs on main too.
//   xvfb-run node .devtools/start-0162.mjs <out> <profile>   (VEA_AFTER=1 asserts)
import { _electron as electron } from 'playwright-core';
import fs from 'fs';

const [out, profile] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const after = process.env.VEA_AFTER === '1';
let failures = 0;
const expect = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) failures++; };
const errors = [];

async function launch() {
  const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
  await app.firstWindow();
  await new Promise((r) => setTimeout(r, 3500));
  const control = app.windows().find((w) => !w.url().includes('#/output'));
  control.on('pageerror', (e) => errors.push(e.message));
  await app.evaluate(({ BrowserWindow }) => {
    const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
    c.unmaximize(); c.setSize(1440, 900); c.center();
  });
  await control.waitForTimeout(800);
  return { app, control };
}

let { app, control } = await launch();
const wait = (ms = 700) => control.waitForTimeout(ms);
const shot = async (name) => { await wait(); await control.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
const tryc = async (s) => {
  try { await control.locator(s).first().click({ timeout: 2500 }); return true; } catch { console.log('miss', s); return false; }
};

// 1. A new install.
await shot('1-first');
if (after) {
  expect(await control.locator('[data-idle-screen]').count() === 1, 'nothing on screen is said inside the monitor');
  expect(await control.locator('[data-search-examples] button').count() >= 3, 'search examples fill the middle');
  expect(await control.locator('[data-ready-check]').count() === 1, 'ready check is offered');
  expect(await control.locator('[data-first-steps]').count() === 0, 'one setup list, not two');
  expect(await control.locator('[data-ready="optional"] button').count() >= 1, 'phone and stream links kept');
  expect(/Proyector|proyector/.test(await control.locator('[data-projector-state]').innerText()), 'projector chip names the projector');
}

// 2. A search example does what it says.
if (after) {
  await tryc('[data-search-examples] button:has-text("sal 23")');
  await wait(900);
  await shot('2-example');
}

if (after) await control.keyboard.press('Escape');

// 4. A program for this week, then reopen Vea.
await tryc('button:has-text("Nuevo programa")');
await wait();
await tryc('nav button:has-text("Himnario")');
await control.locator('input').first().fill('246');
await control.keyboard.press('Enter');
await tryc('button:has-text("Al programa")');
await control.locator('input').first().fill('100');
await control.keyboard.press('Enter');
await tryc('button:has-text("Al programa")');
await wait(1500);
await app.close();

({ app, control } = await launch());
await tryc('nav button:has-text("Himnario")');
await shot('4-returning');
if (after) expect(await control.locator('[data-start-program]').count() === 1, 'this week\'s program leads the start screen');

await app.close();
console.log(errors.length ? `ERRORS ${JSON.stringify(errors)}` : 'no page errors');
process.exit(failures ? 1 : 0);
