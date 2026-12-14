// Drives 0.1.52's three features in the real app: undo and redo of program
// edits, backup and restore, and the stage screen on a tablet.
//   node .devtools/stage-backup-undo.mjs <shots dir> <profile dir> <home dir>
// The home dir stands in for the user's, so Documents › Vea is a scratch one.
import fs from 'fs';
import path from 'path';
import { _electron as electron, chromium } from 'playwright-core';

const [out, profile, home] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(home, { recursive: true });
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const local = (url) => url.replace(/\/\/[^:/]+:/, '//127.0.0.1:');

const app = await electron.launch({
  args: ['.', `--user-data-dir=${profile}`],
  env: { ...process.env, HOME: home, XDG_DOCUMENTS_DIR: path.join(home, 'Documents') },
});
await app.firstWindow();
await wait(2500);
const control = app.windows().find((w) => !w.url().includes('#/output'));
const errors = [];
control.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await control.setViewportSize?.({ width: 1440, height: 900 });

const press = (selector) => control.locator(selector).first().evaluate((b) => b.click());
const cueCount = () => control.locator('[data-cue-drop] li').count();

// ── Undo ────────────────────────────────────────────────────────────────────
await control.click('button:has-text("Himnos")');
await press('button:has-text("Nuevo programa")');
await wait(400);
for (const n of ['246', '100', '73']) {
  await control.locator('input').first().fill(n);
  await wait(300);
  await press('.add-to-program');
  await wait(250);
}
const three = await cueCount();
check(three === 3, `three hymns in the program (${three})`);
check(await control.locator('[data-undo]').isVisible(), 'Deshacer shows once there is an edit');
await control.locator('[data-undo]').hover();
await wait(600);
await control.screenshot({ path: `${out}/after-undo-button.png` });

await control.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
await control.keyboard.press('Control+z');
await wait(400);
check((await cueCount()) === 2, 'Ctrl+Z takes the last hymn back out');
await control.keyboard.press('Control+Shift+z');
await wait(400);
check((await cueCount()) === 3, 'Ctrl+Shift+Z puts it back');
await press('[data-cue-drop] li [aria-label="Quitar"]');
await wait(400);
check((await cueCount()) === 2, 'Quitar removes a hymn');
await press('[data-undo]');
await wait(400);
check((await cueCount()) === 3, 'the Deshacer button brings it back');
await control.screenshot({ path: `${out}/after-undone.png` });

// ── Stage screen ────────────────────────────────────────────────────────────
await press('button:has-text("Comenzar")');
await wait(1500);
await control.evaluate(() => window.vea.setRemoteEnabled(true));
await wait(800);
// The dialog, as the operator sees it.
await press('button:has-text("Teléfono")');
await wait(500);
await control.screenshot({ path: `${out}/after-phone-pick.png` });
await press('button:has-text("Pantalla para el escenario")');
await wait(1500);
await control.screenshot({ path: `${out}/after-stage-code.png` });
const pairUrl = local((await control.evaluate(() => window.vea.remotePair('always'))).urls[0]);
await control.keyboard.press('Escape');

const browser = await chromium.launch({ executablePath: process.env.PHONE_CHROME || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const tablet = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPAD })).newPage();
await tablet.goto(`${pairUrl}?to=escenario`);
await wait(1500);
check(new URL(tablet.url()).pathname === '/escenario', `a stage code lands on the stage screen (${tablet.url()})`);
const firstWords = await tablet.locator('#now').textContent();
check(!!firstWords && firstWords !== 'Nada en pantalla', `the stage shows the words on screen (${firstWords?.slice(0, 40)})`);
check(await tablet.locator('#partBox').isVisible(), 'Esta parte timer shows');
await tablet.screenshot({ path: `${out}/after-stage-tablet.png` });

await control.keyboard.press('ArrowRight');
await wait(900);
const nextWords = await tablet.locator('#now').textContent();
check(nextWords !== firstWords, 'the stage follows the projector');
await wait(2200);
await tablet.screenshot({ path: `${out}/after-stage-tablet-2.png` });

const origin = new URL(pairUrl).origin;
check((await fetch(origin + '/escenario')).status === 401, 'an unpaired browser cannot open the stage screen');

// The remote page links to it.
const phone = await (await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).newPage();
await phone.goto(local((await control.evaluate(() => window.vea.remotePair('service'))).urls[0]));
await wait(1000);
check(await phone.locator('a.stagelink').isVisible(), 'the phone remote links to Escenario');
await phone.screenshot({ path: `${out}/after-phone-remote.png` });
await browser.close();

// ── Backup ──────────────────────────────────────────────────────────────────
const saveTo = path.join(home, 'copia.json');
await app.evaluate(({ dialog }, file) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
}, saveTo);
await control.click('[aria-label="Configuración"]');
await control.click('nav button:has-text("Copias y sincronización")');
await wait(25_000); // the daily copy is written 20 s after launch
await control.click('nav button:has-text("General")');
await control.click('nav button:has-text("Copias y sincronización")');
await wait(600);
await control.locator('[data-backup]').scrollIntoViewIfNeeded();
await control.screenshot({ path: `${out}/after-backup-settings.png` });

const autoDir = path.join(await app.evaluate(({ app: a }) => a.getPath('documents')), 'Vea', 'Copias de seguridad');
const autos = fs.existsSync(autoDir) ? fs.readdirSync(autoDir) : [];
check(autos.some((f) => f.startsWith('Vea copia ')), `a daily copy was written (${autos.join(', ')})`);

await press('[data-backup-save]');
await wait(1200);
const saved = JSON.parse(fs.readFileSync(saveTo, 'utf-8'));
const savedPrograms = saved.stores.services.data;
check(saved.format === 'vea-backup' && savedPrograms.length === 1 && savedPrograms[0].cues.length === 3, 'Guardar una copia writes the program');
check(!('session' in saved.stores), 'the copy leaves out where this computer was in a service');

// Change things, then restore the copy.
await control.evaluate(() => window.vea.save('services', []));
await app.evaluate(({ app: electronApp, dialog }, file) => {
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false });
  electronApp.relaunch = () => {};
  electronApp.quit = () => { globalThis.__veaQuit = true; };
}, saveTo);
await press('[data-backup-restore]');
await wait(1500);
const storeFile = path.join(profile, 'store', 'services.json');
const restored = JSON.parse(fs.readFileSync(storeFile, 'utf-8')).data;
check(restored.length === 1 && restored[0].cues.length === 3, 'Restaurar puts the program back');
check(await app.evaluate(() => globalThis.__veaQuit === true), 'Vea restarts after a restore');
const before = fs.readdirSync(autoDir).some((f) => f.startsWith('Vea antes de restaurar'));
check(before, 'what was there before is kept as its own copy');
// The window still holds its old state; its saves must not undo the restore.
await control.evaluate(() => window.vea.save('services', []));
const still = JSON.parse(fs.readFileSync(storeFile, 'utf-8')).data;
check(still.length === 1, 'saves after the restore are ignored until the restart');

check(errors.length === 0, `no console errors (${errors.slice(0, 3).join(' | ')})`);
app.process().kill('SIGKILL');
console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASSED');
process.exit(failures.length ? 1 : 0);
