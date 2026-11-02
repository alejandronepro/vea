// The pre-service countdown: count to the hour the service starts, over the
// house background, and keep that hour in a program.
// Usage: node .devtools/countdown.mjs <out-dir> <user-data-dir> <background.jpg>
// Steps a build without the feature cannot do are reported, not fatal, so the
// same script shoots the "before" of a comparison.
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const [out, profile, picture] = process.argv.slice(2);
const store = path.join(profile, 'store');
fs.mkdirSync(store, { recursive: true });
fs.mkdirSync(out, { recursive: true });
const image = path.join(profile, 'fondo-iglesia.jpg');
fs.copyFileSync(picture, image);
const write = (key, data) =>
  fs.writeFileSync(path.join(store, `${key}.json`), JSON.stringify({ version: 2, data }));

// The service starts 1 h 12 min from now.
const startsAt = new Date(Date.now() + 72 * 60_000 + 30_000);
const hhmm = `${String(startsAt.getHours()).padStart(2, '0')}:${String(startsAt.getMinutes()).padStart(2, '0')}`;
const now = new Date().toISOString();
write('assets', [
  { id: 'ast_bg', name: 'Fondo iglesia', kind: 'image', path: image, addedAt: now },
]);
write('services', [
  {
    id: 'svc_demo',
    name: 'Culto de sábado',
    cues: [
      { id: 'c0', kind: 'countdown', label: `Cuenta regresiva hasta las ${hhmm}`, ref: `@${hhmm}`, options: { countdownMessage: 'El culto comienza en' } },
      { id: 'c1', kind: 'hymn', label: 'Himno 246', ref: '246' },
    ],
    createdAt: now,
    updatedAt: now,
  },
]);
write('settings', { language: 'es', houseBackgroundId: 'ast_bg', openOutputOnLaunch: true });

const results = [];
const check = (ok, what) => {
  results.push(ok);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};

async function launch() {
  const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
  await app.firstWindow();
  await new Promise((r) => setTimeout(r, 3000));
  const windows = app.windows();
  const control = windows.find((w) => !w.url().includes('#/output'));
  const output = windows.find((w) => w.url().includes('#/output'));
  return { app, control, output };
}

let { app, control, output } = await launch();
const errors = [];
const watch = () => {
  for (const win of app.windows()) win.on('pageerror', (e) => errors.push(e.message));
};
watch();
const shot = async (name) => {
  await control.waitForTimeout(1200);
  await control.screenshot({ path: `${out}/${name}.png` });
  if (output) await output.screenshot({ path: `${out}/${name}-out.png` });
};
const screenText = async () => (output ? (await output.locator('body').innerText()).trim() : '');

await control.click('nav button:has-text("Mensajes")');
await control.click('main button:has-text("Cuenta regresiva")');
await control.waitForTimeout(400);
await control.click('button:has-text("Hasta cierta hora")');
await control.locator('input[type="time"]').fill(hhmm);
const caption = control.locator('input[aria-label="Texto bajo el reloj"]');
await caption.fill('El culto comienza en');
await control.waitForTimeout(400);
await control.click('main button:has-text("Enviar")');
await control.waitForTimeout(1500);
await shot('1-until');
check(/1:1[12]:\d\d/.test(await screenText()), `projector reads 1:12:xx (got "${(await screenText()).replace(/\s+/g, ' ')}")`);

// Restart the app: the hour the operator typed should still be there.
await app.close();
({ app, control, output } = await launch());
watch();
await control.click('nav button:has-text("Mensajes")');
await control.click('main button:has-text("Cuenta regresiva")');
await control.waitForTimeout(400);
await control.click('button:has-text("Hasta cierta hora")');
const kept = await control.locator('input[type="time"]').inputValue();
check(kept === hhmm, `hour kept after restart (got ${kept}, want ${hhmm})`);

// Send the program's countdown cue: it should count to the hour, not 5 min.
await control.locator(`text=Cuenta regresiva hasta las ${hhmm}`).first().dblclick();
await control.waitForTimeout(1500);
await shot('2-program');
check(/1:1[12]:\d\d/.test(await screenText()), `program cue counts to the hour (got "${(await screenText()).replace(/\s+/g, ' ')}")`);

check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
await app.close();
process.exit(results.every(Boolean) ? 0 : 1);
