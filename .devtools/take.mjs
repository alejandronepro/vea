import { _electron as electron } from 'playwright-core';

const out = process.argv[2];
const app = await electron.launch({ args: ['.'] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));
const windows = app.windows();
const control = windows.find((w) => !w.url().includes('#/output'));
const output = windows.find((w) => w.url().includes('#/output'));

const errors = [];
for (const w of windows) {
  w.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  w.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
}

const outText = async () =>
  output ? (await output.innerText('#root')).replace(/\n/g, ' | ') : '(no output window)';

// Preview-first on.
await control.click('[aria-label="Configuración"], [aria-label="Settings"]');
await control.waitForTimeout(400);
const sw = control.locator('button[role="switch"]').first();
if ((await sw.getAttribute('aria-checked')) === 'false') await sw.click();
await control.waitForTimeout(400);

// Put hymn 1 on air directly (no staging) by taking it from the palette path:
// stage it, then take it.
await control.click('button:has-text("Himnos"), button:has-text("Hymns")');
await control.locator('input').first().fill('1');
await control.waitForTimeout(600);
await control.click('button:has-text("Enviar"), button:has-text("Send")');
await control.waitForTimeout(500);
await control.keyboard.press('Space');
await control.waitForTimeout(1500);
console.log('AFTER FIRST TAKE :', await outText());

// Now stage a *different* hymn while the first is live, and take it.
await control.locator('input').first().fill('246');
await control.waitForTimeout(700);
await control.click('button:has-text("Enviar"), button:has-text("Send")');
await control.waitForTimeout(500);
await control.keyboard.press('Space');
await control.waitForTimeout(1800);
console.log('AFTER SECOND TAKE:', await outText());
console.log('TRANSPORT        :', (await control.innerText('footer')).replace(/\n+/g, ' | '));

await control.screenshot({ path: `${out}/20-take.png` });
console.log('ERRORS:', errors.length ? JSON.stringify(errors.slice(0, 5)) : 'none');
await app.close();
