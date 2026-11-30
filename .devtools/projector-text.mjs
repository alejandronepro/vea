// Projector text weight and shadow, plus prev/next placement mock-ups.
//   xvfb-run node .devtools/projector-text.mjs <out> <profile> [layouts]
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
const [out, profile, layouts] = process.argv.slice(2);
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3500));
const control = app.windows().find((w) => !w.url().includes('#/output'));
await app.evaluate(({ BrowserWindow }) => {
  const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  c.unmaximize(); c.setSize(1366, 768); c.center();
});
const wait = (ms = 900) => control.waitForTimeout(ms);
const output = () => app.windows().find((w) => w.url().includes('#/output'));
const outShot = async (name) => { await wait(); await output().screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
const tryc = async (s) => { try { await control.locator(s).first().click({ timeout: 2500 }); return true; } catch { console.log('miss', s); return false; } };

// Hymn over the cross background.
await tryc('nav button:has-text("Himnario")');
await control.locator('input').first().fill('100');
await control.keyboard.press('Enter');
await tryc('button:has-text("Enviar")');
await wait(1200);
await control.keyboard.press('ArrowRight');
await tryc('button:has-text("Fondo")');
await tryc('[role=dialog] button:has-text("Cruz al amanecer")');
await control.keyboard.press('Escape');
await outShot('hymn');
// Bible: a long verse.
await tryc('nav button:has-text("Biblia")');
await control.locator('[data-verse-list] li').nth(3).click();
await tryc('button:has-text("Enviar")');
await outShot('bible');
// Message.
await tryc('nav button:has-text("Mensajes")');
await control.locator('textarea').first().fill('Bienvenidos a la iglesia');
await tryc('button:has-text("Enviar")');
await outShot('message');

if (layouts) {
  await tryc('nav button:has-text("Himnario")');
  await control.locator('input').first().fill('100');
  await control.keyboard.press('Enter');
  await tryc('button:has-text("Enviar")');
  await wait(1200);
  await control.keyboard.press('ArrowRight');
  await control.keyboard.press('ArrowRight');
  await wait();
  await control.screenshot({ path: `${out}/layout-a-left.png` });
  // B: centred in the bar.
  await control.evaluate(() => {
    const nav = document.querySelector('footer > div');
    nav.dataset.mock = '1';
    const s = document.createElement('style'); s.id = 'mock';
    s.textContent = 'footer > div[data-mock]{order:5; margin:0 auto}';
    document.head.append(s);
  });
  await wait();
  await control.screenshot({ path: `${out}/layout-b-center.png` });
  // C: under the live preview, in the right column.
  await control.evaluate(() => {
    document.getElementById('mock').remove();
    const nav = document.querySelector('footer > div[data-mock]');
    const caption = [...document.querySelectorAll('p, div, span')].find((n) => n.children.length === 0 && n.textContent.trim().startsWith('100 · ¡Dulces momentos!') && n.getBoundingClientRect().left > 800);
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;padding:0 10px 10px';
    nav.style.height = '44px';
    nav.style.width = '100%';
    nav.lastElementChild.style.flex = '1';
    row.append(nav);
    caption.parentElement.insertAdjacentElement('afterend', row);
  });
  await wait();
  await control.screenshot({ path: `${out}/layout-c-preview.png` });
}
await app.close();
