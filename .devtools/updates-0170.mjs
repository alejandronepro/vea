// xvfb-run node upd.mjs <out> <profile>   (run from the build's repo root)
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
const errors = [];
control.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const wait = (ms = 800) => control.waitForTimeout(ms);
const shot = async (name, clip) => { await wait(); await control.screenshot({ path: `${out}/${name}.png`, ...(clip ? { clip } : {}) }); console.log('shot', name); };
const tryc = async (s, timeout = 2500) => { try { await control.locator(s).first().click({ timeout }); return true; } catch { console.log('miss', s); return false; } };
const send = (ch, payload) => app.evaluate(({ BrowserWindow }, [ch, payload]) => {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(ch, payload);
}, [ch, payload]);
const cur = await app.evaluate(({ app }) => app.getVersion());

await shot('0-start');
await shot('1-rail', { x: 0, y: 0, width: 1366, height: 60 });
await control.keyboard.press('Control+k'); await shot('1b-search-open'); await control.keyboard.press('Escape');

await tryc('button[aria-label="Configuración"]');
await tryc('nav button:has-text("Actualizaciones")');
await send('hymn-sync:status', { state: 'idle', have: 212, total: 613 });
await send('update:status', { state: 'up-to-date', current: cur, checkedAt: Date.now() - 4 * 60000 });
await shot('2-updates-uptodate');
await send('update:status', { state: 'checking', current: cur });
await shot('3-updates-checking');
await send('update:status', { state: 'downloading', current: cur, version: '0.1.70', progress: 0.42 });
await wait(1200);
await shot('4-updates-downloading');
await send('update:status', { state: 'ready', current: cur, version: '0.1.70' });
await wait(1200);
await shot('5-updates-ready');
if (await tryc('button:has-text("Instalar ahora")', 1500)) {
  await wait(300);
  await shot('5b-updates-confirm');
  if (process.env.AFTER && await tryc('button:has-text("Cerrar Vea e instalar")', 1500)) { await control.waitForTimeout(600); await shot('6-installing'); }
}
await control.waitForTimeout(4000);
await send('update:status', { state: 'error', current: cur, message: 'Sin conexión a internet.' });
await shot('7-updates-error');
await tryc('nav button:has-text("Himnario y Biblia")') || await tryc('nav button:has-text("Himnos")');
await send('hymn-sync:status', { state: 'downloading', have: 212, total: 613, progress: 0.35 });
await shot('8-library');
await control.evaluate(() => document.querySelector('[data-settings-card]')?.parentElement?.scrollTo?.(0, 9999));
await control.evaluate(() => { for (const n of document.querySelectorAll('*')) if (n.scrollHeight > n.clientHeight + 20 && getComputedStyle(n).overflowY !== 'visible') n.scrollTop = 9999; });
await shot('8b-library-bottom');
console.log('errors', errors);
await app.close();
