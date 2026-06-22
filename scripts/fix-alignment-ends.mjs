#!/usr/bin/env node
/**
 * fix-alignment-ends.mjs
 *
 * The ASR repair (repair-alignment.mjs) set each line's END to its last MATCHED token. When the
 * sung audio was mistranscribed, few tokens matched -> the end landed too early, leaving sung
 * words uncovered. The read-ahead model reads those early ends as PHANTOM instrumental gaps and
 * grants big leads, so slides change "before time" (e.g. #323).
 *
 * Fix: extend each line's end to its last actually-sung ASR word before the next line starts.
 *   newEnd[i] = clamp( max(end[i], endOfLastASRWordBefore(start[i+1])), start[i], start[i+1] )
 * This ONLY extends ends (never shortens), so it CLOSES phantom gaps (sung words fill them) while
 * PRESERVING real instrumental gaps (no ASR words there -> end stays = nothing to extend).
 * Line STARTS (ASR-accurate from the repair) are untouched.
 *
 * Scope: hymns that were repaired (have scripts/alignment-orig/<n>.json) AND have ASR words.
 * Backup of the pre-fix repaired files already lives in scripts/alignment-prerepair-merge/.
 *
 * Usage: node scripts/fix-alignment-ends.mjs [--dry-run] [nums...]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALIGN_DIR = path.join(ROOT, 'scripts', 'alignment');
const ORIG_DIR = path.join(ROOT, 'scripts', 'alignment-orig');
const ASR_DIR = path.join(ROOT, 'scripts', 'asr');
const pad3 = (n) => String(n).padStart(3, '0');

const GAP_THRESH = 2.0; // silence (s) between sung words that marks the end of a line (instrumental)
const START_TOL = 0.4;  // how far before the line's start a leading word may sit

function fixHymn(lines, words) {
  // words sorted by start
  const ws = words.filter((w) => typeof w.start === 'number').sort((a, b) => a.start - b.start);
  let extended = 0, maxExt = 0;
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].start;
    const sNext = i + 1 < lines.length ? lines[i + 1].start : Infinity;
    // Walk CONTIGUOUS sung words from the line's start: extend through words whose silence gap to
    // the previous accepted word is < GAP_THRESH. Stop at the first big gap (the instrumental) so
    // we never grab the NEXT line's leading word (whose alignment start can be late) -> real gaps
    // are preserved; phantom early ends (mistranscribed lines) get extended to cover their singing.
    let contigEnd = null, prevEnd = s;
    for (const w of ws) {
      if (w.start < s - START_TOL) continue;
      if (w.start >= sNext) break;
      if (contigEnd != null && w.start - prevEnd > GAP_THRESH) break; // instrumental gap -> line ended
      contigEnd = w.end ?? w.start;
      prevEnd = contigEnd;
    }
    if (contigEnd == null) continue; // no nearby sung words -> leave end as-is
    let newEnd = Math.max(lines[i].end, contigEnd); // only ever EXTEND an early end
    newEnd = Math.min(newEnd, sNext);
    newEnd = Math.max(newEnd, s);
    const ext = newEnd - lines[i].end;
    if (ext > 0.05) { extended++; maxExt = Math.max(maxExt, ext); }
    lines[i].end = newEnd;
  }
  return { extended, maxExt };
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const only = args.filter((a) => /^\d+$/.test(a)).map(Number);

  let nums = fs.readdirSync(ORIG_DIR).filter((f) => /^\d+\.json$/.test(f)).map((f) => parseInt(f, 10)).sort((a, b) => a - b);
  if (only.length) nums = nums.filter((n) => only.includes(n));

  let fixed = 0, noAsr = [];
  for (const n of nums) {
    const alignPath = path.join(ALIGN_DIR, `${pad3(n)}.json`);
    const asrPath = path.join(ASR_DIR, `${n}.json`);
    if (!fs.existsSync(alignPath)) continue;
    if (!fs.existsSync(asrPath)) { noAsr.push(n); continue; }
    const asr = JSON.parse(fs.readFileSync(asrPath, 'utf-8'));
    const words = asr.words || [];
    if (!words.length) { noAsr.push(n); continue; }
    const data = JSON.parse(fs.readFileSync(alignPath, 'utf-8'));
    const r = fixHymn(data.lines, words);
    if (only.length) console.log(`#${n}: extended ${r.extended} line-ends (max +${r.maxExt.toFixed(1)}s)`);
    if (!dryRun) fs.writeFileSync(alignPath, JSON.stringify(data, null, 2));
    fixed++;
  }
  console.log(`${dryRun ? '[dry-run] ' : ''}processed ${fixed} hymns; skipped (no ASR words): ${noAsr.join(',') || 'none'}`);
}

main();
