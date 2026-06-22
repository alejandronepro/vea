#!/usr/bin/env node
/**
 * detect-text-gaps.mjs
 *
 * Diffs the ASR transcript of the sung audio (scripts/asr/<NNN>.json) against the
 * authoritative text (stanzas/chorus, in slideBlocks performance order) to flag where
 * the .txt is likely MISSING words (e.g. "Amén") or has typos. REPORT ONLY — no data
 * changes. Also cross-checks the hand-extracted hymns (scripts/extracted/<NNN>.json)
 * which are ground truth where available.
 *
 * Tiers:
 *   A trailing-insertion : ASR tokens after the last matched authoritative token
 *                          (content sung after the song's last text line)
 *   B keyword            : amén/aleluya-type tokens in ASR but not the text
 *   C typo               : aligned substitution, ASR<->text edit distance <=2
 *   X extracted-confirmed: from the 115 hand-transcribed (image) vs .txt diff (reliable)
 *
 * Usage:
 *   node scripts/detect-text-gaps.mjs 45 13 76 91 101
 *   node scripts/detect-text-gaps.mjs --all
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DATA_FILE = path.join(ROOT, 'src', 'renderer', 'data', 'hymnal-data.json');
const ASR_DIR = path.join(__dirname, 'asr');
const EXTRACTED_DIR = path.join(__dirname, 'extracted');
const REPORT_FILE = path.join(__dirname, 'text-gap-report.json');

const pad3 = (n) => String(n).padStart(3, '0');
const KEYWORDS = new Set(['amen', 'amén', 'aleluya', 'aleluyah', 'hallelujah']);

/** Tokenize: lowercase, NFC, strip punctuation/markup, keep accented letters + digits. */
function tokenize(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[*\t]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function editDistance(a, b) {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
  return d[m][n];
}

/** LCS backtrace producing an op list over (auth=a, asr=b). */
function diffOps(a, b) {
  const m = a.length, n = b.length;
  const L = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = [];
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) { ops.push({ op: 'eq', a: a[i], b: b[j], i, j }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) { ops.push({ op: 'del', a: a[i], i }); i++; }
    else { ops.push({ op: 'ins', b: b[j], j }); j++; }
  }
  while (i < m) { ops.push({ op: 'del', a: a[i], i }); i++; }
  while (j < n) { ops.push({ op: 'ins', b: b[j], j }); j++; }
  return ops;
}

/** Authoritative tokens in slideBlocks performance order (repeats aligned to audio). */
function authPerformanceTokens(h) {
  const runs = [];
  for (const sb of h.slideBlocks || []) {
    const key = sb.type === 'chorus' ? 'C' : 's' + sb.stanzaIndex;
    const last = runs[runs.length - 1];
    if (last && last.key === key) continue;
    runs.push({ key, type: sb.type, stanzaIndex: sb.stanzaIndex });
  }
  // If no slideBlocks, fall back to stanzas+chorus once.
  const parts = [];
  if (runs.length) {
    for (const r of runs) parts.push(r.type === 'chorus' ? h.chorus : h.stanzas?.[r.stanzaIndex]);
  } else {
    parts.push(...(h.stanzas || []), h.chorus);
  }
  return tokenize(parts.filter(Boolean).join(' '));
}

/** Ground-truth diff from a hand-extracted file, if present. Returns extra image
 *  tokens not in authoritative text (reliable missing-word/typo signal). */
function extractedExtras(num, h) {
  const p = path.join(EXTRACTED_DIR, `${pad3(num)}.json`);
  if (!fs.existsSync(p)) return null;
  const ex = JSON.parse(fs.readFileSync(p, 'utf-8'));
  const imgTokens = [];
  for (const s of ex.slides || []) for (const l of s.lines || []) imgTokens.push(...tokenize(l.text));
  const authSet = new Set(tokenize((h.stanzas || []).join(' ') + ' ' + (h.chorus || '')));
  const extra = [...new Set(imgTokens.filter((t) => !authSet.has(t) && t.length >= 2))];
  return extra;
}

function main() {
  const args = process.argv.slice(2);
  const all = args.includes('--all');
  const onlyNums = args.filter((a) => /^\d+$/.test(a)).map(Number);

  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
  const byNumber = new Map(data.map((h) => [h.number, h]));

  let nums;
  if (all) {
    nums = fs.existsSync(ASR_DIR)
      ? fs.readdirSync(ASR_DIR).filter((f) => /^\d+\.json$/.test(f)).map((f) => parseInt(f, 10)).sort((a, b) => a - b)
      : [];
  } else nums = onlyNums;
  if (!nums.length) { console.error('No ASR files / numbers. Run transcribe-audio.py first, or pass numbers.'); process.exit(1); }

  const report = { generatedAt: new Date().toISOString(), hymns: [] };

  for (const n of nums) {
    const h = byNumber.get(n);
    if (!h) continue;
    const asrPath = path.join(ASR_DIR, `${pad3(n)}.json`);
    if (!fs.existsSync(asrPath)) continue;
    const asr = JSON.parse(fs.readFileSync(asrPath, 'utf-8'));

    const auth = authPerformanceTokens(h);
    const said = tokenize(asr.text);
    const authSet = new Set(auth);
    const ops = diffOps(auth, said);

    // Tier A: trailing insertions — ASR tokens after the last 'eq' op.
    let lastEq = -1;
    ops.forEach((o, k) => { if (o.op === 'eq') lastEq = k; });
    const trailing = ops.slice(lastEq + 1).filter((o) => o.op === 'ins' && o.b.length >= 2).map((o) => o.b);

    // Tier B: keyword insertions anywhere not in the text.
    const keywords = [...new Set(said.filter((t) => KEYWORDS.has(t) && !authSet.has(t)))];

    // Tier C: substitutions (del immediately followed by ins) with small edit distance.
    const typos = [];
    for (let k = 0; k < ops.length - 1; k++) {
      if (ops[k].op === 'del' && ops[k + 1].op === 'ins') {
        const a = ops[k].a, b = ops[k + 1].b;
        if (a.length >= 3 && b.length >= 3 && editDistance(a, b) <= 2 && a !== b) {
          typos.push({ text: a, sung: b });
        }
      }
    }

    const extracted = extractedExtras(n, h); // reliable where available

    if (trailing.length || keywords.length || typos.length || (extracted && extracted.length)) {
      report.hymns.push({
        number: n,
        title: h.title,
        extractedConfirmed: extracted && extracted.length ? extracted : undefined,
        trailingInsertions: trailing.length ? [...new Set(trailing)] : undefined,
        keywordInsertions: keywords.length ? keywords : undefined,
        likelyTypos: typos.length ? typos.slice(0, 8) : undefined,
      });
    }
  }

  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2) + '\n', 'utf-8');

  // Console summary, prioritized.
  const withKw = report.hymns.filter((x) => x.keywordInsertions || (x.extractedConfirmed || []).some((t) => KEYWORDS.has(t)));
  const withTrail = report.hymns.filter((x) => x.trailingInsertions);
  console.log(`Scanned ${nums.length} hymn(s). Flagged ${report.hymns.length}.`);
  console.log(`\n== Tier B keyword (Amén/Aleluya missing) — ${withKw.length} ==`);
  for (const x of withKw) console.log(`  #${x.number} ${x.title}: ${JSON.stringify(x.keywordInsertions || x.extractedConfirmed)}`);
  console.log(`\n== Tier A trailing sung content (top 25 of ${withTrail.length}) ==`);
  for (const x of withTrail.slice(0, 25)) console.log(`  #${x.number} ${x.title}: ${JSON.stringify(x.trailingInsertions)}`);
  console.log(`\nFull report: ${path.relative(ROOT, REPORT_FILE)}`);
}

main();
