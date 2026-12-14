// The warning a presentation gets when this computer cannot open it, with the
// app in English. Run where LibreOffice is not installed.
//
//   npm run build && node .devtools/deck-warning.mjs <out dir> [app dir]
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import os from 'os';
import path from 'path';

const [out = '.devtools/out/deck-warning', appDir = '.'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-deck-'));
const app = await electron.launch({ args: [appDir, `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3000));
const control = app.windows().find((w) => !w.url().includes('#/output'));

const documents = await app.evaluate(({ app }) => app.getPath('documents'));
fs.mkdirSync(documents, { recursive: true });
fs.copyFileSync(new URL('./fixtures/slides/sample.pptx', import.meta.url), path.join(documents, 'Sermon.pptx'));

await control.click('button:has-text("Configuración")');
await control.click('button:has-text("English")');
await control.waitForTimeout(500);
await control.click('button:has-text("Files")');
await control.click('button[aria-haspopup="menu"]', { timeout: 3000 }).then(() => control.click('[role="menuitem"][title="Browse this computer"]')).catch(() => {});
await control.click('nav button:has-text("Documentos"), nav button:has-text("Documents")');
const tile = control.locator('figure', { hasText: 'Sermon.pptx' });
await tile.waitFor({ timeout: 10000 });
await tile.hover();
await tile.locator('button[aria-label="Send"]').click();
await control.waitForTimeout(2500);
await control.screenshot({ path: `${out}/warning.png` });
const text = await control.locator('body').innerText();
console.log(text.includes('this computer needs PowerPoint') ? 'English warning shown' : 'English warning NOT shown');
await app.close();
