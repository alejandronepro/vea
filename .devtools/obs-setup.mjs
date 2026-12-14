// The streaming computer set up from Vea, against a stand-in OBS: save the
// setup tool, find OBS on the network, send the YouTube key, put the lower
// thirds in the operator's scenes, then the stream preview, sound meters and
// signal health on the Transmisión tab.
// Usage: node .devtools/obs-setup.mjs <out-dir>
// With BEFORE=1 it connects by hand and only takes the screenshots (for a build without these).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { _electron as electron } from 'playwright-core';
import { startFakeObs } from './fixtures/fake-obs.mjs';

const out = process.argv[2] ?? '/tmp/obs-setup-shots';
const before = process.env.BEFORE === '1';
fs.mkdirSync(out, { recursive: true });
const SCENES = ['Cámara', 'Púlpito', 'Pantalla completa', 'Anuncios'];
const YT = 'abcd-efgh-ijkl-mnop-q9z1';
const FB = 'FB-1234567890-ABCDEFG';

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-obs-setup-'));
const toolDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-obs-tool-'));
const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
await app.firstWindow();
await new Promise((r) => setTimeout(r, 2500));
const control = app.windows().find((w) => !w.url().includes('#/output'));
await control.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
const errors = [];
for (const win of app.windows()) {
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
}
const failures = [];
const expect = (ok, what) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};
const openTab = async () => {
  await control.click('header nav button:has-text("Transmisión")');
  await control.waitForTimeout(500);
};
const openSetup = async () => {
  await control.click('[aria-label="Configuración"]');
  await control.locator('nav button:has-text("Transmisión")').last().click();
  // 0.1.34 asks where OBS is first; these tests are about a streaming computer.
  const other = control.locator('button[role="radio"]:has-text("En otra computadora")');
  if ((await other.count()) && (await other.getAttribute('aria-checked')) !== 'true') await other.click();
  await control.waitForTimeout(400);
};
const field = (label) => control.locator(`label:has-text("${label}") + input, label:has-text("${label}") + div input`).first();
const sendHymn = async (n) => {
  await control.click('button:has-text("Himnos")');
  await control.locator('input').first().fill(String(n));
  await control.waitForTimeout(400);
  await control.click('button:has-text("Enviar")');
  await control.waitForTimeout(1200);
};

if (before) {
  const obs = await startFakeObs({ password: 'iglesia123', scenes: SCENES });
  await openSetup();
  await control.screenshot({ path: `${out}/before-settings.png` });
  await field('Dirección de la computadora de transmisión').fill('127.0.0.1');
  await field('Puerto').fill(String(obs.port));
  await field('Contraseña').fill('iglesia123');
  await control.locator('button:has-text("Conectar")').first().click();
  await control.waitForTimeout(1500);
  await sendHymn(246);
  await openTab();
  await control.locator('button:has-text("Iniciar transmisión")').first().click();
  await control.waitForTimeout(8000);
  await control.screenshot({ path: `${out}/before-tab.png` });
  await app.close();
  obs.stop();
  process.exit(0);
}

// 1. Keys and the setup tool.
await openSetup();
await control.screenshot({ path: `${out}/1-settings-empty.png` });
await field('YouTube').fill(YT);
await field('Facebook').fill(FB);
await app.evaluate(({ dialog, shell }, dir) => {
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
  shell.showItemInFolder = () => {};
}, toolDir);
await control.click('button:has-text("Guardar herramienta de preparación")');
const folder = path.join(toolDir, 'Preparar OBS (Vea)');
expect(await until(() => fs.existsSync(path.join(folder, 'vea-obs.json'))), 'setup tool saved');
const files = fs.existsSync(folder) ? fs.readdirSync(folder).sort() : [];
expect(files.join(',') === 'LEAME.txt,Preparar OBS.cmd,preparar-obs.ps1,vea-obs.json', `tool files (${files.join(', ')})`);
const cfg = JSON.parse(fs.readFileSync(path.join(folder, 'vea-obs.json'), 'utf8'));
expect(cfg.youtubeKey === YT && cfg.facebookKey === FB && cfg.port === 4455, 'tool carries both keys and the port');
expect(typeof cfg.password === 'string' && cfg.password.length === 16, 'Vea made the WebSocket password');
const ps1 = fs.readFileSync(path.join(folder, 'preparar-obs.ps1'));
expect(ps1[0] === 0xef && ps1[1] === 0xbb && ps1[2] === 0xbf, 'script has a BOM for Windows PowerShell');
expect(ps1.toString().includes('\r\n') && ps1.toString().includes('obs-multi-rtmp'), 'script has CRLF and the plugin check');
await control.waitForTimeout(300);
await control.screenshot({ path: `${out}/2-tool-saved.png` });

// 2. "Running the tool": OBS now answers on 4455 with Vea's password. Find it.
const obs = await startFakeObs({ port: 4455, password: cfg.password, scenes: SCENES });
await control.click('button:has-text("Buscar OBS en la red")');
expect(await until(() => control.locator('span:text-is("Conectado")').count(), 15000), 'Find connects to OBS by itself');
expect((await field('Dirección de la computadora de transmisión').inputValue()) === 'localhost', 'host filled in as localhost');

// 3. YouTube key.
expect(await until(() => control.locator('text=…7f2a').count()), 'shows the key OBS has now');
await control.click('button:has-text("Poner YouTube en OBS")');
expect(await until(() => obs.state.service.settings.key === YT), 'YouTube key sent to OBS');
expect(obs.state.service.type === 'rtmp_common' && obs.state.service.settings.service === 'YouTube - RTMPS', 'kept OBS’s own YouTube service');
expect(await until(() => control.locator('text=YouTube listo en OBS').count()), 'says YouTube is set');

// 4. Lower thirds in scenes: all suggested, take Anuncios out.
const overlay = control.locator('section:has(> header > h2:text-is("Rótulos en las escenas"))');
await overlay.locator('button[role="switch"][aria-label="Anuncios"]').click();
await overlay.locator('button:has-text("Aplicar en OBS")').click();
const has = (scene) => (obs.state.items[scene] ?? []).some((i) => i.sourceName === 'Vea · Rótulos');
expect(await until(() => has('Cámara') && has('Púlpito') && has('Pantalla completa')), 'lower thirds added to the ticked scenes');
expect(!has('Anuncios'), 'not added to the unticked scene');
expect(obs.state.items['Cámara'][0].sourceName === 'Cámara principal', 'existing sources untouched');
const input = obs.state.inputs['Vea · Rótulos'];
expect(input?.kind === 'browser_source' && /^http:\/\/127\.0\.0\.1:\d+\/$/.test(input.settings.url ?? ''), `browser source URL (${input?.settings.url})`);
expect(Object.keys(obs.state.transforms).length === 3, 'fitted to the canvas');
expect(await until(() => overlay.locator('text=tiene rótulos').count().then((n) => n === 3)), 'shows which scenes carry them');
await control.waitForTimeout(300);
await overlay.scrollIntoViewIfNeeded();
await control.screenshot({ path: `${out}/3-settings-connected.png` });

// Take it out of Pantalla completa again.
await overlay.locator('button[role="switch"][aria-label="Pantalla completa"]').click();
await overlay.locator('button:has-text("Aplicar en OBS")').click();
expect(await until(() => !has('Pantalla completa')), 'removed when unticked');
expect(has('Cámara'), 'other scenes keep it');

// 5. The Transmisión tab: preview, sound, health.
await sendHymn(246);
await openTab();
expect(await until(() => control.locator('img[src^="data:image/"]').count()), 'preview of the stream shown');
expect(await until(() => control.locator('section:has(> h2:text-is("Sonido de la transmisión")) button[aria-pressed]').count().then((n) => n === 2)), 'two sound sources with mute');
await control.locator('button[aria-label^="Silenciar"]').first().click();
expect(await until(() => obs.state.audio[0].muted), 'mute reaches OBS');
expect(await until(() => control.locator('text=Silenciado').count()), 'muted source says so');
await control.locator('button[aria-label^="Activar sonido"]').first().click();
expect(await until(() => !obs.state.audio[0].muted), 'unmute reaches OBS');
await control.locator('button:has-text("Iniciar transmisión")').first().click();
expect(await until(() => obs.state.streaming), 'stream starts');
expect(await until(() => control.locator('text=/\\d kbps/').count(), 12000), 'bitrate shown while live');
await control.waitForTimeout(800);
await control.screenshot({ path: `${out}/4-tab-live.png` });

// The key cannot change while live.
await openSetup();
await field('YouTube').fill('zzzz-yyyy-xxxx-wwww');
await control.click('button:has-text("Poner YouTube en OBS")');
expect(await until(() => control.locator('text=No se puede cambiar la clave mientras transmite').count()), 'key change refused while live');

console.log(`requests: ${[...new Set(obs.state.log.filter((l) => !l.startsWith('GetStreamStatus')).map((l) => l.split(':')[0]))].join(', ')}`);
if (errors.length) console.log(`console errors:\n  ${errors.join('\n  ')}`);
await app.close();
obs.stop();
if (failures.length || errors.length) process.exit(1);
