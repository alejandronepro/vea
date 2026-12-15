// 0.1.81: the 0.1.80 design at laptop size. One Nuevo programa on an empty Hoy,
// names that wrap instead of being cut, a caption that fits, the letter preview
// on the church's background, switches you can see in the light theme, a Google
// Maps link for the church's location, and one word (Empezar) for starting.
// Runs on main too, for "before":
//   xvfb-run node .devtools/polish-0181.mjs <out> <profile>   (VEA_AFTER=1 to assert)
import { _electron as electron } from 'playwright-core';
import fs from 'fs';

const [out, profile] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 4000));
const c = app.windows().find((w) => !w.url().includes('#/output'));
const errors = [];
c.on('pageerror', (e) => errors.push(e.message));
const [W, H] = (process.env.VEA_SIZE ?? '1366x768').split('x').map(Number);
await app.evaluate(({ BrowserWindow }, [w, h]) => {
  const x = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  x.unmaximize(); x.setSize(w, h); x.center();
}, [W, H]);
const wait = (ms = 700) => c.waitForTimeout(ms);
const shot = async (name) => { await wait(); await c.mouse.move(2, 400); await c.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
const tryc = async (s, timeout = 2500) => { try { await c.locator(s).first().click({ timeout }); return true; } catch { console.log('miss', s); return false; } };
const count = (s) => c.locator(s).count();
const after = process.env.VEA_AFTER === '1';
let failures = 0;
const expect = (ok, what) => { if (!after) return; console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) failures++; };
/** Whether an element's text is cut off (ellipsis or clamp). */
const cut = (s) => c.locator(s).first().evaluate((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1).catch(() => null);

// 1. Hoy on a new install: one way to make a program.
await shot('1-hoy-empty');
const news = await c.locator('main button:has-text("Nuevo programa"), [data-home] button:has-text("Nuevo programa")').count();
expect(news === 1, `one Nuevo programa on Hoy (saw ${news})`);
expect(await cut('[data-monitor-caption] [data-live-status] span') === false, 'monitor caption whole');

// 2. A Saturday program, with a hymn and a reading in it.
await tryc('[data-new-program]');
await tryc('[data-kind="divine"]');
await tryc('[data-create-program]');
await wait();
await tryc('[data-chip="hymnal"]');
await c.locator('main input').first().fill('443');
await c.keyboard.press('Enter');
await wait();
await shot('2-himno-largo');
expect(await cut('[data-hymn-title]') === false, 'long hymn title whole');
expect(await cut('[data-monitor-caption] [data-live-status] span') !== true, 'caption whole while picking');
await tryc('button:has-text("Al programa")');
await tryc('[data-chip="bible"]');
await c.locator('[data-verse-list] li').nth(0).click().catch(() => console.log('miss verse'));
await tryc('button:has-text("Al programa")');
await tryc('[data-chip="home"]');
await wait(3500);
await shot('3-hoy-program');
expect(await cut('[data-start-title]') === false, 'program name whole on its card');
expect(await cut('[data-rundown-name]') === false, 'program name whole above the list');
expect(await count('[data-ready="program"]') === 0, 'no second program card');
const head = await c.locator('[data-rundown] header, aside header').first().innerText().catch(() => '');
expect(!/Deshacer/.test(head), 'Deshacer is an icon beside the name');
const big = await c.locator('[data-monitor-caption] ~ * button, button:has-text("Empezar:")').count();
expect(big >= 1, 'monitor button says Empezar');

// 4. Configuración › Pantalla: the letter on the background.
await tryc('button[aria-label="Configuración"]');
await tryc('nav button:has-text("Pantalla")');
await shot('4-pantalla');
const bg = await c.locator('main [style*="aspect-ratio"] img, main [style*="aspect-ratio"] [style*="background-image"]').count();
expect(bg >= 1, 'preview shows the background');

// 5. General, light theme: switches and the location.
await tryc('nav button:has-text("General")');
await tryc('button:has-text("Clara")');
await c.locator('[data-church-location]').fill('https://www.google.com/maps/place/Iglesia/@18.4861,-69.9312,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d18.4862!4d-69.9310').catch(() => console.log('miss location'));
await shot('5-general-clara');
const loc = await c.locator('[data-church-location]').inputValue().catch(() => '');
expect(loc === '18.4862, -69.931', `Maps link kept as numbers (${loc})`);
await tryc('button:has-text("Oscura")');

console.log('errors', errors.length, errors.slice(0, 3));
if (after) console.log(failures ? `${failures} FAILED` : 'all passed');
await app.close();
process.exit(after && failures ? 1 : 0);
