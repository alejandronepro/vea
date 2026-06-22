#!/usr/bin/env node
/**
 * export-line-sequences.mjs
 *
 * Exports each hymn's authoritative lyric lines IN THE ORDER THEY ARE SUNG, derived
 * from `slideBlocks` (which encodes the performance block order, incl. chorus repeats).
 * The forced aligner (scripts/align-audio.py) consumes these to map text→audio time.
 *
 * Output: scripts/alignment/sequences/<NNN>.json
 *   { number, title, lines: [ { idx, block, stanzaIndex|null, text } ] }
 *
 * Usage:
 *   node scripts/export-line-sequences.mjs            # all hymns
 *   node scripts/export-line-sequences.mjs 45 13 16 8 # only these
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DATA_FILE = path.join(ROOT, 'src', 'renderer', 'data', 'hymnal-data.json');
const OUT_DIR = path.join(__dirname, 'alignment', 'sequences');

const pad3 = (n) => String(n).padStart(3, '0');

/** Group slideBlocks into runs of consecutive same-block slides (block-level order). */
function buildRuns(slideBlocks) {
  const runs = [];
  for (const sb of slideBlocks) {
    const key = sb.type === 'chorus' ? 'chorus' : `stanza:${sb.stanzaIndex}`;
    const last = runs[runs.length - 1];
    if (last && last.key === key) last.count++;
    else runs.push({ key, type: sb.type, stanzaIndex: sb.stanzaIndex, count: 1 });
  }
  return runs;
}

function main() {
  const args = process.argv.slice(2).filter((a) => /^\d+$/.test(a)).map(Number);
  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
  const hymns = args.length ? data.filter((h) => args.includes(h.number)) : data;

  fs.mkdirSync(OUT_DIR, { recursive: true });
  let written = 0;
  const skipped = [];

  for (const h of hymns) {
    if (!h.slideBlocks || !h.slideBlocks.length) {
      skipped.push(h.number);
      continue;
    }
    const lines = [];
    let bad = false;
    for (const run of buildRuns(h.slideBlocks)) {
      const text =
        run.type === 'chorus' ? h.chorus : h.stanzas && h.stanzas[run.stanzaIndex];
      if (text == null) {
        bad = true;
        break;
      }
      for (const l of String(text).split('\n').filter((x) => x.trim().length > 0)) {
        lines.push({
          idx: lines.length,
          block: run.type,
          stanzaIndex: run.type === 'stanza' ? run.stanzaIndex : null,
          text: l.trim(),
        });
      }
    }
    if (bad || lines.length === 0) {
      skipped.push(h.number);
      continue;
    }
    fs.writeFileSync(
      path.join(OUT_DIR, `${pad3(h.number)}.json`),
      JSON.stringify({ number: h.number, title: h.title, lines }, null, 2) + '\n',
      'utf-8'
    );
    written++;
  }

  console.log(`Exported ${written} sequence file(s) to ${path.relative(ROOT, OUT_DIR)}`);
  if (skipped.length) console.log(`Skipped (no blocks/text): ${skipped.join(', ')}`);
}

main();
