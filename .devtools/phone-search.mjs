// Search and send from the phone remote: a hymn by words, a verse by
// reference, verses by their words, and the same search as a tab on a tablet.
//   node .devtools/phone-search.mjs <shots dir> <profile dir>
// BEFORE=1 only takes the screenshots that exist without the feature.
import { _electron as electron, chromium } from 'playwright-core';

const [out, profile] = process.argv.slice(2);
const before = process.env.BEFORE === '1';
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const local = (url) => url.replace(/\/\/[^:/]+:/, '//127.0.0.1:');

const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await wait(2500);
const control = app.windows().find((w) => !w.url().includes('#/output'));
await control.click('[aria-label="Configuración"]');
await control.click('nav button:has-text("Control remoto")');
const sw = '[role="switch"][aria-label="Permitir el control remoto"]';
if ((await control.locator(sw).getAttribute('aria-checked')) !== 'true') await control.click(sw);
await wait(1200);
const pair = async (scope) => local((await control.evaluate((s) => window.vea.remotePair(s), scope)).urls[0]);
const base = new URL(await pair('service')).origin;

// Something on screen to start from, as on a Sabbath morning.
await control.click('button:has-text("Himnos")');
await control.locator('input').first().fill('246');
await wait(400);
await control.locator('button:has-text("Enviar")').first().evaluate((b) => b.click());
await wait(1200);

const browser = await chromium.launch({ executablePath: process.env.PHONE_CHROME || undefined });
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const phone = await (await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE })).newPage();
const tablet = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPAD })).newPage();
const laptop = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await phone.goto(await pair('service'));
await tablet.goto(await pair('service'));
await laptop.goto(await pair('service'));
await wait(1200);
await phone.screenshot({ path: `${out}/1-phone.png` });
await tablet.screenshot({ path: `${out}/7-tablet.png` });

if (!before) {
  const live = () => phone.locator('#live').textContent();

  await phone.tap('#find');
  await wait(300);
  check(await phone.locator('#sheet').isVisible(), 'the search bar opens the search');
  check(await phone.evaluate(() => document.activeElement?.id === 'q'), 'the search box has the keyboard');
  await phone.screenshot({ path: `${out}/2-phone-empty.png` });

  await phone.locator('#q').fill('grande');
  await wait(800);
  check(await phone.locator('.hits li[data-number="75"]').count() === 1, '"grande" finds hymn 75');
  await phone.screenshot({ path: `${out}/3-phone-hymns.png` });
  await phone.tap('.hits li[data-number="75"] .t');
  await wait(200);
  check(await phone.locator('.hits li.pick').count() === 1, 'a tap picks one hymn');
  await phone.tap('.hits li.pick [data-track="none"]');
  await phone.screenshot({ path: `${out}/4-phone-pick.png` });
  await phone.tap('.hits li.pick [data-send]');
  await wait(1500);
  check((await live()).includes('Grande es Jehová'), `Enviar puts hymn 75 on screen (${await live()})`);
  check(!(await phone.locator('#sheet').isVisible()), 'the search closes after sending');
  await phone.screenshot({ path: `${out}/5-phone-sent.png` });

  await phone.tap('#find');
  await phone.locator('#q').fill('jn 3:16');
  await wait(900);
  check((await phone.locator('.passage .ref b').textContent()) === 'Juan 3:16', 'a reference shows the passage');
  check((await phone.locator('.passage p').textContent()).includes('de tal manera'), 'the passage shows its words');
  await phone.screenshot({ path: `${out}/6-phone-verse.png` });
  await phone.tap('.passage [data-send]');
  await wait(1500);
  check((await live()).includes('Juan 3:16'), `Enviar puts Juan 3:16 on screen (${await live()})`);
  await phone.screenshot({ path: `${out}/6b-phone-verse-sent.png` });

  await phone.tap('#find');
  await phone.locator('#q').fill('no se turbe vuestro');
  await wait(3500);
  check(await phone.locator('.vh').count() > 0, 'words of a verse find the verse');
  await phone.screenshot({ path: `${out}/6c-phone-words.png` });
  await phone.locator('#q').fill('zzzz');
  await wait(2500);
  check((await phone.locator('#results').textContent()).includes('No se encontró'), 'nothing found says what to try');
  await phone.tap('#closeSearch');

  // The tablet's panel tab.
  await tablet.tap('#tabSearch');
  await wait(200);
  check(await tablet.evaluate(() => document.activeElement?.id === 'q'), 'the tablet tab focuses the box');
  await tablet.locator('#q').fill('100');
  await wait(800);
  await tablet.tap('.hits li[data-number="100"] .t');
  await tablet.screenshot({ path: `${out}/8-tablet-search.png` });

  // A laptop: "/" opens it, and typing does not press Next.
  const shown = await laptop.locator('#live').textContent();
  await laptop.keyboard.press('/');
  await laptop.keyboard.type('dulces mo');
  await wait(1000);
  check((await laptop.locator('#live').textContent()) === shown, 'typing a space in the box does not advance');
  check(await laptop.locator('.hits li[data-number="100"]').count() === 1, 'the laptop finds hymn 100');
  await laptop.screenshot({ path: `${out}/9-laptop-search.png` });

  check((await fetch(base + '/search', { method: 'POST', body: '{"q":"1"}' })).status === 401, 'an unpaired search is refused');
  const cookie = (await phone.context().cookies())[0];
  const asPhone = (path, body) => fetch(base + path, { method: 'POST', headers: { Cookie: `${cookie.name}=${cookie.value}` }, body });
  check((await asPhone('/send', '{"kind":"bible","ref":"../x"}')).status === 400, 'a malformed pick is refused');
  check((await asPhone('/send', 'x'.repeat(5000))).status === 400, 'an oversized body is refused');
  await control.screenshot({ path: `${out}/10-control.png` });
}

await browser.close();
await app.close();
console.log(failures.length ? `${failures.length} check(s) failed` : 'all checks passed');
process.exit(failures.length ? 1 : 0);
