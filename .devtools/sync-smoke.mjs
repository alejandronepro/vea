// Program sync between two computers through one shared folder. "Home" has a
// programa with a hymn and a picture; "church" starts empty. Both choose the
// same folder; the programa reaches church with its picture, and a delete at
// church reaches home.
//   node .devtools/sync-smoke.mjs <shots dir> <work dir>
// <work dir> is wiped and holds both profiles, the shared folder and the picture.
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const [out, work] = process.argv.slice(2).map((p) => path.resolve(p));
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const home = path.join(work, 'home');
const church = path.join(work, 'church');
const shared = path.join(work, 'Google Drive');
const pictures = path.join(work, 'pictures');
for (const dir of [home, church, shared, pictures]) fs.mkdirSync(dir, { recursive: true });

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// A small blue picture, written by hand so the test needs no fixtures.
function png(w, h, [r, g, b]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3).map((_, i) => [r, g, b][i % 3])]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const picture = path.join(pictures, 'fondo-santa-cena.png');
fs.writeFileSync(picture, png(320, 180, [40, 90, 160]));

// Home already has a programa.
const now = new Date().toISOString();
const serviceId = 'svc_synctest01';
fs.mkdirSync(path.join(home, 'store'), { recursive: true });
fs.writeFileSync(
  path.join(home, 'store', 'services.json'),
  JSON.stringify({
    version: 2,
    data: [
      {
        id: serviceId,
        name: 'Culto de prueba',
        date: now.slice(0, 10),
        createdAt: now,
        updatedAt: now,
        cues: [
          { id: 'cue_1', kind: 'hymn', label: 'Himno 246', ref: '246' },
          { id: 'cue_2', kind: 'image', label: 'Santa cena', ref: picture },
          { id: 'cue_3', kind: 'bible', label: 'Juan 3:16', ref: '42:3:16' },
        ],
      },
    ],
  }),
);

async function launch(profile) {
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${profile}`],
    env: { ...process.env, HOME: work },
  });
  await app.firstWindow();
  await wait(2500);
  await app.evaluate(({ BrowserWindow, dialog }, dir) => {
    for (const w of BrowserWindow.getAllWindows())
      if (!w.webContents.getURL().includes('#/output')) w.setBounds({ x: 0, y: 0, width: 1440, height: 900 });
    // The folder picker answers with the shared folder.
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
  }, shared);
  await wait(600);
  const control = app.windows().find((w) => !w.url().includes('#/output'));
  control.on('pageerror', (e) => failures.push(`page error: ${e.message}`));
  return { app, control };
}

const stored = (control) => control.evaluate(() => window.vea.load('services'));
const openSync = async (control) => {
  await control.click('[aria-label="Configuración"]');
  await control.click('nav button:has-text("Datos y copias")');
  await wait(400);
};
const root = path.join(shared, 'Vea');

// ── Home: choose the folder ────────────────────────────────────────────────
let { app, control } = await launch(home);
await openSync(control);
await control.screenshot({ path: `${out}/1-home-off.png` });
await control.click('button:has-text("Elegir carpeta")');
await wait(2500);
await control.screenshot({ path: `${out}/2-home-on.png` });

const record = path.join(root, 'programas', `${serviceId}.json`);
check(fs.existsSync(record), 'the programa is written to the shared folder');
const written = fs.existsSync(record) ? JSON.parse(fs.readFileSync(record, 'utf8')).service : null;
const imageRef = written?.cues.find((c) => c.kind === 'image')?.ref ?? '';
check(imageRef.startsWith('@sync/medios/'), `the picture is stored relative to the folder (${imageRef})`);
const media = fs.existsSync(path.join(root, 'medios')) ? fs.readdirSync(path.join(root, 'medios')) : [];
check(media.some((f) => f.endsWith('fondo-santa-cena.png')), 'the picture is copied to medios/');
check(await control.locator('text=Sincronizado').count() > 0, 'settings says it synced');
await app.close();

// ── Church: same folder, empty Vea ─────────────────────────────────────────
({ app, control } = await launch(church));
await openSync(control);
await control.click('button:has-text("Elegir carpeta")');
await wait(2500);
let services = await stored(control);
const arrived = services.find((s) => s.id === serviceId);
check(!!arrived, 'the programa arrives at church');
const arrivedImage = arrived?.cues.find((c) => c.kind === 'image')?.ref ?? '';
check(arrivedImage.startsWith(path.join(root, 'medios')), `its picture points into the shared folder (${arrivedImage})`);
check(arrived?.cues.length === 3, 'with all three cues');
await control.screenshot({ path: `${out}/3-church-settings.png` });

await control.click('button:has-text("Himnos")');
await wait(800);
await control.screenshot({ path: `${out}/4-church-programas.png` });

// Delete it at church.
await control.locator('[aria-label="Más opciones"]').first().evaluate((b) => b.click());
await wait(200);
await control.locator('[role="menuitem"]:has-text("Eliminar")').first().evaluate((b) => b.click());
await wait(5000);
const tomb = fs.existsSync(record) ? JSON.parse(fs.readFileSync(record, 'utf8')) : {};
check(!!tomb.deleted, 'the delete is written to the shared folder');
await app.close();

// ── Home again: the delete arrives ─────────────────────────────────────────
({ app, control } = await launch(home));
await wait(2500);
services = await stored(control);
check(!services.some((s) => s.id === serviceId), 'the delete reaches home');
await app.close();

if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log('\nall passed');
