// Template backgrounds: open the Fondo panel, pick a template, and show it
// behind a hymn. Usage: node .devtools/templates.mjs <out-dir> <user-data-dir>
// Steps a build without templates cannot do are reported, not fatal, so the
// same script shoots the "before" of a comparison.
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const [out, profile] = process.argv.slice(2);
fs.mkdirSync(path.join(profile, 'store'), { recursive: true });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(
  path.join(profile, 'store', 'settings.json'),
  JSON.stringify({ version: 2, data: { language: 'es', openOutputOnLaunch: true } }),
);

const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3000));
const windows = app.windows();
const control = windows.find((w) => !w.url().includes('#/output'));
const output = windows.find((w) => w.url().includes('#/output'));
const errors = [];
for (const win of windows) win.on('pageerror', (e) => errors.push(e.message));
let failed = false;
const step = async (what, run) => {
  try {
    await run();
    console.log(`ok   ${what}`);
  } catch (error) {
    failed = true;
    console.log(`skip ${what}: ${String(error).split('\n')[0]}`);
  }
};
const shot = async (name) => {
  await control.waitForTimeout(1200);
  await control.screenshot({ path: `${out}/${name}.png` });
  if (output) await output.screenshot({ path: `${out}/${name}-out.png` });
};

await step('send hymn 246', async () => {
  await control.click('button:has-text("Himnario")');
  await control.locator('input').first().fill('246');
  await control.waitForTimeout(400);
  await control.click('button:has-text("Enviar")');
});
await step('open Fondo', () => control.click('[data-fondo-toggle]', { timeout: 3000 }));
await shot('1-fondo');

for (const id of ['cruz-amanecer', 'santa-cena', 'aguas', 'vitral', 'luz-celestial', 'montes']) {
  await step(`template ${id}`, async () => {
    await control.click(`[data-template="${id}"]`, { timeout: 3000 });
    await control.waitForTimeout(800);
    const src = await output.locator('img, video').first().getAttribute('src');
    if (!src || !src.includes(id)) throw new Error(`projector shows ${src}`);
  });
  await shot(`2-${id}`);
}

await step('template stays in the library', async () => {
  await control.keyboard.press('Escape');
  await control.click('button:has-text("Recursos")');
  await control.waitForTimeout(800);
  const count = await control.locator('text=Cruz al amanecer').count();
  if (count === 0) throw new Error('not in Recursos');
});
await shot('3-recursos');

if (errors.length) console.log('page errors:', errors.join(' | '));
await app.close();
process.exit(failed || errors.length ? 1 : 0);
