import { _electron as electron } from 'playwright-core';
import fs from 'fs'; import path from 'path';
// Usage: node .devtools/layout-tour.mjs <app-dir> <out-dir> <user-data-dir> <picture> <picture>
// Shoots the reorganized layout: hymnal sections, the Añadir menu, the Fondo
// panel, Mensajes and its Cinta de avisos page, the bar, and the phone chip.
// Steps a build without them cannot do are reported, so it also shoots "before".
const [appDir, out, profile, src1, src2] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(profile, { recursive: true });
const pic = path.join(profile, 'fondo-iglesia.jpg'); fs.copyFileSync(src1, pic);
const pic2 = path.join(profile, 'fondo-verde.jpg'); fs.copyFileSync(src2, pic2);
const store = path.join(profile, 'store'); fs.mkdirSync(store, { recursive: true }); fs.mkdirSync(out, { recursive: true });
const now = new Date().toISOString();
const write = (k, d) => fs.writeFileSync(path.join(store, `${k}.json`), JSON.stringify({ version: 2, data: d }));
write('assets', [
  { id: 'ast_bg', name: 'Fondo iglesia', kind: 'image', path: pic, addedAt: now },
  { id: 'ast_bg2', name: 'Fondo verde', kind: 'image', path: pic2, addedAt: now }]);
write('services', [{ id: 'svc_demo', name: 'Culto de sábado', cues: [
  { id: 'c1', kind: 'hymn', label: 'Himno 246', ref: '246' },
  { id: 'c2', kind: 'hymn', label: 'Himno 100', ref: '100' }], createdAt: now, updatedAt: now }]);
write('settings', { language: 'es', houseBackgroundId: 'ast_bg', openOutputOnLaunch: true,
  ticker: { show: false, text: 'Reunión de oración el miércoles a las 19:00\nCena de confraternidad el sábado', position: 'bottom', speed: 'normal', label: 'AVISOS' } });
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`], cwd: appDir });
await app.firstWindow(); await new Promise(r => setTimeout(r, 3500));
const control = app.windows().find(w => !w.url().includes('#/output'));
const errors = [];
for (const w of app.windows()) { w.on('pageerror', e => errors.push(e.message)); w.on('console', m => m.type() === 'error' && errors.push(m.text())); }
const shot = async n => { await control.waitForTimeout(900); await control.screenshot({ path: `${out}/${n}.png` }); console.log('shot', n); };
const tryc = async (s, o = {}) => { try { await control.click(s, { timeout: 2500, ...o }); return true; } catch { console.log('miss', s); return false; } };
await control.evaluate(() => window.vea.setRemoteEnabled?.(true)).catch(() => {});
await tryc('nav button:has-text("Himnario")'); await shot('1-hymnal');
await tryc('main button:has-text("Jesucristo")'); await shot('1b-hymnal-jump');
await control.locator('input').first().fill('246'); await control.waitForTimeout(400);
await tryc('button:has-text("Enviar")');
await tryc('nav button:has-text("Recursos")'); await shot('2-recursos');
if (await tryc('button[aria-haspopup="menu"]')) await shot('2b-recursos-add');
await control.keyboard.press('Escape');
if (await tryc('[data-fondo-toggle]')) { await shot('3-fondo'); await tryc('figure button:has-text("Bautismo")'); await shot('3b-fondo-effect'); await tryc('[data-fondo-toggle]'); }
await tryc('nav button:has-text("Mensajes")'); await shot('4-mensajes');
if (await tryc('button[role="tab"]:has-text("Cinta de avisos")')) await shot('4b-cinta');
await control.locator('footer').screenshot({ path: `${out}/5-bar.png` });
await control.locator('aside header').first().screenshot({ path: `${out}/6-monitor-header.png` }).catch(() => {});
await control.locator('header').first().screenshot({ path: `${out}/7-rail.png` });
console.log('ERRORS', JSON.stringify(errors.slice(0, 5)));
await app.close();
