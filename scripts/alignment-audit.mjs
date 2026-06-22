#!/usr/bin/env node
/**
 * alignment-audit.mjs — report-only. Flags hymns whose forced alignment
 * (scripts/alignment/<NNN>.json) likely COLLAPSED/glitched, so they can be
 * spot-checked instead of reviewing all 613. Does NOT change any data.
 *
 * We deliberately do NOT use audio duration: ffprobe's format=duration is wrong for
 * these VBR mp3s (underreports ~15-20s), which caused false "over-run"/"low-coverage"
 * flags. Whisper aligns within the real decoded audio, so the reliable failure signal
 * is the line-START pattern itself:
 *
 *   crammed-run   N consecutive line STARTS within 0.4s of each other (alignment
 *                 collapsed a whole section onto one instant -> those slides all fire
 *                 together then jump). Severity = run length.                       [main]
 *   crammed-frac  >30% of lines share a start with their neighbor (<0.4s).
 *   non-monotonic a line starts before the previous one.
 *
 * Usage: node scripts/alignment-audit.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALIGN_DIR = path.join(ROOT, 'scripts', 'alignment');
const EXTRACTED_DIR = path.join(ROOT, 'scripts', 'extracted');
const REPORT = path.join(ROOT, 'scripts', 'alignment-audit.json');
const pad3 = (n) => String(n).padStart(3, '0');
const CRAM = 0.4; // seconds: starts closer than this are "simultaneous"

const files = fs
  .readdirSync(ALIGN_DIR)
  .filter((f) => /^\d+\.json$/.test(f))
  .map((f) => parseInt(f, 10))
  .sort((a, b) => a - b);

const results = [];
for (const n of files) {
  const a = JSON.parse(fs.readFileSync(path.join(ALIGN_DIR, `${pad3(n)}.json`), 'utf-8'));
  const starts = (a.lines || []).map((l) => l.start).filter((s) => s != null);
  if (starts.length < 2) { results.push({ number: n, score: 99, flags: ['no-timed-lines'] }); continue; }

  let longestRun = 1, run = 1, crammed = 0, nonMono = false;
  for (let i = 1; i < starts.length; i++) {
    if (starts[i] < starts[i - 1] - 0.05) nonMono = true;
    if (Math.abs(starts[i] - starts[i - 1]) < CRAM) { run++; crammed++; }
    else run = 1;
    if (run > longestRun) longestRun = run;
  }
  const frac = crammed / (starts.length - 1);

  // SOFT-cram: a window of 4 consecutive line-starts spanning implausibly little time
  // (<6s ⇒ avg <1.5s/line — too fast to sing). Catches collapses the 0.4s test misses
  // when the crammed lines are spaced 0.5–2.9s apart (e.g. #450).
  let minWin4 = Infinity;
  for (let i = 0; i + 3 < starts.length; i++) minWin4 = Math.min(minWin4, starts[i + 3] - starts[i]);

  const flags = [];
  let score = 0;
  if (longestRun >= 4) { flags.push(`crammed-run(${longestRun} lines at one instant)`); score += longestRun; }
  else if (longestRun === 3) { flags.push(`crammed-run(3)`); score += 2; }
  if (frac > 0.3) { flags.push(`crammed-frac(${(frac * 100).toFixed(0)}%)`); score += 2; }
  if (minWin4 < 6) { flags.push(`soft-cram(4 lines in ${minWin4.toFixed(1)}s)`); score += Math.round(6 - minWin4); }
  if (nonMono) { flags.push('non-monotonic'); score += 3; }

  if (flags.length) {
    const hasExtracted = fs.existsSync(path.join(EXTRACTED_DIR, `${pad3(n)}.json`));
    results.push({ number: n, title: a.title || '', score, lines: starts.length, longestRun, minWin4: minWin4 === Infinity ? null : +minWin4.toFixed(1), flags, hasExtracted });
  }
}

results.sort((x, y) => y.score - x.score || x.number - y.number);
fs.writeFileSync(REPORT, JSON.stringify({ generatedAt: new Date().toISOString(), crammThreshold: CRAM, flagged: results }, null, 2) + '\n');

console.log(`Audited ${files.length} hymns. Flagged ${results.length} with collapsed/glitched alignment.`);
console.log('\n#hymn  score  lines  flags');
for (const r of results) console.log(`  #${r.number} (${r.score})  ${r.lines}L  ${r.flags.join('; ')}`);
console.log(`\nReport: ${path.relative(ROOT, REPORT)}`);
