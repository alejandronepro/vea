#!/usr/bin/env node
/**
 * apply-extraction.mjs
 *
 * Merges per-hymn slide transcriptions (authored by reading the original
 * Letra/<NNN>/*.jpg images) into src/renderer/data/hymnal-data.json.
 *
 * Source of layout : scripts/extracted/<NNN>.json
 * Source of words  : the hymn's stanzas[]/chorus already in hymnal-data.json
 *
 * Only `slideTexts` and `slideBlocks` are overwritten; every other field
 * (number, title, category, stanzas, chorus, timing, slides, bibleReference,
 * slideLineCounts, blockSlideAllocation, ...) is preserved untouched.
 *
 * Validation (a hymn that fails a HARD check is NOT written):
 *   HARD  - slides.length === timing.length (content-slide count anchor)
 *   HARD  - every stanza block's stanzaIndex is within stanzas range
 *   HARD  - chorus blocks only appear when the hymn actually has a chorus
 *   SOFT  - each block's concatenated text reconstructs the corresponding
 *           stanza/chorus (normalized compare). Mismatch => flagged for review.
 *
 * Usage:
 *   node scripts/apply-extraction.mjs            # merge all extracted/*.json
 *   node scripts/apply-extraction.mjs 1 2 8      # merge only these hymn numbers
 *   node scripts/apply-extraction.mjs --prep 8   # print ground truth + image
 *                                                # paths for hymn 8 (no writes)
 *   node scripts/apply-extraction.mjs --dry-run  # validate + report, no write
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DATA_FILE = path.join(ROOT, 'src', 'renderer', 'data', 'hymnal-data.json');
const EXTRACTED_DIR = path.join(__dirname, 'extracted');
const REPORT_FILE = path.join(__dirname, 'extract-report.json');
const LETRA_DIR = path.join(ROOT, 'Letra');

const pad3 = (n) => String(n).padStart(3, '0');

/** Normalize text for the reconstruction comparison: lowercase and drop
 *  punctuation, whitespace, and the `\t`/`*` markup — but KEEP accented letters
 *  (á é í ó ú ü ñ). Accent-sensitive on purpose: the stored stanzas/chorus
 *  (from the .txt files) are the spelling authority, so a misread accent should
 *  be flagged for review, not silently accepted. */
function normalize(s) {
  return (s || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}]/gu, ''); // keep letters (incl. accented) + digits only
}

function listContentImages(num) {
  const dir = path.join(LETRA_DIR, pad3(num));
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d+\.jpg$/.test(f))
    .sort()
    .slice(1) // drop 01.jpg (title slide)
    .map((f) => path.join('Letra', pad3(num), f));
}

/** Assemble a slide's `lines` into the slideTexts string (\t = indented). */
function assembleSlideText(slide) {
  return slide.lines
    .map((l) => (l.indented ? '\t' : '') + l.text)
    .join('\n');
}

/** Validate one extracted hymn against its ground-truth entry.
 *  Returns { ok, hard: [...], soft: [...], slideTexts, slideBlocks }. */
function validateHymn(extracted, hymn) {
  const hard = [];
  const soft = [];
  const slides = extracted.slides || [];
  const stanzaCount = hymn.stanzas?.length ?? 0;
  const hasChorus = !!hymn.chorus;
  const expected = hymn.timing?.length ?? null;

  if (expected !== null && slides.length !== expected) {
    hard.push(`slide count ${slides.length} != timing length ${expected}`);
  }

  for (let i = 0; i < slides.length; i++) {
    const s = slides[i];
    if (s.block !== 'stanza' && s.block !== 'chorus') {
      hard.push(`slide ${i}: block must be 'stanza' or 'chorus' (got ${JSON.stringify(s.block)})`);
      continue;
    }
    if (s.block === 'chorus' && !hasChorus) {
      hard.push(`slide ${i}: chorus block but hymn has no chorus`);
    }
    if (s.block === 'stanza') {
      if (typeof s.stanzaIndex !== 'number' || s.stanzaIndex < 0 || s.stanzaIndex >= stanzaCount) {
        hard.push(`slide ${i}: stanzaIndex ${s.stanzaIndex} out of range 0..${stanzaCount - 1}`);
      }
    }
    if (!Array.isArray(s.lines) || s.lines.length === 0) {
      hard.push(`slide ${i}: no lines`);
    }
  }

  // Text reconstruction (soft): a "run" is a maximal sequence of consecutive
  // slides with the same block identity. Each run must reconstruct its
  // stanza/chorus. Runs (not a global group-by) so a chorus that repeats
  // several times is checked once per occurrence rather than 4x concatenated.
  if (hard.length === 0) {
    const runs = [];
    for (const s of slides) {
      const key = s.block === 'chorus' ? 'chorus' : `stanza:${s.stanzaIndex}`;
      const txt = s.lines.map((l) => l.text).join(' ');
      const last = runs[runs.length - 1];
      if (last && last.key === key) last.text += ' ' + txt;
      else runs.push({ key, block: s.block, stanzaIndex: s.stanzaIndex, text: txt });
    }
    for (const run of runs) {
      const truth =
        run.block === 'chorus' ? hymn.chorus || '' : hymn.stanzas[run.stanzaIndex] || '';
      if (normalize(run.text) !== normalize(truth)) {
        soft.push(`block ${run.key}: reconstructed words differ from source text`);
      }
    }
  }

  const slideTexts = slides.map(assembleSlideText);
  const slideBlocks = slides.map((s) =>
    s.block === 'chorus'
      ? { type: 'chorus' }
      : { type: 'stanza', stanzaIndex: s.stanzaIndex }
  );

  return { ok: hard.length === 0, hard, soft, slideTexts, slideBlocks };
}

function doPrep(num) {
  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
  const hymn = data.find((h) => h.number === num);
  if (!hymn) {
    console.error(`Hymn #${num} not found.`);
    process.exit(1);
  }
  const images = listContentImages(num);
  console.log(`\n=== Hymn #${num}: ${hymn.title} ===`);
  console.log(`bibleReference: ${hymn.bibleReference ?? '(none)'}`);
  console.log(`content slides expected (timing.length): ${hymn.timing?.length ?? '?'}`);
  console.log(`content images (${images.length}):`);
  images.forEach((p, i) => console.log(`  [slide ${i}] ${p}`));
  console.log(`\nstanzas (${hymn.stanzas.length}):`);
  hymn.stanzas.forEach((st, i) => {
    console.log(`  --- stanza ${i} ---`);
    st.split('\n').forEach((l) => console.log(`    ${l}`));
  });
  if (hymn.chorus) {
    console.log(`  --- chorus ---`);
    hymn.chorus.split('\n').forEach((l) => console.log(`    ${l}`));
  }
  console.log('');
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const prepIdx = args.indexOf('--prep');
  if (prepIdx !== -1) {
    const num = parseInt(args[prepIdx + 1], 10);
    if (!num) {
      console.error('--prep requires a hymn number');
      process.exit(1);
    }
    doPrep(num);
    return;
  }

  const onlyNums = args.filter((a) => /^\d+$/.test(a)).map(Number);

  if (!fs.existsSync(EXTRACTED_DIR)) {
    console.error(`No extracted dir at ${EXTRACTED_DIR}. Nothing to do.`);
    process.exit(1);
  }

  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
  const byNumber = new Map(data.map((h) => [h.number, h]));

  let files = fs
    .readdirSync(EXTRACTED_DIR)
    .filter((f) => /^\d+\.json$/.test(f))
    .map((f) => parseInt(f, 10))
    .sort((a, b) => a - b);
  if (onlyNums.length) files = files.filter((n) => onlyNums.includes(n));

  const report = {
    generatedAt: new Date().toISOString(),
    total: files.length,
    written: [],
    flagged: [], // soft mismatches (still written)
    failed: [],  // hard failures (not written)
    missing: [],
  };

  for (const num of files) {
    const hymn = byNumber.get(num);
    if (!hymn) {
      report.failed.push({ number: num, hard: ['hymn not found in hymnal-data.json'] });
      continue;
    }
    const extracted = JSON.parse(
      fs.readFileSync(path.join(EXTRACTED_DIR, `${pad3(num)}.json`), 'utf-8')
    );
    const res = validateHymn(extracted, hymn);
    if (!res.ok) {
      report.failed.push({ number: num, title: hymn.title, hard: res.hard });
      continue;
    }
    if (!dryRun) {
      hymn.slideTexts = res.slideTexts;
      hymn.slideBlocks = res.slideBlocks;
    }
    if (res.soft.length) {
      report.flagged.push({ number: num, title: hymn.title, soft: res.soft });
    }
    report.written.push(num);
  }

  // Note any hymns that have no extracted file yet (informational, capped).
  const present = new Set(files);
  for (const h of data) {
    if (!present.has(h.number)) report.missing.push(h.number);
  }

  if (!dryRun) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2) + '\n', 'utf-8');
  }
  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2) + '\n', 'utf-8');

  console.log(`Processed ${files.length} extracted hymn(s).`);
  console.log(`  written : ${report.written.length}${dryRun ? ' (dry-run, not saved)' : ''}`);
  console.log(`  flagged : ${report.flagged.length} (soft text mismatch — review)`);
  console.log(`  failed  : ${report.failed.length} (hard check — NOT written)`);
  console.log(`  missing : ${report.missing.length} hymn(s) still have no extracted file`);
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
