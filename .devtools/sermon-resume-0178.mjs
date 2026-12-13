// 0.1.78: paste sermon notes → Bible items in the programa; after Vea closes
// mid-service, a card above the monitor offers "Seguir donde quedó".
//   xvfb-run node .devtools/sermon-resume-0178.mjs <out> <profile>
// Set VEA_BEFORE=1 against an older build: it takes the same shots and skips checks.
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
const [out, profile] = process.argv.slice(2);
const before = !!process.env.VEA_BEFORE;
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const errors = [];
const failures = [];
const check = (ok, what) => {
  if (before) return console.log(`(before) ${ok ? 'yes' : 'no'} ${what}`);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
let app, control;
const outWin = () => app.windows().find((w) => w.url().includes('#/output'));
const wait = (ms = 700) => control.waitForTimeout(ms);
const click = (s) => control.locator(s).first().click({ timeout: 5000 });
const shot = async (name, withOut = false) => {
  await wait();
  await control.screenshot({ path: `${out}/${name}.png` });
  if (withOut && outWin()) await outWin().screenshot({ path: `${out}/${name}-out.png` }).catch(() => {});
  console.log('shot', name);
};
async function launch() {
  app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
  await app.firstWindow();
  await new Promise((r) => setTimeout(r, 4500));
  control = app.windows().find((w) => !w.url().includes('#/output'));
  control.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await app.evaluate(({ BrowserWindow }) => {
    const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
    c.unmaximize(); c.setSize(1366, 768); c.center();
  });
  await new Promise((r) => setTimeout(r, 800));
}
const noToast = () => control.waitForFunction(() => !document.querySelector('[role=status] > *'), null, { timeout: 15000 }).catch(() => {});
const rows = () => control.locator('[data-cue-row], li[data-cue-id]').count();

const OUTLINE = `Sermón: "Nada nos separará"
I. Dios nos ama — Juan 3:16; 1 Juan 4:8
II. Nada nos separa — Romanos 8:38-39
III. Él cuida de nosotros — 1 Pedro 5:7 y Salmo 23
Llamado: Apocalipsis 3:20. Hay 3 preguntas para la semana.`;

await launch();
await click('button:has-text("Nuevo programa")');
await wait();

// A hymn first, so the program has something with stanzas.
const search = control.locator('input').first();
await search.fill('100');
await control.keyboard.press('Enter');
await wait(600);
await click('button.add-to-program');
await wait(500);
await noToast();

// ── Sermon verses ──
await click('[data-add-own]');
await shot('1-add-menu');
const hasVerses = (await control.locator('[role=menuitem]:has-text("Textos del sermón")').count()) > 0;
check(hasVerses, '+ menu has "Textos del sermón"');
if (hasVerses) {
  await click('[role=menuitem]:has-text("Textos del sermón")');
  await control.locator('[data-sermon-text]').fill(OUTLINE);
  await wait(1200);
  const refs = await control.locator('[data-sermon-ref]').evaluateAll((els) => els.map((e) => e.getAttribute('data-sermon-ref')));
  console.log('found', refs.join(' | '));
  check(
    JSON.stringify(refs) === JSON.stringify(['Juan 3:16', '1 Juan 4:8', 'Romanos 8:38-39', '1 Pedro 5:7', 'Salmos 23', 'Apocalipsis 3:20']),
    'finds the 6 references in order, and not "Hay 3"',
  );
  await control.locator('[data-sermon-ref="Salmos 23"] input').uncheck();
  await shot('2-sermon-dialog');
  const label = await control.locator('[data-sermon-add]').innerText();
  check(label.includes('(5)'), `button counts the ticked ones (${label})`);
  await click('[data-sermon-add]');
  await wait(800);
  await shot('3-program-with-verses');
  const body = await control.locator('aside').innerText();
  check(body.includes('Romanos 8:38-39') && body.includes('Apocalipsis 3:20') && !body.includes('Salmos 23'), 'ticked verses are in the program, unticked one is not');
} else {
  await control.keyboard.press('Escape');
  await shot('2-sermon-dialog');
}
await noToast();

// ── Resume after a crash ──
await click('button:has-text("Proyector")');
await wait(2500);
await click('button:has-text("Comenzar")');
await wait(1500);
await control.keyboard.press('ArrowRight');
await wait(400);
await control.keyboard.press('ArrowRight');
await wait(1200);
const wasOn = (await outWin()?.locator('#root').innerText().catch(() => '')) ?? '';
console.log('on screen before crash:', JSON.stringify(wasOn.slice(0, 80)));
await shot('4-live-before-crash', true);
// Pull the plug: no clean shutdown, as in a power cut or a crash.
app.process().kill('SIGKILL');
await new Promise((r) => setTimeout(r, 1500));

await launch();
await shot('5-after-restart');
const card = control.locator('[data-resume-card]');
check((await card.count()) > 0, 'card offers to pick up where it was');
if (await card.count()) {
  const label = await control.locator('[data-resume-label]').innerText();
  console.log('card says', label);
  check(/Estrofa|Coro/.test(label), `card names the stanza (${label})`);
  await wait(6000);
  check((await card.count()) > 0, 'card is still there after 6 s (the old toast was gone in 5)');
  await click('button:has-text("Proyector")');
  await wait(2500);
  await click('[data-resume-go]');
  await wait(2000);
  const nowOn = (await outWin()?.locator('#root').innerText().catch(() => '')) ?? '';
  check(nowOn && nowOn === wasOn, 'projector shows the same slide as before the crash');
  check((await card.count()) === 0, 'card goes away once resumed');
  await shot('6-resumed', true);
}
await app.close();
check(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
if (failures.length) process.exitCode = 1;
