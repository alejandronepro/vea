#!/usr/bin/env node
/**
 * build-from-alignment.mjs
 *
 * Turns per-line audio alignments (scripts/alignment/<NNN>.json, from align-audio.py)
 * into the app's `slideTexts` + `timing` for each hymn:
 *   - slideTexts: authoritative lines EVEN-SPLIT across each block run's existing slide
 *     count (clean grouping; reuse of the splitTextBlockEven idea).
 *   - timing[i]: the aligned START time (ms) of slide i's first line, advanced by a
 *     LEAD offset so the slide appears slightly BEFORE the line is sung (read-ahead).
 * `slideBlocks` and all other fields are preserved.
 *
 * REVERSIBILITY: on first write, snapshots the current data to
 *   scripts/backup/hymnal-data.pre-audio.json
 * (original timing also lives in git 2139786). To revert: copy that backup back over
 * src/renderer/data/hymnal-data.json, then use apply-extraction.mjs / image transcription.
 *
 * Usage:
 *   node scripts/build-from-alignment.mjs 45 13 16 8 --dry-run
 *   node scripts/build-from-alignment.mjs --all                            # defaults below
 *   node scripts/build-from-alignment.mjs --all --lead 3000 --on-screen 2000 --max-lines 2 --max-hold 10000
 *
 * Read-ahead: each slide appears a CONSISTENT `--lead` ms before its first line is sung,
 * except the lead is reduced for fast/close slides so the previous slide stays on screen at
 * least `--on-screen` ms after its line started (no flashing).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DATA_FILE = path.join(ROOT, 'src', 'renderer', 'data', 'hymnal-data.json');
const ALIGN_DIR = path.join(__dirname, 'alignment');
const BACKUP_DIR = path.join(__dirname, 'backup');
const BACKUP_FILE = path.join(BACKUP_DIR, 'hymnal-data.pre-audio.json');
const REPORT_FILE = path.join(__dirname, 'build-from-alignment-report.json');
const OVERRIDES_FILE = path.join(__dirname, 'timing-overrides.json');

const pad3 = (n) => String(n).padStart(3, '0');

// Hand-restored timing for hymns whose audio re-timing botched the opening (instrumental
// intro / spoken-credit overlay); values are the original authored timing. Applied verbatim.
const TIMING_OVERRIDES = fs.existsSync(OVERRIDES_FILE)
  ? JSON.parse(fs.readFileSync(OVERRIDES_FILE, 'utf-8'))
  : {};

/** Group slideBlocks into runs with their absolute slide indices. */
function buildRuns(slideBlocks) {
  const runs = [];
  slideBlocks.forEach((sb, i) => {
    const key = sb.type === 'chorus' ? 'chorus' : `stanza:${sb.stanzaIndex}`;
    const last = runs[runs.length - 1];
    if (last && last.key === key) last.idxs.push(i);
    else runs.push({ key, type: sb.type, stanzaIndex: sb.stanzaIndex, idxs: [i] });
  });
  return runs;
}

/** Even-split `lines` into `n` groups (base + remainder to the first groups). */
function evenSplit(lines, n) {
  if (n <= 1) return [lines.slice()];
  const base = Math.floor(lines.length / n);
  const extra = lines.length % n;
  const out = [];
  let idx = 0;
  for (let i = 0; i < n; i++) {
    const count = base + (i < extra ? 1 : 0);
    out.push(lines.slice(idx, idx + count));
    idx += count;
  }
  return out;
}

/** Build new slideTexts + timing for one hymn from its alignment.
 *  Read-ahead model: each slide appears targetLeadMs before its line (capped for close slides),
 *  without erasing a line that's still being sung. Concretely each slide (i>=1) shows
 *  the moment the PREVIOUS slide's last line finishes (using the natural inter-phrase
 *  gap), but always at least `leadMs` before its own first line is sung. `leadMs` is
 *  the GUARANTEED minimum lead (the gap usually gives more).
 *  Returns { ok, errors:[], slideTexts, timing } (does not mutate). */
function buildHymn(hymn, align, targetLeadMs, overlapMs, maxLines, maxHoldMs) {
  const errors = [];
  const slideBlocks0 = hymn.slideBlocks || [];
  if (!slideBlocks0.length) return { ok: false, errors: ['no slideBlocks'] };

  // Per-line aligned start/end times (ms), in sung order.
  const aligned = align.lines || [];
  const startsMs = aligned.map((l) => (l.start == null ? null : Math.round(l.start * 1000)));
  const endsMs = aligned.map((l) => (l.end == null ? null : Math.round(l.end * 1000)));

  const runs = buildRuns(slideBlocks0);

  // Build the new slide list. slideBlocks is REGENERATED to match the slide count.
  //  - maxLines<=0: keep the run's original slide count (even split) — used for override hymns.
  //  - maxLines>0: TIME-AWARE grouping — pair consecutive lines into one slide (up to maxLines)
  //    only if the resulting slide would HOLD <= maxHoldMs; a slowly-sung line gets its own
  //    slide so it advances on time.
  const slides = []; // { lines:[], type, stanzaIndex, first, last }  (first/last = line indices)
  let lineCursor = 0;
  for (const run of runs) {
    const truth = run.type === 'chorus' ? hymn.chorus : hymn.stanzas?.[run.stanzaIndex];
    if (truth == null) {
      errors.push(`run ${run.key}: missing text`);
      continue;
    }
    const lines = String(truth).split('\n').filter((l) => l.trim().length > 0);
    const push = (g, first) => slides.push({ lines: g, type: run.type, stanzaIndex: run.stanzaIndex, first, last: first + g.length - 1 });

    if (maxLines <= 0) {
      for (const g of evenSplit(lines, run.idxs.length)) { push(g, lineCursor); lineCursor += g.length; }
    } else {
      // Time-aware: pair line k+1 into the same slide (up to maxLines, same block) only if the
      // resulting slide would HOLD <= maxHoldMs — i.e. the next sung line (the next slide's start)
      // is within maxHoldMs of this slide's first line. Else line k advances on its own.
      let k = 0;
      while (k < lines.length) {
        let take = 1;
        while (take < maxLines && k + take < lines.length) {
          const first = startsMs[lineCursor + k];
          const ni = lineCursor + k + take + 1; // global index of the line AFTER the candidate pair
          const nextStart = ni < startsMs.length ? startsMs[ni] : (endsMs[lineCursor + k + take] ?? null);
          if (first == null || nextStart == null || nextStart - first > maxHoldMs) break;
          take++;
        }
        push(lines.slice(k, k + take), lineCursor + k);
        k += take;
      }
      lineCursor += lines.length;
    }
  }

  const slideTexts = slides.map((s) => s.lines.join('\n'));
  const slideBlocks = slides.map((s) =>
    s.type === 'chorus' ? { type: 'chorus' } : { type: 'stanza', stanzaIndex: s.stanzaIndex }
  );
  const slideStart = slides.map((s) => startsMs[s.first]);
  const slideEnd = slides.map((s) => endsMs[s.last]);
  const slideLastStart = slides.map((s) => startsMs[s.last]); // start of a slide's LAST sung line

  // Compute slide show-times (BALANCED read-ahead). A slide ideally appears targetLeadMs before
  // its first line is sung. But on continuously-sung hymns the previous line is still being sung
  // during that window, so a full lead would flip the slide BEFORE the current line finishes
  // ("too quick"). So cap how early a slide may appear: no earlier than overlapMs before the
  // PREVIOUS slide's last line ENDS. Net effect:
  //   - real instrumental gap (prev line ended long ago)  -> full targetLeadMs read-ahead.
  //   - back-to-back singing (prev line ends near next)   -> lead ~= gap + overlapMs (small),
  //     i.e. the slide changes at most overlapMs before the current line ends.
  // SHORT-LINE GUARD: cutting the fixed overlapMs into a SHORT prev line (e.g. a 2.6s punchy
  // "¡Trabajad! ¡Trabajad!") removes too much, so the slide switches "before time". Cap the cut
  // so a short line is shown for ~min(dur, SHORT_LINE_MS); long lines keep the full overlap.
  // A guaranteed minLeadMs floor is preserved so a short CONTINUOUS line still reads ahead.
  // overlapMs (the read-ahead "cut" allowance into a long prev line) is DECOUPLED from minLeadMs:
  // raising overlapMs gives more read-ahead on continuous transitions with a long prev line
  // (e.g. #162's sustained lines) without forcing that cut onto SHORT lines (guarded below) or
  // raising the floor for short continuous lines.
  const SHORT_LINE_MS = 3000;
  const minLeadMs = 1500;
  // LONG-INTERLUDE / dead-silence cap: on a real instrumental break, the next slide otherwise
  // appears only targetLeadMs before its line, so the previous slide LINGERS in silence ("long
  // delay", e.g. #40's final shalom after a ~9s break). Bound that lingering to MAX_DEAD_MS after
  // the line ends (0 = bring the next slide up the moment the previous line finishes), but never
  // appear more than MAX_LEAD_MS before its own line (so a very long break still keeps the prev
  // slide up rather than flashing the next absurdly early). This never appears BEFORE the prev line
  // ends (>= prevEnd), so it can't cut into singing — it only fills instrumental dead time.
  const MAX_DEAD_MS = 0;
  const MAX_LEAD_MS = 9000;
  // A forced-aligned line whose END was smeared across an instrumental gap (e.g. #20's
  // "unidos, todos alabad." stretched ~20s over the break before "Amén") looks implausibly long
  // and HIDES the gap, so the next slide gets only the continuous lead and appears late. Cap the
  // PERCEIVED line length so the real gap is exposed to the dead-cap. 13s is above p99 of real
  // line durations (and above #162's ~12.4s sustains), so genuine long sustains are untouched.
  const MAX_SUNG_LINE_MS = 13000;
  const timing = new Array(slideBlocks.length).fill(null);
  if (slideStart[0] != null) timing[0] = Math.max(0, slideStart[0] - targetLeadMs);
  for (let i = 1; i < timing.length; i++) {
    const start = slideStart[i];
    if (start == null) continue;
    const prevLineStart = slideLastStart[i - 1];
    let prevEnd = slideEnd[i - 1];
    if (prevEnd != null && prevLineStart != null) prevEnd = Math.min(prevEnd, prevLineStart + MAX_SUNG_LINE_MS);
    // earliest allowed show-time: full-lead cap, but not earlier than effOverlap before prev line ends
    let show = start - targetLeadMs;
    if (prevEnd != null) {
      const prevLineDur = prevLineStart != null ? prevEnd - prevLineStart : Infinity;
      const effOverlap = Math.min(overlapMs, Math.max(0, prevLineDur - SHORT_LINE_MS));
      show = Math.max(show, prevEnd - effOverlap);
      show = Math.min(show, start - minLeadMs); // always keep at least minLead read-ahead
      // Don't let the prev slide linger > MAX_DEAD_MS in silence after its line ends.
      if (show - prevEnd > MAX_DEAD_MS) show = Math.max(prevEnd + MAX_DEAD_MS, start - MAX_LEAD_MS);
    }
    show = Math.min(show, start); // lead >= 0 (never appear after the line is already being sung)
    timing[i] = Math.max(0, show);
  }

  // Repair: keep strictly increasing (handles 0-clamp / any alignment overlap).
  if (!timing.some((t) => t == null)) {
    for (let i = 1; i < timing.length; i++) {
      if (timing[i] <= timing[i - 1]) timing[i] = timing[i - 1] + 1;
    }
  }

  // Validation.
  if (lineCursor !== aligned.length) {
    errors.push(`consumed ${lineCursor} lines but alignment had ${aligned.length}`);
  }
  if (timing.some((t) => t == null)) {
    errors.push('some slides have no aligned start time');
  } else {
    for (let i = 1; i < timing.length; i++) {
      if (timing[i] <= timing[i - 1]) {
        errors.push(`timing not strictly increasing at slide ${i} (${timing[i - 1]} -> ${timing[i]})`);
        break;
      }
    }
  }
  return { ok: errors.length === 0, errors, slideTexts, slideBlocks, timing };
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const all = args.includes('--all');
  const argVal = (flag, def) => {
    const i = args.indexOf(flag);
    return i !== -1 ? parseInt(args[i + 1], 10) : def;
  };
  const targetLeadMs = argVal('--lead', 3000);   // desired read-ahead before each line is sung
  const overlapMs = argVal('--overlap', 1500); // max a slide may appear before the PREV line ends
  const maxLines = argVal('--max-lines', 0); // 0 = keep original per-run slide count
  const maxHoldMs = argVal('--max-hold', 10000); // pair lines only if the slide would hold <= this
  const flagVals = new Set();
  for (const f of ['--lead', '--overlap', '--max-lines', '--max-hold']) {
    const i = args.indexOf(f);
    if (i !== -1) flagVals.add(args[i + 1]);
  }
  const onlyNums = args.filter((a) => /^\d+$/.test(a) && !flagVals.has(a)).map(Number);

  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
  const byNumber = new Map(data.map((h) => [h.number, h]));

  let nums;
  if (all) {
    nums = fs
      .readdirSync(ALIGN_DIR)
      .filter((f) => /^\d+\.json$/.test(f))
      .map((f) => parseInt(f, 10))
      .sort((a, b) => a - b);
  } else {
    nums = onlyNums;
  }
  if (!nums.length) {
    console.error('No hymn numbers (use numbers or --all).');
    process.exit(1);
  }

  // Snapshot backup before the first real write.
  if (!dryRun && !fs.existsSync(BACKUP_FILE)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    fs.copyFileSync(DATA_FILE, BACKUP_FILE);
    console.log(`Backup written: ${path.relative(ROOT, BACKUP_FILE)}`);
  }

  console.log(`Read-ahead: target ${targetLeadMs} ms, overlap-cap ${overlapMs} ms${maxLines ? `; max ${maxLines} lines/slide` : ''}`);
  const report = { generatedAt: new Date().toISOString(), targetLeadMs, overlapMs, maxLines, written: [], failed: [] };

  for (const n of nums) {
    const hymn = byNumber.get(n);
    const alignPath = path.join(ALIGN_DIR, `${pad3(n)}.json`);
    if (!hymn) { report.failed.push({ number: n, errors: ['hymn not found'] }); continue; }
    if (!fs.existsSync(alignPath)) { report.failed.push({ number: n, errors: ['no alignment file'] }); continue; }
    const align = JSON.parse(fs.readFileSync(alignPath, 'utf-8'));
    // Override hymns keep their original grouping (their per-line alignment is unreliable);
    // others re-group to <=maxLines lines/slide.
    const effMax = TIMING_OVERRIDES[n] ? 0 : maxLines;
    const res = buildHymn(hymn, align, targetLeadMs, overlapMs, effMax, maxHoldMs);
    if (!res.ok) { report.failed.push({ number: n, title: hymn.title, errors: res.errors }); continue; }
    // Apply a hand-restored timing override (opening-botched hymns) if length matches.
    const ov = TIMING_OVERRIDES[n];
    if (ov && ov.length === res.timing.length) { res.timing = ov.slice(); res.overridden = true; }
    if (!dryRun) {
      hymn.slideTexts = res.slideTexts;
      hymn.slideBlocks = res.slideBlocks;
      hymn.timing = res.timing;
    }
    report.written.push(n);
    if (dryRun && onlyNums.includes(n)) {
      console.log(`\n#${n} ${hymn.title} — new timing(s): ${res.timing.map((t) => (t / 1000).toFixed(1)).join(', ')}`);
      res.slideTexts.forEach((t, i) =>
        console.log(`  [${i}] @${(res.timing[i] / 1000).toFixed(1)}s ${JSON.stringify(t.split('\n'))}`));
    }
  }

  if (!dryRun) fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2) + '\n', 'utf-8');
  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2) + '\n', 'utf-8');

  console.log(`\nProcessed ${nums.length}. written=${report.written.length}${dryRun ? ' (dry-run)' : ''} failed=${report.failed.length}`);
  for (const f of report.failed) console.log(`  fail #${f.number}: ${f.errors.join('; ')}`);
  console.log(`Report: ${path.relative(ROOT, REPORT_FILE)}`);
}

main();
