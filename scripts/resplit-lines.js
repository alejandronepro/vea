/**
 * Reverse the merge: re-split merged lines back into original OCR visual breaks,
 * and prefix continuation lines with \t for indented rendering.
 *
 * Strategy: For each line in each slide, if the line is a full logical line from
 * the hymn text, check if splitting it at word boundaries would produce two parts
 * where the first part is ≤ MAX_CHARS. Pick the split that puts the break as late
 * as possible (greedy — fill the first visual line as much as possible), matching
 * the original slide formatting behavior.
 *
 * We detect which lines NEED splitting by checking: does this logical line appear
 * to have been merged? A merged line = its word count is notably higher than
 * typical OCR visual lines for that hymn.
 */

const fs = require('fs');
const path = require('path');

const dataPath = path.join(__dirname, '../src/renderer/data/hymnal-data.json');
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

let totalSplit = 0;
let hymnsAffected = 0;

for (const hymn of data) {
  if (!hymn.slideTexts || !hymn.slideTexts.some(t => t.trim())) continue;

  // Collect all logical lines from stanzas and chorus
  const logicalLines = new Set();
  for (const stanza of hymn.stanzas) {
    stanza.split('\n').forEach(l => {
      const t = l.trim();
      if (t) logicalLines.add(t);
    });
  }
  if (hymn.chorus) {
    hymn.chorus.split('\n').forEach(l => {
      const t = l.trim();
      if (t) logicalLines.add(t);
    });
  }

  // Collect all visual line lengths across all slides for this hymn
  // to estimate the original max visual line width
  const allLineLengths = [];
  for (const slide of hymn.slideTexts) {
    if (!slide.trim()) continue;
    slide.split('\n').forEach(l => {
      const t = l.trim();
      if (t) allLineLengths.push(t.length);
    });
  }

  if (allLineLengths.length === 0) continue;

  // Sort and take the 75th percentile as the "typical max" visual line length
  allLineLengths.sort((a, b) => a - b);
  const p75 = allLineLengths[Math.floor(allLineLengths.length * 0.75)];
  // Use a threshold: lines longer than p75 + 5 are candidates for re-splitting
  const threshold = Math.max(p75 + 5, 35); // at least 35 chars

  let hymnChanged = false;

  for (let si = 0; si < hymn.slideTexts.length; si++) {
    const slide = hymn.slideTexts[si];
    if (!slide.trim()) continue;

    const lines = slide.split('\n');
    const newLines = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) { newLines.push(line); continue; }

      // Check if this line is a logical line that was merged and is too long
      if (trimmed.length > threshold && logicalLines.has(trimmed)) {
        // Split at word boundaries, greedy: fill as much as threshold allows
        const words = trimmed.split(/\s+/);
        let firstPart = words[0];
        let splitIdx = 1;

        for (let i = 1; i < words.length; i++) {
          const candidate = firstPart + ' ' + words[i];
          if (candidate.length <= threshold) {
            firstPart = candidate;
            splitIdx = i + 1;
          } else {
            break;
          }
        }

        if (splitIdx < words.length) {
          const remainder = words.slice(splitIdx).join(' ');
          newLines.push(firstPart);
          newLines.push('\t' + remainder);
          totalSplit++;
          hymnChanged = true;
        } else {
          newLines.push(trimmed);
        }
      } else {
        newLines.push(trimmed);
      }
    }

    hymn.slideTexts[si] = newLines.join('\n');
  }

  if (hymnChanged) hymnsAffected++;
}

console.log(`Re-split ${totalSplit} lines across ${hymnsAffected} hymns`);

// Show samples
[59, 1, 2, 5, 8, 100].forEach(n => {
  const h = data.find(h => h.number === n);
  if (h && h.slideTexts && h.slideTexts.length > 0 && h.slideTexts.some(t => t.trim())) {
    console.log(`\n── Hymn ${n}: ${h.title} ──`);
    h.slideTexts.forEach((t, i) => {
      console.log(`  Slide ${i}:`);
      t.split('\n').forEach(l => {
        const isCont = l.startsWith('\t');
        console.log(`    ${isCont ? '→ ' : '  '}"${l}"`);
      });
    });
  }
});

fs.writeFileSync(dataPath, JSON.stringify(data, null, 2));
console.log('\nSaved updated hymnal-data.json');
