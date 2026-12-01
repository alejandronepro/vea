// 0.1.55: headers and notes in a programa (text comes from Mensajes).
//   xvfb-run node .devtools/program-sections.mjs <out> <profile>
// Builds: Escuela Sabática / hymn 100 / Culto divino / note / text "Bienvenidos" / hymn 246,
// then starts it and checks headers and notes are never on screen and the text is.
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
const wait = (ms = 700) => control.waitForTimeout(ms);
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
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };

await click('button:has-text("Nuevo programa")');
await wait();
const can = (await control.locator('[data-add-own]').count()) > 0;
console.log('has header button', can);

// The "Añadido al programa" toast sits over the programa's foot for a moment.
const noToast = () => control.waitForFunction(() => !document.querySelector('[role=status] > *'), null, { timeout: 15000 });
async function header(name) {
  if (!can) return;
  await noToast();
  await click('[data-add-own]');
  await click('[role=menuitem]:has-text("Encabezado")');
  await control.locator('[role=dialog] input').fill(name);
  await control.keyboard.press('Enter');
  await wait(400);
}
async function note(words) {
  if (!can) return;
  await noToast();
  await click('[data-add-own]');
  await click('[role=menuitem]:has-text("Nota")');
  await control.locator('[role=dialog] textarea').fill(words);
  await shot('2-note-dialog');
  await click('[role=dialog] button[type=submit]');
  await wait(400);
}
async function hymn(n) {
  const search = control.locator('input').first();
  await search.fill(String(n));
  await control.keyboard.press('Enter');
  await wait(500);
  await click('button.add-to-program');
  await wait(400);
}
async function text(words) {
  if (!can) return;
  await noToast();
  // Text for the screen comes from Mensajes, with its own Al programa.
  await click('[data-add-own]');
  await shot('2-add-menu');
  await control.keyboard.press('Escape');
  await click('button:has-text("Mensajes")');
  await wait(600);
  await control.locator('textarea').first().fill(words);
  await click('button.add-to-program');
  await wait(400);
  await click('button:has-text("Himnario")');
  await wait(400);
}

await header('Escuela Sabática');
await hymn(100);
await noToast();
const listTop = async () => (await control.locator('ol').first().boundingBox())?.height ?? 0;
await header('Culto divino');
await note('El pastor da la bienvenida');
await text('Bienvenidos a la casa de Dios');
await hymn(246);
await noToast();
await shot('1-program');

const rows = await control.locator('ol > li').allInnerTexts();
console.log(rows.map((r) => r.replace(/\s+/g, ' ').trim()));
await click('button[data-start-service]');
await wait(1500);
await shot('3-started');
console.log('program list height while running', await listTop());
if (can) {
  const live = await control.locator('li.bg-onair-soft').innerText().catch(() => '');
  if (!live.includes('100')) fail('first live row should be hymn 100, got: ' + live);
  // Jump to the text item by clicking its row.
  await click('ol > li:has-text("Bienvenidos") button');
  await wait(1500);
  await shot('4-text-live');
  const o = outWin();
  const projected = o ? await o.locator('body').innerText() : '';
  if (!projected.includes('Bienvenidos')) fail('projector should show the text, got: ' + projected.slice(0, 80));
  if (projected.includes('Culto divino')) fail('header leaked onto projector');
  if (projected.includes('pastor')) fail('note leaked onto projector');
  // Siguiente from the text goes to hymn 246, stepping over nothing visible.
  await click('ol > li:has-text("100") button');
  await wait(800);
  for (let i = 0; i < 5; i++) { await control.keyboard.press('ArrowRight'); await wait(250); }
  const after = await control.locator('li.bg-onair-soft').innerText().catch(() => '');
  console.log('live after stepping past hymn 100:', after.replace(/\s+/g, ' '));
  if (!after.includes('Bienvenidos')) fail('stepping past hymn 100 should land on the text item');
}
console.log('errors', errors.length, errors.slice(0, 5));
await app.close();
