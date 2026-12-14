import { _electron as electron } from 'playwright-core';

const app = await electron.launch({ args: ['.'] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));
const windows = app.windows();
const control = windows.find((w) => !w.url().includes('#/output'));
const output = windows.find((w) => w.url().includes('#/output'));

await control.click('[aria-label="Configuración"], [aria-label="Settings"]');
await control.waitForTimeout(300);
const sw = control.locator('button[role="switch"]').first();
if ((await sw.getAttribute('aria-checked')) === 'true') await sw.click();
await control.waitForTimeout(300);
await control.click('button:has-text("Himnos"), button:has-text("Hymns")');
await control.locator('input').first().fill('246');
await control.waitForTimeout(500);
await control.click('button:has-text("Enviar"), button:has-text("Send")');
await control.waitForTimeout(400);
await control.keyboard.press('ArrowRight');
await control.waitForTimeout(1200);

const info = await output.evaluate(() => {
  const walk = (el, depth = 0, out = []) => {
    const cs = getComputedStyle(el);
    out.push({
      depth,
      tag: el.tagName,
      cls: (el.className || '').toString().slice(0, 30),
      text: (el.textContent || '').slice(0, 24),
      w: Math.round(el.clientWidth),
      h: Math.round(el.clientHeight),
      font: cs.fontSize,
      display: cs.display,
    });
    if (depth < 7) for (const child of el.children) walk(child, depth + 1, out);
    return out;
  };
  return walk(document.getElementById('root'));
});
console.log(JSON.stringify(info, null, 0).replace(/},/g, '},\n'));
await app.close();
