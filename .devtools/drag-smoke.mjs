// Drags library items into a programa: a hymn, a group of selected verses
// dropped above it, and a picture from "Explorar el equipo" dropped between
// them. Checks the order the programa ends up in.
//   HOME=<dir with a .png> node .devtools/drag-smoke.mjs <shots dir> <profile dir>
import { _electron as electron } from 'playwright-core';

const [out, profile] = process.argv.slice(2);
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await wait(2500);
await app.evaluate(({ BrowserWindow }) => {
  for (const w of BrowserWindow.getAllWindows()) if (!w.webContents.getURL().includes('#/output')) w.setBounds({ x: 0, y: 0, width: 1440, height: 900 });
});
await wait(800);
const control = app.windows().find((w) => !w.url().includes('#/output'));
const errors = [];
control.on('pageerror', (e) => errors.push(e.message));
const press = (selector) => control.locator(selector).first().evaluate((b) => b.click());

/** A real mouse drag, with a screenshot taken while the item is held. */
async function drag(source, target, { shot, below = false } = {}) {
  const from = await source.boundingBox();
  const to = await target.boundingBox();
  await control.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await control.mouse.down();
  await control.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 4 });
  const y = below ? to.y + to.height * 0.8 : to.y + to.height * 0.2;
  await control.mouse.move(to.x + to.width / 2, y, { steps: 12 });
  await wait(300);
  if (shot) await control.screenshot({ path: `${out}/${shot}.png` });
  await control.mouse.up();
  await wait(900);
}

const rows = () => control.locator('[data-cue-drop] li');
const titles = async () => (await rows().allTextContents()).map((s) => s.replace(/\s+/g, ' ').trim());

await press('button:has-text("Himnario")');
await press('button:has-text("Nuevo programa")');
await wait(500);
await control.screenshot({ path: `${out}/1-empty.png` });

// 1. A hymn onto the empty programa.
await control.locator('input').first().fill('246');
await wait(400);
await drag(control.locator('ul li [role="button"]').first(), control.locator('[data-cue-drop]'), { shot: '2-hymn-held' });
check((await rows().count()) === 1, 'a hymn dropped on the empty programa is added');

// 2. Verses 3–5 selected, dragged above the hymn.
await press('button:has-text("Biblia")');
await wait(900);
const verses = control.locator('[data-verse-list] li');
await verses.nth(2).locator('button').first().click();
await verses.nth(4).locator('button').first().click({ modifiers: ['Shift'] });
await wait(200);
await drag(verses.nth(3), rows().first(), { shot: '3-verses-held' });
let list = await titles();
check(list.length === 2 && /3-5|3–5/.test(list[0]), `selected verses land above the hymn (${list[0]})`);

// 3. A picture from the computer, dropped between them.
await press('button:has-text("Recursos")');
await wait(400);
await press('button[aria-haspopup="menu"]');
await press('[role="menuitem"]:has-text("Explorar el equipo")');
await wait(900);
await drag(control.locator('figure').first(), rows().first(), { shot: '4-image-held', below: true });
list = await titles();
check(list.length === 3 && /fondo/i.test(list[1]), `the picture lands in the middle (${list.join(' | ')})`);

// 4. Reordering inside the programa still works: last row to the top.
await drag(rows().nth(2), rows().first());
list = await titles();
check(/246|Santo/i.test(list[0]), `a row dragged to the top moves there (${list[0]})`);
await control.screenshot({ path: `${out}/5-done.png` });

check(errors.length === 0, `no page errors ${errors.join('; ')}`);
await app.close();
process.exit(failures.length ? 1 : 0);
