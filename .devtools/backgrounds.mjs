// Backgrounds, effects and the live button: idle background, snow over a hymn,
// the per-service background picker, and closing the projector.
// Usage: node .devtools/backgrounds.mjs <out-dir> <user-data-dir> <background.jpg>
// The profile is seeded with the picture as the house background. Steps that a
// build without these features cannot do are reported, not fatal, so the same
// script shoots the "before" of a comparison.
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const [out, profile, picture] = process.argv.slice(2);
const store = path.join(profile, 'store');
fs.mkdirSync(store, { recursive: true });
const image = path.join(profile, 'fondo-iglesia.jpg');
fs.copyFileSync(picture, image);
const write = (key, data) =>
  fs.writeFileSync(path.join(store, `${key}.json`), JSON.stringify({ version: 2, data }));
write('assets', [
  { id: 'ast_bg', name: 'Fondo iglesia', kind: 'image', path: image, addedAt: new Date().toISOString() },
]);
const now = new Date().toISOString();
write('services', [
  { id: 'svc_demo', name: 'Culto de sábado', cues: [{ id: 'c1', kind: 'hymn', label: 'Himno 246', ref: '246' }], createdAt: now, updatedAt: now },
]);
write('settings', { language: 'es', houseBackgroundId: 'ast_bg', openOutputOnLaunch: true });

const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3000));

const windows = app.windows();
const control = windows.find((w) => !w.url().includes('#/output'));
let output = windows.find((w) => w.url().includes('#/output'));
const errors = [];
for (const win of windows) {
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
}
const shot = async (name) => {
  await control.waitForTimeout(1500);
  await control.screenshot({ path: `${out}/${name}.png` });
  if (output && !output.isClosed()) await output.screenshot({ path: `${out}/${name}-out.png` });
};
const step = async (what, run) => {
  try {
    await run();
    console.log(`ok   ${what}`);
  } catch (error) {
    console.log(`skip ${what}: ${String(error).split('\n')[0]}`);
  }
};

await shot('1-idle');

await step('send hymn 246', async () => {
  await control.click('button:has-text("Himnario")');
  await control.locator('input').first().fill('246');
  await control.waitForTimeout(400);
  await control.click('button:has-text("Enviar")');
});
await shot('2-hymn');

await step('effects gallery', async () => {
  await control.click('[data-fondo-toggle]', { timeout: 3000 });
});
await shot('3-gallery');

for (const [name, file] of [
  ['Nieve', '4-snow'],
  ['Bautismo', '4-baptism'],
  ['Santa Cena', '4-communion'],
  ['Estrellas', '4-stars'],
  ['Pétalos', '4-petals'],
  ['Luz celestial', '4-rays'],
  ['Destellos', '4-sparkles'],
]) {
  let done = false;
  await step(`effect ${name}`, async () => {
    await control.click(`figure button:has-text("${name}")`, { timeout: 3000 });
    done = true;
  });
  if (done) await shot(file);
}

await step('service background picker', async () => {
  await control.click('button:has-text("Quitar efecto")', { timeout: 3000 }).catch(() => {});
  // Close the Fondo panel first: it sits over the rundown while open.
  await control.click('[data-fondo-toggle][aria-expanded="true"]', { timeout: 1000 }).catch(() => {});
  await control.click('[aria-label="Fecha"], [title="Fecha"]', { timeout: 3000 });
  await control.waitForSelector('text=Se pone detrás', { timeout: 3000 });
});
await shot('5-service-dialog');
await control.keyboard.press('Escape');

await step('close projector with the live button', async () => {
  await control.click('button[title^="La pantalla del proyector"], [aria-label="Cerrar pantalla"]', { timeout: 3000 });
  output = null;
  await control.mouse.move(500, 500);
});
await shot('6-live-off');

console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'no console errors');
await app.close();
process.exit(errors.length ? 1 : 0);
