// PowerPoint smoke test: import a .pptx through the asset browser, send it,
// step through it with the keys a clicker sends (on both windows), open the
// presenter view and check the notes. Exits non-zero on any failure.
//
//   node .devtools/slides-smoke.mjs <path to Vea.exe | --dev> <out dir> [profile dir]
//
// The fixture has five slides, the second hidden, so the show has four.
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const [target, out, profile] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const args = profile ? [`--user-data-dir=${profile}`] : [];
const app = await electron.launch(
  target === '--dev' ? { args: ['.', ...args] } : { executablePath: target, args },
);
await app.firstWindow();
await new Promise((r) => setTimeout(r, 4000));

// The projector no longer opens at start (0.1.70): press Proyector.
{
  const first = app.windows().find((w) => !w.url().includes('#/output'));
  if (first && !app.windows().some((w) => w.url().includes('#/output'))) {
    await first.locator('button[data-projector-state="closed"]').first().click({ timeout: 10000 }).catch(() => {});
    for (let i = 0; i < 40 && !app.windows().some((w) => w.url().includes('#/output')); i++) await new Promise((r) => setTimeout(r, 250));
    await new Promise((r) => setTimeout(r, 1500));
  }
}
const windows = app.windows();
const control = windows.find((w) => !w.url().includes('#/output'));
const output = windows.find((w) => w.url().includes('#/output'));
check(!!control && !!output, 'both windows opened');

const errors = [];
for (const win of windows) {
  win.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    if (m.type() === 'warning' && /deck/.test(m.text())) console.log('warn:', m.text());
  });
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
}

// Put the deck in Documents, where the asset browser can reach it.
const documents = await app.evaluate(({ app }) => app.getPath('documents'));
fs.mkdirSync(documents, { recursive: true });
const deckFile = path.join(documents, 'Vea prueba.pptx');
fs.copyFileSync(new URL('./fixtures/slides/sample.pptx', import.meta.url), deckFile);
console.log('deck:', deckFile);

const shot = async (name) => {
  await control.waitForTimeout(700);
  await control.screenshot({ path: `${out}/${name}.png` });
  await output.screenshot({ path: `${out}/${name}-out.png` });
};

const outputSlide = () =>
  output.evaluate(() => {
    // The slide's picture, not the background behind it (on by default since 0.1.76).
    const img = [...document.querySelectorAll('#root img')].find((el) => /\d{3}\.png$/.test(decodeURIComponent(el.getAttribute('src') ?? '')));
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

// Assets → Browse → Documents → the deck → Send.
await control.click('button:has-text("Archivos"), button:has-text("Files")');
await control.click('button[aria-haspopup="menu"]', { timeout: 3000 }).then(() => control.click('[role="menuitem"][title="Explorar el equipo"], [role="menuitem"][title="Browse this computer"]')).catch(() => {});
await control.click('nav button:has-text("Documentos"), nav button:has-text("Documents")');
const tile = control.locator('figure', { hasText: 'Vea prueba.pptx' });
await tile.waitFor({ timeout: 10000 });
await tile.hover();
const started = Date.now();
await tile.locator('button[aria-label="Enviar"], button[aria-label="Send"]').click();

const first = await waitForSlide(1, 150_000);
console.log(`rendered in ${((Date.now() - started) / 1000).toFixed(1)}s`);
check(first === 1, 'first slide on the output window');
await shot('10-deck-live');

const userData = await app.evaluate(({ app }) => app.getPath('userData'));
const slidesRoot = path.join(userData, 'slides');
const deckDir = fs.existsSync(slidesRoot)
  ? fs.readdirSync(slidesRoot).map((d) => path.join(slidesRoot, d)).find((d) => fs.existsSync(path.join(d, 'manifest.json')))
  : null;
const deck = deckDir ? JSON.parse(fs.readFileSync(path.join(deckDir, 'manifest.json'), 'utf8')) : null;
console.log('engine:', deck?.engine, 'slides:', deck?.slides.length, 'size:', `${deck?.width}x${deck?.height}`);
check(deck?.slides.length === 4, 'hidden slide left out (4 of 5)');
check(deck?.slides[0]?.notes === 'Saludar a todos. Anunciar el himno de apertura.', 'notes of slide 1 kept, accents intact');
check(deck?.slides[1]?.notes === 'Recordar la cena del viernes.\nPedir voluntarios.', 'multi-line notes of slide 2');

// The keys a clicker sends, on the control window.
await control.locator('body').click({ position: { x: 5, y: 300 } }).catch(() => {});
await control.keyboard.press('PageDown');
check((await waitForSlide(2)) === 2, 'PageDown advances');
await control.keyboard.press('ArrowRight');
check((await waitForSlide(3)) === 3, 'ArrowRight advances');
await control.keyboard.press('PageUp');
check((await waitForSlide(2)) === 2, 'PageUp goes back');
await control.keyboard.press('End');
check((await waitForSlide(4)) === 4, 'End goes to the last slide');
await control.keyboard.press('Home');
check((await waitForSlide(1)) === 1, 'Home goes to the first slide');
await control.keyboard.type('3');
await control.keyboard.press('Enter');
check((await waitForSlide(3)) === 3, 'typing 3 then Enter jumps to slide 3');

// The same keys, pressed while the projector window has focus.
await output.bringToFront();
await output.click('#root', { position: { x: 10, y: 10 } }).catch(() => {});
await output.waitForTimeout(400);
await output.keyboard.press('PageDown');
check((await waitForSlide(4)) === 4, 'PageDown on the output window advances');
await output.keyboard.press('PageUp');
check((await waitForSlide(3)) === 3, 'PageUp on the output window goes back');
await control.bringToFront();

// Presenter view.
await control.keyboard.press('F5');
await control.waitForTimeout(800);
// This slide has no notes, so the presenter gives the room to Siguiente.
const opened = await control.locator('[role=dialog][aria-label="Vista del predicador"]').count();
const notes = await control.locator('[data-testid="presenter-notes"]').count();
check(opened === 1 && notes === 0, 'presenter view open, no notes panel on a slide without notes');
await control.keyboard.press('Home');
await waitForSlide(1);
await control.waitForTimeout(400);
const notes1 = await control.locator('[data-testid="presenter-notes"]').innerText().catch(() => '');
check(notes1.includes('Anunciar el himno de apertura'), 'presenter shows the speaker notes');
await control.keyboard.press('ArrowRight');
await waitForSlide(2);
await shot('11-presenter');
await control.keyboard.press('b');
await control.waitForTimeout(500);
await shot('12-presenter-black');
await control.keyboard.press('b');
await control.keyboard.press('Escape');
await control.waitForTimeout(400);
check((await control.locator('[data-testid="presenter-notes"]').count()) === 0, 'Esc leaves the presenter view');
check((await outputSlide()) === 2, 'leaving the presenter keeps the slide on screen');

// Re-sending is instant: the render is cached. Navigate back to the file
// explicitly rather than trusting the panel to have kept its place.
await control.click('button:has-text("Archivos"), button:has-text("Files")');
await control.click('button[aria-haspopup="menu"]', { timeout: 3000 }).then(() => control.click('[role="menuitem"][title="Explorar el equipo"], [role="menuitem"][title="Browse this computer"]')).catch(() => {});
await control.click('nav button:has-text("Documentos"), nav button:has-text("Documents")');
await shot('13-assets-before-resend');
await tile.waitFor({ timeout: 10000 });
await tile.hover();
const again = Date.now();
await tile.locator('button[aria-label="Enviar"], button[aria-label="Send"]').click();
check((await waitForSlide(1, 5000)) === 1, 'cached deck sends again');
console.log(`re-send took ${Date.now() - again}ms`);
await shot('14-assets');

const relevant = errors.filter((e) => !/Autofill|GPU|gpu/.test(e));
console.log('console errors:', relevant.length ? JSON.stringify(relevant.slice(0, 8), null, 1) : 'none');
check(relevant.length === 0, 'no console errors');

await app.close();
if (failures.length) {
  console.log(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
