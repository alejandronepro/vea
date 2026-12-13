// 0.1.77: with no background chosen, Vea copies the computer's desktop
// wallpaper and puts it up, so the projector opens on it. Fondo › Fondo del
// escritorio copies it again; Sin fondo keeps the screen black.
//   xvfb-run node .devtools/desktop-wallpaper.mjs <out> <profile> [--keep-profile]
// On Linux the wallpaper comes from gsettings; put a fake one first in PATH to test.
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
const [out, profile, keep] = process.argv.slice(2);
if (keep !== '--keep-profile') fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const errors = [];
const failures = [];
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) failures.push(what); };
let app, control;
const outWin = () => app.windows().find((w) => w.url().includes('#/output'));
const wait = (ms = 1000) => control.waitForTimeout(ms);
const shot = async (name) => {
  await wait();
  await control.screenshot({ path: `${out}/${name}.png` });
  if (outWin()) await outWin().screenshot({ path: `${out}/${name}-out.png` }).catch(() => {});
  console.log('shot', name);
};
async function launch() {
  app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
  await app.firstWindow();
  await new Promise((r) => setTimeout(r, 4000));
  control = app.windows().find((w) => !w.url().includes('#/output'));
  control.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await app.evaluate(({ BrowserWindow }) => {
    const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
    c.unmaximize(); c.setSize(1366, 768); c.center();
  });
}
const projector = () => control.locator('button:has-text("Proyector")').first().click();
const backdropSrc = () => outWin()?.evaluate(() => [...document.querySelectorAll('#root img')].map((i) => decodeURIComponent(i.src)).join(' '));

await launch();
await shot('1-start');
await projector();
await wait(2500);
await shot('2-projector');
const src = (await backdropSrc()) ?? '';
check(/fondo-escritorio-\d+\.jpg/.test(src), `projector shows the desktop wallpaper (${src.slice(-60)})`);
await control.locator('button[data-fondo-toggle]').first().click();
await shot('3-fondo');
await control.locator('[role=dialog] button[data-wallpaper]').first().click();
await wait(1500);
const again = (await backdropSrc()) ?? '';
check(/fondo-escritorio-\d+\.jpg/.test(again), 'Fondo del escritorio puts it up again');
await control.locator('[role=dialog] button:has-text("Sin fondo")').first().click();
await control.keyboard.press('Escape');
await app.close();

await launch();
await projector();
await wait(2500);
await shot('4-relaunch-none');
check(!(await backdropSrc()), 'Sin fondo is remembered: black after a restart');
await app.close();
check(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
if (failures.length) process.exitCode = 1;
