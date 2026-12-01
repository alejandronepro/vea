// Hymn 90 (5 stanzas, chorus after each): the stanza chips must not spill
// out of the media row at any text size.
//   xvfb-run node .devtools/long-hymn-chips.mjs <out> <profile> <width>
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
const [out, profile, w] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow(); await new Promise((r) => setTimeout(r, 3500));
let failed = false;
const c = app.windows().find((x) => !x.url().includes('#/output'));
await app.evaluate(({ BrowserWindow }, w) => { const x = BrowserWindow.getAllWindows().find((y) => !y.webContents.getURL().includes('#/output')); x.unmaximize(); x.setSize(Number(w), 768); x.center(); }, w);
await c.locator('nav button:has-text("Himnario")').click();
await c.locator('input').first().fill('90'); await c.keyboard.press('Enter');
await c.locator('button:has-text("Enviar")').first().click(); await c.waitForTimeout(1500);
for (const [i, key] of [['normal', null], ['large', 'Control+Equal'], ['xlarge', 'Control+Equal']]) {
  if (key) { await c.locator('body').click({ position: { x: 600, y: 300 } }).catch(() => {}); await c.keyboard.press(key); }
  await c.waitForTimeout(800);
  const m = await c.evaluate(() => { const r = document.querySelector('[data-media-row]'); return r ? { sw: r.scrollWidth, cw: r.clientWidth, chips: r.querySelectorAll('button').length } : null; });
  console.log(w, i, JSON.stringify(m));
  if (!m || m.sw > m.cw) failed = true;
  await c.screenshot({ path: `${out}/${w}-${i}.png` });
}
await app.close();
process.exit(failed ? 1 : 0);
