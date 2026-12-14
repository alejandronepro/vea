// Members send files from home (0.1.64): the /enviar page, the mailbox server
// (deploy/web/inbox/inbox.py) behind a stand-in for nginx, and Vea fetching
// the files into the program planned for that day.
//   xvfb-run node .devtools/inbox-smoke.mjs <shots dir> <work dir>
// VEA_BEFORE=1 only takes the matching screenshots of a build without it.
// Needs python3 for the server; <work dir> is wiped.
import { _electron as electron, chromium } from 'playwright-core';
import { spawn, execFileSync } from 'child_process';
import fs from 'fs';
import http from 'http';
import path from 'path';
import zlib from 'zlib';

const [out, work] = process.argv.slice(2).map((p) => path.resolve(p));
const before = process.env.VEA_BEFORE === '1';
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const profile = path.join(work, 'profile');
const data = path.join(work, 'buzon');
const files = path.join(work, 'files');
for (const dir of [profile, data, files]) fs.mkdirSync(dir, { recursive: true });

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// The coming Saturday, as the page picks it.
const day = (() => {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();

// ── Server: the mailbox, and nginx's part (the site plus /enviar/api/) ──────
let key = '';
let code = '';
let server = null;
let front = null;
const API_PORT = 18091;
const FRONT_PORT = 18090;
if (!before) {
  const made = execFileSync('python3', [path.join(repo, 'deploy/web/inbox/inbox.py'), 'nuevo', 'Iglesia Central'], {
    env: { ...process.env, BUZON_DATA: data },
  }).toString();
  key = made.match(/Clave \(para Vea\):\s+(\S+)/)[1];
  code = made.match(/#(\S+)/)[1];
  server = spawn('python3', ['-u', path.join(repo, 'deploy/web/inbox/inbox.py')], {
    env: { ...process.env, BUZON_DATA: data, BUZON_PORT: String(API_PORT) },
    stdio: 'inherit',
  });
  process.on('exit', () => server.kill());
  const site = path.join(repo, 'deploy/web/site');
  front = http
    .createServer((req, res) => {
      if (req.url.startsWith('/enviar/api/')) {
        const up = http.request(
          { host: '127.0.0.1', port: API_PORT, path: req.url, method: req.method, headers: { ...req.headers, 'x-real-ip': '10.0.0.5' } },
          (r) => {
            res.writeHead(r.statusCode, r.headers);
            r.pipe(res);
          },
        );
        req.pipe(up);
        return;
      }
      let file = path.join(site, decodeURIComponent(req.url.split('?')[0].split('#')[0]));
      if (file.endsWith('/')) file = path.join(file, 'index.html');
      if (!file.startsWith(site) || !fs.existsSync(file)) {
        res.writeHead(404).end();
        return;
      }
      const type = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml' }[path.extname(file)] ?? 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type }).end(fs.readFileSync(file));
    })
    .listen(FRONT_PORT);
  await wait(800);
}

// Two pictures a member might send, written by hand so the test needs no fixtures.
function png(w, h, [r, g, b]) {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const byte of buf) c = table[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, body) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const all = Buffer.concat([Buffer.from(type), body]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(all));
    return Buffer.concat([len, all, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3);
    for (let x = 0; x < w; x++) {
      const shade = 0.55 + 0.45 * (x / w);
      row[1 + x * 3] = r * shade;
      row[2 + x * 3] = g * shade;
      row[3 + x * 3] = b * shade;
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const pictureA = path.join(files, 'Campamento de jóvenes.png');
const pictureB = path.join(files, 'Misionero del mes.png');
fs.writeFileSync(pictureA, png(640, 360, [40, 110, 170]));
fs.writeFileSync(pictureB, png(640, 360, [170, 90, 40]));

// ── A member, on a phone ─────────────────────────────────────────────────────
if (!before) {
  const browser = await chromium.launch({ executablePath: process.env.PHONE_CHROME || undefined });
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  phone.on('pageerror', (e) => failures.push(`page error: ${e.message}`));

  // Without a code it asks for one; a wrong one is refused.
  await phone.goto(`http://127.0.0.1:${FRONT_PORT}/enviar/`);
  await phone.waitForSelector('#ask:not([hidden])');
  await phone.screenshot({ path: `${out}/after-1-phone-code.png` });
  await phone.fill('#code', 'ZZZZ-ZZZZ');
  await phone.click('#askGo');
  await phone.waitForSelector('#askError:not([hidden])');
  check(/no es de ninguna iglesia/.test(await phone.textContent('#askError')), 'a wrong code is refused');

  // The church's link carries the code.
  await phone.goto(`http://127.0.0.1:${FRONT_PORT}/enviar/#${code}`);
  await phone.reload();
  await phone.waitForSelector('#send:not([hidden])');
  check((await phone.textContent('#church')) === 'Iglesia Central', 'the link opens the form for the church');
  check((await phone.inputValue('#day')) === day, 'the date starts on the coming Saturday');
  await phone.fill('#who', 'María López');
  await phone.fill('#what', 'Anuncios');
  // As buffers: Playwright drops a path with an accent in it.
  const asUpload = (file) => ({ name: path.basename(file), mimeType: 'image/png', buffer: fs.readFileSync(file) });
  await phone.setInputFiles('#pick', [asUpload(pictureA), asUpload(pictureB)]);
  await phone.screenshot({ path: `${out}/after-2-phone-form.png`, fullPage: true });
  await phone.click('#go');
  await phone.waitForSelector('#sent:not([hidden])', { timeout: 15000 });
  await phone.screenshot({ path: `${out}/after-3-phone-sent.png` });
  check(/2 archivos están en camino/.test(await phone.textContent('#sentWhat')), 'the page confirms both files');

  // A file that is not what its name says is turned away.
  await phone.click('#more');
  const fake = path.join(files, 'presentacion.pptx');
  fs.writeFileSync(fake, 'not really a presentation');
  await phone.setInputFiles('#pick', [fake]);
  await phone.click('#go');
  await phone.waitForSelector('.file .state.bad', { timeout: 10000 });
  check(/no es lo que dice su nombre/.test(await phone.textContent('.file .state.bad')), 'a disguised file is refused');
  await browser.close();

  const listed = await fetch(`http://127.0.0.1:${FRONT_PORT}/enviar/api/recibidos`, { headers: { 'X-Vea-Buzon': key } }).then((r) => r.json());
  check(listed.archivos.length === 2, `the mailbox holds the two files (${listed.archivos.length})`);
}

// ── Vea at church: a program planned for that day ───────────────────────────
const now = new Date().toISOString();
fs.mkdirSync(path.join(profile, 'store'), { recursive: true });
fs.writeFileSync(
  path.join(profile, 'store', 'services.json'),
  JSON.stringify({
    version: 3,
    data: [
      {
        id: 'svc_inbox01',
        name: 'Culto divino',
        date: day,
        time: '11:00',
        createdAt: now,
        updatedAt: now,
        cues: [
          { id: 'cue_1', kind: 'section', label: 'Bienvenida', ref: '' },
          { id: 'cue_2', kind: 'hymn', label: 'Himno 246', ref: '246' },
          { id: 'cue_3', kind: 'bible', label: 'Juan 3:16', ref: '42:3:16' },
          { id: 'cue_4', kind: 'hymn', label: 'Himno 100', ref: '100' },
        ],
      },
    ],
  }),
);

const app = await electron.launch({
  args: ['.', `--user-data-dir=${profile}`],
  cwd: process.cwd(),
  env: { ...process.env, VEA_INBOX_URL: `http://127.0.0.1:${FRONT_PORT}/enviar/api/` },
});
await app.firstWindow();
await wait(3500);
await app.evaluate(({ BrowserWindow }) => {
  const c = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/output'));
  c.unmaximize();
  c.setSize(1440, 900);
  c.center();
});
await wait(800);
const control = app.windows().find((w) => !w.url().includes('#/output'));
control.on('pageerror', (e) => failures.push(`page error: ${e.message}`));
const tag = before ? 'before' : 'after';

// Settings › Copias y sincronización.
await control.click('[aria-label="Configuración"]');
await wait(400);
await control.click('nav button:has-text("Copias y sincronización")');
await wait(600);
await control.screenshot({ path: `${out}/${tag}-4-settings.png` });

if (!before) {
  const input = control.locator('[data-settings-card]:has-text("Archivos de los miembros") input');
  await input.fill('esta-no-es-la-clave-correcta-de-nadie-0000');
  await control.click('button:has-text("Conectar")');
  await wait(1200);
  check((await control.locator('text=no reconoce esta clave').count()) > 0, 'a wrong key is refused in Vea');
  await input.fill(key);
  await control.click('button:has-text("Conectar")');
  await wait(3000);
  await control.screenshot({ path: `${out}/after-5-settings-on.png` });
  check((await control.locator(`text=${code}`).count()) > 0, 'Vea shows the church code once connected');
  const left = await fetch(`http://127.0.0.1:${API_PORT}/enviar/api/recibidos`, { headers: { 'X-Vea-Buzon': key } }).then((r) => r.json());
  check(left.archivos.length === 0, 'fetched files are deleted from the server');
  const got = fs.existsSync(path.join(profile, 'received', day)) ? fs.readdirSync(path.join(profile, 'received', day)) : [];
  check(got.length === 2, `both files are saved for ${day} (${got.join(', ')})`);
}

// The program for that day is the open one; go back to the hymnal.
await control.click('nav button:has-text("Himnos"), header button:has-text("Himnos")').catch(() => {});
await wait(900);
const opened = (await control.locator('text=Culto divino').count()) > 0;
await control.screenshot({ path: `${out}/${tag}-6-program.png` });

if (!before) {
  check(opened, 'the program is in the list');
  const strip = control.locator('[data-received-for-day]');
  check((await strip.count()) === 1, 'the program offers the files sent for its day');
  check((await strip.locator('li').count()) === 2, 'with both files');
  await strip.locator('li:has-text("Campamento") button:has-text("Añadir")').click();
  await wait(1200);
  const services = await control.evaluate(() => window.vea.load('services'));
  const cues = services.find((s) => s.id === 'svc_inbox01')?.cues ?? [];
  const added = cues.find((c) => c.kind === 'image');
  check(!!added, 'Añadir puts the file in the program');
  check(added?.note === 'Anuncios', 'with the member’s note');
  check((await strip.locator('li').count()) === 1, 'and it leaves the list');
  await wait(3000);
  await control.screenshot({ path: `${out}/after-7-program-added.png` });

  // Recursos › Recibidos says who and for which day.
  await control.click('nav button:has-text("Archivos")').catch(() => {});
  await wait(500);
  await control.click('button:has-text("Recibidos")').catch(() => {});
  await wait(900);
  await control.screenshot({ path: `${out}/after-8-recursos.png` });
}

await app.close();
server?.kill();
front?.close();
if (failures.length) {
  console.error(`\n${failures.length} failure(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\nall passed');
