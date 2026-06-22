#!/usr/bin/env node
/**
 * revert-to-original.mjs <num...>
 *
 * Targeted fix for hymns whose ASR-repair degraded an originally-good stable-ts alignment
 * (e.g. #323: continuous singing, but the repair matched a line to a late clean token -> slides
 * land "slow"/late). For continuous hymns the original stable-ts force-alignment has more accurate
 * line STARTS and contiguous ENDS than the noisy ASR repair.
 *
 * Region-aware revert: rebuild scripts/alignment/<n>.json from the ORIGINAL stable-ts
 * (scripts/alignment-orig/<n>.json), EXCEPT for genuinely-collapsed runs in the original (which
 * stable-ts got wrong) -> take those lines from the repaired alignment
 * (scripts/alignment-prerepair-merge/<n>.json, the pre-end-fix ASR repair that spread them).
 *
 * Use only for hymns you've confirmed are continuous / better served by the original. Do NOT use
 * for hymns with real instrumental gaps the original smears (e.g. #372). Reversible: the repaired
 * file remains in scripts/alignment-prerepair-merge/.
 *
 * After running, rebuild: node scripts/build-from-alignment.mjs --all --lead 5000 --overlap 1500 --max-lines 1
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALIGN_DIR = path.join(ROOT, 'scripts', 'alignment');
const ORIG_DIR = path.join(ROOT, 'scripts', 'alignment-orig');
const REPAIRED_DIR = path.join(ROOT, 'scripts', 'alignment-prerepair-merge');
const pad3 = (n) => String(n).padStart(3, '0');

// Lines in a genuine ORIGINAL collapse: a run (>=3) of near-equal consecutive starts, or a final
// line with an implausibly huge duration (a pinned start that runs to the end of audio).
function collapsedMask(orig) {
  const n = orig.length;
  const pinned = new Array(n).fill(false);
  for (let i = 1; i < n; i++) pinned[i] = orig[i].start - orig[i - 1].start < 0.4;
  const mask = new Array(n).fill(false);
  let i = 1;
  while (i < n) {
    if (pinned[i]) {
      let j = i;
      while (j < n && pinned[j]) j++;
      if (j - i + 1 >= 3) for (let k = i - 1; k <= j - 1; k++) mask[k] = true;
      i = j;
    } else i++;
  }
  for (let k = 0; k < n; k++) if (orig[k].end - orig[k].start > 20) mask[k] = true;
  return mask;
}

const nums = process.argv.slice(2).filter((a) => /^\d+$/.test(a)).map(Number);
if (!nums.length) { console.error('Usage: node scripts/revert-to-original.mjs <num...>'); process.exit(1); }

for (const n of nums) {
  const origPath = path.join(ORIG_DIR, `${pad3(n)}.json`);
  const repPath = path.join(REPAIRED_DIR, `${pad3(n)}.json`);
  const outPath = path.join(ALIGN_DIR, `${pad3(n)}.json`);
  if (!fs.existsSync(origPath)) { console.warn(`#${n}: no original (not repaired) — skipped`); continue; }
  const orig = JSON.parse(fs.readFileSync(origPath, 'utf-8'));
  const rep = fs.existsSync(repPath) ? JSON.parse(fs.readFileSync(repPath, 'utf-8')) : null;
  if (rep && rep.lines.length !== orig.lines.length) { console.warn(`#${n}: line-count mismatch — using original as-is`); }
  const mask = collapsedMask(orig.lines);
  const useRep = rep && rep.lines.length === orig.lines.length;
  const out = orig.lines.map((l, i) => (mask[i] && useRep ? { ...rep.lines[i] } : { ...l }));
  for (let i = 0; i < out.length; i++) {
    if (i > 0 && out[i].start <= out[i - 1].start) out[i].start = out[i - 1].start + 0.05;
    if (out[i].end < out[i].start) out[i].end = out[i].start;
  }
  fs.writeFileSync(outPath, JSON.stringify({ ...orig, lines: out }, null, 2));
  console.log(`#${n}: reverted to original stable-ts (${mask.filter(Boolean).length}/${out.length} collapsed lines kept from repaired)`);
}
