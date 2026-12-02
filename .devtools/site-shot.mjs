// The website's hero picture: hymn 246 on screen in the current build.
//   xvfb-run node .devtools/site-shot.mjs <out.png> <profile>
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
const [out, profile] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3500));
const control = app.windows().find((w) => !w.url().includes('#/output'));
await app.evaluate(({ BrowserWindow }) => {
  const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  c.unmaximize(); c.setContentSize(1440, 872); c.center();
});
await control.waitForTimeout(800);
await control.locator('nav button:has-text("Himnario")').click();
await control.locator('input').first().fill('246');
await control.keyboard.press('Enter');
await control.waitForTimeout(600);
await control.locator('button:has-text("Enviar")').last().click();
await control.waitForTimeout(1200);
await control.keyboard.press('ArrowRight');
await control.waitForTimeout(1500);
// The build machine has no projector and no recordings: leave out the two
// notices that only say so, which a church computer would not show.
await control.evaluate(() => {
  document.querySelector('[data-projector-state]')?.remove();
  for (const el of document.querySelectorAll('span, p')) if (el.textContent === 'Sin grabación') el.remove();
});
await control.screenshot({ path: out });
await app.close();
