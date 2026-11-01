// Bilingual Bible: turn on RVR1960 + KJV, send Juan 3:16 and a long verse,
// screenshot the control window and the projector.
//
//   npm run build && node .devtools/bilingual.mjs <out dir>
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import os from 'os';
import path from 'path';

const [out = '.devtools/out/bilingual'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-bi-'));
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
await control.setViewportSize?.({ width: 1440, height: 900 }).catch(() => {});

await control.click('button:has-text("Biblia")');
await control.waitForTimeout(800);
const kjv = control.locator('button[title="King James Version"]');
await kjv.click();
await control.waitForTimeout(300);

async function read(book, chapter, verse, name) {
  const field = control.locator('input[aria-label="Libro"]').first();
  await field.click();
  await control.keyboard.type(book);
  await control.keyboard.press('Tab');
  await control.keyboard.type(chapter);
  await control.keyboard.press('Tab');
  await control.keyboard.type(verse);
  await control.keyboard.press('Enter');
  await control.waitForTimeout(1500);
  await control.screenshot({ path: `${out}/${name}.png` });
  await output.screenshot({ path: `${out}/${name}-out.png` });
}
await read('juan', '3', '16', '1-john-3-16');
await read('salmos', '23', '1', '2-psalm-23-1');
await read('romanos', '8', '28', '3-romans-8-28');
await read('genesis', '1', '2', '4-genesis-1-2');

// Side by side, where this build offers the choice.
const columns = control.locator('button[aria-label="Versiones lado a lado"]');
if (await columns.count()) {
  await columns.click();
  await control.waitForTimeout(1200);
  await control.screenshot({ path: `${out}/5-columns.png` });
  await output.screenshot({ path: `${out}/5-columns-out.png` });
}

console.log('screen text:', await output.evaluate(() => document.getElementById('root')?.innerText.trim()));
console.log('console errors:', errors.length ? JSON.stringify(errors.slice(0, 8)) : 'none');
await app.close();
fs.rmSync(profile, { recursive: true, force: true });
