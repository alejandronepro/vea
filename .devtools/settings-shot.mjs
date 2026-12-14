// Screenshot the Settings page (optionally one section) of the built app in the cwd.
import { _electron as electron } from 'playwright-core';
const [out, profile, section] = process.argv.slice(2);
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));
const control = app.windows().find((w) => !w.url().includes('#/output'));
await control.click('[aria-label="Configuración"]');
if (section) await control.click(`nav button:has-text("${section}")`);
await control.waitForTimeout(800);
await control.screenshot({ path: out });
await app.close();
