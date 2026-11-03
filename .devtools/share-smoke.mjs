// Drives "De un presentador" end to end: the operator shows the code, a
// presenter's phone joins as a guest and sends a PDF and a picture, both land
// in Recursos under Recibidos, the operator sends the PDF, and the phone pages
// through it — and can do nothing else.
//   node .devtools/share-smoke.mjs <shots dir> <profile dir>
// Set PHONE_CHROME to a Chromium binary when Playwright's own is not installed.
import { _electron as electron, chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const [out, profile] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fixtures = path.resolve('.devtools/fixtures/share');
const local = (url) => url.replace(/\/\/[^:/]+:/, '//127.0.0.1:');

const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await wait(2500);
const control = app.windows().find((w) => !w.url().includes('#/output'));
const press = (selector) => control.locator(selector).first().evaluate((b) => b.click());

// The operator: Recursos › Añadir › De un presentador.
await press('button:has-text("Recursos")');
await wait(500);
await press('button:has-text("Añadir")');
await wait(300);
await control.screenshot({ path: `${out}/1-menu.png` });
await press('[role="menuitem"]:has-text("De un presentador")');
await wait(2500);
check(await control.locator('[role="dialog"]:has-text("Recibir archivos de un presentador")').count() === 1, 'the code opens in a dialog');
check(await control.locator('[role="dialog"] svg').count() > 0, 'the dialog shows a QR code');
await control.screenshot({ path: `${out}/2-code.png` });

const pairing = await control.evaluate(() => window.vea.remoteShare(true));
const url = local(pairing.urls[0]);
const base = new URL(url).origin;
check(await control.evaluate(() => window.vea.remoteInfo().then((i) => i.enabled)), 'opening the code turned the remote on');

const browser = await chromium.launch({ executablePath: process.env.PHONE_CHROME || undefined });
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE });
const phone = await ctx.newPage();
await phone.goto(url);
await wait(1000);
check(await phone.locator('h1:has-text("Enviar archivos")').count() === 1, 'the guest gets the upload page, not the remote');
await phone.screenshot({ path: `${out}/3-phone-empty.png` });

// A guest cannot use the remote's buttons.
const post = (p) => phone.evaluate((p) => fetch(p, { method: 'POST' }).then((r) => r.status), p);
check((await post('/cmd/black')) === 404, 'a guest cannot black the screen');
check((await post('/cmd/nextCue')) === 404, 'a guest cannot move the service');
check((await post('/cmd/next')) === 403, 'a guest cannot page when nothing of theirs is on screen');

// The wrong kind of file is refused with a reason.
const refused = await phone.evaluate(() =>
  fetch('/upload', { method: 'POST', headers: { 'X-File-Name': 'notas.exe' }, body: new Blob(['MZ']) }).then((r) => r.status),
);
check(refused === 415, 'an .exe is refused');

await phone.fill('#sender', 'Pastor Ruiz');
await phone.dispatchEvent('#sender', 'change');
await phone.setInputFiles('#file', [path.join(fixtures, 'La gracia que transforma.pdf'), path.join(fixtures, 'bautismo-octubre.jpg')]);
await wait(2500);
check(await phone.locator('.state.ok').count() === 2, 'the phone shows both files received');
await phone.screenshot({ path: `${out}/4-phone-sent.png` });

const assets = await control.evaluate(() => window.vea.load('assets'));
const got = (assets ?? []).filter((a) => a.receivedFrom === 'Pastor Ruiz');
check(got.length === 2, 'both files are in the library with who sent them');
check(got.every((a) => fs_inside(a.path)), 'files are saved under userData/received');
function fs_inside(p) { return p.includes(`${path.sep}received${path.sep}`); }
await press('[role="dialog"] button:has-text("Listo")');
const noticed = await control.locator('text=Pastor Ruiz envió').first().waitFor({ timeout: 15000 }).then(() => true, () => false);
check(noticed, 'the operator gets a notice');
await control.screenshot({ path: `${out}/5-toast.png` });

await press('button:has-text("Ver")');
await wait(800);
check(await control.locator('button:has-text("Recibidos (2)")').count() === 1, 'Recibidos filter shows the count');
await control.screenshot({ path: `${out}/6-received.png` });

// Nothing went on screen by itself.
check(await phone.locator('#present').isHidden(), 'nothing goes on screen until the operator sends it');

// The operator sends the PDF.
const pdfTile = control.locator('figure', { hasText: 'La gracia que transforma' }).first();
await pdfTile.hover();
await pdfTile.locator('[aria-label="Enviar"]').first().evaluate((b) => b.click());
await wait(4000);
// Staged-first setups put it in Preview; take it to air.
await control.keyboard.press('Enter').catch(() => {});
await wait(1500);
const present = await phone.locator('#present').isVisible();
check(present, 'the phone shows its file is on screen');
check((await phone.locator('#of').textContent()) === '4', 'the phone knows the PDF has four pages');
await phone.screenshot({ path: `${out}/7-phone-present.png` });

const at = () => phone.locator('#at').textContent();
const first = await at();
await phone.click('#next');
await wait(1200);
check(Number(await at()) === Number(first) + 1, 'Siguiente on the phone moves the presenter’s slides');
await phone.click('#prev');
await wait(1200);
check((await at()) === first, 'Anterior goes back');
await control.screenshot({ path: `${out}/8-control-live.png` });
await phone.click('#next');
await wait(1200);
await phone.screenshot({ path: `${out}/9-phone-slide2.png` });

// The guest is listed in Settings as a presenter.
const info = await control.evaluate(() => window.vea.remoteInfo());
const guest = info.devices.find((d) => d.role === 'guest');
check(!!guest && guest.sender === 'Pastor Ruiz' && guest.expiresAt !== null, 'the presenter is listed, by name, until midnight');

// A laptop cannot scan: it types the short address and the four numbers.
const typedPairing = await control.evaluate(() => window.vea.remoteShare(true));
check(/^\d{4}$/.test(typedPairing.pin ?? ''), 'the code comes with a four-digit PIN');
const laptopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const laptop = await laptopCtx.newPage();
await laptop.goto(`${base}/subir`);
await wait(500);
await laptop.screenshot({ path: `${out}/10-laptop-pin.png` });
const wrong = typedPairing.pin === '0000' ? '1111' : '0000';
await laptop.fill('input[name=pin]', wrong);
await laptop.click('button[type=submit]');
await wait(500);
check(await laptop.locator('[role=alert]').count() === 1, 'a wrong PIN says what to check');
await laptop.fill('input[name=pin]', typedPairing.pin);
await laptop.click('button[type=submit]');
await wait(1200);
check(await laptop.locator('h1:has-text("Enviar archivos")').count() === 1, 'the right PIN opens the upload page');
check((await laptop.locator('#pickText').textContent()).includes('arrastrar'), 'a laptop is told it can drag files in');
await laptop.screenshot({ path: `${out}/11-laptop-share.png` });
for (let i = 0; i < 6; i++) {
  await laptop.evaluate(() => fetch('/subir', { method: 'POST', body: 'pin=9999', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }));
}
const after = await control.evaluate(() => window.vea.remoteShare(true));
check(after.pin !== typedPairing.pin, 'repeated wrong PINs withdraw the code and show a new one');

await browser.close();
await app.close();
if (failures.length) {
  console.log(`\n${failures.length} failed`);
  process.exit(1);
}
console.log('\nall passed');
