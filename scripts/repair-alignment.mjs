#!/usr/bin/env node
/**
 * repair-alignment.mjs — re-derive per-line timing for hymns whose forced alignment
 * COLLAPSED (see alignment-audit), using the free-ASR WORD timestamps (which captured
 * the full singing in order). Overwrites scripts/alignment/<NNN>.json with corrected
 * line times; backs up originals to scripts/alignment-orig/.
 *
 * Method per hymn:
 *   - authoritative sung-order lines  : scripts/alignment/sequences/<NNN>.json
 *   - ASR words (need word timestamps): scripts/asr/<NNN>.json  (run transcribe --words)
 *   - LCS-align authoritative tokens -> ASR word tokens; each matched token takes that
 *     word's start/end. Per line: start=first matched, end=last matched. Lines with no
 *     match are interpolated between timed neighbors. Enforce strictly-increasing starts.
 *   - Fallback (too few matches): even-spread lines across [firstStart, decoded audio end].
 *
 * Usage:
 *   node scripts/repair-alignment.mjs 425 480 72        # specific hymns
 *   node scripts/repair-alignment.mjs --severe-moderate # all audit SEVERE+MODERATE (excl 613)
 *   add --dry-run to print results without writing.
 */
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALIGN_DIR = path.join(ROOT, 'scripts', 'alignment');
const SEQ_DIR = path.join(ALIGN_DIR, 'sequences');
const ASR_DIR = path.join(ROOT, 'scripts', 'asr');
const ORIG_DIR = path.join(ROOT, 'scripts', 'alignment-orig');
const AUDIT = path.join(ROOT, 'scripts', 'alignment-audit.json');
const AUDIO_DIR = path.join(ROOT, 'assets', 'hymnal-audio', 'cantado');
const REPORT = path.join(ROOT, 'scripts', 'repair-report.json');
const pad3 = (n) => String(n).padStart(3, '0');
const MIN_GAP = 0.3; // s — minimum spacing between consecutive line starts

const tok = (s) =>
  String(s || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);

/** LCS backtrace over token arrays a (auth) and b (asr); returns matched pairs [ai,bi]. */
function lcsPairs(a, b) {
  const m = a.length, n = b.length;
  const L = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const pairs = [];
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) { pairs.push([i, j]); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

function decodedDuration(n) {
  try {
    const out = execSync(`ffmpeg -i "${path.join(AUDIO_DIR, pad3(n) + '.mp3')}" -f null - 2>&1 | tr '\\r' '\\n' | grep -oE 'time=[0-9:.]+' | tail -1`, { encoding: 'utf-8', shell: '/bin/bash' });
    const t = out.trim().replace('time=', '');
    const [h, m, s] = t.split(':').map(parseFloat);
    return (h * 3600 + m * 60 + s) || null;
  } catch { return null; }
}

function repairHymn(n) {
  const seqPath = path.join(SEQ_DIR, `${pad3(n)}.json`);
  const asrPath = path.join(ASR_DIR, `${pad3(n)}.json`);
  if (!fs.existsSync(seqPath) || !fs.existsSync(asrPath)) return { number: n, status: 'missing-input' };
  const seq = JSON.parse(fs.readFileSync(seqPath, 'utf-8'));
  const asr = JSON.parse(fs.readFileSync(asrPath, 'utf-8'));
  const words = (asr.words || []).filter((w) => w.start != null);
  if (!words.length) return { number: n, status: 'no-asr-words' };

  // Strip the leading spoken subtitle-channel credit some recordings have ("...canal de
  // subtítulos ... Iglesia de Jesucristo de los Santos de los Últimos Días"), which would
  // otherwise pull the first hymn lines onto the credit's common words (de/la/los).
  const deAccent = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  const CREDIT = new Set(['subtitulos', 'canal', 'jesucristo', 'iglesia', 'ultimos']);
  let creditEnd = -1;
  for (let i = 0; i < words.length && words[i].start <= 50; i++) {
    if (CREDIT.has(deAccent((tok(words[i].word)[0] || '')))) creditEnd = i;
  }
  const awords = creditEnd >= 0 ? words.slice(creditEnd + 1) : words;

  // Flatten authoritative tokens with their line index.
  const authTokens = [], tokLine = [];
  seq.lines.forEach((l, li) => tok(l.text).forEach((t) => { authTokens.push(t); tokLine.push(li); }));
  const asrTokens = awords.map((w) => tok(w.word)[0] || '');

  const pairs = lcsPairs(authTokens, asrTokens);
  // Per line: collect matched word times.
  const lineStart = new Array(seq.lines.length).fill(null);
  const lineEnd = new Array(seq.lines.length).fill(null);
  for (const [ai, bi] of pairs) {
    const li = tokLine[ai], w = awords[bi];
    if (lineStart[li] == null || w.start < lineStart[li]) lineStart[li] = w.start;
    if (lineEnd[li] == null || w.end > lineEnd[li]) lineEnd[li] = w.end;
  }
  const matched = lineStart.filter((s) => s != null).length;
  const matchFrac = matched / seq.lines.length;

  let fallback = false;
  if (matchFrac < 0.5) {
    // Even-spread across [firstTimed or 5s, audio end].
    fallback = true;
    const dur = decodedDuration(n) || (awords[awords.length - 1].end + 2);
    const firstTimed = lineStart.find((s) => s != null) ?? Math.min(5, dur * 0.05);
    for (let i = 0; i < seq.lines.length; i++) {
      lineStart[i] = firstTimed + (dur - firstTimed) * (i / seq.lines.length);
      lineEnd[i] = firstTimed + (dur - firstTimed) * ((i + 1) / seq.lines.length);
    }
  } else {
    // Typical seconds-per-line from matched lines (for backing off un-anchored ends).
    const m = lineStart.map((s, i) => (s != null ? { i, s } : null)).filter(Boolean);
    const diffs = [];
    for (let k = 1; k < m.length; k++) diffs.push((m[k].s - m[k - 1].s) / (m[k].i - m[k - 1].i));
    diffs.sort((a, b) => a - b);
    const est = diffs.length ? Math.min(8, Math.max(2, diffs[diffs.length >> 1])) : 5;
    const floor = awords.length ? awords[0].start : 0; // first real sung word (after credit)

    for (let i = 0; i < lineStart.length; i++) {
      if (lineStart[i] != null) continue;
      let p = i - 1; while (p >= 0 && lineStart[p] == null) p--;
      let q = i + 1; while (q < lineStart.length && lineStart[q] == null) q++;
      if (p >= 0 && q < lineStart.length) {
        lineStart[i] = lineStart[p] + (lineStart[q] - lineStart[p]) * (i - p) / (q - p); // interior
      } else if (q < lineStart.length) {
        lineStart[i] = lineStart[q] - (q - i) * est;   // leading: back off from first matched
      } else if (p >= 0) {
        lineStart[i] = lineStart[p] + (i - p) * est;   // trailing: forward from last matched
      } else {
        lineStart[i] = floor + i * est;
      }
      if (lineStart[i] < floor) lineStart[i] = floor;
    }
  }

  // Enforce strictly-increasing starts with a min gap; keep ends sane.
  for (let i = 1; i < lineStart.length; i++) {
    if (lineStart[i] <= lineStart[i - 1] + MIN_GAP) lineStart[i] = lineStart[i - 1] + MIN_GAP;
  }
  const outLines = seq.lines.map((l, i) => ({
    idx: i, text: l.text,
    start: +lineStart[i].toFixed(3),
    end: +(lineEnd[i] != null && lineEnd[i] > lineStart[i] ? lineEnd[i] : lineStart[i] + 1).toFixed(3),
  }));

  return {
    number: n, status: fallback ? 'fallback-even-spread' : 'repaired',
    matchFrac: +matchFrac.toFixed(2),
    out: { number: n, audioDuration: outLines[outLines.length - 1].end, model: asr.model, repaired: true, lines: outLines },
  };
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  let nums = args.filter((a) => /^\d+$/.test(a)).map(Number);
  if (args.includes('--severe-moderate')) {
    const audit = JSON.parse(fs.readFileSync(AUDIT, 'utf-8'));
    nums = audit.flagged.filter((x) => x.longestRun >= 4 && x.number !== 613).map((x) => x.number);
  }
  if (!nums.length) { console.error('No hymn numbers (or --severe-moderate).'); process.exit(1); }

  if (!dryRun) fs.mkdirSync(ORIG_DIR, { recursive: true });
  const report = { generatedAt: new Date().toISOString(), repaired: [], fallback: [], failed: [] };

  for (const n of nums) {
    const r = repairHymn(n);
    if (r.status === 'missing-input' || r.status === 'no-asr-words') { report.failed.push({ number: n, status: r.status }); console.log(`#${n}: ${r.status}`); continue; }
    if (!dryRun) {
      const orig = path.join(ORIG_DIR, `${pad3(n)}.json`);
      if (!fs.existsSync(orig)) fs.copyFileSync(path.join(ALIGN_DIR, `${pad3(n)}.json`), orig);
      fs.writeFileSync(path.join(ALIGN_DIR, `${pad3(n)}.json`), JSON.stringify(r.out, null, 2) + '\n');
    }
    (r.status === 'fallback-even-spread' ? report.fallback : report.repaired).push(n);
    const s = r.out.lines.map((l) => l.start.toFixed(0));
    console.log(`#${n}: ${r.status} (match ${r.matchFrac}) starts: ${s.join(',')}`);
  }

  if (!dryRun) fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n');
  console.log(`\nrepaired=${report.repaired.length} fallback=${report.fallback.length} failed=${report.failed.length}${dryRun ? ' (dry-run)' : ''}`);
}

main();
