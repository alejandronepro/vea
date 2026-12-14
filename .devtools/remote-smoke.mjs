// Drives the remote end to end: pairing with each scope, a phone, a tablet and
// a laptop, keyboard control, removing a device, and a restart that keeps the
// "always" and "today" devices but drops the one paired for this service.
//   node .devtools/remote-smoke.mjs <shots dir> <profile dir>
// Set PHONE_CHROME to a Chromium binary when Playwright's own is not installed.
import { _electron as electron, chromium } from 'playwright-core';

const [out, profile] = process.argv.slice(2);
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch() {
  const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
  await app.firstWindow();
  await wait(2500);
  const control = app.windows().find((w) => !w.url().includes('#/output'));
  return { app, control };
}
const local = (url) => url.replace(/\/\/[^:/]+:/, '//127.0.0.1:');

let { app, control } = await launch();
await control.click('[aria-label="Configuración"]');
await control.click('nav button:has-text("Control remoto")');
const on = await control.locator('[role="switch"][aria-label="Permitir el control remoto"]').getAttribute('aria-checked');
if (on !== 'true') await control.click('[role="switch"][aria-label="Permitir el control remoto"]');
await wait(1200);
await control.screenshot({ path: `${out}/settings-empty.png` });

const pair = async (scope) => local((await control.evaluate((s) => window.vea.remotePair(s), scope)).urls[0]);
const base = new URL(await pair('service')).origin;
check((await fetch(base + '/')).status === 401, 'an unpaired browser is refused');
check((await fetch(base + '/cmd/next', { method: 'POST' })).status === 401, 'an unpaired command is refused');
check((await fetch(base + '/pair/nope', { redirect: 'manual' })).status === 410, 'a wrong code is refused');

// A running service, so the remote has an order to show: four hymns.
await control.click('button:has-text("Himnos")');
// The window under xvfb is short, so these click through the DOM.
const press = (selector) => control.locator(selector).first().evaluate((b) => b.click());
await press('button:has-text("Nuevo programa")');
await wait(400);
for (const n of ['246', '100', '73', '512']) {
  await control.locator('input').first().fill(n);
  await wait(300);
  await press('[aria-label="Añadir al programa"]');
  await wait(200);
}
await press('button:has-text("Comenzar")');
await wait(1500);

const browser = await chromium.launch({ executablePath: process.env.PHONE_CHROME || undefined });
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE });
const tabletCtx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPAD });
const laptopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });

const phone = await phoneCtx.newPage();
await phone.goto(await pair('service'));
await wait(1000);
const live = () => phone.locator('#live').textContent();
const first = await live();
await phone.click('#next'); await wait(700);
check((await live()) !== first, 'phone Next advances');
await phone.click('#next'); await wait(700);
await phone.screenshot({ path: `${out}/phone.png` });
await phone.setViewportSize({ width: 844, height: 390 });
await wait(400);
await phone.screenshot({ path: `${out}/phone-landscape.png` });

const tablet = await tabletCtx.newPage();
await tablet.goto(await pair('always'));
await wait(1000);
await tablet.screenshot({ path: `${out}/tablet.png` });

const laptop = await laptopCtx.newPage();
await laptop.goto(await pair('day'));
await wait(1000);
const before = await laptop.locator('#live').textContent();
await laptop.keyboard.press('ArrowRight'); await wait(700);
check((await laptop.locator('#live').textContent()) !== before, 'laptop arrow key advances');
await laptop.keyboard.press('b'); await wait(700);
check((await laptop.locator('#badgeText').textContent()) === 'Negro', 'laptop B blacks the screen');
await laptop.screenshot({ path: `${out}/laptop-black.png` });
await laptop.keyboard.press('b'); await wait(700);
await laptop.screenshot({ path: `${out}/laptop.png` });

// Guarded buttons: a quick tap on Black only shows the hint; holding it works.
await phone.click('#black'); await wait(700);
check((await phone.locator('#badgeText').textContent()) !== 'Negro', 'a quick tap on Black does nothing');
check(await phone.locator('#toast:not([hidden])').count() === 1, 'a quick tap explains to hold');
await phone.screenshot({ path: `${out}/phone-hint.png` });
const box = await phone.locator('#black').boundingBox();
await phone.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await phone.mouse.down(); await wait(300);
await phone.screenshot({ path: `${out}/phone-holding.png` });
await wait(500); await phone.mouse.up(); await wait(700);
check((await phone.locator('#badgeText').textContent()) === 'Negro', 'holding Black blacks the screen');
await phone.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await phone.mouse.down(); await phone.mouse.up(); await wait(700);
check((await phone.locator('#badgeText').textContent()) !== 'Negro', 'one tap brings the screen back from black');

// Jumps from the lists: the third item of the service, then a slide of it.
const nowBefore = await laptop.locator('#list li.now').getAttribute('data-i');
await laptop.click('#list li[data-i="2"]'); await wait(700);
check((await laptop.locator('#list li.now').getAttribute('data-i')) === nowBefore, 'one tap on a list row only selects it');
await laptop.screenshot({ path: `${out}/laptop-pick.png` });
await laptop.click('#list li[data-i="2"]'); await wait(1200);
check((await laptop.locator('#list li.now').getAttribute('data-i')) === '2', 'tapping an item of the service goes to it');
await laptop.click('#tabSlides'); await wait(300);
await laptop.click('#list li[data-i="3"]'); await wait(200);
await laptop.click('#list li[data-i="3"]'); await wait(900);
check((await laptop.locator('#count').textContent()).startsWith('4 /'), 'tapping a slide goes to it');
check(/\d+:\d\d/.test(await laptop.locator('#elapsed').textContent()), 'the service clock runs');
await laptop.screenshot({ path: `${out}/laptop-slides.png` });
await laptop.click('#tabOrder'); await wait(300);
await laptop.screenshot({ path: `${out}/laptop-order.png` });
await tablet.screenshot({ path: `${out}/tablet-order.png` });

await control.click('[aria-label="Configuración"]');
await control.click('nav button:has-text("Control remoto")');
// The code now lives in the phone dialog, opened from this page.
await control.click('button:has-text("Conectar un dispositivo")');
await control.click('[role="tab"]:has-text("Siempre")');
await wait(1500);
await control.keyboard.press('Escape');
await wait(1000);
await control.screenshot({ path: `${out}/settings-devices.png` });

let info = await control.evaluate(() => window.vea.remoteInfo());
check(info.devices.length === 3, `three devices listed (${info.devices.map((d) => `${d.name}/${d.scope}/${d.online}`).join(', ')})`);
const iphone = info.devices.find((d) => d.name === 'iPhone');
await control.evaluate((id) => window.vea.remoteForget(id), iphone.id);
await wait(1200);
check((await phone.locator('#connText').textContent()) === 'Desconectado', 'a removed phone is told so');
await phone.setViewportSize({ width: 390, height: 780 });
await phone.screenshot({ path: `${out}/phone-removed.png` });

// Restart: the tablet (always) and laptop (today) come back on their own.
await app.close();
await wait(1500);
({ app, control } = await launch());
await wait(4000);
info = await control.evaluate(() => window.vea.remoteInfo());
check(info.enabled, 'the remote starts with Vea');
check(info.devices.some((d) => d.scope === 'always' && d.online), 'the tablet reconnects after a restart');
check(info.devices.some((d) => d.scope === 'day' && d.online), 'the laptop reconnects after a restart');
check(!info.devices.some((d) => d.scope === 'service'), 'nothing paired for the service survives a restart');
await tablet.screenshot({ path: `${out}/tablet-after-restart.png` });

await browser.close();
await app.close();
console.log(failures.length ? `${failures.length} check(s) failed` : 'all checks passed');
process.exit(failures.length ? 1 : 0);
