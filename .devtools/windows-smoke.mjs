// Smoke test for a packaged build: launch the real executable, check both
// windows come up, send a hymn and confirm its recording loads, open the Bible,
// and screenshot everything. Exits non-zero on any failure so CI goes red.
//
//   node .devtools/windows-smoke.mjs <path to Vea.exe> <out dir> [profile dir]
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import http from 'http';
import path from 'path';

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

// The rail is the title bar on Windows: Vea's own minimize / maximize / close.
// macOS keeps its own traffic lights, so there are none to check there.
if (info.platform === 'win32') {
const controls = control.locator('[data-window-controls] button');
check((await controls.count()) === 3, 'title rail draws minimize, maximize and close');
const maximized = () => app.evaluate(({ BrowserWindow }) =>
  BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('#/output'))?.isMaximized());
const before = await maximized();
await controls.nth(1).click();
await control.waitForTimeout(800);
check((await maximized()) === !before, 'maximize button toggles the window');
await control.screenshot({ path: `${out}/01-titlebar-toggled.png`, clip: { x: 0, y: 0, width: 1600, height: 60 } }).catch(() => {});
await controls.nth(1).click();
await control.waitForTimeout(800);
check((await maximized()) === before, 'maximize button restores the window');
await control.screenshot({ path: `${out}/01-titlebar.png`, clip: { x: 0, y: 0, width: 1600, height: 60 } }).catch(() => {});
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

// VEA_SMOKE_SKIP_DOWNLOAD=1 skips this (the Mac build fetches its tools on
// first use, so it needs the internet).
if (process.env.VEA_SMOKE_SKIP_DOWNLOAD !== '1') {
// Descargar: yt-dlp and ffmpeg (bundled, or fetched on a Mac) are found, and a download runs end
// to end into the library. A local server stands in for the web: the runner's
// address is the kind YouTube asks to sign in, so YouTube is tried but only
// reported.
await control.click('button[aria-haspopup="menu"]', { timeout: 3000 }).then(() => control.click('[role="menuitem"]:has-text("Descargar de internet"), [role="menuitem"]:has-text("Download from the web")')).catch(() => {});
await shot('05-download');
const tools = await control.evaluate(() => window.vea.downloaderInfo());
console.log('downloader:', JSON.stringify(tools));
check(tools.available, 'yt-dlp is bundled and runs');
check(tools.ffmpeg, 'ffmpeg is bundled');

const tone = fs.readdirSync('.devtools/fixtures/hymnal-audio/instrumental').find((f) => f.endsWith('.mp3'));
const server = http.createServer((req, res) => {
  const file = path.join('.devtools/fixtures/hymnal-audio/instrumental', tone);
  res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': fs.statSync(file).size });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const link = `http://127.0.0.1:${server.address().port}/prueba-${Date.now()}.mp3`;
const job = await control.evaluate(async (url) => {
  const started = await window.vea.startDownload({ url, mode: 'audio', maxHeight: null, playlist: false, title: 'Prueba' });
  for (let i = 0; i < 120; i++) {
    const found = (await window.vea.listDownloads()).find((j) => j.id === started?.id);
    if (found && !['queued', 'running'].includes(found.state)) return found;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}, link);
server.close();
console.log('download job:', JSON.stringify(job));
check(job?.state === 'done' && job.files.length === 1, 'a download finishes with its file');
await control.waitForTimeout(800);
const inLibrary = await control.evaluate(
  (file) => window.vea.load('assets').then((assets) => Array.isArray(assets) && assets.some((a) => a.path === file)),
  job?.files[0]?.path ?? '',
);
check(inLibrary, 'the downloaded file is added to Mis recursos');
await shot('06-downloaded');

const youtube = await control
  .evaluate(() => window.vea.probeDownload('https://www.youtube.com/watch?v=jNQXAC9IVRw'))
  .then((p) => `ok: ${p.title} · ${p.heights.join('/')}p`)
  .catch((e) => `failed: ${String(e).slice(0, 300)}`);
console.log('youtube probe (informational):', youtube);
}

console.log('console errors:', errors.length ? JSON.stringify(errors.slice(0, 8), null, 1) : 'none');
check(errors.length === 0, 'no console errors');

await app.close();
if (failures.length) {
  console.log(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
