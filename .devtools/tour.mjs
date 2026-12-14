import { _electron as electron } from 'playwright-core';

const out = process.argv[2];

// An optional data directory to run against. Electron's single-instance lock is
// per userData path, so without one of these the tour is killed on launch
// whenever Vea is already open on this machine.
const profile = process.argv[3];

const app = await electron.launch({
  args: profile ? ['.', `--user-data-dir=${profile}`] : ['.'],
});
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

const shot = async (name) => {
  await control.waitForTimeout(800);
  await control.screenshot({ path: `${out}/${name}.png` });
  if (output) await output.screenshot({ path: `${out}/${name}-out.png` });
};

// Spanish, so the tour matches what the app ships as its default.
await control.click('[aria-label="Settings"], [aria-label="Configuración"]');
await control.waitForTimeout(400);
await control.click('button:has-text("Español")').catch(() => {});
await control.waitForTimeout(500);

// Hymnal: search, select, send.
await control.click('button:has-text("Himnos")');
const search = control.locator('input').first();
await search.fill('246');
await shot('02-hymn');

await control.click('button:has-text("Enviar")');
await shot('03-live');

// Bible.
await control.click('button:has-text("Biblia")');
await control.waitForTimeout(700);
await control.locator('li button').nth(2).click().catch(() => {});
await shot('04-bible');

// Assets + countdown + settings.
await control.click('button:has-text("Archivos")');
await shot('05-assets');
await control.click('nav button:has-text("Anuncios")');
await control.click('main button:has-text("Cuenta regresiva")');
await shot('06-timer');
await control.click('button:has-text("Anuncios")');
await shot('07-messages');
await control.click('[aria-label="Configuración"]');
await shot('08-settings');

// Command palette.
await control.keyboard.press('Meta+k');
await control.waitForTimeout(300);
await control.keyboard.type('sal 23');
await shot('09-palette');
await control.keyboard.press('Escape');

console.log('ERRORS:', errors.length ? JSON.stringify(errors.slice(0, 8), null, 1) : 'none');
await app.close();
