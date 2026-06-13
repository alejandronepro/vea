/**
 * Adventist Hymnal
 * ────────────────
 * 613 hymns from the Himnario Adventista with text, timing, and categories.
 */

import hymnalData from './hymnal-data.json';

export interface Hymn {
  number: number;
  title: string;
  category: string;
  stanzas: string[];
  chorus: string | null;
  /** Millisecond timestamps for auto-advance (when to move to next slide) */
  timing: number[] | null;
  /** Total number of slides in the original presentation */
  slides: number | null;
  /** Bible reference, e.g. "Salmos 100:1-5" */
  bibleReference: string | null;
  /** OCR-extracted per-slide text with exact line breaks (one entry per content slide) */
  slideTexts?: string[];
  /** OCR-counted visual line counts per content slide (from original Letra images) */
  slideLineCounts?: number[];
  /** Pre-computed slide allocation per text block (how many slides each stanza/chorus gets) */
  blockSlideAllocation?: number[] | null;
  /**
   * Per-slide block descriptor — overrides the default
   * [stanza0, chorus, stanza1, chorus, ...] block ordering when present.
   * Used for hymns with non-standard structures (intro chorus, missing chorus
   * between some stanzas, double choruses, etc.).
   */
  slideBlocks?: Array<{ type: 'stanza' | 'chorus'; stanzaIndex?: number }>;
}

/** Categories for the Adventist Hymnal */
export const HYMN_CATEGORIES = [
  'Culto',
  'Dios El Padre',
  'Jesucristo',
  'Espíritu Santo',
  'Las Sagradas Escrituras',
  'El Evangelio',
  'La Vida Cristiana',
  'La Iglesia',
  'El Hogar Cristiano',
] as const;

export type HymnCategory = typeof HYMN_CATEGORIES[number];

/** All 613 hymns, imported from the generated JSON data file */
export const hymnal: Hymn[] = hymnalData as Hymn[];

/**
 * Build the slide sequence for a hymn, matching the original presentation format.
 * Stanzas and choruses may be split across multiple slides to align with timing data.
 * Returns an ordered array of { type, content, label } objects.
 */
export interface HymnSlide {
  type: 'title' | 'stanza' | 'chorus';
  /** Text content (stanza text or chorus text; empty for title) */
  content: string;
  /** Display label, e.g. "Title", "1", "1b", "C", "Ca" */
  label: string;
  /** For stanza slides, which original stanza index (0-based) */
  stanzaIndex?: number;
}

/**
 * Split a block of text (newline-separated logical lines) into `n` slide
 * content strings by distributing logical lines evenly.
 *
 * We deliberately do NOT pre-word-wrap here. Word-wrap at render time
 * (via AutoFitText wrap=true + CSS white-space:pre-wrap) is more accurate
 * because it uses the actual rendered font metrics of the presentation
 * canvas — the same approach the original Letra slides used.
 */
function splitTextBlock(text: string, n: number): string[] {
  if (n <= 1) return [text];
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  if (!lines.length) return Array(n).fill('');
  const base = Math.floor(lines.length / n);
  const extra = lines.length % n;
  const slides: string[] = [];
  let idx = 0;
  for (let i = 0; i < n; i++) {
    const count = base + (i < extra ? 1 : 0);
    slides.push(lines.slice(idx, idx + count).join('\n'));
    idx += count;
  }
  return slides;
}

// wrapHymnLine kept for the no-allocation fallback path
function wrapHymnLine(line: string): string[] {
  return [line.trim()].filter(Boolean);
}

/**
 * Distribute `total` slots across `blocks` proportionally by line count,
 * ensuring each block gets at least 1 slot. Uses the largest remainder method.
 */
function distributeSlots(blocks: { lines: number }[], total: number): number[] {
  if (blocks.length === 0) return [];
  const totalLines = blocks.reduce((sum, b) => sum + b.lines, 0);
  if (totalLines === 0) return blocks.map(() => 1);

  // Ideal fractional allocation
  const ideal = blocks.map((b) => Math.max(1, (b.lines / totalLines) * total));
  const floors = ideal.map((v) => Math.floor(v));
  const remainders = ideal.map((v, i) => v - floors[i]);

  let sumFloors = floors.reduce((a, b) => a + b, 0);
  const deficit = total - sumFloors;

  // Distribute remaining slots to blocks with largest fractional remainder
  const indices = blocks.map((_, i) => i).sort((a, b) => remainders[b] - remainders[a]);
  for (let d = 0; d < deficit && d < indices.length; d++) {
    floors[indices[d]]++;
  }

  return floors;
}

export function buildSlideSequence(hymn: Hymn): HymnSlide[] {
  const slides: HymnSlide[] = [];

  // Title slide is always first
  slides.push({ type: 'title', content: '', label: 'Title' });

  // ── Preferred path: per-slide block descriptors (from OCR analysis) ──
  // When `slideBlocks` is present, it specifies exactly which section
  // (chorus or which stanza) each content slide belongs to. This handles
  // hymns with non-standard ordering (intro chorus, etc.) that the rigid
  // [stanza, chorus, stanza, chorus, ...] structure can't represent.
  if (hymn.slideBlocks && hymn.slideBlocks.length > 0 && hymn.slideTexts) {
    for (let i = 0; i < hymn.slideBlocks.length; i++) {
      const sb = hymn.slideBlocks[i];
      const content = hymn.slideTexts[i] ?? '';
      const label = sb.type === 'chorus' ? 'C' : String((sb.stanzaIndex ?? 0) + 1);
      slides.push({
        type: sb.type,
        content,
        label,
        stanzaIndex: sb.stanzaIndex,
      });
    }
    return slides;
  }

  // Total content slides = from timing length, slides field, or blockSlideAllocation sum
  const totalContentSlides: number | null = (() => {
    if (hymn.timing) return hymn.timing.length;
    if (hymn.slides && hymn.slides > 1) return hymn.slides - 1;
    if (hymn.blockSlideAllocation && hymn.blockSlideAllocation.length > 0)
      return hymn.blockSlideAllocation.reduce((a, b) => a + b, 0);
    return null;
  })();

  // Build the ordered list of text blocks: [stanza0, chorus?, stanza1, chorus?, ...]
  type TextBlock = { type: 'stanza' | 'chorus'; text: string; stanzaIndex?: number };
  const textBlocks: TextBlock[] = [];
  for (let i = 0; i < hymn.stanzas.length; i++) {
    textBlocks.push({ type: 'stanza', text: hymn.stanzas[i], stanzaIndex: i });
    if (hymn.chorus) {
      textBlocks.push({ type: 'chorus', text: hymn.chorus });
    }
  }

  if (!totalContentSlides || textBlocks.length === 0) {
    // No allocation data — split each block at ~4 logical lines per slide
    for (const block of textBlocks) {
      const logicalLines = block.text.split('\n').filter((l) => l.trim().length > 0);
      const numSlides = Math.max(1, Math.ceil(logicalLines.length / 4));
      const parts = splitTextBlock(block.text, numSlides);
      for (const part of parts) {
        slides.push({
          type: block.type,
          content: part,
          label: block.type === 'chorus' ? 'C' : String((block.stanzaIndex ?? 0) + 1),
          stanzaIndex: block.stanzaIndex,
        });
      }
    }
    return slides;
  }

  // Use pre-computed block allocation when available, otherwise compute proportionally
  let slotsPerBlock: number[];
  if (
    hymn.blockSlideAllocation &&
    hymn.blockSlideAllocation.length === textBlocks.length &&
    hymn.blockSlideAllocation.reduce((a, b) => a + b, 0) === totalContentSlides
  ) {
    slotsPerBlock = hymn.blockSlideAllocation;
  } else {
    const blockLineInfo = textBlocks.map((b) => ({ lines: b.text.split('\n').length }));
    slotsPerBlock = distributeSlots(blockLineInfo, totalContentSlides);
  }

  // Generate slides. Prefer hymn.slideTexts (extracted from the original Letra
  // images via OCR, so layout matches the source exactly: same line breaks,
  // same indentation, same word-wrap). Fall back to splitTextBlock when an
  // image-derived slide text isn't available.
  let slideIdx = 0;
  for (let bi = 0; bi < textBlocks.length; bi++) {
    const block = textBlocks[bi];
    const numSlides = slotsPerBlock[bi];
    const fallbackParts = splitTextBlock(block.text, numSlides);
    const label = block.type === 'chorus' ? 'C' : String((block.stanzaIndex ?? 0) + 1);

    for (let pi = 0; pi < numSlides; pi++) {
      const content =
        hymn.slideTexts && slideIdx < hymn.slideTexts.length
          ? hymn.slideTexts[slideIdx]
          : (fallbackParts[pi] ?? '');

      slides.push({
        type: block.type,
        content,
        label,
        stanzaIndex: block.stanzaIndex,
      });
      slideIdx++;
    }
  }

  return slides;
}
