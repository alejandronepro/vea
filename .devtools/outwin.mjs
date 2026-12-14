import { _electron as electron } from 'playwright-core';

async function run(label) {
  const app = await electron.launch({ args: ['.'] });
  await app.firstWindow();
  await new Promise((r) => setTimeout(r, 2500));
  const windows = app.windows();
  const control = windows.find((w) => !w.url().includes('#/output'));
  const hasOutput = windows.some((w) => w.url().includes('#/output'));
  console.log(`${label}: windows=${windows.length} output=${hasOutput}`);
  return { app, control };
}

// First launch: turn the setting off.
let { app, control } = await run('launch A (setting on)');
await control.click('[aria-label="Configuración"], [aria-label="Settings"]');
await control.waitForTimeout(400);
const toggle = control.locator('button[role="switch"]').nth(1); // "Abrir la pantalla al iniciar"
console.log('  toggle label check:', await control.locator('label:has(button[role="switch"])').nth(1).innerText());
if ((await toggle.getAttribute('aria-checked')) === 'true') await toggle.click();
await control.waitForTimeout(1200);
await app.close();

// Second launch: the output window should stay closed.
({ app, control } = await run('launch B (setting off)'));
await control.click('[aria-label="Configuración"], [aria-label="Settings"]');
await control.waitForTimeout(400);
const again = control.locator('button[role="switch"]').nth(1);
if ((await again.getAttribute('aria-checked')) === 'false') await again.click();
await control.waitForTimeout(1200);
await app.close();
