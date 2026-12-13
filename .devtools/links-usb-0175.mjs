// 0.1.75: PowerPoint buttons that jump between slides, and USB sticks.
//
//   node .devtools/links-usb-0175.mjs <path to Vea.exe | --dev> <out dir> <before|after> [profile dir]
//
// Plugs in a fake USB stick (a folder under /media, Linux only) after Vea has
// started, then: the toast, the stick's files, adding to Recursos, sending a
// deck from the stick, and following its buttons on the program monitor, the
// projector and the presenter view. "before" takes the same shots on a build
// without the feature and checks nothing. Exits non-zero on any failure.
import { _electron as electron } from 'playwright-core';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const [target, out, mode = 'after', profileArg] = process.argv.slice(2);
const after = mode === 'after';
fs.mkdirSync(out, { recursive: true });
const profile = profileArg ?? fs.mkdtempSync(path.join(os.tmpdir(), 'vea-0175-'));

const failures = [];
const check = (ok, what) => {
  if (!after) return;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const fixtures = new URL('./fixtures/', import.meta.url).pathname;
const stick = '/media/KINGSTON';
fs.rmSync(stick, { recursive: true, force: true });

const app = await electron.launch(
  target === '--dev'
    ? { args: ['.', `--user-data-dir=${profile}`] }
    : { executablePath: target, args: [`--user-data-dir=${profile}`] },
);
await app.firstWindow();
await new Promise((r) => setTimeout(r, 4000));
{
  const first = app.windows().find((w) => !w.url().includes('#/output'));
  await first.locator('button[data-projector-state="closed"]').first().click({ timeout: 10000 }).catch(() => {});
  for (let i = 0; i < 40 && !app.windows().some((w) => w.url().includes('#/output')); i++) await new Promise((r) => setTimeout(r, 250));
  await new Promise((r) => setTimeout(r, 1500));
}
const control = app.windows().find((w) => !w.url().includes('#/output'));
const output = app.windows().find((w) => w.url().includes('#/output'));
const errors = [];
for (const win of app.windows()) {
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
}
const shot = async (name, win = control) => {
  await win.waitForTimeout(600);
  await win.screenshot({ path: `${out}/${name}.png` });
};
const outputSlide = () =>
  output.evaluate(() => {
    const img = document.querySelector('#root img');
    const m = img && decodeURIComponent(img.getAttribute('src') ?? '').match(/(\d{3})\.png$/);
    return m ? Number(m[1]) : null;
  });
const waitForSlide = async (n, ms = 8000) => {
  const until = Date.now() + ms;
  let got = null;
  while (Date.now() < until) {
    got = await outputSlide();
    if (got === n) return got;
    await control.waitForTimeout(150);
  }
  return got;
};

// ── Plug in the stick ───────────────────────────────────────────────────────
const deep = path.join(stick, 'Iglesia', 'Diciembre');
fs.mkdirSync(deep, { recursive: true });
fs.copyFileSync(path.join(fixtures, 'slides/links.pptx'), path.join(deep, 'Menú escuela sabática.pptx'));
fs.copyFileSync(path.join(fixtures, 'share/bautismo-octubre.jpg'), path.join(stick, 'bautismo.jpg'));
fs.copyFileSync(path.join(fixtures, 'share/La gracia que transforma.pdf'), path.join(deep, 'Boletín diciembre.pdf'));
fs.copyFileSync(path.join(fixtures, 'slides/sample.pptx'), path.join(stick, 'Historia niños.pptx'));
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=3', '-pix_fmt', 'yuv420p', path.join(stick, 'Informe misionero.mp4')]);
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', path.join(deep, 'Especial coro.mp3')]);
fs.writeFileSync(path.join(stick, 'impuestos.docx'), 'not shown');
fs.mkdirSync(path.join(stick, 'System Volume Information'));
fs.writeFileSync(path.join(stick, 'System Volume Information', 'x.jpg'), 'not shown');

await control.click('button:has-text("Recursos")');
let toast = control.locator('[role=status] button:has-text("Ver archivos")');
await toast.waitFor({ timeout: 10000 }).catch(() => {});
check((await toast.count()) === 1, 'plugging in a stick shows a toast with Ver archivos');
await shot('1-usb-toast');

if (after) {
  await toast.click();
  await control.locator('[data-usb-file]').first().waitFor({ timeout: 10000 }).catch(() => {});
  const names = await control.locator('[data-usb-file]').evaluateAll((els) => els.map((e) => e.getAttribute('data-usb-file')));
  console.log('on the stick:', names.join(', '));
  check(names.length === 6, 'six presentable files listed, from every folder');
  check(!names.includes('impuestos.docx') && !names.includes('x.jpg'), 'other files and system folders left out');
  check((await control.locator('[data-usb-file="Especial coro.mp3"]').innerText()).includes('Iglesia › Diciembre'), 'folder shown under the name');
  await control.locator('[data-usb-file="bautismo.jpg"]').click();
  await control.locator('[data-usb-file="Informe misionero.mp4"]').click();
  await shot('2-usb-files');
  await control.locator('[data-usb-add-library]').click();
  await control.waitForTimeout(1200);
  const userData = await app.evaluate(({ app }) => app.getPath('userData'));
  const copied = fs.readdirSync(path.join(userData, 'usb')).flatMap((d) => fs.readdirSync(path.join(userData, 'usb', d)));
  check(copied.includes('bautismo.jpg') && copied.includes('Informe misionero.mp4'), 'files copied into Vea');
  await shot('3-usb-added');

  // Send the menu deck straight from the stick.
  const tile = control.locator('[data-usb-file="Menú escuela sabática.pptx"]');
  await tile.hover();
  await tile.locator('button[aria-label="Enviar"]').click();
} else {
  await control.click('button[aria-haspopup="menu"]', { timeout: 3000 }).then(() => control.click('[role="menuitem"][title="Explorar el equipo"]')).catch(() => {});
  await control.waitForTimeout(800);
  await shot('2-usb-files');
  // No USB view: send the deck from Documents.
  const documents = await app.evaluate(({ app }) => app.getPath('documents'));
  fs.mkdirSync(documents, { recursive: true });
  fs.copyFileSync(path.join(fixtures, 'slides/links.pptx'), path.join(documents, 'Menú escuela sabática.pptx'));
  await control.click('nav button:has-text("Documentos")');
  const tile = control.locator('figure', { hasText: 'Menú escuela sabática.pptx' });
  await tile.waitFor({ timeout: 10000 });
  await tile.hover();
  await tile.locator('button[aria-label="Enviar"]').click();
}

check((await waitForSlide(1, 150_000)) === 1, 'menu deck on screen');
await control.waitForTimeout(800);
await shot('4-deck-menu');

// ── Buttons on the program monitor ──────────────────────────────────────────
const links = control.locator('[data-deck-link]');
check((await links.count()) === 3, 'three buttons on the menu slide');
check((await control.locator('[data-has-links]').count()) === 4, 'slide chips mark the four slides with buttons');
if (after) {
  await links.nth(0).hover();
  await shot('5-hover');
  await links.nth(0).click();
  check((await waitForSlide(2)) === 2, 'Himno button jumps to slide 2');
  const back = control.locator('[data-jump-back]');
  check((await back.innerText().catch(() => '')).includes('Volver a la 1'), 'Volver a la 1 shown after the jump');
  await shot('6-jumped');
  await back.click();
  check((await waitForSlide(1)) === 1, 'Volver goes back');
  check((await back.count()) === 0, 'Volver gone once back');

  // The grouped button, clicked on the projector itself.
  const projected = output.locator('[data-deck-link]');
  check((await projected.count()) === 3, 'buttons are clickable on the projector');
  const outline = await projected.nth(2).evaluate((el) => getComputedStyle(el).outlineStyle);
  check(outline === 'none', 'nothing drawn over the buttons on the projector');
  await projected.nth(2).click();
  check((await waitForSlide(4)) === 4, 'grouped Misiones button on the projector jumps to slide 4');
  await control.bringToFront();

  // "Volver" text link = last slide viewed; "Menú" = first slide.
  await control.locator('[data-deck-link="back"]').click();
  check((await waitForSlide(1)) === 1, 'text link "Volver" goes to the last slide viewed');
  await control.locator('[data-deck-link="1"]').click();
  await waitForSlide(2);
  await control.locator('[data-deck-link="first"]').click();
  check((await waitForSlide(1)) === 1, 'Menú button goes to the first slide');

  // Preview and thumbnails never move the screen.
  await control.keyboard.press('F5');
  await control.waitForTimeout(800);
  const presenterLinks = control.locator('[role=dialog] [data-deck-link]');
  check((await presenterLinks.count()) === 3, 'buttons in the presenter view');
  await presenterLinks.nth(1).click();
  check((await waitForSlide(3)) === 3, 'Lección button in the presenter view jumps to slide 3');
  await shot('7-presenter');
  await control.keyboard.press('Escape');

  // Taking the stick out.
  fs.rmSync(stick, { recursive: true, force: true });
  toast = control.locator('[role=status]', { hasText: 'Se quitó la memoria USB' });
  await toast.waitFor({ timeout: 10000 }).catch(() => {});
  check((await toast.count()) === 1, 'removing the stick says so');
  check((await outputSlide()) === 3, 'the deck stays on screen after the stick is gone');
  await shot('8-removed');
} else {
  await shot('5-hover');
}
fs.rmSync(stick, { recursive: true, force: true });

const relevant = errors.filter((e) => !/Autofill|GPU|gpu|404/.test(e));
console.log('console errors:', relevant.length ? JSON.stringify(relevant.slice(0, 8), null, 1) : 'none');
check(relevant.length === 0, 'no console errors');
await app.close();
if (failures.length) {
  console.log(`\n${failures.length} failed`);
  process.exit(1);
}
console.log('\nall checks passed');
