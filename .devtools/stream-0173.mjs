// 0.1.73: Transmisión fits one screen (1366×768 and up) with nothing below the
// fold; leveling by source type (mics: compressor + limiter, the rest: limiter
// at −6 dB); automatic mic volume; sources going to the stream also play on
// OBS's monitor, mics left out; Ajustes › Transmisión › Sonido.
// Usage: node .devtools/stream-0173.mjs <out-dir>
// With BEFORE=1 it only takes the matching screenshots (for main).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { _electron as electron } from 'playwright-core';
import { startFakeObs } from './fixtures/fake-obs.mjs';

const out = process.argv[2] ?? '/tmp/st-0173';
const before = process.env.BEFORE === '1';
fs.mkdirSync(out, { recursive: true });

const obs = await startFakeObs({
  password: 'iglesia123',
  scenes: ['camera', 'camera / projector', 'camera / small projector', 'camera zoomed', 'projector', 'bullon', 'video'],
  audio: ['Mic/Aux', 'Vea · Rótulos', 'Himnos y videos', 'Audio del escritorio'],
});
// Leveling turned on by 0.1.71: the strong compressor on a video source too.
obs.state.filters = {
  'Himnos y videos': [
    { filterName: 'Vea · Nivelador', filterKind: 'compressor_filter', filterSettings: { ratio: 4, threshold: -20 } },
    { filterName: 'Vea · Limitador', filterKind: 'limiter_filter', filterSettings: { threshold: -3 } },
  ],
};
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-73-'));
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
const size = (w, h) =>
  app.evaluate(({ BrowserWindow }, [w, h]) => {
    const win = BrowserWindow.getAllWindows().find((b) => !b.webContents.getURL().includes('#/output'));
    win.unmaximize();
    win.setContentSize(w, h);
  }, [w, h]);
const overflow = () =>
  c.evaluate(() => {
    let worst = 0;
    for (const el of document.querySelectorAll('*')) {
      const s = getComputedStyle(el);
      if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 200 && !el.closest('[data-saved-names]'))
        worst = Math.max(worst, el.scrollHeight - el.clientHeight);
    }
    return worst;
  });
const filters = (src) => (obs.state.filters?.[src] ?? []).map((f) => f.filterName);
const audio = (name) => obs.state.audio.find((a) => a.name === name);

await size(1366, 768);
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
await c.waitForTimeout(1500);

// Saved names, as a church would have after a few weeks.
const people = [
  ['Pr. Juan Pérez', 'Predicador'],
  ['Hna. Ana Gómez', 'Música especial'],
  ['Hno. Luis Torres', 'Primer anciano'],
  ['Hna. Rosa Díaz', 'Escuela Sabática'],
  ['Coro juvenil', 'Alabanza'],
  ['Hno. Pedro Ruiz', 'Oración'],
];
for (const [n, r] of people) {
  const card = before ? c.locator('section:has(h3:has-text("Nombre en la transmisión"))').first() : c.locator('[data-name-card]');
  await card.locator('input').nth(0).fill(n);
  await card.locator('input').nth(1).fill(r);
  await card.locator('button:has-text("Guardar")').click().catch(() => {});
  await c.waitForTimeout(80);
}
const nameCard = before ? c.locator('section:has(h3:has-text("Nombre en la transmisión"))').first() : c.locator('[data-name-card]');
await nameCard.locator('input').nth(0).fill('');
await nameCard.locator('input').nth(1).fill('');

// One click on a saved name puts it up.
if (!before) {
  await c.locator('[data-saved-names] button:has-text("Pr. Juan Pérez")').first().click();
  await c.waitForTimeout(800);
  expect(/En la transmisión/.test(await c.locator('[data-saved-names] li').first().textContent()), 'one click on a saved name puts it on the stream');
} else {
  await c.locator('button:has-text("Pr. Juan Pérez")').first().click().catch(() => {});
  await c.locator('button:has-text("Enviar nombre")').first().click().catch(() => {});
}
await c.waitForTimeout(2500);

for (const [w, h] of [[1366, 768], [1440, 900], [1920, 1080]]) {
  await size(w, h);
  await c.waitForTimeout(900);
  const px = await overflow();
  console.log(`${w}x${h}: ${px}px below the fold`);
  expect(px === 0, `nothing below the fold at ${w}x${h}`);
  await c.screenshot({ path: `${out}/${before ? 'before' : 'after'}-${w}x${h}.png` });
}
await size(1366, 768);
await c.waitForTimeout(600);

if (!before) {
  // Monitoring: media on, mics off, this computer's own sound never.
  await until(() => audio('Himnos y videos').monitor === 'OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT');
  expect(audio('Himnos y videos').monitor === 'OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT', 'videos and music play on the monitor by default');
  expect(audio('Mic/Aux').monitor === 'OBS_MONITORING_TYPE_NONE', 'microphone stays off the monitor');
  expect(audio('Audio del escritorio').monitor === 'OBS_MONITORING_TYPE_NONE', 'desktop audio never on the monitor');
  expect(audio('Vea · Rótulos').monitor === 'OBS_MONITORING_TYPE_NONE', 'lower thirds source left alone');
  expect(await c.locator('[data-sound-source="Audio del escritorio"] [data-listen]').isDisabled(), 'desktop audio headphone button disabled');

  // Old 0.1.71 leveling on a video source is brought up to date.
  await until(() => !filters('Himnos y videos').includes('Vea · Nivelador'));
  expect(!filters('Himnos y videos').includes('Vea · Nivelador'), 'old compressor removed from the video source');
  const lim = obs.state.filters['Himnos y videos'].find((f) => f.filterName === 'Vea · Limitador');
  expect(lim?.filterSettings.threshold === -6, 'limiter moved to −6 dB');

  // Headphones on the mic, by hand.
  await c.click('[data-sound-source="Mic/Aux"] [data-listen]');
  await until(() => audio('Mic/Aux').monitor === 'OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT');
  expect(audio('Mic/Aux').monitor === 'OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT', 'headphone button puts the mic on the monitor');
  await until(() => c.locator('[data-sound-source="Mic/Aux"] [data-listen][aria-pressed="true"]').count());
  await c.click('[data-sound-source="Mic/Aux"] [data-listen]');
  await until(() => audio('Mic/Aux').monitor === 'OBS_MONITORING_TYPE_NONE');
  expect(audio('Mic/Aux').monitor === 'OBS_MONITORING_TYPE_NONE', 'and off again');

  // Leveling by type.
  await c.click('[data-obs-audio] button[role="switch"]');
  await until(() => filters('Mic/Aux').length === 2);
  expect(filters('Mic/Aux').join() === 'Vea · Nivelador,Vea · Limitador', 'mic gets compressor then limiter');
  expect(filters('Himnos y videos').join() === 'Vea · Limitador', 'video source gets the limiter only');
  const comp = obs.state.filters['Mic/Aux'][0].filterSettings;
  expect(comp.ratio === 3 && comp.threshold === -18, 'gentler compressor for singing (3:1 from −18 dB)');
  expect(filters('Vea · Rótulos').length === 0, 'lower thirds source not levelled');
  await until(() => c.locator('[data-leveling="on"]').count());
  expect(await c.locator('[data-leveling="on"]').count(), 'switch reads on');

  // Typing a name draws it over the stream before it goes out.
  await nameCard.locator('button:has-text("Quitar")').click();
  await c.waitForTimeout(900);
  await nameCard.locator('input').nth(0).fill('Hna. María López');
  await nameCard.locator('input').nth(1).fill('Música especial');
  await c.waitForTimeout(800);
  expect(await c.locator('[data-stream-view] .lt-layer').count() > 0, 'typed name previewed over the stream');
  await c.screenshot({ path: `${out}/after-draft.png` });

  // Roles and ideas in menus.
  await c.click('[data-roles] button');
  await c.waitForTimeout(200);
  expect(await c.locator('[role="menu"] [role="menuitem"]').count() === 10, 'role menu lists 10 roles');
  await c.screenshot({ path: `${out}/after-roles.png` });
  await c.locator('[role="menuitem"]:has-text("Oración")').click();
  expect((await nameCard.locator('input').nth(1).inputValue()) === 'Oración', 'role picked from the menu');

  // Design in its own window.
  await c.click('[data-design-open]');
  await c.waitForTimeout(700);
  expect(await c.locator('[data-design-dialog] [data-style]').count() === 6, 'design window shows the 6 designs');
  await c.screenshot({ path: `${out}/after-design.png` });
  await c.keyboard.press('Escape');
  await c.waitForTimeout(300);

  // Automatic scenes: the five menus in a window.
  await c.locator('[data-auto-switch] button[role="switch"]').click();
  await c.waitForTimeout(300);
  await c.click('[data-auto-choose]');
  await c.waitForTimeout(400);
  expect(await c.locator('[data-auto-scenes] select, [data-auto-scenes] [data-select]').count() >= 5, 'scene rules in a window');
  await c.keyboard.press('Escape');
  await c.waitForTimeout(300);

  // Automatic volume: the fake mic is loud, so it comes down a dB at a time.
  console.log('waiting for automatic volume (about 25 s)…');
  await until(() => audio('Mic/Aux').volumeDb <= -1, 32000);
  expect(audio('Mic/Aux').volumeDb <= -1 && audio('Mic/Aux').volumeDb >= -10, `mic volume adjusted (${audio('Mic/Aux').volumeDb} dB)`);
  await until(() => c.locator('[data-auto-db]').count(), 3000);
  expect(await c.locator('[data-auto-db]').count(), 'sound bar shows the adjustment');
  await c.locator('[data-obs-audio]').screenshot({ path: `${out}/after-sound.png` });

  // Ajustes › Transmisión › Sonido: turning listening off takes media off the monitor.
  await c.click('[data-stream-settings]');
  await c.waitForTimeout(800);
  const card = c.locator('[data-sound-settings]');
  await card.scrollIntoViewIfNeeded();
  await card.screenshot({ path: `${out}/after-settings.png` });
  await card.locator('button[role="switch"]').first().click();
  await until(() => audio('Himnos y videos').monitor === 'OBS_MONITORING_TYPE_NONE');
  expect(audio('Himnos y videos').monitor === 'OBS_MONITORING_TYPE_NONE', 'turning listening off in Ajustes takes media off the monitor');
}

console.log(errors.length ? `page errors: ${errors.join(' | ')}` : 'no page errors');
if (!before) expect(errors.length === 0, 'no page errors');
await app.close();
obs.stop();
if (failures.length) {
  console.log(`\n${failures.length} failed`);
  process.exit(1);
}
process.exit(0);
