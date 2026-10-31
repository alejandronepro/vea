/**
 * Bible metadata, book lists, and version definitions.
 *
 * Full Bible text is loaded lazily via the bible-loader module
 * from per-book JSON files in public/bibles/.
 */

export interface BibleVersion {
  id: string;
  name: string;
  abbreviation: string;
  language: string;
}

export const BIBLE_VERSIONS: BibleVersion[] = [
  { id: 'kjv', name: 'King James Version', abbreviation: 'KJV', language: 'en' },
  { id: 'rvr1960', name: 'Reina-Valera 1960', abbreviation: 'RVR1960', language: 'es' },
  { id: 'rvr', name: 'Reina-Valera 1909', abbreviation: 'RV1909', language: 'es' },
];

export const BIBLE_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
];

export const BIBLE_BOOKS_EN = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy',
  'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
  '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles',
  'Ezra', 'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
  'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah',
  'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel',
  'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk',
  'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
  'Matthew', 'Mark', 'Luke', 'John', 'Acts',
  'Romans', '1 Corinthians', '2 Corinthians', 'Galatians',
  'Ephesians', 'Philippians', 'Colossians',
  '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy',
  'Titus', 'Philemon', 'Hebrews', 'James',
  '1 Peter', '2 Peter', '1 John', '2 John', '3 John',
  'Jude', 'Revelation',
];

export const BIBLE_BOOKS_ES = [
  'Génesis', 'Éxodo', 'Levítico', 'Números', 'Deuteronomio',
  'Josué', 'Jueces', 'Rut', '1 Samuel', '2 Samuel',
  '1 Reyes', '2 Reyes', '1 Crónicas', '2 Crónicas',
  'Esdras', 'Nehemías', 'Ester', 'Job', 'Salmos', 'Proverbios',
  'Eclesiastés', 'Cantares', 'Isaías', 'Jeremías',
  'Lamentaciones', 'Ezequiel', 'Daniel', 'Oseas', 'Joel',
  'Amós', 'Abdías', 'Jonás', 'Miqueas', 'Nahúm', 'Habacuc',
  'Sofonías', 'Hageo', 'Zacarías', 'Malaquías',
  'Mateo', 'Marcos', 'Lucas', 'Juan', 'Hechos',
  'Romanos', '1 Corintios', '2 Corintios', 'Gálatas',
  'Efesios', 'Filipenses', 'Colosenses',
  '1 Tesalonicenses', '2 Tesalonicenses', '1 Timoteo', '2 Timoteo',
  'Tito', 'Filemón', 'Hebreos', 'Santiago',
  '1 Pedro', '2 Pedro', '1 Juan', '2 Juan', '3 Juan',
  'Judas', 'Apocalipsis',
];

/** @deprecated Use BIBLE_BOOKS_EN instead */
export const BIBLE_BOOKS = BIBLE_BOOKS_EN;

/**
 * Return the localised book-name list for the given app language code.
 */
export function getBookNames(lang: string): string[] {
  return lang === 'es' ? BIBLE_BOOKS_ES : BIBLE_BOOKS_EN;
}

/**
 * Given a localised book name, return its 0-based index in the canonical list.
 * Searches both EN and ES arrays so lookups work regardless of display language.
 */
export function getBookIndex(name: string): number {
  const idx = BIBLE_BOOKS_EN.indexOf(name);
  if (idx >= 0) return idx;
  return BIBLE_BOOKS_ES.indexOf(name);
}

/**
 * Chapter counts for each of the 66 books (standard Protestant canon).
 * Used for UI rendering before async metadata loads.
 */
export const CHAPTER_COUNTS = [
  50, 40, 27, 36, 34, 24, 21, 4, 31, 24,   // Gen–2Sam
  22, 25, 29, 36, 10, 13, 10, 42, 150, 31,  // 1Ki–Prov
  12, 8, 66, 52, 5, 48, 12, 14, 3, 9,       // Ecc–Amos
  1, 4, 7, 3, 3, 3, 2, 14, 4,               // Ob–Mal
  28, 16, 24, 21, 28,                        // Matt–Acts
  16, 16, 13, 6, 6, 4, 4,                    // Rom–Col
  5, 3, 6, 4, 3, 1, 13, 5,                   // 1Th–James
  5, 3, 5, 1, 1, 1, 22,                      // 1Pet-Rev
];
