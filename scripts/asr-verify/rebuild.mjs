// Regenerate `timing` from scripts/alignment for the given hymns, after a
// re-alignment. Usage: node scripts/asr-verify/rebuild.mjs 257 399 593
import fs from 'fs';
import { showTimes } from './retime.mjs';
const R = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const DATA = R + '/src/renderer/domain/hymnal-data.json';
const H = JSON.parse(fs.readFileSync(DATA));
const ms = (v) => (v == null ? null : Math.round(v * 1000));
for (const num of process.argv.slice(2).map(Number)) {
  const h = H.find((x) => x.number === num);
  const al = JSON.parse(fs.readFileSync(`${R}/scripts/alignment/${String(num).padStart(3, '0')}.json`)).lines;
  if (al.length !== h.slideTexts.length) throw new Error(`${num}: ${al.length} aligned lines, ${h.slideTexts.length} slides`);
  h.timing = showTimes(al.map((l) => ms(l.start)), al.map((l) => ms(l.end)));
  if (h.timing.includes(null)) throw new Error(`${num}: unaligned line`);
  console.log(num, h.timing.length);
}
fs.writeFileSync(DATA, JSON.stringify(H, null, 2) + '\n');
