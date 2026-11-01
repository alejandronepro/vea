// English hymnal: switch books, search, send, find a hit in the other book, import.
// Usage: node .devtools/english-hymnal.mjs <out-dir> [user-data-dir]
import { _electron as electron } from 'playwright-core';
import path from 'path';

const out = process.argv[2];
const profile = process.argv[3];
const app = await electron.launch({ args: profile ? ['.', `--user-data-dir=${profile}`] : ['.'] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));

const windows = app.windows();
const control = windows.find((w) => !w.url().includes('#/output'));
const output = windows.find((w) => w.url().includes('#/output'));
const errors = [];
for (const win of windows) {
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
}
const shot = async (name, withOutput = false) => {
  await control.waitForTimeout(1200);
  await control.screenshot({ path: `${out}/${name}.png` });
  if (withOutput && output) await output.screenshot({ path: `${out}/${name}-out.png` });
};
const failures = [];
const expect = (ok, what) => { if (!ok) failures.push(what); console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };
const search = control.locator('input[aria-label="Número, título o letra"]');

await control.click('button:has-text("Himnario")');
await shot('e1-spanish');

await control.click('button[role="tab"]:has-text("Inglés")');
await shot('e2-english-start');
expect(await control.locator('text=Amazing Grace').count() > 0, 'English book lists Amazing Grace');

await search.fill('108');
await control.waitForTimeout(400);
await shot('e3-english-108');
expect(await control.locator('h1:has-text("Amazing Grace")').count() === 1, 'typing 108 opens Amazing Grace');

await control.click('button:has-text("Enviar")');
await shot('e4-sent', true);
expect((await output.locator('body').innerText()).includes('108'), 'projector shows hymn 108');
await control.locator('button:has-text("Amazing grace! How sweet the sound")').click();
await shot('e4b-stanza', true);
expect((await output.locator('body').innerText()).includes('wretch like me'), 'projector shows the first stanza');

await control.click('button[role="tab"]:has-text("Español")');
await search.fill('holy');
await shot('e5-other-book');
const other = control.locator('button:has-text("Coinciden en el otro himnario")');
expect(await other.count() === 1, 'Spanish search offers English matches');
await other.click();
await control.waitForTimeout(400);
expect(await control.locator('text=Holy, Holy, Holy').count() > 0, 'the link opens the English matches');

await control.click('button[aria-label="Ajustes"]');
await control.locator('button:has-text("Himnario")').last().click();
await control.locator('input[type=file]').setInputFiles(path.resolve('.devtools/fixtures/english-hymns.txt'));
await shot('e6-import');
expect(await control.locator('text=1 importados').count() === 1, 'import reads the fixture');

console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'no console errors');
await app.close();
process.exit(failures.length || errors.length ? 1 : 0);
