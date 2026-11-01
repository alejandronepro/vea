// Smoke test for a packaged build: launch the real executable, check both
// windows come up, send a hymn and confirm its recording loads, open the Bible,
// and screenshot everything. Exits non-zero on any failure so CI goes red.
//
//   node .devtools/windows-smoke.mjs <path to Vea.exe> <out dir> [profile dir]
import { _electron as electron } from 'playwright-core';
import fs from 'fs';

const [executablePath, out, profile] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const app = await electron.launch({
  executablePath,
  args: profile ? [`--user-data-dir=${profile}`] : [],
});
await app.firstWindow();
await new Promise((r) => setTimeout(r, 4000));

const windows = app.windows();
const control = windows.find((w) => !w.url().includes('#/output'));
const output = windows.find((w) => w.url().includes('#/output'));
check(!!control, 'control window opened');
check(!!output, 'output window opened');
if (control) console.log('control url:', control.url());

const errors = [];
for (const win of windows) {
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
}

const info = await app.evaluate(({ app }) => ({
  packaged: app.isPackaged,
  resources: process.resourcesPath,
  userData: app.getPath('userData'),
  platform: process.platform,
}));
console.log('app:', JSON.stringify(info));
check(info.packaged, 'running as a packaged app');

const shot = async (name) => {
  await control.waitForTimeout(800);
  await control.screenshot({ path: `${out}/${name}.png` });
  if (output) await output.screenshot({ path: `${out}/${name}-out.png` });
};

await shot('01-start');

// Windows has no system title bar: the rail draws the window buttons itself.
if (info.platform === 'win32') {
  const isMax = () => app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('#/output'))?.isMaximized());
  const hasFrame = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('#/output'));
    return w ? w.getBounds().height - w.getContentBounds().height : -1;
  });
  check(hasFrame === 0, `no native title bar (frame height ${hasFrame})`);
  for (const label of ['Minimizar', 'Maximizar', 'Cerrar']) {
    check(await control.locator(`header button[aria-label="${label}"]`).count() === 1, `title rail has ${label}`);
  }
  await control.click('header button[aria-label="Maximizar"]');
  await control.waitForTimeout(800);
  check(await isMax(), 'maximize button maximizes');
  check(await control.locator('header button[aria-label="Restaurar"]').count() === 1, 'button turns into restore');
  await shot('01b-maximized');
  await control.click('header button[aria-label="Restaurar"]');
  await control.waitForTimeout(800);
  check(!(await isMax()), 'restore button restores');
}
const rootText = await control.evaluate(() => document.getElementById('root')?.innerText ?? '');
check(rootText.trim().length > 0, 'control surface rendered');

// Hymnal: find 246 and send it.
await control.click('button:has-text("Himnario"), button:has-text("Hymnal")');
await control.locator('input').first().fill('246');
await control.waitForTimeout(600);
await control.click('button:has-text("Enviar"), button:has-text("Send")');
await control.waitForTimeout(6000);
await shot('02-hymn-live');

// The app's one <audio> element is detached from the DOM, so ask the bundled
// recordings directly: byte-range fetch, then a real decode of the metadata.
const audio = await control.evaluate(async () => {
  const result = {};
  for (const track of ['instrumental', 'sung']) {
    const url = `vea-hymn://${track}/246`;
    const res = await fetch(url, { headers: { Range: 'bytes=0-1023' } }).catch((e) => ({ error: String(e) }));
    const duration = await new Promise((resolve) => {
      const el = new Audio(url);
      el.onloadedmetadata = () => resolve(Math.round(el.duration));
      el.onerror = () => resolve(-1);
      setTimeout(() => resolve(null), 8000);
    });
    result[track] = { status: res.status ?? res.error, duration };
  }
  return result;
});
console.log('audio:', JSON.stringify(audio));
for (const track of ['instrumental', 'sung']) {
  check([200, 206].includes(audio[track].status), `${track} recording served over vea-hymn://`);
  check(audio[track].duration > 0, `${track} recording decodes`);
}

const slide = await output.evaluate(() => document.getElementById('root')?.innerText ?? '');
console.log('output:', slide.replace(/\n/g, ' | ').slice(0, 120));
check(slide.trim().length > 0, 'output window shows the hymn');

// Bible: books are fetched per book from the packaged bundle.
await control.click('button:has-text("Biblia"), button:has-text("Bible")');
await control.waitForTimeout(800);
await control.locator('li button').nth(2).click().catch(() => {});
await shot('03-bible');

await control.click('button:has-text("Recursos"), button:has-text("Assets")').catch(() => {});
await shot('04-assets');

console.log('console errors:', errors.length ? JSON.stringify(errors.slice(0, 8), null, 1) : 'none');
check(errors.length === 0, 'no console errors');

await app.close();
if (failures.length) {
  console.log(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
