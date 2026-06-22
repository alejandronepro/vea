#!/usr/bin/env node
/**
 * apply-text-fixes.mjs — one-off: correct source-text gaps/typos found by the
 * text-gap audit (see scripts/text-gap-findings.md). Edits the authoritative
 * `stanzas`/`chorus` AND the currently-displayed `slideTexts` for each hymn so the
 * fix shows immediately and survives any future rebuild from the source text.
 *
 * Each fix asserts the target substring exists (so a silent no-op fails loudly).
 *   node scripts/apply-text-fixes.mjs            # apply + write
 *   node scripts/apply-text-fixes.mjs --dry-run  # report only
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_FILE = path.join(ROOT, 'src', 'renderer', 'data', 'hymnal-data.json');
const dryRun = process.argv.includes('--dry-run');

const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
const byNum = new Map(data.map((h) => [h.number, h]));
const log = [];

/** Replace `from`->`to` across a hymn's stanzas, chorus, and slideTexts. */
function replaceIn(num, from, to) {
  const h = byNum.get(num);
  let n = 0;
  const fix = (s) => {
    if (typeof s === 'string' && s.includes(from)) { n += s.split(from).length - 1; return s.split(from).join(to); }
    return s;
  };
  if (Array.isArray(h.stanzas)) h.stanzas = h.stanzas.map(fix);
  if (typeof h.chorus === 'string') h.chorus = fix(h.chorus);
  if (Array.isArray(h.slideTexts)) h.slideTexts = h.slideTexts.map(fix);
  if (n === 0) throw new Error(`#${num}: substring not found: ${JSON.stringify(from)}`);
  log.push(`#${num} «${h.title}»: ${n}x  ${JSON.stringify(from)} -> ${JSON.stringify(to)}`);
}

/** Append `word` as a new line to the LAST stanza and the LAST slideText. */
function appendWord(num, anchor, word) {
  const h = byNum.get(num);
  // source: append to the last stanza
  const li = h.stanzas.length - 1;
  if (!h.stanzas[li].includes(anchor)) throw new Error(`#${num}: anchor not in last stanza`);
  h.stanzas[li] = h.stanzas[li] + '\n' + word;
  // display: append to the last slideText (which ends with the anchor line)
  const si = h.slideTexts.length - 1;
  if (!h.slideTexts[si].includes(anchor)) throw new Error(`#${num}: anchor not in last slide`);
  h.slideTexts[si] = h.slideTexts[si] + '\n' + word;
  log.push(`#${num} «${h.title}»: appended ${JSON.stringify(word)} to last stanza & slide`);
}

// ── Fixes (from scripts/text-gap-findings.md) ──
appendWord(45, 'pueda disfrutar.', 'Amén.');          // missing word, on slide
replaceIn(13, 'cual por al calor', 'cual flor al calor'); // typo
replaceIn(101, 'dolor si fin', 'dolor sin fin');         // typo
replaceIn(91, '¿A quien los', '¿A quién los');           // accent (interrogative)
replaceIn(91, 'El es Jesús', 'Él es Jesús');             // accent (subject pronoun)
replaceIn(76, 'perece atardecer', 'perece al atardecer');// missing word "al"

console.log(log.join('\n'));
if (!dryRun) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2) + '\n', 'utf-8');
  console.log('\nWritten to hymnal-data.json');
} else {
  console.log('\n(dry-run, not written)');
}
