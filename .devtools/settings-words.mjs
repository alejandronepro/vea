import { _electron as electron } from 'playwright-core';
const [outdir, profile] = process.argv.slice(2);
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 3500));
const c = app.windows().find((w) => !w.url().includes('#/output'));
await c.setViewportSize({ width: 1366, height: 768 }).catch(()=>{});
await c.click('[aria-label="Configuración"]');
const names = await c.locator('nav').last().locator('button').evaluateAll(b => b.map(x => x.textContent.trim()));
let i=0;
for (const n of names) { await c.locator('nav').last().locator('button', {hasText: n}).click(); await c.waitForTimeout(700);
  // full height of scroll pane
  await c.screenshot({ path: `${outdir}/${++i}-${n.replace(/\W+/g,'_')}.png` });
  const h = await c.evaluate(() => { const el=[...document.querySelectorAll('*')].find(e=>e.scrollHeight>e.clientHeight+20 && getComputedStyle(e).overflowY==='auto' && e.closest('main,section,div') && e.querySelector('h2,h3')); if(!el) return 0; el.scrollTop=420; return el.scrollHeight; });
  if (h) { await c.waitForTimeout(300); await c.screenshot({ path: `${outdir}/${i}-${n.replace(/\W+/g,'_')}-b.png` }); await c.evaluate(() => { const el=[...document.querySelectorAll('*')].find(e=>e.scrollHeight>e.clientHeight+20 && getComputedStyle(e).overflowY==='auto' && e.querySelector('h2,h3')); el.scrollTop=99999; }); await c.waitForTimeout(300); await c.screenshot({ path: `${outdir}/${i}-${n.replace(/\W+/g,'_')}-c.png` }); }
}
console.log(names);
await app.close();
