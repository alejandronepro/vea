/**
 * Bible text and references.
 *
 * Books live in `public/bibles/<version>/<bookIndex>.json` as an array of
 * chapters, each an array of verse strings. They are fetched on demand and kept
 * in memory — a whole version is far too much to hold up front, and a book is
 * small enough that a second visit should be instant.
 */

// ── Versions ────────────────────────────────────────────────────────────────

export interface BibleVersion {
  id: string;
  name: string;
  label: string;
  language: 'es' | 'en';
}

export const VERSIONS: BibleVersion[] = [
  { id: 'rvr1960', name: 'Reina-Valera 1960', label: 'RVR1960', language: 'es' },
  { id: 'rvr', name: 'Reina-Valera 1909', label: 'RV1909', language: 'es' },
  { id: 'kjv', name: 'King James Version', label: 'KJV', language: 'en' },
];

export function versionById(id: string): BibleVersion | null {
  return VERSIONS.find((v) => v.id === id) ?? null;
}

export function versionLabel(id: string): string {
  return versionById(id)?.label ?? id.toUpperCase();
}

// ── Books ───────────────────────────────────────────────────────────────────

export const BOOKS_ES = [
  'Génesis','Éxodo','Levítico','Números','Deuteronomio','Josué','Jueces','Rut','1 Samuel','2 Samuel',
  '1 Reyes','2 Reyes','1 Crónicas','2 Crónicas','Esdras','Nehemías','Ester','Job','Salmos','Proverbios',
  'Eclesiastés','Cantares','Isaías','Jeremías','Lamentaciones','Ezequiel','Daniel','Oseas','Joel','Amós',
  'Abdías','Jonás','Miqueas','Nahúm','Habacuc','Sofonías','Hageo','Zacarías','Malaquías',
  'Mateo','Marcos','Lucas','Juan','Hechos','Romanos','1 Corintios','2 Corintios','Gálatas','Efesios',
  'Filipenses','Colosenses','1 Tesalonicenses','2 Tesalonicenses','1 Timoteo','2 Timoteo','Tito','Filemón',
  'Hebreos','Santiago','1 Pedro','2 Pedro','1 Juan','2 Juan','3 Juan','Judas','Apocalipsis',
];

export const BOOKS_EN = [
  'Genesis','Exodus','Leviticus','Numbers','Deuteronomy','Joshua','Judges','Ruth','1 Samuel','2 Samuel',
  '1 Kings','2 Kings','1 Chronicles','2 Chronicles','Ezra','Nehemiah','Esther','Job','Psalms','Proverbs',
  'Ecclesiastes','Song of Solomon','Isaiah','Jeremiah','Lamentations','Ezekiel','Daniel','Hosea','Joel','Amos',
  'Obadiah','Jonah','Micah','Nahum','Habakkuk','Zephaniah','Haggai','Zechariah','Malachi',
  'Matthew','Mark','Luke','John','Acts','Romans','1 Corinthians','2 Corinthians','Galatians','Ephesians',
  'Philippians','Colossians','1 Thessalonians','2 Thessalonians','1 Timothy','2 Timothy','Titus','Philemon',
  'Hebrews','James','1 Peter','2 Peter','1 John','2 John','3 John','Jude','Revelation',
];

/** Short forms an operator is likely to type. Index-aligned with the canon. */
const ABBREV_ES = [
  'gn','ex','lv','nm','dt','jos','jue','rt','1s','2s','1r','2r','1cr','2cr','esd','neh','est','job','sal','pr',
  'ec','cnt','is','jer','lm','ez','dn','os','jl','am','abd','jon','miq','nah','hab','sof','hag','zac','mal',
  'mt','mr','lc','jn','hch','ro','1co','2co','ga','ef','fil','col','1ts','2ts','1ti','2ti','tit','flm',
  'he','stg','1p','2p','1jn','2jn','3jn','jud','ap',
];

export const CHAPTER_COUNTS = [
  50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,
  12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,
  28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22,
];

/** Genesis..Malachi are 0..38. */
export const OLD_TESTAMENT_END = 39;

export function bookNames(language: 'es' | 'en'): string[] {
  return language === 'en' ? BOOKS_EN : BOOKS_ES;
}

export function bookName(index: number, language: 'es' | 'en'): string {
  return bookNames(language)[index] ?? '';
}

// ── Reference parsing ───────────────────────────────────────────────────────

export interface BibleRef {
  book: number;
  chapter: number;
  /** 1-based verse numbers, sorted and deduplicated. Empty means whole chapter. */
  verses: number[];
}

/** Stored form: "18:23:1-6". Language-independent, so refs survive a language switch. */
export function encodeRef(ref: BibleRef): string {
  return `${ref.book}:${ref.chapter}:${compactVerses(ref.verses)}`;
}

export function decodeRef(value: string): BibleRef | null {
  const parts = value.split(':');
  if (parts.length < 2) return null;
  const book = parseInt(parts[0], 10);
  const chapter = parseInt(parts[1], 10);
  if (!Number.isInteger(book) || book < 0 || book > 65) return null;
  if (!Number.isInteger(chapter) || chapter < 1) return null;
  return { book, chapter, verses: parseVerses(parts[2] ?? '') };
}

/** Human form: "Salmos 23:1-6". */
export function formatRef(ref: BibleRef, language: 'es' | 'en'): string {
  const name = bookName(ref.book, language);
  const verses = compactVerses(ref.verses);
  return verses ? `${name} ${ref.chapter}:${verses}` : `${name} ${ref.chapter}`;
}

/** "1-4,7" -> [1,2,3,4,7]. Tolerates spaces, reversed ranges and stray separators. */
export function parseVerses(spec: string, max = 176): number[] {
  const out = new Set<number>();
  for (const part of spec.split(/[,;]/)) {
    const piece = part.trim();
    if (!piece) continue;
    const range = /^(\d+)\s*[-–]\s*(\d+)?$/.exec(piece);
    if (range) {
      const start = parseInt(range[1], 10);
      const end = range[2] ? parseInt(range[2], 10) : start;
      const lo = Math.min(start, end);
      const hi = Math.min(Math.max(start, end), max);
      for (let v = Math.max(1, lo); v <= hi; v++) out.add(v);
      continue;
    }
    const single = parseInt(piece, 10);
    if (Number.isInteger(single) && single >= 1 && single <= max) out.add(single);
  }
  return [...out].sort((a, b) => a - b);
}

/** [1,2,3,5] -> "1-3,5". */
export function compactVerses(verses: number[]): string {
  if (verses.length === 0) return '';
  const sorted = [...new Set(verses)].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let end = sorted[0];
  for (let i = 1; i <= sorted.length; i++) {
    if (i < sorted.length && sorted[i] === end + 1) {
      end = sorted[i];
      continue;
    }
    parts.push(start === end ? String(start) : `${start}-${end}`);
    start = end = sorted[i];
  }
  return parts.join(',');
}

/**
 * Parse what the operator typed: "juan 3:16", "Sal 23", "1 co 13:4-7", "jn3:16".
 * Returns null when the book cannot be identified, so the caller can fall back
 * to a full-text search instead of guessing.
 */
export function parseQuery(input: string): BibleRef | null {
  const text = input.trim();
  if (!text) return null;

  const m = /^(.+?)\s*(\d+)(?:\s*[:.\s]\s*([\d,;\s\-–]+))?$/.exec(text);
  if (!m) return null;

  const book = findBook(m[1]);
  if (book === null) return null;

  const chapter = parseInt(m[2], 10);
  const maxChapter = CHAPTER_COUNTS[book] ?? 1;
  if (chapter < 1 || chapter > maxChapter) return null;

  return { book, chapter, verses: m[3] ? parseVerses(m[3]) : [] };
}

function norm(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[.\s]+/g, ' ')
    .trim();
}

/** Match a book by full name (either language), by abbreviation, or by prefix. */
export function findBook(input: string): number | null {
  const q = norm(input);
  if (!q) return null;

  const tables = [BOOKS_ES.map(norm), BOOKS_EN.map(norm)];

  for (const table of tables) {
    const exact = table.indexOf(q);
    if (exact >= 0) return exact;
  }

  const abbrev = ABBREV_ES.indexOf(q.replace(/\s+/g, ''));
  if (abbrev >= 0) return abbrev;

  // Prefix match, but only when it is unambiguous — "jo" must not silently
  // resolve to Job when the operator meant Juan.
  const candidates: number[] = [];
  for (const table of tables) {
    table.forEach((name, index) => {
      if (name.startsWith(q) && !candidates.includes(index)) candidates.push(index);
    });
  }
  return candidates.length === 1 ? candidates[0] : null;
}

// ── Text loading ────────────────────────────────────────────────────────────

export interface BibleMeta {
  id: string;
  name: string;
  abbreviation: string;
  language: string;
  books: { name: string; chapters: number; verses: number }[];
}

type Book = string[][];

const metaCache = new Map<string, Promise<BibleMeta>>();
const bookCache = new Map<string, Promise<Book>>();

function base(versionId: string): string {
  return `${import.meta.env.BASE_URL}bibles/${versionId}`;
}

export function loadMeta(versionId: string): Promise<BibleMeta> {
  let pending = metaCache.get(versionId);
  if (!pending) {
    pending = fetch(`${base(versionId)}/meta.json`).then((r) => {
      if (!r.ok) throw new Error(`No se pudo cargar ${versionId}`);
      return r.json() as Promise<BibleMeta>;
    });
    // A failed fetch must not poison the cache forever.
    pending.catch(() => metaCache.delete(versionId));
    metaCache.set(versionId, pending);
  }
  return pending;
}

/**
 * The KJV source marks translator-supplied words with braces ("{was}") and
 * carries marginal notes in braces too ("{grass: Heb. tender grass}"). Neither
 * belongs on a projector: notes go, supplied words stay as plain text.
 */
export function cleanVerse(text: string): string {
  if (!text.includes('{')) return text;
  return text
    .replace(/\s*\{[^{}]*:[^{}]*\}/g, '')
    .replace(/\{([^{}]*)\}/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function cleanBook(book: Book): Book {
  return book.map((chapter) => chapter.map(cleanVerse));
}

export function loadBook(versionId: string, book: number): Promise<Book> {
  const key = `${versionId}:${book}`;
  let pending = bookCache.get(key);
  if (!pending) {
    pending = fetch(`${base(versionId)}/${book}.json`).then((r) => {
      if (!r.ok) throw new Error(`No se pudo cargar el libro ${book}`);
      return (r.json() as Promise<Book>).then(cleanBook);
    });
    pending.catch(() => bookCache.delete(key));
    bookCache.set(key, pending);
  }
  return pending;
}

/** Verses of one chapter, 0-indexed (so `[0]` is verse 1). Never throws. */
export async function loadChapter(
  versionId: string,
  book: number,
  chapter: number,
): Promise<string[]> {
  try {
    const data = await loadBook(versionId, book);
    return data[chapter - 1] ?? [];
  } catch {
    return [];
  }
}

// ── Full-text search ────────────────────────────────────────────────────────

export interface VerseHit {
  book: number;
  chapter: number;
  verse: number;
  text: string;
}

/**
 * Scan a version for a phrase. Books are fetched as the scan reaches them and
 * the search stops at `limit`, so a common word does not pull all 66 files.
 * `signal` lets the caller abandon a scan when the operator keeps typing.
 */
export async function searchText(
  versionId: string,
  query: string,
  limit = 60,
  signal?: AbortSignal,
): Promise<VerseHit[]> {
  const q = norm(query);
  if (q.length < 3) return [];

  const hits: VerseHit[] = [];
  for (let book = 0; book < 66; book++) {
    if (signal?.aborted) return hits;
    let data: Book;
    try {
      data = await loadBook(versionId, book);
    } catch {
      continue;
    }
    for (let c = 0; c < data.length; c++) {
      const chapter = data[c];
      for (let v = 0; v < chapter.length; v++) {
        if (norm(chapter[v]).includes(q)) {
          hits.push({ book, chapter: c + 1, verse: v + 1, text: chapter[v] });
          if (hits.length >= limit) return hits;
        }
      }
    }
  }
  return hits;
}

/** Unicode superscript, for numbering verses inside a multi-verse slide. */
export function superscript(n: number): string {
  const glyphs = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  return String(n)
    .split('')
    .map((d) => glyphs[Number(d)] ?? d)
    .join('');
}

// ── References in free text ─────────────────────────────────────────────────

/** "Primera de", "1ra", "I", "San"… in front of a book name. */
const ORDINALS: Record<string, string> = {
  '1': '1', '1a': '1', '1ra': '1', '1era': '1', '1o': '1', '1º': '1', '1ª': '1', i: '1', primera: '1', primer: '1', primero: '1', first: '1',
  '2': '2', '2a': '2', '2da': '2', '2o': '2', '2º': '2', '2ª': '2', ii: '2', segunda: '2', segundo: '2', second: '2',
  '3': '3', '3a': '3', '3ra': '3', '3era': '3', '3o': '3', '3º': '3', '3ª': '3', iii: '3', tercera: '3', tercero: '3', third: '3',
};

/**
 * A book name as it appears in running text. Stricter than `findBook`: a
 * two-letter word only counts when it is a known abbreviation, so "la 3" or
 * "a 2" in a sentence are not read as Lamentaciones or Amós.
 */
function bookInText(word: string): number | null {
  const q = norm(word);
  if (!q) return null;
  for (const table of [BOOKS_ES, BOOKS_EN]) {
    const exact = table.map(norm).indexOf(q);
    if (exact >= 0) return exact;
  }
  const abbrev = ABBREV_ES.indexOf(q.replace(/\s+/g, ''));
  if (abbrev >= 0) return abbrev;
  const bare = q.replace(/^\d\s*/, '');
  if (bare.length < 3) return null;
  return findBook(q);
}

const LETTERS = 'A-Za-zÀ-ÖØ-öø-ÿ';
const VERSE_LIST = String.raw`\d{1,3}(?:\s*[-–]\s*\d{1,3})?(?:\s*,\s*\d{1,3}(?:\s*[-–]\s*\d{1,3})?)*`;
const REFERENCE = new RegExp(
  String.raw`(?:\b(1|2|3|1a|1ra|1era|2a|2da|3a|3ra|3era|1o|2o|3o|1º|2º|3º|1ª|2ª|3ª|i{1,3}|primer[ao]?|segund[ao]|tercer[ao]|first|second|third)\.?\s*(?:(?:de|a|of)\s+(?:(?:los|las|el|la|the)\s+)?)?)?` +
    String.raw`(?:\b(?:san|santo|st)\.?\s+)?` +
    String.raw`\b([${LETTERS}]{2,}(?:\s+de\s+los\s+[${LETTERS}]+)?)\.?\s*` +
    String.raw`(\d{1,3})(?:\s*[:.]\s*(${VERSE_LIST}))?`,
  'giu',
);
/** "; 4:12" after a reference: another passage in the same book. */
const SAME_BOOK = new RegExp(String.raw`^\s*;\s*(\d{1,3})\s*:\s*(${VERSE_LIST})`, 'u');

export interface FoundReference {
  ref: BibleRef;
  /** The words as they were written, for the list the operator checks. */
  text: string;
}

/**
 * Every Bible reference in a sermon outline, in the order they appear, each
 * once: "Juan 3:16", "1 Co. 13:4-7", "Primera de Juan 1:9", "Sal 23",
 * "Hechos 2:38; 4:12". A chapter without verses only counts with a full book
 * name or a known abbreviation, so ordinary numbers in a sentence stay put.
 */
export function findReferences(input: string): FoundReference[] {
  const found: FoundReference[] = [];
  const seen = new Set<string>();
  const add = (ref: BibleRef, text: string) => {
    const key = encodeRef(ref);
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ ref, text: text.trim().replace(/\s+/g, ' ') });
  };

  REFERENCE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = REFERENCE.exec(input))) {
    const [whole, ordinal, word, chapterText, verseText] = m;
    const prefix = ordinal ? ORDINALS[ordinal.toLowerCase()] : undefined;
    if (ordinal && !prefix) continue;
    // "Cantar de los Cantares" → the name without its tail is still the book.
    const name = word.replace(/\s+de\s+los\s+\S+$/i, '');
    let book = bookInText(prefix ? `${prefix} ${word}` : word);
    if (book === null && name !== word) book = bookInText(prefix ? `${prefix} ${name}` : name);
    // "I" or "a" read as an ordinal may just be a word before the book.
    if (book === null && prefix) book = bookInText(word);
    if (book === null) {
      // Step past the word only, so "en Juan 3:16" can still match from "Juan".
      REFERENCE.lastIndex = m.index + Math.max(1, whole.indexOf(word) + 1);
      continue;
    }

    const chapter = parseInt(chapterText, 10);
    if (chapter < 1 || chapter > (CHAPTER_COUNTS[book] ?? 1)) continue;
    let verseSpec = verseText;
    let text = whole;
    // "Romanos 8:28, 2 Corintios 5:17": the "2" belongs to the next book.
    const after = input.slice(m.index + whole.length);
    const tail = verseSpec ? /,\s*([123])$/.exec(verseSpec) : null;
    if (tail && /^\s*(?:ra|da|era|a|o|º|ª)?\.?\s*(?:de\s+)?[A-ZÁÉÍÓÚÑ]/.test(after)) {
      verseSpec = verseSpec.slice(0, tail.index);
      text = whole.slice(0, whole.length - tail[0].length);
      REFERENCE.lastIndex = m.index + text.length;
    }
    const verses = verseSpec ? parseVerses(verseSpec) : [];
    // Whole chapters need a clearly-named book: "Hay 3" is not a reference.
    if (!verseText && norm(word).replace(/^\d\s*/, '').length < 2) continue;
    add({ book, chapter, verses }, text);

    let rest = input.slice(REFERENCE.lastIndex);
    let more: RegExpExecArray | null;
    while ((more = SAME_BOOK.exec(rest))) {
      const next = parseInt(more[1], 10);
      if (next >= 1 && next <= (CHAPTER_COUNTS[book] ?? 1)) {
        add({ book, chapter: next, verses: parseVerses(more[2]) }, `${bookName(book, 'es')} ${more[1]}:${more[2]}`);
      }
      REFERENCE.lastIndex += more[0].length;
      rest = rest.slice(more[0].length);
    }
  }
  return found;
}
