import { _electron as electron } from 'playwright-core';

const out = process.argv[2];
const steps = (process.argv[3] || '').split(',').filter(Boolean);

const app = await electron.launch({ args: ['.'] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));

// Windows are identified by their route hash, not by creation order.
const windows = app.windows();
let control = null;
let output = null;
for (const win of windows) {
  const url = win.url();
  if (url.includes('#/output')) output = win;
  else control = win;
}
if (!control) throw new Error(`no control window among: ${windows.map((w) => w.url()).join(', ')}`);

const errors = [];
for (const win of windows) {
  win.on('console', (m) => m.type() === 'error' && errors.push(`${win === output ? 'output' : 'control'}: ${m.text()}`));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}\n${e.stack}`));
}

await control.waitForTimeout(1200);
await control.screenshot({ path: `${out}/01-control.png` });
if (output) await output.screenshot({ path: `${out}/01-output.png` });

console.log('URLS:', windows.map((w) => w.url().split('/').pop()).join(' , '));
console.log('CONTROL_TEXT:', (await control.innerText('body')).slice(0, 400).replace(/\s*\n\s*/g, ' | '));

for (const step of steps) {
  const [action, arg] = step.split(':');
  if (action === 'click') await control.click(arg).catch((e) => errors.push(`click ${arg}: ${e.message}`));
  if (action === 'fill') {
    const [sel, value] = arg.split('=');
    await control.fill(sel, value).catch((e) => errors.push(`fill ${arg}: ${e.message}`));
  }
  if (action === 'key') await control.keyboard.press(arg);
  if (action === 'shot') {
    await control.waitForTimeout(900);
    await control.screenshot({ path: `${out}/${arg}.png` });
    if (output) await output.screenshot({ path: `${out}/${arg}-output.png` });
  }
  await control.waitForTimeout(350);
}

console.log('ERRORS:', errors.length ? JSON.stringify(errors, null, 1) : 'none');
await app.close();
