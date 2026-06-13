#!/usr/bin/env node
/**
 * build-slide-texts.js
 *
 * Detect each slide for each hymn from the Letra/ directory and produce
 * slideTexts with EXACT visual line structure matching the original images.
 *
 * Slide structure (per hymn):
 *   Slide 01  = Title slide  (number | title, bottom-left: icon | bible ref)
 *   Slides 02+ = Content slides (stanza or chorus lines)
 *     - Stanza slide:  lyrics lines, bottom-left: icon | stanza#
 *     - Stanza continuation: lyrics lines, bottom-left: icon only
 *     - Chorus slide:  lyrics lines, bottom-left: icon | "coro"
 *     - Last slide: extra icon on bottom-right
 *
 * Algorithm (UNIFIED approach):
 *   1. Read authoritative text from hymnal-data.json (stanzas[], chorus)
 *   2. Build full expected text sequence: S1 + C + S2 + C + … + SN + C
 *   3. OCR each content slide via Tesseract TSV:
 *      a. Group words into visual lines by Y-position (20px tolerance)
 *      b. Filter noise: decorative elements, metadata, low-confidence words
 *   4. Flatten all words and all visual lines across ALL slides
 *   5. Match expected text words → visual lines using accent-normalized
 *      first-word matching with proportional fallback
 *   6. Format: \n between visual lines, \t prefix for continuation lines
 *
 * Usage:
 *   node scripts/build-slide-texts.js              # process all hymns
 *   node scripts/build-slide-texts.js 110           # process one hymn
 *   node scripts/build-slide-texts.js 1 22 110 266  # process specific hymns
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const LETRA_DIR = path.join(__dirname, '..', 'Letra');
const DATA_FILE = path.join(__dirname, '..', 'src', 'renderer', 'data', 'hymnal-data.json');

const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));

/* ──────────────────────────────────────────────────────────────────────
   OCR helpers
   ────────────────────────────────────────────────────────────────────── */

/**
 * OCR a slide image and return structured data:
 *   { contentLines: [{text, left, top, charCount}], isCoro: boolean, metadata: string }
 */
function ocrSlide(imgPath) {
  let tsv;
  try {
    tsv = execSync(
      `tesseract "${imgPath}" stdout -l spa --psm 6 tsv 2>/dev/null`,
      { encoding: 'utf8', timeout: 15000 }
    );
  } catch { return { contentLines: [], isCoro: false, metadata: '' }; }

  // Parse TSV words
  const rows = tsv.split('\n');
  const words = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i].split('\t');
    if (cols.length < 12) continue;
    if (parseInt(cols[0]) !== 5) continue; // level 5 = word
    const left   = parseInt(cols[6]);
    const top    = parseInt(cols[7]);
    const width  = parseInt(cols[8]);
    const height = parseInt(cols[9]);
    const conf   = parseFloat(cols[10]);
    const text   = (cols[11] || '').trim();
    if (isNaN(left) || isNaN(top) || isNaN(width) || !text) continue;
    words.push({ left, top, width, height, conf, text });
  }
  if (words.length === 0) return { contentLines: [], isCoro: false, metadata: '' };

  // Sort by top then left
  words.sort((a, b) => a.top - b.top || a.left - b.left);

  // Group words into visual lines by Y-position
  // Uses running average + 20px tolerance: sufficient to handle word-level
  // Y-variation within a line, but tight enough to not merge separate lines.
  const visualLines = [];
  let curLine = [words[0]];
  let curTopSum = words[0].top;
  let curTopCount = 1;

  for (let i = 1; i < words.length; i++) {
    const avgTop = curTopSum / curTopCount;
    if (Math.abs(words[i].top - avgTop) <= 20) {
      curLine.push(words[i]);
      curTopSum += words[i].top;
      curTopCount++;
    } else {
      curLine.sort((a, b) => a.left - b.left);
      visualLines.push(curLine);
      curLine = [words[i]];
      curTopSum = words[i].top;
      curTopCount = 1;
    }
  }
  curLine.sort((a, b) => a.left - b.left);
  visualLines.push(curLine);

  // Build line infos for each visual line
  const lineInfos = visualLines.map(lineWords => {
    const avgTop  = lineWords.reduce((s, w) => s + w.top, 0) / lineWords.length;
    const minLeft = Math.min(...lineWords.map(w => w.left));
    const maxRight = Math.max(...lineWords.map(w => w.left + w.width));
    const maxConf = Math.max(...lineWords.map(w => w.conf));
    // Filter low-confidence noise words within the line
    const goodWords = lineWords.filter(w => w.conf >= 30);
    // Also filter words with huge widths spanning whole image (decorative background)
    const cleanWords = goodWords.filter(w => w.width < 400 && w.height < 200);
    // Remove trailing words with large horizontal gaps (>200px from main cluster)
    cleanWords.sort((a, b) => a.left - b.left);
    const filtered = [];
    for (let j = 0; j < cleanWords.length; j++) {
      if (j > 0) {
        const gap = cleanWords[j].left - (cleanWords[j-1].left + cleanWords[j-1].width);
        if (gap > 200) break;
      }
      filtered.push(cleanWords[j]);
    }
    const text = filtered.map(w => w.text).join(' ');
    const charCount = text.replace(/\s+/g, '').length;
    return { avgTop, minLeft, text, charCount, filtered, maxRight, maxConf };
  });

  // ── Separate content lines from metadata/noise ──
  // Strategy: content lines form a cluster with consistent ~60-80px vertical spacing.
  // Lines that are noise/metadata break this pattern. We use multiple signals:
  //   1. Large Y-gap (> 2× median spacing) from previous content line
  //   2. Low word count + low confidence (stanza#, icons, etc.)
  //   3. Very high Y position (>580) with few characters

  // First pass: identify "strong" content lines (good text, reasonable position)
  const strongLines = lineInfos.filter(li =>
    li.charCount >= 4 && li.maxConf >= 50 && li.avgTop < 560
  );

  // Compute median spacing between strong lines
  let medianSpacing = 65; // default
  if (strongLines.length >= 2) {
    const spacings = [];
    for (let i = 1; i < strongLines.length; i++) {
      spacings.push(strongLines[i].avgTop - strongLines[i - 1].avgTop);
    }
    spacings.sort((a, b) => a - b);
    medianSpacing = spacings[Math.floor(spacings.length / 2)];
  }

  // Second pass: walk through all lines and classify as content vs metadata
  const contentLines = [];
  let lastContentTop = -999;

  for (let i = 0; i < lineInfos.length; i++) {
    const li = lineInfos[i];
    if (li.charCount === 0) continue;

    // Skip huge decorative elements at top of image
    if (li.avgTop < 30 && li.filtered.some(w => w.height > 150)) continue;

    // Skip single-character lines: never a real lyric line ("P", "y", "|", "p", etc.)
    if (li.charCount <= 1) continue;

    // Skip short all-uppercase text (decorative background: "ME", "MR", "UE")
    if (li.charCount <= 3 && li.text === li.text.toUpperCase() && /^[A-Z\s]+$/.test(li.text.trim())) continue;

    // Skip lines below the content area (y > 620). Some templates place
    // wrapped lyric lines near ~580, while footer metadata/icons are usually
    // around ~650+. This keeps legitimate bottom lyric lines (e.g. hymn 112).
    if (li.avgTop > 620) continue;

    // Skip if Y-gap from last content line is too large (>2× median spacing)
    const gapFromPrev = li.avgTop - lastContentTop;
    if (lastContentTop > 0 && gapFromPrev > medianSpacing * 2.0 && gapFromPrev > 100) {
      // This and all subsequent lines are metadata
      break;
    }

    // Skip lines with very few chars AND low confidence (likely noise/icons)
    if (li.charCount <= 3 && li.maxConf < 60) continue;

    // Skip lines at high Y with few chars (stanza number markers, etc.)
    if (li.avgTop > 420 && li.charCount <= 3 && li.filtered.length <= 2) continue;

    contentLines.push({
      text: li.text,
      left: li.minLeft,
      top: li.avgTop,
      charCount: li.charCount
    });
    lastContentTop = li.avgTop;
  }

  // Detect "coro" in ALL lines (especially bottom ones not in content)
  let isCoro = false;
  let metadataText = '';
  for (const li of lineInfos) {
    if (!contentLines.find(cl => Math.abs(cl.top - li.avgTop) < 5)) {
      metadataText += ' ' + li.text;
    }
  }
  if (/coro/i.test(metadataText)) isCoro = true;

  return { contentLines, isCoro, metadata: metadataText.trim() };
}

/* ──────────────────────────────────────────────────────────────────────
   Fuzzy word matching
   ────────────────────────────────────────────────────────────────────── */

function stripPunct(s) {
  return s.replace(/[.,;:!¡?¿"'()«»—–\-]/g, '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // strip accents: é→e, ñ→n, etc.
}

function fuzzyMatch(correct, ocr) {
  if (!correct || !ocr) return false;
  const c = stripPunct(correct);
  const o = stripPunct(ocr);
  if (c === o) return true;
  if (c.length >= 3 && o.length >= 3) {
    if (c.startsWith(o.slice(0, 3)) || o.startsWith(c.slice(0, 3))) return true;
    // Levenshtein-like: just check if at least 60% of chars match
    const shorter = Math.min(c.length, o.length);
    const longer  = Math.max(c.length, o.length);
    if (shorter >= 3 && longer - shorter <= 2) {
      let matches = 0;
      for (let i = 0; i < shorter; i++) if (c[i] === o[i]) matches++;
      if (matches >= shorter * 0.6) return true;
    }
  }
  return false;
}

/**
 * Check if OCR word is a merge of consecutive correct words starting at idx.
 * Returns number of correct words consumed, or 0.
 */
function mergedMatch(correctWords, startIdx, ocrWord) {
  const ocrClean = stripPunct(ocrWord);
  if (ocrClean.length < 2) return 0;
  let merged = '';
  for (let k = startIdx; k < Math.min(startIdx + 5, correctWords.length); k++) {
    merged += stripPunct(correctWords[k]);
    if (merged === ocrClean) return k - startIdx + 1;
    if (merged.length > ocrClean.length + 2) break;
  }
  return 0;
}

/* ──────────────────────────────────────────────────────────────────────
   Core: match correct text to OCR visual lines
   ────────────────────────────────────────────────────────────────────── */

function getWords(text) {
  return text.split(/\s+/).filter(w => w.length > 0);
}

/**
 * Structural fallback: distribute logical lines evenly across slides.
 * Used when OCR-based matching produces unreliable results (dark backgrounds,
 * excessive noise, etc.).  Distributes using a "remaining / remaining_slides"
 * approach so every slide gets a fair share of lines.
 */
function structuralFallback(allLogicalLines, numSlides) {
  if (numSlides === 0) return [];
  if (allLogicalLines.length === 0) return Array(numSlides).fill('');

  const result = [];
  let lineIdx = 0;

  for (let si = 0; si < numSlides; si++) {
    const remainingSlides = numSlides - si;
    const remainingLines  = allLogicalLines.length - lineIdx;
    const target = Math.ceil(remainingLines / remainingSlides);
    const lines  = allLogicalLines.slice(lineIdx, lineIdx + target);
    result.push(lines.join('\n'));
    lineIdx += target;
  }

  return result;
}

/* ──────────────────────────────────────────────────────────────────────
   Process one hymn — UNIFIED approach
   
   Instead of trying to classify each slide (stanza vs chorus) and then
   match text per-group, we build the FULL expected text in order
   (S1, C, S2, C, ..., SN, C) and match ALL words against ALL visual
   lines of ALL slides at once.  This naturally handles:
     • Stanza/chorus transitions (even mid-slide)
     • Long lines that wrap across visual lines
     • Refrain patterns (chorus first line on stanza slide)
     • Multi-slide sections
   ────────────────────────────────────────────────────────────────────── */

function processHymn(hymn) {
  const padded = String(hymn.number).padStart(3, '0');
  const dir = path.join(LETRA_DIR, padded);

  if (!fs.existsSync(dir)) return { slideTexts: [], error: 'no Letra dir' };

  const files = fs.readdirSync(dir)
    .filter(f => /^\d+\.jpg$/i.test(f))
    .sort((a, b) => parseInt(a) - parseInt(b));

  if (files.length < 2) return { slideTexts: [], error: 'too few slides' };

  const contentFiles = files.slice(1); // skip title slide

  // Get authoritative text (stanzas & chorus)
  const rawStanzas = hymn.stanzas || [];
  const rawChorus  = hymn.chorus || null;
  const stanzas = rawStanzas.map(s => s.split('\n').filter(l => l.trim()));
  const chorus  = rawChorus ? rawChorus.split('\n').filter(l => l.trim()) : null;

  if (stanzas.length === 0) return { slideTexts: [], error: 'no stanzas' };

  // OCR all content slides
  const slidesOCR = [];
  for (const f of contentFiles) {
    const imgPath = path.join(dir, f);
    slidesOCR.push(ocrSlide(imgPath));
  }

  // === 1. Build the full expected text in order ===
  // Pattern: S1, C, S2, C, ..., SN, C  (C omitted if no chorus)
  const allLogicalLines = [];
  for (let si = 0; si < stanzas.length; si++) {
    for (const line of stanzas[si]) allLogicalLines.push(line);
    if (chorus) {
      for (const line of chorus) allLogicalLines.push(line);
    }
  }

  // Flatten to words and track logical line boundaries
  const allWords = [];
  const logicalLineStartIdx = new Set();
  for (const line of allLogicalLines) {
    logicalLineStartIdx.add(allWords.length);
    const lw = getWords(line);
    allWords.push(...lw);
  }

  if (allWords.length === 0) return { slideTexts: [], error: 'no words' };

  // === 2. Gather all visual lines from all slides ===
  const allVisualLines = []; // {text, charCount, slideIdx}
  const slideBoundaries = [0]; // cumulative visual line count at start of each slide

  for (let si = 0; si < slidesOCR.length; si++) {
    for (const cl of slidesOCR[si].contentLines) {
      allVisualLines.push({ ...cl, slideIdx: si });
    }
    slideBoundaries.push(allVisualLines.length);
  }

  const totalVisual  = allVisualLines.length;
  const totalWords   = allWords.length;

  if (totalVisual === 0) {
    // No visual lines detected — use structural fallback
    return { slideTexts: structuralFallback(allLogicalLines, slidesOCR.length), error: null, fallback: true };
  }

  // === 3. Match words to visual lines using first-word matching ===
  // Find "break points" — the word index where each visual line starts.
  const breakPoints = [0]; // VL[0] starts at word 0

  for (let vi = 1; vi < totalVisual; vi++) {
    const ocrLine  = allVisualLines[vi];
    const ocrWords = getWords(ocrLine.text);
    if (ocrWords.length === 0) {
      // Empty OCR line — use proportional fallback
      breakPoints.push(breakPoints[breakPoints.length - 1]);
      continue;
    }
    const ocrFirst = ocrWords[0];

    const prevBreak = breakPoints[breakPoints.length - 1];
    // Minimum words for previous visual line
    const prevOcrWordCount = getWords(allVisualLines[vi - 1].text).length;
    const minWords = Math.max(1, Math.ceil(prevOcrWordCount * 0.4));
    const searchStart = prevBreak + minWords;
    const searchEnd  = Math.min(totalWords, prevBreak + 30); // limit search window

    let found = -1;
    for (let wi = searchStart; wi < searchEnd; wi++) {
      if (fuzzyMatch(allWords[wi], ocrFirst)) {
        found = wi;
        break;
      }
      const m = mergedMatch(allWords, wi, ocrFirst);
      if (m > 0) { found = wi; break; }
    }

    if (found >= 0) {
      breakPoints.push(found);
    } else {
      // Fallback: proportional by cumulative OCR char count
      const prevChars = allVisualLines[vi - 1].charCount || 1;
      let acc = 0;
      let fb = prevBreak;
      for (let wi = prevBreak; wi < totalWords; wi++) {
        acc += allWords[wi].length;
        if (acc >= prevChars * 0.85) { fb = wi + 1; break; }
      }
      if (fb <= prevBreak) fb = prevBreak + 1;
      breakPoints.push(Math.min(fb, totalWords));
    }
  }

  // === 4. Build visual line strings ===
  // Detect continuation lines by LEFT position: if a visual line starts
  // significantly to the right (>35px) of the leftmost content line,
  // it's likely a wrapped continuation of the previous logical line.
  const baseLeft = allVisualLines.length > 0 
    ? Math.min(...allVisualLines.map(vl => vl.left))
    : 0;
  
  const visualLineStrings = [];
  for (let vi = 0; vi < breakPoints.length; vi++) {
    const start = breakPoints[vi];
    const end   = vi < breakPoints.length - 1 ? breakPoints[vi + 1] : totalWords;
    if (start >= totalWords) {
      visualLineStrings.push('');
      continue;
    }
    const text = allWords.slice(start, Math.max(start, end)).join(' ');
    const vlLeft = allVisualLines[vi]?.left || 0;
    const isContinuation = vlLeft > baseLeft + 35;
    visualLineStrings.push((isContinuation ? '\t' : '') + text);
  }

  // === 5. Split by slide boundaries ===
  const slideTexts = [];
  for (let si = 0; si < slidesOCR.length; si++) {
    const start = slideBoundaries[si];
    const end   = slideBoundaries[si + 1];
    const lines = visualLineStrings.slice(start, end);
    slideTexts.push(lines.join('\n'));
  }

  // === 6. Quality check — fall back if OCR matching produced bad results ===
  // Triggers: empty content slides, or lines > 90 chars (concatenation artifacts)
  const hasEmpty    = slideTexts.some(t => !t.trim());
  let   hasOverflow = false;
  for (const st of slideTexts) {
    for (const l of st.split('\n')) {
      if (l.replace(/^\t/, '').length > 90) { hasOverflow = true; break; }
    }
    if (hasOverflow) break;
  }

  if (hasEmpty || hasOverflow) {
    return { slideTexts: structuralFallback(allLogicalLines, slidesOCR.length), error: null, fallback: true };
  }

  return { slideTexts, error: null };
}

/* ──────────────────────────────────────────────────────────────────────
   Main
   ────────────────────────────────────────────────────────────────────── */

const args = process.argv.slice(2).map(Number).filter(n => !isNaN(n) && n > 0);
const targetNumbers = args.length > 0 ? new Set(args) : null;

let processed = 0;
let errors = 0;
let fallbacks = 0;
const fallbackNums = [];
const sampleNums = new Set([1, 2, 22, 50, 110, 266]);
const sampleOutput = {};

for (const hymn of data) {
  if (targetNumbers && !targetNumbers.has(hymn.number)) continue;

  const result = processHymn(hymn);

  if (result.error) {
    if (targetNumbers) console.error(`Hymn ${hymn.number}: ${result.error}`);
    errors++;
  } else {
    hymn.slideTexts = result.slideTexts;
    if (result.fallback) { fallbacks++; fallbackNums.push(hymn.number); }
  }

  processed++;

  if (targetNumbers || sampleNums.has(hymn.number)) {
    sampleOutput[hymn.number] = result;
  }

  if (!targetNumbers && processed % 50 === 0) {
    console.log(`Processed ${processed}/${data.length}...`);
  }
}

// Save
if (!targetNumbers || args.length > 0) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2) + '\n', 'utf8');
  console.log(`\nSaved ${processed} hymns to ${DATA_FILE} (${errors} errors, ${fallbacks} fallbacks)`);
  if (fallbackNums.length > 0) {
    console.log(`Fallback hymns: ${fallbackNums.join(', ')}`);
  }
}

// Print samples
console.log('\n=== Sample Output ===');
for (const [num, result] of Object.entries(sampleOutput).sort((a,b) => a[0]-b[0])) {
  if (result.error) {
    console.log(`\nHymn ${num}: ERROR - ${result.error}`);
    continue;
  }
  console.log(`\nHymn ${num} (${result.slideTexts.length} slides${result.fallback ? ', FALLBACK' : ''}):`);
  result.slideTexts.forEach((t, i) => {
    console.log(`  Slide ${i + 1}:`);
    t.split('\n').forEach(l => console.log(`    |${l}|`));
  });
}
