// 0.1.67: an OBS page from an older Vea is reloaded by itself (OBS is asked to
// refresh the source without its cache), and names typed without accents are
// offered fixed. Usage: node .devtools/overlay-refresh-0167.mjs <out-dir>
// With BEFORE=1 it only takes the matching screenshots (for main).
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { _electron as electron } from 'playwright-core';
import { startFakeObs } from './fixtures/fake-obs.mjs';

const out = process.argv[2] ?? '/tmp/ov-0167';
const before = process.env.BEFORE === '1';
fs.mkdirSync(out, { recursive: true });
const obs = await startFakeObs({ password: 'iglesia123', scenes: ['camera', 'camera / projector', 'projector'] });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-ov-'));
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));
const c = app.windows().find((w) => !w.url().includes('#/output'));
const errors = [];
c.on('pageerror', (e) => errors.push(e.message));
const failures = [];
const expect = (ok, what) => {
  if (before) return;
  if (!ok) failures.push(what);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const until = async (fn, ms = 6000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};
await app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((b) => !b.webContents.getURL().includes('#/output'));
  win.unmaximize();
  win.setContentSize(1440, 1000);
});
const tab = (name) => c.locator(`header button:has-text("${name}")`).first().click();
await tab('Transmisión');
await c.waitForTimeout(600);
await c.click('button:has-text("En otra computadora")').catch(() => {});
await c.waitForTimeout(600);
await tab('Transmisión');
await c.waitForTimeout(400);
const conn = c.locator('section:has-text("Conexión con OBS")').last();
await conn.locator('input').nth(0).fill('127.0.0.1');
await conn.locator('input').nth(1).fill(String(obs.port));
await conn.locator('input').nth(2).fill('iglesia123');
await conn.locator('button:has-text("Conectar")').first().click();
await until(() => c.locator('button:has-text("Iniciar transmisión")').count());
await c.waitForTimeout(1200);
await c.click('[data-band-notice] button').catch(() => {});
await c.waitForTimeout(1000);

if (!before) {
  const info = await c.evaluate(() => window.vea.streamInfo());
  const open = (q) =>
    new Promise((resolve) => {
      const req = http.get(`${info.url}events${q}`, (res) => {
        let body = '';
        res.on('data', (d) => {
          body += d;
          if (body.includes('\n\n')) {
            req.destroy();
            resolve(body);
          }
        });
        res.on('end', () => resolve(body));
      });
    });
  const page = await (await fetch(info.url)).text();
  const v = /events\?v=([0-9a-f]+)/.exec(page)?.[1];
  expect(!!v, 'the page says its version when it connects');
  expect((await open(`?v=${v}`)).includes('"html"'), 'a current page gets the band');
  expect((await open('?v=0123456789ab')).includes('"reload":true'), 'a page from another version is told to reload');
  expect(!(obs.state.pressed ?? []).length, 'no OBS refresh while the page is current');
  await open('');
  expect(
    await until(() => (obs.state.pressed ?? []).includes('Vea · Rótulos:refreshnocache')),
    'a page from before versions makes Vea refresh the OBS source',
  );
  await open('');
  await new Promise((r) => setTimeout(r, 500));
  expect(obs.state.pressed.length === 1, 'never more than one refresh in half a minute');
}

await c.locator('input[aria-label="Nombre"]').first().fill('Pr. Jose Rodriguez');
await c.locator('input[aria-label="Cargo o tema"]').first().fill('Musica especial').catch(async () => {
  await c.locator('section:has-text("Nombre en la transmisión") input').nth(1).fill('Musica especial');
});
await c.waitForTimeout(400);
const clip = async (name) => {
  const box = await c.evaluate(() => {
    const h = [...document.querySelectorAll('h3')].find((e) => e.textContent.includes('Nombre en la transmisión'));
    const r = h.closest('section').getBoundingClientRect();
    return { x: r.x - 8, y: r.y - 8, width: r.width + 16, height: r.height + 16 };
  });
  await c.screenshot({ path: `${out}/${name}.png`, clip: box });
};
await clip('1-typed');
if (!before) {
  expect(await c.locator('[data-accent-hint]').count(), 'missing accents offered');
  await c.click('[data-accent-hint] button');
  await c.waitForTimeout(300);
  const values = await c.locator('section:has-text("Nombre en la transmisión") input').evaluateAll((els) => els.map((e) => e.value));
  console.log('fixed', values.join(' | '));
  expect(values[0] === 'Pr. José Rodríguez' && values[1] === 'Música especial', 'one press puts the accents in');
  expect(!(await c.locator('[data-accent-hint]').count()), 'hint goes once fixed');
  await clip('2-fixed');
}
console.log(errors.length ? `page errors: ${errors.join(' | ')}` : 'no page errors');
await app.close();
obs.stop?.();
if (failures.length) {
  console.log(`${failures.length} failed`);
  process.exit(1);
}
process.exit(0);
