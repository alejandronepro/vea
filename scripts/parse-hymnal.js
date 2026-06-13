#!/usr/bin/env node
/**
 * Parse hymnal data from:
 *  1. himnario-adventista-main/ — txt files with lyrics
 *  2. Himnario-Adventista/templates/index.html — timing data (data-times attributes)
 *
 * Outputs: src/renderer/data/hymnal-data.json
 */

const fs = require('fs');
const path = require('path');

const TXT_DIR = path.join(__dirname, '..', 'himnario-adventista-main');
const HTML_FILE = path.join(__dirname, '..', 'Himnario-Adventista', 'templates', 'index.html');
const OUTPUT = path.join(__dirname, '..', 'src', 'renderer', 'data', 'hymnal-data.json');

// ─── Parse timing data from index.html ───────────────────────────────
function parseTimingData() {
  const html = fs.readFileSync(HTML_FILE, 'utf-8');
  const timings = {};

  // Match: <span class="himn" data-number="N" data-title="..." data-slides="N" data-times="ms1,ms2,...">
  const regex = /data-number="(\d+)"\s+data-title="([^"]*?)"\s+data-slides="(\d+)"\s+data-times="([^"]*?)"/g;
  let match;
  while ((match = regex.exec(html)) !== null) {
    const number = parseInt(match[1], 10);
    const title = match[2];
    const slides = parseInt(match[3], 10);
    const times = match[4].split(',').map(t => parseInt(t.trim(), 10)).filter(t => !isNaN(t));
    timings[number] = { title, slides, times };
  }

  console.log(`Parsed timing data for ${Object.keys(timings).length} hymns`);
  return timings;
}

// ─── Parse txt files ─────────────────────────────────────────────────
function parseTxtFiles() {
  const files = fs.readdirSync(TXT_DIR).filter(f => f.endsWith('.txt'));
  const hymns = [];

  for (const file of files) {
    const content = fs.readFileSync(path.join(TXT_DIR, file), 'utf-8')
      .replace(/\r\n/g, '\n')  // Normalize Windows line endings
      .replace(/\r/g, '\n');
    const lines = content.split('\n');

    // Line 1: "Himno #N Title"
    const headerMatch = lines[0].match(/Himno\s*#(\d+)\s+(.*)/);
    if (!headerMatch) {
      console.warn(`Skipping ${file}: no header match`);
      continue;
    }

    const number = parseInt(headerMatch[1], 10);
    const title = headerMatch[2].trim();

    const stanzas = [];
    let chorus = null;
    let currentBlock = [];
    let currentType = null; // 'stanza' or 'chorus'
    let inChorus = false;

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];

      // Verse number line: " 1", " 2", etc. (space-prefixed digit, possibly with trailing spaces)
      if (/^\s+\d+\s*$/.test(line)) {
        // Save previous block
        if (currentBlock.length > 0) {
          if (inChorus) {
            chorus = currentBlock.join('\n');
          } else if (currentType === 'stanza') {
            stanzas.push(currentBlock.join('\n'));
          }
        }
        currentBlock = [];
        currentType = 'stanza';
        inChorus = false;
        continue;
      }

      // Chorus marker: " Coro:" 
      if (/^\s*Coro:?\s*$/i.test(line)) {
        // Save previous stanza block
        if (currentBlock.length > 0 && currentType === 'stanza') {
          stanzas.push(currentBlock.join('\n'));
        }
        currentBlock = [];
        currentType = 'chorus';
        inChorus = true;
        continue;
      }

      // Empty line — skip
      if (line.trim() === '') continue;

      // Content line
      currentBlock.push(line.trim());
    }

    // Save last block
    if (currentBlock.length > 0) {
      if (inChorus) {
        chorus = currentBlock.join('\n');
      } else if (currentType === 'stanza') {
        stanzas.push(currentBlock.join('\n'));
      }
    }

    hymns.push({ number, title, stanzas, chorus });
  }

  console.log(`Parsed ${hymns.length} hymn text files`);
  return hymns;
}

// ─── Hymn categories ─────────────────────────────────────────────────
const CATEGORIES = [
  { name: 'Culto', range: [1, 52] },
  { name: 'Dios El Padre', range: [53, 77] },
  { name: 'Jesucristo', range: [78, 189] },
  { name: 'Espíritu Santo', range: [190, 203] },
  { name: 'Las Sagradas Escrituras', range: [204, 208] },
  { name: 'El Evangelio', range: [209, 344] },
  { name: 'La Vida Cristiana', range: [345, 527] },
  { name: 'La Iglesia', range: [528, 588] },
  { name: 'El Hogar Cristiano', range: [589, 613] },
];

function getCategory(number) {
  for (const cat of CATEGORIES) {
    if (number >= cat.range[0] && number <= cat.range[1]) return cat.name;
  }
  return 'Otro';
}

// ─── Main ────────────────────────────────────────────────────────────
function main() {
  const timings = parseTimingData();
  const txtHymns = parseTxtFiles();

  // Sort by number
  txtHymns.sort((a, b) => a.number - b.number);

  // Merge
  const merged = txtHymns.map(hymn => {
    const timing = timings[hymn.number];
    return {
      number: hymn.number,
      title: hymn.title,
      category: getCategory(hymn.number),
      stanzas: hymn.stanzas,
      chorus: hymn.chorus,
      timing: timing ? timing.times : null,
      slides: timing ? timing.slides : null,
    };
  });

  // Check for timing entries with no txt file
  const txtNumbers = new Set(txtHymns.map(h => h.number));
  const timingOnly = Object.keys(timings).filter(n => !txtNumbers.has(parseInt(n, 10)));
  if (timingOnly.length > 0) {
    console.warn(`Warning: ${timingOnly.length} hymns have timing but no txt: ${timingOnly.join(', ')}`);
  }

  // Check for txt files with no timing
  const noTiming = merged.filter(h => !h.timing);
  if (noTiming.length > 0) {
    console.warn(`Warning: ${noTiming.length} hymns have text but no timing: ${noTiming.map(h => h.number).join(', ')}`);
  }

  // Write output
  fs.writeFileSync(OUTPUT, JSON.stringify(merged, null, 2), 'utf-8');
  console.log(`\nWrote ${merged.length} hymns to ${OUTPUT}`);

  // Summary statistics
  const withChorus = merged.filter(h => h.chorus);
  const withTiming = merged.filter(h => h.timing);
  console.log(`  With chorus: ${withChorus.length}`);
  console.log(`  With timing: ${withTiming.length}`);
  console.log(`  Categories:`);
  for (const cat of CATEGORIES) {
    const count = merged.filter(h => h.category === cat.name).length;
    console.log(`    ${cat.name}: ${count}`);
  }
}

main();
