// 0.1.76: with no background chosen, Vea puts up its own, so the projector
// opens on the same picture the monitor shows. Sin fondo keeps it black.
//   xvfb-run node .devtools/house-background.mjs <out> <profile>
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
const [out, profile] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const errors = [];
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

await launch();
await shot('1-start');
await control.locator('input').first().fill('100');
await wait(600);
await control.locator('text=¡Dulces momentos!').first().click();
await wait(1500);
await shot('2-picked');
await projector();
await wait(2500);
await shot('3-projector');
const bgOn = await control.locator('text=Solo el fondo').count();
await control.locator('button[data-fondo-toggle]').first().click();
await shot('4-fondo');
await control.locator('[role=dialog] button:has-text("Sin fondo")').first().click();
await control.keyboard.press('Escape');
await projector();
await app.close();

// Sin fondo is remembered: the next launch opens on black.
await launch();
await projector();
await wait(2500);
await shot('5-relaunch-none');
const blackAfter = await control.locator('text=Solo el fondo').count();
await app.close();
console.log('background at start', bgOn, 'background after Sin fondo', blackAfter);
console.log('errors', errors.length, errors.slice(0, 5));
