// 0.1.44: after Terminar only the background is up. The monitor must say so and offer to remove it.
//   xvfb-run node .devtools/backdrop-only.mjs <out> <profile>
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
const wait = (ms = 900) => control.waitForTimeout(ms);
const errors = [];
control.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const outWin = () => app.windows().find((w) => w.url().includes('#/output'));
const shot = async (name) => {
  await wait();
  await control.screenshot({ path: `${out}/${name}.png` });
  if (outWin()) await outWin().screenshot({ path: `${out}/${name}-out.png` }).catch(() => {});
  console.log('shot', name);
};
const click = (s) => control.locator(s).first().click({ timeout: 4000 });
await control.locator('input').first().fill('100');
await control.keyboard.press('Enter');
await click('button:has-text("Enviar")');
await wait(1200);
await click('button[data-fondo-toggle]');
await click('[role=dialog] button:has-text("Cruz al amanecer")');
await control.keyboard.press('Escape');
await shot('1-hymn');
await click('button:has-text("Terminar")');
await wait(1500);
await shot('2-ended');
const hasClear = await control.locator('[data-clear-backdrop]').count();
console.log('clear button', hasClear);
if (hasClear) {
  await click('[data-clear-backdrop]');
  await wait(1200);
  await shot('3-cleared');
  const text = await control.locator('[data-live-controls]').innerText();
  if (!text.includes('Nada en pantalla')) { console.log('FAIL caption after clear:', text); process.exitCode = 1; }
}
console.log('errors', errors.length, errors.slice(0, 5));
await app.close();
