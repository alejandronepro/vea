#!/usr/bin/env node
 * Reina-Valera 1960 is fetched separately by scripts/fetch-rvr1960.py (no Node needed).
 *
/**
 * Fetch Bible data from CDN and split into per-book JSON files.
 *
 * Sources: https://github.com/thiagobodruk/bible
 * Format: Array of 66 book objects with { abbrev, name, chapters: string[][] }
 *
 * Output:
 *   public/bibles/{versionId}/{bookIndex}.json  — chapters array for one book
 *   public/bibles/{versionId}/meta.json         — version metadata + per-book chapter counts
 */

import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const PUBLIC_DIR = join(ROOT, 'public', 'bibles');

const VERSIONS = [
  {
    id: 'kjv',
    name: 'King James Version',
    abbreviation: 'KJV',
    language: 'en',
    url: 'https://cdn.jsdelivr.net/gh/thiagobodruk/bible@master/json/en_kjv.json',
  },
  {
    id: 'rvr',
    name: 'Reina-Valera 1909',
    abbreviation: 'RV1909',
    language: 'es',
    url: 'https://cdn.jsdelivr.net/gh/thiagobodruk/bible@master/json/es_rvr.json',
  },
];

async function fetchVersion(version) {
  console.log(`\n📖 Fetching ${version.name} (${version.id})…`);
  const res = await fetch(version.url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${version.url}`);

  const books = await res.json();
  console.log(`   Received ${books.length} books`);

  const outDir = join(PUBLIC_DIR, version.id);
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

  const meta = {
    id: version.id,
    name: version.name,
    abbreviation: version.abbreviation,
    language: version.language,
    books: [],
  };

  let totalVerses = 0;

  for (let i = 0; i < books.length; i++) {
    const book = books[i];
    const chapters = book.chapters; // string[][]
    const verseCount = chapters.reduce((sum, ch) => sum + ch.length, 0);
    totalVerses += verseCount;

    meta.books.push({
      name: book.name,
      chapters: chapters.length,
      verses: verseCount,
    });

    // Write per-book file: just the chapters array
    const bookPath = join(outDir, `${i}.json`);
    writeFileSync(bookPath, JSON.stringify(chapters));
    process.stdout.write(`   ✓ ${String(i + 1).padStart(2)}/${books.length} ${book.name} — ${chapters.length} ch, ${verseCount} vv\r`);
  }

  // Write metadata
  const metaPath = join(outDir, 'meta.json');
  writeFileSync(metaPath, JSON.stringify(meta, null, 2));

  console.log(`\n   ✅ ${version.name}: ${books.length} books, ${totalVerses.toLocaleString()} total verses`);
  console.log(`   📁 Saved to ${outDir}`);
}

async function main() {
  console.log('🔥 Vea Bible Data Fetcher');
  console.log('========================');

  for (const version of VERSIONS) {
    await fetchVersion(version);
  }

  console.log('\n🎉 Done! Bible data ready in public/bibles/');
}

main().catch((err) => {
  console.error('❌ Error:', err.message);
  process.exit(1);
});
