// Release check: run the things a Saturday operator does, in the real app, and
// fail loudly if any of them break. Run before every release.
//
//   npm run build && node .devtools/release-check.mjs <out dir> [path to packaged app]
//
// With no app path it runs the built bundle from dist/. A fresh profile is used
// each time, so stored settings never hide a broken default.
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import os from 'os';
import path from 'path';

const [out = '.devtools/out/release', executablePath] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-check-'));

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const app = await electron.launch(
  executablePath
    ? { executablePath, args: [`--user-data-dir=${profile}`] }
    : { args: ['.', `--user-data-dir=${profile}`] },
);
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3000));

const control = app.windows().find((w) => !w.url().includes('#/output'));
check(!!control, 'control window opened');
// The projector no longer opens by itself (0.1.70): the operator presses
// Proyector, which must open it in one click.
check(!app.windows().some((w) => w.url().includes('#/output')), 'projector stays closed at start');
await control.locator('button[data-projector-state="closed"]').first().click();
await new Promise((r) => setTimeout(r, 2000));
const windows = app.windows();
const output = windows.find((w) => w.url().includes('#/output'));
check(!!output, 'Proyector opens the output window in one click');
if (!control || !output) process.exit(1);

const errors = [];
for (const win of windows) {
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
}

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const screenText = () => output.evaluate(() => document.getElementById('root')?.innerText.trim() ?? '');
const barText = async () => (await control.locator('footer').innerText()).replace(/\s+/g, ' ');
const shot = async (name) => {
  await control.screenshot({ path: `${out}/${name}.png` });
  await output.screenshot({ path: `${out}/${name}-out.png` });
};
const blur = () => control.evaluate(() => (document.activeElement)?.blur());

// ── Hymnal ──────────────────────────────────────────────────────────────────
await control.click('button:has-text("Himnario")');
const search = control.locator('input').first();
await search.click();
await control.keyboard.type('246');
await control.keyboard.press('Enter');
await control.keyboard.type('12');
check((await search.inputValue()) === '12', 'a new hymn number replaces the last one');

await search.fill('246');
await search.press(`${mod}+Enter`);
await control.waitForTimeout(4000);
await shot('01-hymn');
check((await screenText()).includes('Te quiero'), 'hymn 246 is on the projector');
const bar = await barText();
check(/0:0[1-9]|0:[1-5]\d/.test(bar), `recording is playing (${bar.match(/\d+:\d\d \/ \d+:\d\d/)?.[0] ?? 'no clock'})`);

// Recordings must also answer a CORS fetch: the preview's video levels and
// Web Audio both make one, and Chromium refuses schemes not marked for it.
const fetched = await control.evaluate(async () =>
  fetch('vea-hymn://instrumental/246', { headers: { Range: 'bytes=0-1023' } })
    .then((r) => r.status)
    .catch((e) => String(e)),
);
check([200, 206].includes(fetched), `recording answers a fetch (${fetched})`);

await blur();
const before = await screenText();
await control.keyboard.press('ArrowRight');
await control.waitForTimeout(600);
check((await screenText()) !== before, 'arrow key moves to the next slide');

await control.keyboard.press('b');
await control.waitForTimeout(300);
check(
  (await control.locator('footer button:has-text("Negro")').getAttribute('aria-pressed')) === 'true',
  'B blacks the screen',
);
await control.keyboard.press('b');

// ── Countdown over the hymn ─────────────────────────────────────────────────
await control.click('nav button:has-text("Mensajes")');
await control.click('main button:has-text("Cuenta regresiva")');
await control.waitForTimeout(400);
await control.click('main button:has-text("Enviar")');
await control.waitForTimeout(1500);
await shot('02-countdown');
check(/\d\d:\d\d/.test(await screenText()), 'countdown is on the projector');
check(!/\d+:\d\d \/ \d+:\d\d/.test(await barText()), 'starting a countdown stops the hymn');
const end = control.locator('footer button:has-text("Terminar")');
check(await end.isEnabled(), 'End is available during a countdown');
await end.click();
await control.waitForTimeout(800);
check((await screenText()) === '', 'End empties the projector');
check((await control.locator('[data-idle-screen]').count()) === 1, 'monitor says nothing is on screen');

// ── Bible, messages, search ─────────────────────────────────────────────────
await control.click('button:has-text("Biblia")');
await control.waitForTimeout(800);
await shot('03-bible');
check((await control.locator('main, #root').first().innerText()).length > 50, 'Bible panel renders');

await control.click('button:has-text("Mensajes")');
await control.waitForTimeout(400);
await shot('04-messages');

await control.keyboard.press(`${mod}+k`);
await control.waitForTimeout(300);
await control.keyboard.type('juan 3:16');
await control.waitForTimeout(800);
await shot('05-palette');
await control.keyboard.press('Escape');

console.log('console errors:', errors.length ? JSON.stringify(errors.slice(0, 8), null, 1) : 'none');
check(errors.length === 0, 'no console errors');

await app.close();
fs.rmSync(profile, { recursive: true, force: true });
if (failures.length) {
  console.log(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
