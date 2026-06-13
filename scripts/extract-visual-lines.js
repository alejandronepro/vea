#!/usr/bin/env node
/**
 * Extract exact visual line structure from original Letra slide images via OCR,
 * then combine with correctly-spelled text from stanzas/chorus to create
 * slideTexts with exact line breaks and \t prefix for continuation lines.
 *
 * APPROACH: Block-based alignment with character-count proportions.
 *   1. Use blockSlideAllocation + splitTextBlock to assign correct text per slide
 *   2. OCR each slide to get visual line structure
 *   3. Filter noise using "best-match" cumulative char count
 *   4. Distribute correct words across visual lines using OCR char proportions
 *   5. Mark continuation lines (\t) when a visual line starts mid-logical-line
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const LETRA_DIR = path.join(__dirname, '..', 'Letra');
const DATA_FILE = path.join(__dirname, '..', 'src', 'renderer', 'data', 'hymnal-data.json');
const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));

// ── Helpers ──────────────────────────────────────────────────────

function ocrSlide(imgPath) {
  try {
    return execSync(
      `tesseract "${imgPath}" stdout -l spa --psm 6 2>/dev/null`,
      { encoding: 'utf8', timeout: 10000 }
    );
  } catch { return ''; }
}

/**
 * OCR a slide with TSV output to get per-line info: left position, pixel width,
 * and cleaned text (noise words filtered by confidence score).
 * Groups words into visual lines by Y-position (top coordinate) since Tesseract's
 * line_num is unreliable. Returns array of { left, pixelWidth, cleanText } per line.
 */
function ocrSlideLineInfo(imgPath) {
  try {
    const tsv = execSync(
      `tesseract "${imgPath}" stdout -l spa --psm 6 tsv 2>/dev/null`,
      { encoding: 'utf8', timeout: 10000 }
    );
    // Parse TSV: level=5 is word level
    // Columns: level page_num block_num par_num line_num word_num left top width height conf text
    const rows = tsv.split('\n');
    const words = [];
    for (let i = 1; i < rows.length; i++) {
      const cols = rows[i].split('\t');
      if (cols.length < 12) continue;
      const level = parseInt(cols[0]);
      if (level !== 5) continue;
      const left = parseInt(cols[6]);
      const top = parseInt(cols[7]);
      const width = parseInt(cols[8]);
      const height = parseInt(cols[9]);
      const conf = parseFloat(cols[10]);
      const text = (cols[11] || '').trim();
      if (isNaN(left) || isNaN(top) || isNaN(width) || text.length === 0) continue;
      words.push({ left, top, width, height, conf, text });
    }
    if (words.length === 0) return [];

    // Group words into visual lines by Y-position (top coordinate)
    // Words within ~15px of each other vertically are on the same line
    words.sort((a, b) => a.top - b.top || a.left - b.left);
    const visualLines = []; // each: [word, word, ...]
    let currentLine = [words[0]];
    let currentTop = words[0].top;

    for (let i = 1; i < words.length; i++) {
      const w = words[i];
      if (Math.abs(w.top - currentTop) <= 15) {
        currentLine.push(w);
      } else {
        currentLine.sort((a, b) => a.left - b.left);
        visualLines.push(currentLine);
        currentLine = [w];
        currentTop = w.top;
      }
    }
    currentLine.sort((a, b) => a.left - b.left);
    visualLines.push(currentLine);

    // Build per-line info with confidence + spatial noise filtering
    const result = [];
    for (const lineWords of visualLines) {
      // Filter: keep words with confidence >= 40
      // (Gap filter handles high-confidence noise at right edge; this removes obvious junk)
      const goodWords = lineWords.filter(w => w.conf >= 40);
      if (goodWords.length === 0) continue;

      // Sort by left position and remove trailing words with large gaps
      // (decorative background noise appears at right edge with gap > 150px)
      goodWords.sort((a, b) => a.left - b.left);
      let lastIdx = 0;
      for (let i = 1; i < goodWords.length; i++) {
        const gap = goodWords[i].left - (goodWords[i - 1].left + goodWords[i - 1].width);
        if (gap > 150) break;
        lastIdx = i;
      }
      const filteredWords = goodWords.slice(0, lastIdx + 1);
      if (filteredWords.length === 0) continue;

      const minLeft = Math.min(...filteredWords.map(w => w.left));
      const maxRight = Math.max(...filteredWords.map(w => w.left + w.width));
      const cleanText = filteredWords.map(w => w.text).join(' ');

      result.push({
        left: minLeft,
        pixelWidth: maxRight - minLeft,
        cleanText,
      });
    }

    // Filter out bottom-of-slide noise lines: if Y-gap between consecutive lines
    // is much larger than typical spacing, drop remaining lines
    if (result.length >= 3) {
      // Compute Y-center for each result line from the original visual line groups
      // Re-derive from visualLines since result may have fewer entries
      const lineYCenters = [];
      let ri = 0;
      for (const lineWords of visualLines) {
        const goodWords = lineWords.filter(w => w.conf >= 40);
        if (goodWords.length === 0) continue;
        goodWords.sort((a, b) => a.left - b.left);
        let lastI = 0;
        for (let i = 1; i < goodWords.length; i++) {
          const gap = goodWords[i].left - (goodWords[i - 1].left + goodWords[i - 1].width);
          if (gap > 150) break;
          lastI = i;
        }
        const fw = goodWords.slice(0, lastI + 1);
        if (fw.length === 0) continue;
        const avgTop = fw.reduce((s, w) => s + w.top, 0) / fw.length;
        lineYCenters.push(avgTop);
      }
      if (lineYCenters.length >= 3) {
        const gaps = [];
        for (let i = 1; i < lineYCenters.length; i++) {
          gaps.push(lineYCenters[i] - lineYCenters[i - 1]);
        }
        const sortedGaps = [...gaps].sort((a, b) => a - b);
        const medianGap = sortedGaps[Math.floor(sortedGaps.length / 2)];
        // If any gap is > 2.5x the median, truncate at that point
        for (let i = 0; i < gaps.length; i++) {
          if (gaps[i] > medianGap * 2.5 && gaps[i] > 80) {
            result.splice(i + 1);
            break;
          }
        }
      }
    }
    return result;
  } catch { return []; }
}

function getWords(text) {
  return text.split(/\s+/).filter(w => w.length > 0);
}

function charLen(s) {
  return s.replace(/\s+/g, '').length;
}

function splitTextBlock(text, n) {
  if (n <= 1) return [text];
  const lines = text.split('\n');
  if (lines.length <= n) return lines.map(l => l);
  const result = [];
  const base = Math.floor(lines.length / n);
  const remainder = lines.length % n;
  let idx = 0;
  for (let i = 0; i < n; i++) {
    const count = base + (i < remainder ? 1 : 0);
    result.push(lines.slice(idx, idx + count).join('\n'));
    idx += count;
  }
  return result;
}

function distributeSlots(blocks, total) {
  if (blocks.length === 0) return [];
  const totalLines = blocks.reduce((sum, b) => sum + b.lines, 0);
  if (totalLines === 0) return blocks.map(() => 1);
  const ideal = blocks.map(b => Math.max(1, (b.lines / totalLines) * total));
  const floors = ideal.map(v => Math.floor(v));
  const remainders = ideal.map((v, i) => v - floors[i]);
  let sumFloors = floors.reduce((a, b) => a + b, 0);
  const deficit = total - sumFloors;
  const indices = blocks.map((_, i) => i).sort((a, b) => remainders[b] - remainders[a]);
  for (let d = 0; d < deficit && d < indices.length; d++) floors[indices[d]]++;
  return floors;
}

/**
 * Align correct text with OCR visual lines using character-count proportions.
 * Returns formatted text with \n between visual lines and \t prefix for continuations.
 */
/**
 * Fuzzy match a correct word against an OCR word.
 * Handles punctuation differences and partial recognition.
 */
function fuzzyWordMatch(correct, ocr) {
  if (!correct || !ocr) return false;
  const c = correct.toLowerCase();
  const o = ocr.toLowerCase();
  if (c === o) return true;
  // Strip punctuation and compare
  const cs = c.replace(/[.,;:!¡?¿"'()]/g, '');
  const os = o.replace(/[.,;:!¡?¿"'()]/g, '');
  if (cs.length >= 2 && os.length >= 2 && cs === os) return true;
  // Prefix match (at least 3 chars)
  if (cs.length >= 3 && os.length >= 3) {
    if (cs.startsWith(os.slice(0, 3)) || os.startsWith(cs.slice(0, 3))) return true;
  }
  return false;
}

/**
 * Check if an OCR word is a merge of consecutive correct words starting at startIdx.
 * Returns the number of correct words consumed, or 0 if no match.
 * E.g., OCR "ati" matches correct ["a", "ti"] → returns 2.
 */
function mergedWordMatch(correctWords, startIdx, ocrWord) {
  const ocrClean = ocrWord.replace(/[.,;:!¡?¿"'()]/g, '').toLowerCase();
  if (ocrClean.length < 2) return 0;
  let merged = '';
  for (let k = startIdx; k < Math.min(startIdx + 4, correctWords.length); k++) {
    merged += correctWords[k].replace(/[.,;:!¡?¿"'()]/g, '').toLowerCase();
    if (merged === ocrClean) return k - startIdx + 1;
    if (merged.length > ocrClean.length) break;
  }
  return 0;
}

/**
 * Align correct text with OCR visual lines.
 * Primary strategy: match first OCR word of each line to find break points.
 * Fallback: proportional distribution using pixel widths or char counts.
 */
function alignTextWithOCR(correctText, ocrLines, lineIndents, linePixelWidths) {
  const correctWords = getWords(correctText);
  const logicalLines = correctText.split('\n').map(l => l.trim()).filter(l => l.length > 0);

  if (correctWords.length === 0 || ocrLines.length === 0) return correctText;

  // Clean OCR lines
  const cleanLines = ocrLines
    .map(l => l.replace(/[\x00-\x1F\x7F]/g, '').trim())
    .filter(l => l.length > 0);
  if (cleanLines.length === 0) return correctText;

  const correctCharTotal = charLen(correctText);
  if (correctCharTotal === 0) return correctText;

  // ── Noise filtering via "best-match" cumulative character count ──
  const ocrCharCounts = cleanLines.map(l => charLen(l));
  let bestN = 0;
  let bestDiff = Infinity;
  let cumChars = 0;

  for (let n = 0; n < ocrCharCounts.length; n++) {
    if (ocrCharCounts[n] === 0) continue;
    cumChars += ocrCharCounts[n];
    const diff = Math.abs(cumChars - correctCharTotal);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestN = n + 1;
    }
    if (cumChars > correctCharTotal + 25) break;
  }

  const usedLines = cleanLines.slice(0, bestN);

  if (usedLines.length === 0) return correctText;
  if (bestDiff > correctCharTotal * 0.35) return correctText;

  // If only 1 visual line and ≤1 logical line, no wrapping needed
  if (usedLines.length <= 1 && logicalLines.length <= 1) return correctText;

  // If OCR lines match logical line count and proportions, no wrapping needed
  const usedCharCounts = ocrCharCounts.slice(0, bestN);
  const usedCharTotal = usedCharCounts.reduce((a, b) => a + b, 0);
  if (usedLines.length === logicalLines.length) {
    const logCharCounts = logicalLines.map(l => charLen(l));
    const ratioOk = usedCharCounts.every((oc, i) => {
      const expected = logCharCounts[i];
      return Math.abs(oc - expected) <= expected * 0.20 + 2;
    });
    if (ratioOk) return correctText;
  }

  // ── Strategy 1: Word-matching to find visual line break points ──
  const ocrWordLists = usedLines.map(l => getWords(l));
  let visualLines = null;

  // Find break points: for each visual line boundary, find where the next line's
  // first OCR word matches an upcoming correct word.
  // Use OCR word count to set minimum words per line (avoids matching common words too early).
  const breakPoints = [0]; // word indices where each visual line starts

  for (let i = 0; i < usedLines.length - 1; i++) {
    const nextFirstOCR = ocrWordLists[i + 1]?.[0];
    if (!nextFirstOCR) break;

    // Minimum words for current line: at least half the OCR word count
    const currentLineOCRWords = ocrWordLists[i].length;
    const minWordsForLine = Math.max(1, Math.ceil(currentLineOCRWords * 0.5));
    const searchStart = breakPoints[breakPoints.length - 1] + minWordsForLine;
    const searchEnd = Math.min(correctWords.length, searchStart + 20);
    let found = -1;

    for (let w = searchStart; w < searchEnd; w++) {
      // Direct word match
      if (fuzzyWordMatch(correctWords[w], nextFirstOCR)) {
        found = w;
        break;
      }
      // Check if OCR merged consecutive correct words (e.g., "a ti" → "ati")
      const merged = mergedWordMatch(correctWords, w, nextFirstOCR);
      if (merged > 0) {
        found = w;
        break;
      }
    }

    if (found >= 0) {
      breakPoints.push(found);
    } else {
      break; // Stop matching at this boundary (likely noise line)
    }
  }

  // Use break points if we found at least 2 (i.e., at least one real boundary)
  if (breakPoints.length >= 2) {
    visualLines = [];
    for (let i = 0; i < breakPoints.length; i++) {
      const start = breakPoints[i];
      const end = i < breakPoints.length - 1 ? breakPoints[i + 1] : correctWords.length;
      const lineWordIndices = [];
      for (let w = start; w < end; w++) {
        lineWordIndices.push(w);
      }
      visualLines.push(lineWordIndices);
    }
  }

  // ── Strategy 2 (fallback): Proportional distribution ──
  if (!visualLines) {
    // Prefer pixel widths, fall back to char counts
    let proportions;
    const usedPixelWidths = linePixelWidths ? linePixelWidths.slice(0, bestN) : null;
    if (usedPixelWidths && usedPixelWidths.length === bestN) {
      const totalPx = usedPixelWidths.reduce((a, b) => a + b, 0);
      if (totalPx > 0) proportions = usedPixelWidths.map(pw => pw / totalPx);
    }
    if (!proportions) {
      proportions = usedCharCounts.map(cc => cc / usedCharTotal);
    }

    visualLines = [];
    let wIdx = 0;
    for (let i = 0; i < bestN; i++) {
      const lineWords = [];
      let lineChars = 0;
      const target = proportions[i] * correctCharTotal;

      while (wIdx < correctWords.length) {
        const w = correctWords[wIdx];
        const wc = w.length;
        if (i < bestN - 1) {
          if (lineChars > 0 && lineChars + wc > target + wc * 0.6) break;
        }
        lineWords.push(wIdx);
        lineChars += wc;
        wIdx++;
        if (i < bestN - 1 && lineChars >= target) break;
      }
      visualLines.push(lineWords);
    }
    if (wIdx < correctWords.length) {
      for (let k = wIdx; k < correctWords.length; k++) {
        visualLines[visualLines.length - 1].push(k);
      }
    }
  }

  // ── Mark indented lines from actual image positions ──
  const result = [];
  for (let vi = 0; vi < visualLines.length; vi++) {
    const vl = visualLines[vi];
    if (vl.length === 0) continue;
    const text = vl.map(wi => correctWords[wi]).join(' ');
    const isIndented = lineIndents && vi < lineIndents.length && lineIndents[vi];
    result.push((isIndented ? '\t' : '') + text);
  }

  return result.join('\n');
}

// ── Main ─────────────────────────────────────────────────────────

let processed = 0;
let dirErrors = 0;
let alignedSlides = 0;
let fallbackSlides = 0;
const sampleOutput = {};

for (const hymn of data) {
  if (!hymn.timing || !hymn.stanzas || hymn.timing.length === 0) {
    hymn.slideTexts = [];
    continue;
  }

  const padded = String(hymn.number).padStart(3, '0');
  const dir = path.join(LETRA_DIR, padded);

  if (!fs.existsSync(dir)) {
    hymn.slideTexts = [];
    dirErrors++;
    continue;
  }

  const files = fs.readdirSync(dir)
    .filter(f => f.match(/^\d+\.jpg$/))
    .sort((a, b) => parseInt(a) - parseInt(b));
  const contentFiles = files.slice(1);

  const totalContentSlides = hymn.timing.length;

  // Build text blocks: [stanza0, chorus?, stanza1, chorus?, ...]
  const textBlocks = [];
  for (let i = 0; i < hymn.stanzas.length; i++) {
    textBlocks.push({ text: hymn.stanzas[i] });
    if (hymn.chorus) textBlocks.push({ text: hymn.chorus });
  }

  // Block allocation
  let slotsPerBlock;
  if (hymn.blockSlideAllocation &&
      hymn.blockSlideAllocation.length === textBlocks.length &&
      hymn.blockSlideAllocation.reduce((a, b) => a + b, 0) === totalContentSlides) {
    slotsPerBlock = hymn.blockSlideAllocation;
  } else {
    const blockLineInfo = textBlocks.map(b => ({ lines: b.text.split('\n').length }));
    slotsPerBlock = distributeSlots(blockLineInfo, totalContentSlides);
  }

  // Generate slideTexts
  const slideTexts = [];
  let slideFileIdx = 0;

  for (let bi = 0; bi < textBlocks.length; bi++) {
    const block = textBlocks[bi];
    const numSlides = slotsPerBlock[bi];

    // ── OCR all slides for this block first ──
    const blockSlideData = [];
    for (let si = 0; si < numSlides; si++) {
      const fi = slideFileIdx + si;
      if (fi < contentFiles.length) {
        const imgPath = path.join(dir, contentFiles[fi]);

        // Get per-line info from TSV (left positions, pixel widths, cleaned text)
        // TSV cleanText filters out low-confidence noise words (conf < 60)
        const tsvLines = ocrSlideLineInfo(imgPath);

        // Use TSV cleaned text as OCR lines (noise-filtered)
        const ocrLines = tsvLines.map(tl => tl.cleanText).filter(l => l.trim().length > 0);
        let lineIndents = null;
        let linePixelWidths = null;
        if (tsvLines.length >= 2) {
          // Indentation: median-based noise filtering for left positions
          const sortedLefts = tsvLines.map(tl => tl.left).sort((a, b) => a - b);
          const median = sortedLefts[Math.floor(sortedLefts.length / 2)];
          const validLefts = sortedLefts.filter(l => l >= median - 50 && l <= median + 100);
          if (validLefts.length >= 1) {
            const minLeft = validLefts[0];
            lineIndents = tsvLines.map(tl => tl.left > minLeft + 20);
          }
          // Pixel widths per line (for word distribution)
          linePixelWidths = tsvLines.map(tl => tl.pixelWidth);
        }

        // Char count from cleaned text
        const ocrCharTotal = ocrLines.reduce((sum, l) => sum + charLen(l), 0);

        blockSlideData.push({ ocrLines, lineIndents, linePixelWidths, ocrCharTotal, imgPath });
      } else {
        blockSlideData.push({ ocrLines: [], lineIndents: null, linePixelWidths: null, ocrCharTotal: 0, imgPath: null });
      }
    }

    // ── Split logical lines across slides using OCR visual line counts ──
    // Visual line count per slide is more robust than char count because OCR can
    // miss words entirely (reducing char count) but still detect the right number
    // of lines.
    const logicalLines = block.text.split('\n');
    let parts;

    const totalOcrVisLines = blockSlideData.reduce((sum, sd) => sum + sd.ocrLines.length, 0);

    if (numSlides <= 1 || totalOcrVisLines === 0) {
      // Single slide or no OCR data - use even split
      parts = splitTextBlock(block.text, numSlides);
    } else {
      // Distribute logical lines across slides proportional to OCR visual line counts
      const totalLogical = logicalLines.length;
      const idealPerSlide = blockSlideData.map(sd =>
        (sd.ocrLines.length / totalOcrVisLines) * totalLogical
      );
      // Round using floor + remainder distribution (same as distributeSlots)
      const floors = idealPerSlide.map(v => Math.max(0, Math.floor(v)));
      let deficit = totalLogical - floors.reduce((a, b) => a + b, 0);
      const remainders = idealPerSlide.map((v, i) => v - floors[i]);
      const sortedIdx = blockSlideData.map((_, i) => i)
        .sort((a, b) => remainders[b] - remainders[a]);
      for (let d = 0; d < deficit && d < sortedIdx.length; d++) {
        floors[sortedIdx[d]]++;
      }

      // Assign logical lines to slides
      parts = [];
      let lineIdx = 0;
      for (let si = 0; si < numSlides; si++) {
        const count = Math.min(floors[si], logicalLines.length - lineIdx);
        const slideLines = logicalLines.slice(lineIdx, lineIdx + count);
        parts.push(slideLines.join('\n'));
        lineIdx += count;
      }
      // Safety: append any remaining lines to last slide
      if (lineIdx < logicalLines.length) {
        const remaining = logicalLines.slice(lineIdx).join('\n');
        if (parts.length > 0) {
          parts[parts.length - 1] += (parts[parts.length - 1] ? '\n' : '') + remaining;
        } else {
          parts.push(remaining);
        }
      }
    }

    // ── Align visual lines within each slide ──
    for (let pi = 0; pi < parts.length; pi++) {
      const correctText = parts[pi];
      const sd = blockSlideData[pi];

      if (sd && sd.ocrLines.length > 0) {
        const formatted = alignTextWithOCR(correctText, sd.ocrLines, sd.lineIndents, sd.linePixelWidths);

        if (formatted === correctText) fallbackSlides++;
        else alignedSlides++;

        slideTexts.push(formatted);
      } else {
        slideTexts.push(correctText);
      }

      slideFileIdx++;
    }
  }

  hymn.slideTexts = slideTexts;
  processed++;

  if ([1, 2, 22, 50, 227, 266].includes(hymn.number)) {
    sampleOutput[hymn.number] = slideTexts;
  }

  if (processed % 50 === 0 || processed <= 5) {
    console.log(`Processed ${processed}/${data.length}: Hymn ${hymn.number}`);
  }
}

fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log(`\nDone! ${processed} hymns, ${dirErrors} dir errors.`);
console.log(`Slides: ${alignedSlides} aligned (OCR lines differ from logical), ${fallbackSlides} unchanged.`);
console.log('\n=== Sample output ===');
for (const [num, texts] of Object.entries(sampleOutput)) {
  console.log(`\nHymn ${num} (${texts.length} slides):`);
  texts.forEach((t, i) => {
    console.log(`  Slide ${i + 1}:`);
    t.split('\n').forEach(l => console.log(`    |${l}|`));
  });
}
