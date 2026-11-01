import { _electron as electron, chromium } from 'playwright-core';
const out = process.argv[2];
const profile = process.argv[3];
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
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
await control.click('[aria-label="Ajustes"]');
await control.click('button:has-text("Control remoto")');
await control.waitForTimeout(300);
await control.click('[role="switch"][aria-label="Permitir el control desde el teléfono"]');
await control.waitForTimeout(1200);
await control.screenshot({ path: `${out}/settings-remote.png` });
const info = await control.evaluate(() => window.vea.remoteInfo());
console.log('info', JSON.stringify(info));
const url = info.urls[0].replace(/\/\/[^:]+:/, '//127.0.0.1:');
// wrong key
console.log('bad key', (await fetch(url.replace(/\/[^/]+$/, '/nope'))).status);

// Send hymn 246 to air
await control.click('button:has-text("Himnario")');
await control.locator('input').first().fill('246');
await control.click('button:has-text("Enviar")');
await control.waitForTimeout(1500);

const browser = await chromium.launch({ executablePath: process.env.PHONE_CHROME || undefined });
const phone = await browser.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
phone.on('pageerror', (e) => errors.push('phone: ' + e.message));
phone.on('console', (m) => m.type() === 'error' && errors.push('phone: ' + m.text()));
await phone.goto(url);
await phone.waitForTimeout(1000);
await phone.screenshot({ path: `${out}/phone-1.png` });
const before = await control.evaluate(() => document.title);
const label = () => phone.locator('#live').textContent();
console.log('live1', await label());
await phone.click('#next'); await phone.waitForTimeout(800);
console.log('live2', await label());
await phone.click('#next'); await phone.waitForTimeout(800);
console.log('live3', await label());
await phone.click('#previous'); await phone.waitForTimeout(800);
console.log('live4', await label());
await phone.click('#black'); await phone.waitForTimeout(800);
console.log('black', await label(), await output.evaluate(() => document.body.innerText.slice(0,50)));
await phone.screenshot({ path: `${out}/phone-black.png` });
await phone.click('#black'); await phone.waitForTimeout(800);
await phone.screenshot({ path: `${out}/phone-2.png` });
await control.click('[aria-label="Ajustes"]');
await control.click('button:has-text("Control remoto")');
await control.waitForTimeout(2500);
await control.screenshot({ path: `${out}/settings-connected.png` });
await output.screenshot({ path: `${out}/output.png` });
// turn off
await control.click('[role="switch"][aria-label="Permitir el control desde el teléfono"]');
await control.waitForTimeout(800);
try { const r = await fetch(url); console.log('after off', r.status); } catch (e) { console.log('after off: refused'); }
await phone.waitForTimeout(2000);
await phone.screenshot({ path: `${out}/phone-off.png` });
console.log('errors', JSON.stringify(errors));
await browser.close();
await app.close();
