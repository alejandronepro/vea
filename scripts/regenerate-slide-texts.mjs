#!/usr/bin/env node
/**
 * regenerate-slide-texts.mjs
 *
 * Rebuilds `slideTexts` for every hymn deterministically from the authoritative
 * `stanzas`/`chorus` text, reusing the existing per-slide `slideBlocks` skeleton
 * and leaving `timing`, `slideBlocks`, and every other field untouched.
 *
 * Why: the previous `slideTexts` came from OCR of the legacy 4:3 Letra images,
 * whose inconsistent photo backgrounds made the text unreliable (wrong words,
 * dropped accents). The structure (`slideBlocks`) and audio sync (`timing`) are
 * sound — only the text needed fixing. This rebuilds it from the correct source.
 *
 * Approach (per hymn):
 *   1. Group `slideBlocks` into runs = maximal consecutive slides with the same
 *      block identity (chorus, or stanza:<index>). A chorus that repeats after
 *      each stanza is one run per occurrence.
 *   2. For each run, split the authoritative stanza/chorus lyric lines evenly
 *      across the run's slide count (base + remainder to the first slides).
 *   3. Emit each slide's lyric lines joined by `\n`, in slide order.
 *
 * Validation:
 *   HARD - slideTexts.length === timing.length (content-slide count anchor)
 *   HARD - every run's block resolves to existing source text
 *   SOFT - per-run reconstruction equals the source stanza/chorus (normalized,
 *          accent-sensitive). By construction this should always pass.
 *
 * Usage:
 *   node scripts/regenerate-slide-texts.mjs            # rebuild + write all hymns
 *   node scripts/regenerate-slide-texts.mjs --dry-run  # validate + report only
 *   node scripts/regenerate-slide-texts.mjs 1 200 8    # only these hymn numbers
 */

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DATA_FILE = path.join(ROOT, 'src', 'renderer', 'data', 'hymnal-data.json');
const EXTRACTED_DIR = path.join(__dirname, 'extracted');
const REPORT_FILE = path.join(__dirname, 'regenerate-report.json');

/** The original OCR grouping lives in the committed baseline. Pin to the initial
 *  commit so this is stable even after the (broken) even-split regen is committed. */
const BASELINE_REF = process.env.BASELINE_REF || '2139786';

const pad3 = (n) => String(n).padStart(3, '0');

/** Explicit per-slide poetic-line grouping for hymns whose `slideBlocks` were
 *  hand-corrected away from the committed baseline (so the baseline grouping no
 *  longer aligns). Counts verified directly against the Letra slide images.
 *  One entry per content slide; must sum, per block-run, to that block's line count. */
const GROUPING_OVERRIDES = {
  41: [3, 3, 1],                   // s0 | s1[0-2] | s1[3]   (Letra/041/02-04.jpg)
  73: [3, 3, 2, 3, 3, 2, 3, 3, 2], // each stanza [3,3,2]    (Letra/073/02-10.jpg)
};

/** Count POETIC lines in a slideTexts string: non-empty lines, excluding
 *  `\t`-prefixed continuation lines (those are wrapped fragments of the previous
 *  poetic line, not new lines). The authoritative stanzas/chorus are poetic lines,
 *  so the grouping must be measured the same way. */
const poeticLineCount = (s) =>
  String(s || '')
    .split('\n')
    .filter((l) => l.trim().length > 0 && !l.startsWith('\t')).length;

/** Normalize text for the reconstruction comparison: lowercase and drop
 *  punctuation/whitespace/markup but KEEP accented letters. Accent-sensitive on
 *  purpose. (Same rule as apply-extraction.mjs.) */
function normalize(s) {
  return (s || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** Split a text block (newline-separated logical lines) into `n` slide strings
 *  by distributing non-empty lyric lines evenly (base + remainder to the first
 *  slides). Used only as a fallback when the original per-slide grouping can't be
 *  recovered. Same logic as splitTextBlock in src/renderer/data/hymnal.ts. */
function splitTextBlockEven(lines, n) {
  if (n <= 1) return [lines.join('\n')];
  if (!lines.length) return Array(n).fill('');
  const base = Math.floor(lines.length / n);
  const extra = lines.length % n;
  const out = [];
  let idx = 0;
  for (let i = 0; i < n; i++) {
    const count = base + (i < extra ? 1 : 0);
    out.push(lines.slice(idx, idx + count).join('\n'));
    idx += count;
  }
  return out;
}

/** Group a hymn's slideBlocks into runs of consecutive same-block slides,
 *  tracking each run's absolute slide indices. */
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

/** Recover the original per-slide poetic-line counts for a hymn (the grouping the
 *  audio `timing` is anchored to), from the committed baseline `slideTexts`. The
 *  baseline OCR was aligned to the authoritative `.txt` lines and reflects the
 *  image slide boundaries, so its grouping both fits the source line counts and is
 *  image-faithful. (We deliberately do NOT use scripts/extracted/<NNN>.json here:
 *  those capture the image's own visual line breaks, whose count often differs
 *  from the authoritative .txt poetic-line count.) Returns an array (one count per
 *  content slide) or null if unavailable. */
function originalLineCounts(hymn, baselineByNumber) {
  const base = baselineByNumber.get(hymn.number);
  if (base && Array.isArray(base.slideTexts)) {
    return base.slideTexts.map(poeticLineCount);
  }
  return null;
}

/** Regenerate slideTexts for one hymn by distributing the authoritative lyric
 *  lines according to the ORIGINAL per-slide grouping (so each slide holds exactly
 *  the lines its timed Letra slide showed). Falls back to an even split for any run
 *  whose recovered grouping doesn't fit the source line count.
 *  Returns { ok, hard:[], soft:[], slideTexts }. */
function regenerateHymn(hymn, baselineByNumber) {
  const hard = [];
  const soft = [];

  const slideBlocks = hymn.slideBlocks || [];
  if (!slideBlocks.length) {
    hard.push('no slideBlocks skeleton');
    return { ok: false, hard, soft, slideTexts: null };
  }

  const expected = hymn.timing?.length ?? null;
  if (expected !== null && slideBlocks.length !== expected) {
    hard.push(`slideBlocks length ${slideBlocks.length} != timing length ${expected}`);
  }

  // Per-slide poetic-line counts: explicit override first, else the baseline grouping.
  const grouping = GROUPING_OVERRIDES[hymn.number] || originalLineCounts(hymn, baselineByNumber);
  const runs = buildRuns(slideBlocks);
  const slideTexts = new Array(slideBlocks.length).fill('');

  for (const run of runs) {
    let truth;
    if (run.type === 'chorus') {
      truth = hymn.chorus;
      if (truth == null) {
        hard.push(`run ${run.key}: hymn has no chorus text`);
        continue;
      }
    } else if (run.type === 'stanza') {
      truth = hymn.stanzas?.[run.stanzaIndex];
      if (truth == null) {
        hard.push(`run ${run.key}: no stanza text at index ${run.stanzaIndex}`);
        continue;
      }
    } else {
      hard.push(`run ${run.key}: unknown block type ${JSON.stringify(run.type)}`);
      continue;
    }

    const lines = String(truth).split('\n').filter((l) => l.trim().length > 0);

    // Per-slide line counts for this run, from the recovered original grouping.
    const counts = grouping ? run.idxs.map((i) => grouping[i]) : null;
    const fits = counts && counts.every((c) => c > 0) &&
      counts.reduce((a, b) => a + b, 0) === lines.length;

    let parts;
    if (fits) {
      // Fill the run's slides in order, each getting its original line count.
      parts = [];
      let p = 0;
      for (const c of counts) {
        parts.push(lines.slice(p, p + c).join('\n'));
        p += c;
      }
    } else {
      // Fallback: even split (and flag — original grouping unavailable/mismatched).
      parts = splitTextBlockEven(lines, run.idxs.length);
      soft.push(
        `run ${run.key}: original grouping ${counts ? `[${counts}]` : 'unavailable'} ` +
        `!= ${lines.length} lines — used even split`
      );
    }

    run.idxs.forEach((slideIdx, k) => {
      slideTexts[slideIdx] = parts[k] ?? '';
    });

    // SOFT: the run's slides together must reconstruct the source text.
    if (normalize(parts.join(' ')) !== normalize(truth)) {
      soft.push(`run ${run.key}: reconstructed words differ from source text`);
    }
  }

  if (expected !== null && slideTexts.length !== expected) {
    hard.push(`generated ${slideTexts.length} slides != timing length ${expected}`);
  }

  return { ok: hard.length === 0, hard, soft, slideTexts };
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const onlyNums = args.filter((a) => /^\d+$/.test(a)).map(Number);

  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
  const hymns = onlyNums.length ? data.filter((h) => onlyNums.includes(h.number)) : data;

  // Recover the original per-slide grouping from the committed baseline.
  let baselineByNumber = new Map();
  try {
    const raw = execSync(`git show ${BASELINE_REF}:src/renderer/data/hymnal-data.json`, {
      cwd: ROOT,
      maxBuffer: 256 * 1024 * 1024,
    }).toString();
    baselineByNumber = new Map(JSON.parse(raw).map((h) => [h.number, h]));
    console.log(`Baseline grouping loaded from ${BASELINE_REF} (${baselineByNumber.size} hymns).`);
  } catch (e) {
    console.warn(`WARN: could not load baseline ${BASELINE_REF} (${e.message}). ` +
      `Hymns without an extracted/<NNN>.json will fall back to even split.`);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    total: hymns.length,
    written: [],
    flagged: [], // soft mismatches (still written)
    failed: [],  // hard failures (not written)
  };

  for (const hymn of hymns) {
    const res = regenerateHymn(hymn, baselineByNumber);
    if (!res.ok) {
      report.failed.push({ number: hymn.number, title: hymn.title, hard: res.hard });
      continue;
    }
    if (!dryRun) hymn.slideTexts = res.slideTexts;
    if (res.soft.length) {
      report.flagged.push({ number: hymn.number, title: hymn.title, soft: res.soft });
    }
    report.written.push(hymn.number);
  }

  if (!dryRun) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2) + '\n', 'utf-8');
  }
  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2) + '\n', 'utf-8');

  console.log(`Processed ${hymns.length} hymn(s).`);
  console.log(`  written : ${report.written.length}${dryRun ? ' (dry-run, not saved)' : ''}`);
  console.log(`  flagged : ${report.flagged.length} (soft text mismatch — review)`);
  console.log(`  failed  : ${report.failed.length} (hard check — NOT written)`);
  if (report.failed.length) {
    console.log('\nFailures:');
    for (const f of report.failed) console.log(`  #${f.number} ${f.title || ''}: ${f.hard.join('; ')}`);
  }
  if (report.flagged.length) {
    console.log('\nFlagged (written, but review):');
    for (const f of report.flagged) console.log(`  #${f.number} ${f.title || ''}: ${f.soft.join('; ')}`);
  }
  console.log(`\nReport: ${path.relative(ROOT, REPORT_FILE)}`);
}

main();
