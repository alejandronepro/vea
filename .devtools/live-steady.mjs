// The live controls hold still through a program: a hymn with its recording,
// then a Bible passage, then the hymn again to its last stanza. Records where
// Fondo/Terminar and the program list sit at every step, and fails if either moves.
//   xvfb-run node .devtools/live-steady.mjs <out-dir> <profile-dir>
// Needs a recording for hymn 100: put any mp3 at
// assets/hymnal-audio/instrumental/100.mp3 (gitignored).
// With BEFORE=1 it only reports and shoots (for main).
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const [out = '/tmp/live-steady', profile = '/tmp/live-steady-profile'] = process.argv.slice(2);
const before = process.env.BEFORE === '1';
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const store = path.join(profile, 'store');
fs.mkdirSync(store, { recursive: true });
const now = new Date().toISOString();
const write = (k, d) => fs.writeFileSync(path.join(store, `${k}.json`), JSON.stringify({ version: 2, data: d }));
// A program: hymn 100 with its recording, a passage, then hymn 100 again.
write('services', [{ id: 'svc', name: 'Culto de sábado', cues: [
  { id: 'c1', kind: 'hymn', label: 'Himno 100', ref: '100' },
  { id: 'c2', kind: 'bible', label: 'Juan 3:16-18', ref: '42:3:16-18' },
  { id: 'c3', kind: 'hymn', label: 'Himno 100', ref: '100' }], createdAt: now, updatedAt: now }]);
write('settings', { language: 'es', openOutputOnLaunch: true });

const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3500));
const c = app.windows().find((w) => !w.url().includes('#/output'));
await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  w.unmaximize();
  w.setSize(1366, 768);
  w.center();
});
const wait = (ms = 800) => c.waitForTimeout(ms);
const errors = [];
c.on('pageerror', (e) => errors.push(e.message));
const click = async (s) => {
  try {
    await c.locator(s).first().click({ timeout: 2500 });
  } catch {
    console.log('miss', s);
  }
};
const shot = (name) => c.screenshot({ path: `${out}/${name}.png` });

/** Where the controls under the monitor sit. */
const where = () =>
  c.evaluate(() => {
    const top = (el) => (el ? Math.round(el.getBoundingClientRect().top) : null);
    const footer = document.querySelector('[data-live-controls]');
    const program = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Culto de sábado'));
    return {
      fondo: top(document.querySelector('[data-fondo-toggle]')),
      program: top(program),
      caption: footer?.previousElementSibling?.textContent ?? '',
    };
  });
/** Siguiente until the caption no longer names `what`. */
const pastIt = async (what) => {
  for (let i = 0; i < 20; i++) {
    if (!(await where()).caption.includes(what)) return;
    await c.keyboard.press('ArrowRight');
    await wait(120);
  }
};

await click('button:has-text("Culto de sábado")');
await click('button:has-text("Comenzar")');
await wait(1500);

const samples = [];
const sample = async (label) => {
  const at = await where();
  samples.push({ label, ...at });
  console.log(label.padEnd(18), JSON.stringify(at));
};

await sample('hymn');
await shot('1-hymn');
for (let i = 0; i < 4; i++) {
  await wait(500);
  await sample(`hymn-playing-${i}`);
}
await c.keyboard.press('ArrowRight');
await wait(400);
await sample('hymn-stanza');
await shot('2-stanza');

// Leave the hymn, sampling every 100ms across the change: a row that waits
// for the music to fade used to drop half a second into the passage.
await pastIt('Himno 100');
for (let i = 0; i < 10; i++) {
  await sample(`bible-${i * 100}ms`);
  await wait(100);
}
await shot('3-bible');
await pastIt('Juan');
await wait(800);
await sample('last-hymn');
await shot('4-last-hymn');
// The last stanza of the last item.
for (let i = 0; i < 4; i++) {
  await c.keyboard.press('ArrowRight');
  await wait(120);
}
await wait(600);
await sample('last-slide');
await shot('5-last-slide');

const fondos = new Set(samples.map((s) => s.fondo));
const programs = new Set(samples.map((s) => s.program));
const failures = [];
if (fondos.size > 1) failures.push(`Fondo and Terminar moved: ${[...fondos].join(', ')}`);
if (programs.size > 1) failures.push(`the program list moved: ${[...programs].join(', ')}`);
if (errors.length) failures.push(`page errors: ${errors.join(' | ')}`);
for (const f of failures) console.log(`${before ? 'note' : 'FAIL'} ${f}`);
if (!failures.length) console.log('ok   controls held still');
await app.close();
process.exit(!before && failures.length ? 1 : 0);
