// 0.1.63: announcement loop, share program, hymn history, sunset. Runs on main too.
//   xvfb-run node .devtools/features-0163.mjs <out> <profile>   (VEA_AFTER=1 asserts)
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const [out, profile] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(path.join(profile, 'store'), { recursive: true });
fs.mkdirSync(out, { recursive: true });
const after = process.env.VEA_AFTER === '1';

// History from earlier Sabbaths: 246 three weeks ago, 100 two months ago.
const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
fs.writeFileSync(
  path.join(profile, 'store', 'recents.json'),
  JSON.stringify({
    version: 3,
    data: {
      hymns: [246, 100, 1],
      bible: [],
      services: [],
      hymnDates: { 246: [day(18), day(60)], 100: [day(60)], 1: [day(18)], 73: [day(11)] },
    },
  }),
);

let failures = 0;
const expect = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) failures++; };
const errors = [];
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3500));
const control = app.windows().find((w) => !w.url().includes('#/output'));
control.on('pageerror', (e) => errors.push(e.message));
await app.evaluate(({ BrowserWindow }) => {
  const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  c.unmaximize(); c.setContentSize(1440, 900); c.center();
});
// Saving a PDF asks where: answer for the operator.
const pdfPath = path.join(profile, 'programa.pdf');
await app.evaluate(({ dialog }, file) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
}, pdfPath);
await app.evaluate(({ shell }) => { shell.openPath = async () => ''; });
const wait = (ms = 700) => control.waitForTimeout(ms);
const shot = async (name) => { await wait(); await control.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
const tryc = async (s) => {
  try { await control.locator(s).first().click({ timeout: 2500 }); return true; } catch { console.log('miss', s); return false; }
};

// A program with 246 (sung three weeks ago), 100 and a header.
await tryc('button:has-text("Nuevo programa")');
await wait();
await tryc('nav button:has-text("Himnario")');
for (const n of ['246', '100', '73']) {
  await control.locator('input').first().fill(n);
  await control.keyboard.press('Enter');
  await wait(400);
  await tryc('button:has-text("Al programa")');
}
await control.locator('input').first().fill('246');
await control.keyboard.press('Enter');
await shot('1-hymn');
if (after) expect((await control.locator('[data-last-sung]').innerText()).includes('Cantado'), 'hymn says when it was last sung');
await shot('2-program');
if (after) expect(await control.locator('[data-repeat]').count() >= 2, 'program flags hymns sung in the last four weeks');

// 4. History.
await control.locator('input').first().fill('');
await tryc('button[aria-label="Limpiar"], button[title="Limpiar"]');
await control.keyboard.press('Escape');
await wait();
if (after) {
  await tryc('[data-history-open]');
  await shot('3-history');
  expect(await control.locator('[data-history] section').count() >= 3, 'history lists the days');
  await control.keyboard.press('Escape');
}

// 2. Share the program.
await tryc('[aria-label="Más opciones"], header button:has(svg.lucide-more-horizontal)');
await wait(400);
await shot('4-program-menu');
if (after) {
  await tryc('[role="menuitem"]:has-text("Compartir el programa")');
  await shot('5-share');
  const text = await control.locator('[data-share-text]').innerText();
  expect(text.startsWith('*Culto') && text.includes('1. 246'), 'share text has the name and numbered items');
  await tryc('button:has-text("Guardar PDF")');
  await wait(2500);
  expect(fs.existsSync(pdfPath) && fs.statSync(pdfPath).size > 1000, 'PDF saved');
  await control.keyboard.press('Escape');
} else {
  await control.keyboard.press('Escape');
}

// 5. Sunset: set the church, then the countdown page.
await tryc('button:has-text("Ajustes")');
await wait();
if (after) {
  await control.locator('[data-church-location]').fill('18.4861, -69.9312');
  await shot('6-settings');
}
await tryc('nav button:has-text("Mensajes")');
await tryc('main button:has-text("Cuenta regresiva")');
await shot('7-countdown');
if (after) expect(await control.locator('[data-sunset="set"] button').count() === 2, 'Friday and Saturday sunset shown');

// 1. Announcement loop.
await tryc('main button:has-text("Mensaje")');
await wait();
if (after) {
  await tryc('main button:has-text("Avisos en bucle")');
  await wait();
  // A start time an hour from now, so the countdown takes its turn.
  const at = new Date(Date.now() + 60 * 60_000);
  await control.locator('[data-loop-panel] input[type="time"]').fill(`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`);
  await tryc('[data-loop-start]');
  await wait(1500);
  await shot('8-loop');
  expect(await control.locator('[data-loop-on]').count() === 1, 'loop says it is running');
  const first = await control.locator('[data-loop-left]').innerText();
  await control.waitForTimeout(8500);
  await shot('8b-loop-next');
  expect((await control.locator('[data-loop-panel]').innerText()).includes('Mostrando 2'), 'loop moved to the second notice');
  await tryc('[data-loop-stop]');
  console.log('until text:', first);
}

await app.close();
console.log(errors.length ? `ERRORS ${JSON.stringify(errors)}` : 'no page errors');
process.exit(failures ? 1 : 0);
