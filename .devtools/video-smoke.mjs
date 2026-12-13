// Videos inside PowerPoint slides: import video.pptx, step through it with the
// keys a clicker sends, and check the videos play over the slide where
// PowerPoint put them, start when they should, and answer pause and play.
// Exits non-zero on any failure.
//
//   node .devtools/video-smoke.mjs <path to Vea.exe | --dev> <out dir> [profile dir]
//
// The fixture (fixtures/slides/make-video-deck.py) has four slides, the second
// hidden: text, a video that waits for a press, and a looping video in a
// scaled group that starts by itself, trimmed by a second.
import { _electron as electron } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const [target, out, profile] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });

const failures = [];
const check = (ok, what, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${detail === undefined ? '' : `  (${JSON.stringify(detail)})`}`);
  if (!ok) failures.push(what);
};

const args = profile ? [`--user-data-dir=${profile}`] : [];
const app = await electron.launch(
  target === '--dev' ? { args: ['.', ...args] } : { executablePath: target, args },
);
await app.firstWindow();
await new Promise((r) => setTimeout(r, 4000));

// The projector no longer opens at start (0.1.70): press Proyector.
{
  const first = app.windows().find((w) => !w.url().includes('#/output'));
  if (first && !app.windows().some((w) => w.url().includes('#/output'))) {
    await first.locator('button[data-projector-state="closed"]').first().click({ timeout: 10000 }).catch(() => {});
    for (let i = 0; i < 40 && !app.windows().some((w) => w.url().includes('#/output')); i++) await new Promise((r) => setTimeout(r, 250));
    await new Promise((r) => setTimeout(r, 1500));
  }
}
const windows = app.windows();
const control = windows.find((w) => !w.url().includes('#/output'));
const output = windows.find((w) => w.url().includes('#/output'));
check(!!control && !!output, 'both windows opened');

const errors = [];
for (const win of windows) {
  win.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  win.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
}

const documents = await app.evaluate(({ app }) => app.getPath('documents'));
fs.mkdirSync(documents, { recursive: true });
const deckFile = path.join(documents, 'Vea video.pptx');
fs.copyFileSync(new URL('./fixtures/slides/video.pptx', import.meta.url), deckFile);

const shot = async (name) => {
  await control.waitForTimeout(500);
  await control.screenshot({ path: `${out}/${name}.png` });
  await output.screenshot({ path: `${out}/${name}-out.png` });
};

const outputSlide = () =>
  output.evaluate(() => {
    // The slide's picture, not the background behind it (on by default since 0.1.76).
    const img = [...document.querySelectorAll('#root img')].find((el) => /\d{3}\.png$/.test(decodeURIComponent(el.getAttribute('src') ?? '')));
    const m = img && decodeURIComponent(img.getAttribute('src') ?? '').match(/(\d{3})\.png$/);
    return m ? Number(m[1]) : null;
  });

const until = async (probe, ok, ms = 8000) => {
  const end = Date.now() + ms;
  let got;
  while (Date.now() < end) {
    got = await probe();
    if (ok(got)) return got;
    await control.waitForTimeout(150);
  }
  return got;
};

/** The video on the projector, and where it sits over the slide's picture. */
const outputVideo = () =>
  output.evaluate(() => {
    const video = document.querySelector('video[data-deck-media]');
    // The slide's picture, not the background behind it (on by default since 0.1.76).
    const img = [...document.querySelectorAll('#root img')].find((el) => /\d{3}\.png$/.test(decodeURIComponent(el.getAttribute('src') ?? '')));
    if (!video || !img) return null;
    const v = video.getBoundingClientRect();
    const i = img.getBoundingClientRect();
    return {
      count: document.querySelectorAll('video[data-deck-media]').length,
      paused: video.paused,
      time: video.currentTime,
      muted: video.muted,
      shown: getComputedStyle(video).opacity === '1',
      error: video.error ? video.error.code : null,
      x: (v.left - i.left) / i.width,
      y: (v.top - i.top) / i.height,
      w: v.width / i.width,
      h: v.height / i.height,
    };
  });

/** The sound, played once, from the control window. */
const controlSound = () =>
  control.evaluate(() => {
    const audio = document.querySelector('audio[data-deck-sound]');
    return audio
      ? { paused: audio.paused, time: audio.currentTime, muted: audio.muted, volume: audio.volume, count: document.querySelectorAll('audio[data-deck-sound]').length }
      : null;
  });

const near = (a, b, tolerance = 0.02) => typeof a === 'number' && Math.abs(a - b) <= tolerance;

// Assets → Browse → Documents → the deck → Send.
await control.click('button:has-text("Recursos"), button:has-text("Assets")');
await control.click('button[aria-haspopup="menu"]', { timeout: 3000 }).then(() => control.click('[role="menuitem"][title="Explorar el equipo"], [role="menuitem"][title="Browse this computer"]')).catch(() => {});
await control.click('nav button:has-text("Documentos"), nav button:has-text("Documents")');
const tile = control.locator('figure', { hasText: 'Vea video.pptx' });
await tile.waitFor({ timeout: 10000 });
await tile.hover();
await tile.locator('button[aria-label="Enviar"], button[aria-label="Send"]').click();
check((await until(outputSlide, (n) => n === 1, 150_000)) === 1, 'first slide on the output window');

const userData = await app.evaluate(({ app }) => app.getPath('userData'));
const slidesRoot = path.join(userData, 'slides');
const deckDir = fs
  .readdirSync(slidesRoot)
  .map((d) => path.join(slidesRoot, d))
  .find((d) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(d, 'manifest.json'), 'utf8')).source === deckFile;
    } catch {
      return false;
    }
  });
const deck = deckDir ? JSON.parse(fs.readFileSync(path.join(deckDir, 'manifest.json'), 'utf8')) : null;
console.log('engine:', deck?.engine, 'media:', JSON.stringify(deck?.slides.map((s) => s.media ?? [])));
check(deck?.slides.length === 3, 'hidden slide left out (3 of 4)');
check(!deck?.slides[0]?.media, 'text slide has no media');
const click = deck?.slides[1]?.media?.[0];
const auto = deck?.slides[2]?.media?.[0];
check(click?.kind === 'video' && click.autoplay === false && near(click.volume, 0.8), 'slide 2: video that waits for a press, 80% volume', click);
check(auto?.autoplay === true && auto.loop === true && auto.trimStart === 1, 'slide 3: video that starts by itself, loops, trimmed', auto);
check(near(auto?.x, 0.5625, 0.005) && near(auto?.w, 0.375, 0.005), 'slide 3: group scaling applied to the position', auto);
check(!!click && fs.existsSync(path.join(deckDir, click.src)), 'video file taken out of the deck');
check(deck?.slides[1]?.notes === 'Pulsar para reproducir el video.', 'notes still read');

await control.locator('body').click({ position: { x: 5, y: 300 } }).catch(() => {});

// Slide 2: the video is there, on its poster, waiting.
await control.keyboard.press('PageDown');
check((await until(outputSlide, (n) => n === 2)) === 2, 'PageDown reaches the video slide');
await control.waitForTimeout(1500);
let video = await outputVideo();
check(!!video && video.paused && !video.shown, 'video waits for a press, poster showing', video);
await shot('20-video-waiting');

// The press starts it, and does not move on.
await control.keyboard.press('PageDown');
video = await until(outputVideo, (v) => v && !v.paused && v.time > 0.5);
check(!!video && !video.paused && video.time > 0.5 && video.shown, 'next press plays the video', video);
check((await outputSlide()) === 2, 'that press stays on the slide');
check(video?.muted === true, 'projector plays the picture without sound');
check(near(video?.x, click?.x) && near(video?.y, click?.y) && near(video?.w, click?.w) && near(video?.h, click?.h), 'video sits where PowerPoint put it', video);
const sound = await until(controlSound, (s) => s && !s.paused);
check(!!sound && !sound.paused && !sound.muted && sound.count === 1 && near(sound.volume, 0.8), 'sound plays once, from the control window', sound);
await shot('21-video-playing');

// Space pauses and resumes.
await control.keyboard.press(' ');
video = await until(outputVideo, (v) => v?.paused);
check(video?.paused === true, 'Space pauses the video', video);
const pausedAt = video?.time ?? 0;
check((await until(controlSound, (s) => s?.paused))?.paused === true, 'Space pauses the sound too');
await control.keyboard.press(' ');
video = await until(outputVideo, (v) => v && !v.paused && v.time > pausedAt + 0.3);
check(!!video && !video.paused && video.time >= pausedAt, 'Space resumes where it paused', { pausedAt, video });

// The presenter view shows it playing, and its own play button works.
await control.keyboard.press('F5');
await control.waitForTimeout(800);
const presenterTime = await control.locator('[data-testid="presenter-video"]').innerText().catch(() => '');
check(/\d:\d\d \/ \d:\d\d/.test(presenterTime), 'presenter view shows the video time', presenterTime);
await control.locator('[role="dialog"] button[aria-label="Pausar"], [role="dialog"] button[aria-label="Pause"]').click();
check((await until(outputVideo, (v) => v?.paused))?.paused === true, 'presenter pause button pauses the projector');
await control.locator('[role="dialog"] button[aria-label="Reproducir"], [role="dialog"] button[aria-label="Play"]').click();
check((await until(outputVideo, (v) => v && !v.paused))?.paused === false, 'presenter play button resumes');
await shot('22-presenter-video');

// Slide 3: starts by itself, trimmed, inside a group, and keeps looping.
await control.keyboard.press('PageDown');
check((await until(outputSlide, (n) => n === 3)) === 3, 'next press, after the video, moves on');
video = await until(outputVideo, (v) => v && !v.paused && v.time > 1);
check(!!video && !video.paused && video.time >= 1, 'autoplay video starts by itself, after the trim', video);
check(near(video?.x, auto?.x) && near(video?.w, auto?.w), 'grouped video sits where PowerPoint put it', video);
await control.waitForTimeout(6500);
video = await outputVideo();
check(!!video && !video.paused, 'looping video is still playing after its length', video);
await shot('23-video-auto');

// Back to the text slide: the video and its sound stop.
await control.keyboard.press('Home');
await until(outputSlide, (n) => n === 1);
await control.waitForTimeout(600);
check((await outputVideo()) === null, 'no video on a slide without one');
check((await controlSound()) === null, 'sound stops with the slide');
await control.keyboard.press('Escape');

const relevant = errors.filter((e) => !/Autofill|GPU|gpu/.test(e));
console.log('console errors:', relevant.length ? JSON.stringify(relevant.slice(0, 8), null, 1) : 'none');
check(relevant.length === 0, 'no console errors');

await app.close();
if (failures.length) {
  console.log(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
