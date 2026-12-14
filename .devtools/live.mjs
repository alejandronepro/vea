import { _electron as electron } from 'playwright-core';

const out = process.argv[2];
const app = await electron.launch({ args: ['.'] });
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
  await control.waitForTimeout(900);
  await control.screenshot({ path: `${out}/${name}.png` });
  if (output) await output.screenshot({ path: `${out}/${name}-out.png` });
};

// Turn preview-first off so Send goes straight to air.
await control.click('[aria-label="Configuración"], [aria-label="Settings"]');
await control.waitForTimeout(400);
await control.click('button[role="switch"]:near(:text("Preparar antes de enviar"))').catch(() => {});
await control.waitForTimeout(400);

await control.click('button:has-text("Himnos"), button:has-text("Hymns")');
await control.locator('input').first().fill('246');
await control.waitForTimeout(600);
await control.click('button:has-text("Enviar"), button:has-text("Send")');
await shot('10-hymn-live');

// Step forward twice through the deck.
await control.keyboard.press('ArrowRight');
await control.keyboard.press('ArrowRight');
await shot('11-hymn-slide3');

// Black out.
await control.keyboard.press('b');
await shot('12-black');
await control.keyboard.press('b');

// Countdown.
await control.click('nav button:has-text("Anuncios"), nav button:has-text("Announcements")');
await control.click('main button:has-text("Cuenta regresiva"), main button:has-text("Countdown")');
await control.waitForTimeout(400);
await control.click('button:has-text("5")').catch(() => {});
await shot('13-countdown');

// Run the migrated service.
await control.click('button:has-text("Comenzar"), button:has-text("Start")');
await shot('14-service');

console.log('ERRORS:', errors.length ? JSON.stringify(errors.slice(0, 6), null, 1) : 'none');
await app.close();
