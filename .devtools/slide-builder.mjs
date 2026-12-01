// Slide builder: make a baptism set from its template, edit it, send it, and
// add it to a program. Usage: node .devtools/slide-builder.mjs <out-dir> <user-data-dir>
// Steps a build without the builder cannot do are reported, not fatal, so the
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

// One picture in the library, so the picture layouts have something to show.
const picture = path.resolve('public/backgrounds/vitral.jpg');
fs.writeFileSync(
  path.join(profile, 'store', 'assets.json'),
  JSON.stringify({
    version: 3,
    data: [{ id: 'ast_pic', name: 'Vitral', kind: 'image', path: picture, addedAt: new Date().toISOString() }],
  }),
);

const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3500));
const windows = app.windows();
const control = windows.find((w) => !w.url().includes('#/output'));
const output = windows.find((w) => w.url().includes('#/output'));
await control.setViewportSize?.({ width: 1440, height: 900 }).catch(() => {});
const errors = [];
for (const win of windows) win.on('pageerror', (e) => errors.push(e.message));
for (const win of windows) win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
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

await step('open Recursos', () => control.click('button:has-text("Recursos")'));
await control.waitForTimeout(600);
await shot('1-recursos');

await step('open Diapositivas', () => control.click('[role=tab]:has-text("Diapositivas")', { timeout: 3000 }));
await shot('2-empty');

await step('make a baptism set', async () => {
  await control.click('button:has-text("Bautismo")', { timeout: 3000 });
  await control.waitForSelector('[data-slide-builder]', { timeout: 5000 });
});
await shot('3-baptism');

await step('type a name on slide 1', async () => {
  const title = control.locator('[data-slide-builder] input').nth(1);
  await title.fill('Bautismo de María');
  await control.locator('[data-slide-builder] textarea').fill('Sábado 6 de diciembre');
});
await step('slide 3: picture and text', async () => {
  await control.locator('[data-filmstrip] button').nth(2).click();
});
await step('choose a picture', async () => {
  await control.locator('[data-slide-builder] button:has-text("Elegir")').click();
  await control.locator('[data-picture-picker] button[title="Vitral"]').click();
});
await shot('4-slide3');
await step('full picture layout', async () => {
  await control.locator('[data-slide-ribbon] button:has-text("Imagen completa")').click();
});
await shot('4b-full-picture');
await step('back to picture and text', async () => {
  await control.locator('[data-slide-ribbon] button:has-text("Imagen y texto")').click();
});

await step('background picker', async () => {
  await control.locator('[data-slide-ribbon] button:has-text("Cambiar")').click();
  await control.waitForSelector('[data-picture-picker]', { timeout: 3000 });
});
await shot('5-picker');
await step('pick wine colour', async () => {
  await control.locator('[data-picture-picker] button[title="Vino"]').click();
});
await step('add a slide', async () => {
  await control.locator('[data-filmstrip] button:has-text("Añadir")').click();
  await control.locator('[data-slide-builder] input').nth(1).fill('Gracias por acompañarnos');
});
await shot('6-added');

await step('send to screen', async () => {
  await control.locator('[data-filmstrip] button').first().click();
  await control.locator('[data-slide-builder] button:has-text("Enviar")').click();
  await control.waitForTimeout(1200);
  const text = await output.locator('body').innerText();
  if (!text.includes('Bautismo de María')) throw new Error(`projector shows: ${text.slice(0, 80)}`);
});
await shot('7-live');

await step('next slide on air', async () => {
  await control.keyboard.press('ArrowRight');
  await control.waitForTimeout(800);
  const text = await output.locator('body').innerText();
  if (!text.includes('Romanos 6:4')) throw new Error(`projector shows: ${text.slice(0, 80)}`);
});
await shot('8-next');

await step('add to a program', async () => {
  await control.click('button:has-text("Programas")').catch(() => {});
  await control.waitForTimeout(300);
  const create = control.locator('button:has-text("Nuevo programa")').first();
  if (await create.count()) await create.click();
  await control.click('button:has-text("Recursos")');
  await control.locator('[data-slide-builder] .add-to-program').click({ timeout: 3000 });
  await control.waitForTimeout(800);
  const rows = await control.locator('text=Bautismo').count();
  if (rows < 2) throw new Error('not in the program');
});
await shot('9-program');

if (errors.length) console.log('errors:', [...new Set(errors)].join(' | '));
await app.close();
process.exit(failed ? 1 : 0);
