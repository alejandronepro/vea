// Write ASR-verified line starts into scripts/alignment and regenerate timing.
import fs from 'fs';
import { showTimes } from './retime.mjs';
const R = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const DATA = R + '/src/renderer/domain/hymnal-data.json';
const BACKUP = R + '/scripts/alignment-pre-asr';
const dry = process.argv.includes('--dry-run');
const corr = JSON.parse(fs.readFileSync(new URL('./corrections.json', import.meta.url)));
const H = JSON.parse(fs.readFileSync(DATA));
const byNum = new Map(H.map((h) => [h.number, h]));
const report = [];
for (const [num, c] of Object.entries(corr)) {
  if (!c.changed.length) continue;
  const n = Number(num), h = byNum.get(n);
  const file = `${R}/scripts/alignment/${String(n).padStart(3, '0')}.json`;
  const al = JSON.parse(fs.readFileSync(file));
  al.lines.forEach((l, i) => { l.start = c.newS[i]; l.end = c.newE[i]; });
  const ms = (v) => (v == null ? null : Math.round(v * 1000));
  const timing = showTimes(al.lines.map((l) => ms(l.start)), al.lines.map((l) => ms(l.end)));
  if (timing.some((t) => t == null) || timing.length !== h.timing.length) { report.push({ n, skipped: 'incomplete' }); continue; }
  const moved = timing.map((t, i) => [i, (t - h.timing[i]) / 1000]).filter(([, d]) => Math.abs(d) >= 0.3);
  report.push({ n, lines: c.changed.length, moved: moved.map(([i, d]) => `${i + 1}:${d > 0 ? '+' : ''}${d.toFixed(1)}s`) });
  if (dry) continue;
  fs.mkdirSync(BACKUP, { recursive: true });
  const bak = `${BACKUP}/${String(n).padStart(3, '0')}.json`;
  if (!fs.existsSync(bak)) fs.copyFileSync(file, bak);
  fs.writeFileSync(file, JSON.stringify(al, null, 2) + '\n');
  h.timing = timing;
}
if (!dry) fs.writeFileSync(DATA, JSON.stringify(H, null, 2) + '\n');
console.log(JSON.stringify(report));
