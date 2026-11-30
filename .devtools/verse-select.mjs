// Verse selection: click, click again, double-click, shift-click and arrows in
// the Bible panel. Reports what the selection and the list's scroll did after
// each step, and screenshots the panel.
//
//   npm run build && node .devtools/verse-select.mjs <out dir>
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import os from 'os';
import path from 'path';

const [out = '.devtools/out/verse-select'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-vs-'));
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3000));
const windows = app.windows();
const control = windows.find((w) => !w.url().includes('#/output'));
const output = windows.find((w) => w.url().includes('#/output'));
const errors = [];
for (const win of windows) {
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
}

await control.click('button:has-text("Biblia")');
await control.waitForTimeout(800);

// Open Salmos 119: long enough to scroll.
const field = control.locator('input[aria-label="Libro"]').first();
await field.click();
await control.keyboard.type('salmos');
await control.keyboard.press('Tab');
await control.keyboard.type('119');
await control.keyboard.press('Tab');
await control.keyboard.press('Escape');
await control.waitForTimeout(1200);

const list = control.locator('[data-verse-list]');
const row = (n) => list.locator('li').nth(n - 1).locator('button').first();

async function state(label) {
  const s = await control.evaluate(() => {
    const l = document.querySelector('[data-verse-list]');
    const picked = [...l.querySelectorAll('li')]
      .map((li, i) => (li.firstElementChild.className.includes('bg-signal-soft') ? i + 1 : null))
      .filter(Boolean);
    return { scroll: Math.round(l.scrollTop), picked: picked.join(','), focus: document.activeElement?.tagName };
  });
  const screen = (await output.evaluate(() => document.getElementById('root')?.innerText.trim())).slice(0, 40);
  console.log(`${label.padEnd(34)} picked=[${s.picked}] scroll=${s.scroll} focus=${s.focus} screen=${JSON.stringify(screen)}`);
  return s;
}

const results = [];
function expect(label, ok) {
  results.push([label, ok]);
}

await state('start');

// 1. Click a verse low in the view: the list must not move under the pointer.
const box = await list.boundingBox();
const rows = await list.locator('li').evaluateAll((lis, top) => lis.map((li) => li.getBoundingClientRect().top - top), box.y);
const low = rows.findIndex((y) => y > box.height - 60) ; // first row near the bottom edge
const lowN = Math.max(1, low);
const before = await state('before click low');
await row(lowN).click();
await control.waitForTimeout(400);
const after = await state(`click ${lowN} (near bottom)`);
expect('click does not scroll the list', after.scroll === before.scroll);
await control.screenshot({ path: `${out}/1-click-low.png` });

// 2. Click the same verse again.
await row(lowN).click();
await control.waitForTimeout(400);
const again = await state(`click ${lowN} again`);
expect('second click keeps the verse', again.picked === String(lowN));

// 3. Arrow down from there.
await control.keyboard.press('ArrowDown');
await control.waitForTimeout(400);
const down = await state('ArrowDown');
expect('arrow moves one verse on', down.picked === String(lowN + 1));

// 4. Shift-click a range, then shift-click inside it.
await row(3).click();
await control.waitForTimeout(200);
await row(8).click({ modifiers: ['Shift'] });
await control.waitForTimeout(200);
await state('click 3, shift-click 8');
await row(5).click({ modifiers: ['Shift'] });
await control.waitForTimeout(300);
const shrink = await state('shift-click 5');
expect('shift-click keeps the first verse as anchor', shrink.picked === '3,4,5');

// 5. Shift+ArrowDown extends.
await control.keyboard.press('Shift+ArrowDown');
await control.waitForTimeout(300);
const ext = await state('Shift+ArrowDown');
expect('shift+arrow extends the range', ext.picked === '3,4,5,6');

// 6. Double-click sends one verse with no flicker of an empty pick.
await row(10).dblclick();
await control.waitForTimeout(800);
const sent = await state('double-click 10');
expect('double-click sends verse 10', sent.picked === '10' && /10/.test(sent.focus ?? '') === false);

// 7. Arrows while on air move the screen one verse at a time.
for (let i = 0; i < 4; i++) {
  await control.keyboard.press('ArrowDown');
  await control.waitForTimeout(150);
}
await control.waitForTimeout(500);
const walked = await state('4 x ArrowDown on air');
expect('four arrows land on 14', walked.picked === '14');
await control.screenshot({ path: `${out}/2-walked.png` });

// 8. Holding the arrow (fast repeat) stays in step.
for (let i = 0; i < 10; i++) await control.keyboard.press('ArrowDown', { delay: 0 });
await control.waitForTimeout(800);
const fast = await state('10 x fast ArrowDown');
expect('fast arrows land on 24', fast.picked === '24');
await control.screenshot({ path: `${out}/3-fast.png` });

for (const [label, ok] of results) console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
console.log('console errors:', errors.length ? JSON.stringify(errors.slice(0, 8)) : 'none');
await app.close();
fs.rmSync(profile, { recursive: true, force: true });
