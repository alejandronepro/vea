// A 1366×768 laptop at Windows' default 125% scaling is 1093×614 CSS px.
//   xvfb-run node .devtools/simplify-narrow.mjs <out> <profile>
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
  c.unmaximize(); c.setContentSize(1093, 614); c.center();
});
const shot = async (name) => { await control.waitForTimeout(900); await control.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
await shot('50-narrow-home');
await control.locator('input').first().fill('100');
await control.keyboard.press('Enter');
await control.locator('button:has-text("Enviar")').first().click();
await control.keyboard.press('ArrowRight');
await shot('51-narrow-hymn');
await control.locator('nav button:has-text("Biblia")').first().click();
await shot('52-narrow-bible');
await app.close();
