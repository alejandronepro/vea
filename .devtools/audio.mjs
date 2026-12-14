import { _electron as electron } from 'playwright-core';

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

await control.click('[aria-label="Configuración"], [aria-label="Settings"]');
await control.waitForTimeout(300);
const sw = control.locator('button[role="switch"]').first();
if ((await sw.getAttribute('aria-checked')) === 'true') await sw.click();
await control.waitForTimeout(300);

await control.click('button:has-text("Himnos"), button:has-text("Hymns")');
await control.locator('input').first().fill('246');
await control.waitForTimeout(500);
await control.click('button:has-text("Enviar"), button:has-text("Send")');

// Give the track time to load and the follower a few ticks.
await control.waitForTimeout(19000);

const state = await control.evaluate(() => {
  const el = document.querySelector('audio');
  const scrub = document.querySelector('[role="slider"]');
  return {
    audioEl: !!el,
    src: el?.currentSrc || el?.src || null,
    paused: el?.paused ?? null,
    currentTime: el ? Math.round(el.currentTime * 10) / 10 : null,
    duration: el && Number.isFinite(el.duration) ? Math.round(el.duration) : null,
    readyState: el?.readyState ?? null,
    scrubberShown: !!scrub,
    scrubberNow: scrub?.getAttribute('aria-valuenow') ?? null,
    transport: document.querySelector('footer')?.innerText.replace(/\n/g, ' | ') ?? '',
  };
});
console.log(JSON.stringify(state, null, 1));

const slide = await output.evaluate(() => {
  const root = document.getElementById('root');
  return root ? root.innerText.replace(/\n/g, ' | ').slice(0, 120) : '';
});
console.log('OUTPUT:', slide);
console.log('ERRORS:', errors.length ? JSON.stringify(errors.slice(0, 5)) : 'none');
await app.close();
