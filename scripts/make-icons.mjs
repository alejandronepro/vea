// Renders Vea's icon and installer art from build/icon.svg and
// build/icon-win.svg. Run after editing either SVG, then commit the outputs:
//
//   node scripts/make-icons.mjs
//
//   build/icon.png              1024 px, Mac/Linux source and the window icon
//   build/icon.icns             Mac (iconutil on macOS, written by hand elsewhere)
//   build/icon.ico              Windows app, installer and uninstaller
//   build/installerSidebar.bmp  NSIS welcome/finish pages (164×314)
//   build/installerHeader.bmp   NSIS inner pages (150×57)
//
// electron-builder picks all of these up from build/ by name.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const build = path.join(root, 'build');
const dataUrl = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
const macSvg = dataUrl(path.join(build, 'icon.svg'), 'image/svg+xml');
const winSvg = dataUrl(path.join(build, 'icon-win.svg'), 'image/svg+xml');
const font = dataUrl(
  path.join(root, 'node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2'),
  'font/woff2',
);

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage();
await page.setContent(`<style>@font-face{font-family:Plex;font-weight:600;src:url(${font})}</style>`);
await page.evaluate(() => document.fonts.load('600 20px Plex'));

// In the page: draw the SVG at `size` and return a PNG or raw RGBA pixels.
async function render(svg, size, { raw = false, art = null } = {}) {
  return page.evaluate(
    async ({ svg, size, raw, art }) => {
      const img = new Image();
      img.src = svg;
      await img.decode();
      const [w, h] = Array.isArray(size) ? size : [size, size];
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      if (art === 'sidebar') {
        g.fillStyle = '#14110f';
        g.fillRect(0, 0, w, h);
        g.drawImage(img, 18, 40, 128, 128);
        g.textAlign = 'center';
        g.fillStyle = '#efe9e1';
        g.font = '600 34px Plex';
        g.fillText('Vea', w / 2, 212);
        g.fillStyle = '#8d827a';
        g.font = '600 12px Plex';
        g.fillText('Proyección para el culto', w / 2, 236);
        g.fillStyle = '#ff4a35';
        g.fillRect(w / 2 - 12, 256, 24, 3);
      } else if (art === 'header') {
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, w, h);
        g.drawImage(img, w - 52, 6, 45, 45);
        g.textAlign = 'right';
        g.fillStyle = '#14110f';
        g.font = '600 22px Plex';
        g.fillText('Vea', w - 60, 36);
      } else {
        g.drawImage(img, 0, 0, w, h);
      }
      if (!raw) return c.toDataURL('image/png').split(',')[1];
      return Array.from(g.getImageData(0, 0, w, h).data);
    },
    { svg, size, raw, art },
  );
}
const png = async (svg, size) => Buffer.from(await render(svg, size), 'base64');

// 24-bit bottom-up BMP, the only kind NSIS reads.
function bmp(rgba, w, h) {
  const stride = Math.ceil((w * 3) / 4) * 4;
  const out = Buffer.alloc(54 + stride * h);
  out.write('BM', 0);
  out.writeUInt32LE(out.length, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(w, 18);
  out.writeInt32LE(h, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  out.writeUInt32LE(stride * h, 34);
  for (let y = 0; y < h; y++) {
    const row = 54 + (h - 1 - y) * stride;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      out[row + x * 3] = rgba[i + 2];
      out[row + x * 3 + 1] = rgba[i + 1];
      out[row + x * 3 + 2] = rgba[i];
    }
  }
  return out;
}

// ICO holding PNG images (Vista and later read these at every size).
function ico(images) {
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, n) => {
    const e = 6 + n * 16;
    head[e] = size >= 256 ? 0 : size;
    head[e + 1] = size >= 256 ? 0 : size;
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}

fs.writeFileSync(path.join(build, 'icon.png'), await png(macSvg, 1024));

const winSizes = [16, 24, 32, 48, 64, 128, 256];
const winImages = [];
for (const size of winSizes) winImages.push({ size, data: await png(winSvg, size) });
fs.writeFileSync(path.join(build, 'icon.ico'), ico(winImages));

fs.writeFileSync(
  path.join(build, 'installerSidebar.bmp'),
  bmp(await render(macSvg, [164, 314], { raw: true, art: 'sidebar' }), 164, 314),
);
fs.writeFileSync(
  path.join(build, 'installerHeader.bmp'),
  bmp(await render(macSvg, [150, 57], { raw: true, art: 'header' }), 150, 57),
);

if (process.platform === 'darwin') {
  const set = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-icon-')) + '/icon.iconset';
  fs.mkdirSync(set);
  for (const s of [16, 32, 128, 256, 512]) {
    fs.writeFileSync(`${set}/icon_${s}x${s}.png`, await png(macSvg, s));
    fs.writeFileSync(`${set}/icon_${s}x${s}@2x.png`, await png(macSvg, s * 2));
  }
  execFileSync('iconutil', ['-c', 'icns', set, '-o', path.join(build, 'icon.icns')]);
} else {
  // Elsewhere, write the .icns by hand: it is a list of PNGs, each tagged
  // with its size (macOS 10.7 and later read every one of these).
  const types = [
    ['icp4', 16], ['icp5', 32], ['icp6', 64], ['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024],
    ['ic11', 32], ['ic12', 64], ['ic13', 256], ['ic14', 512],
  ];
  const parts = [];
  for (const [type, size] of types) {
    const data = await png(macSvg, size);
    const head = Buffer.alloc(8);
    head.write(type, 0, 'ascii');
    head.writeUInt32BE(data.length + 8, 4);
    parts.push(head, data);
  }
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(8);
  head.write('icns', 0, 'ascii');
  head.writeUInt32BE(body.length + 8, 4);
  fs.writeFileSync(path.join(build, 'icon.icns'), Buffer.concat([head, body]));
}

await browser.close();
console.log('Icons written to build/.');
