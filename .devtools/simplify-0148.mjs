// xvfb-run node shoot.mjs <out> <profile>   (run from the build's repo root)
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import path from 'path';
const [out, profile] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(path.join(profile, 'store'), { recursive: true });
fs.mkdirSync(out, { recursive: true });
const M = '/root/vea-media';
const names = {
  'video1.mp4': 'Himno de apertura.mp4', 'video2.mp4': 'Testimonio misionero.mp4', 'video3.mp4': 'Fondo de alabanza.mp4',
};
const files = fs.readdirSync(M).sort();
const now = Date.now();
const assets = files.map((f, i) => ({
  id: `ast_${i}`, name: names[f] ?? f, path: path.join(M, f),
  kind: /\.(jpg|png)$/.test(f) ? 'image' : /\.mp4$/.test(f) ? 'video' : 'document',
  addedAt: new Date(now - i * 86400000).toISOString(),
}));
fs.writeFileSync(path.join(profile, 'store', 'assets.json'), JSON.stringify({ version: 3, data: assets }));

const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3500));
const control = app.windows().find((w) => !w.url().includes('#/output'));
await app.evaluate(({ BrowserWindow }) => {
  const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  c.unmaximize(); c.setSize(1366, 768); c.center();
});
const wait = (ms = 800) => control.waitForTimeout(ms);
const errors = [];
control.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = async (name) => { await wait(); await control.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
const tryc = async (s, timeout = 2500) => { try { await control.locator(s).first().click({ timeout }); return true; } catch { console.log('miss', s); return false; } };
const scroll = (sel) => control.evaluate((sel) => { const n = document.querySelector(sel); return n ? [n.scrollHeight, n.clientHeight] : null; }, sel);

await tryc('nav button:has-text("Anuncios")');
await shot('1-message');
await tryc('[data-pick-list] li button >> nth=0');
await shot('2-message-template');

await tryc('main button:has-text("Cinta de avisos"), button[role=tab]:has-text("Cinta de avisos")');
await shot('3-ticker');
await tryc('[data-pick-list] li button >> nth=0');
await shot('4-ticker-template');

await tryc('button[role=tab]:has-text("Cuenta regresiva")');
await wait(500);
const sc = await control.evaluate(() => {
  const els = [...document.querySelectorAll('.overflow-y-auto')].filter((n) => n.offsetParent && n.clientHeight > 200);
  return els.map((n) => [n.scrollHeight, n.clientHeight]);
});
console.log('countdown scroll', JSON.stringify(sc));
await shot('5-countdown');

await tryc('nav button:has-text("Archivos")');
await wait(1500);
await shot('6-assets');
if (!(await tryc('button[role=tab]:has-text("Efectos")', 1500))) {
  await tryc('button:has-text("Añadir")');
}
await wait(1200);
await shot('7-assets-effects');
await control.keyboard.press('Escape');
if (!(await tryc('button[role=tab]:has-text("Descargar videos")', 1500))) {
  await tryc('button:has-text("Añadir")');
  await tryc('[role=menuitem]:has-text("Descargar de internet")');
}
await shot('8-download');

await tryc('button[aria-label="Configuración"]');
await shot('9-settings-general');
if (!(await tryc('nav button:has-text("Actualizaciones")', 1500))) await tryc('nav button:has-text("Datos y copias")');
await shot('10-settings-updates');
await tryc('nav button:has-text("Himnario y Biblia")');
await shot('11-settings-library');

console.log('ERRORS', JSON.stringify(errors.slice(0, 6)));
await app.close();
