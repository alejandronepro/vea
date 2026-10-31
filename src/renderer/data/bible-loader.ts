/**
 * Bible Data Loader
 *
 * Loads Bible data lazily from per-book JSON files stored in public/bibles/.
 * Each version has its own directory with:
 *   - meta.json: version metadata with book names and chapter counts
 *   - {bookIndex}.json: array of chapters, each chapter is an array of verse strings
 *
 * Data is cached in-memory once loaded to avoid repeated network/fs I/O.
 */

// ── Types ──────────────────────────────────────────────────────────

export interface BibleMeta {
  id: string;
  name: string;
  abbreviation: string;
  language: string;
  books: { name: string; chapters: number; verses: number }[];
}

/** chapters[i] = array of verse strings (0-indexed) */
export type BookData = string[][];

// ── Cache ──────────────────────────────────────────────────────────

/** Metadata per version id */
const metaCache = new Map<string, BibleMeta>();

/** Book data — key: "{versionId}:{bookIndex}" */
const bookCache = new Map<string, BookData>();

// ── Available installed versions (matches public/bibles/ directories) ───

export const INSTALLED_VERSIONS = ['kjv', 'rvr1960', 'rvr'] as const;

// ── Helpers ────────────────────────────────────────────────────────

function basePath(versionId: string): string {
  return `${import.meta.env.BASE_URL}bibles/${versionId}`;
}

// ── Public API ─────────────────────────────────────────────────────

/**
 * Load version metadata (chapter counts, book names, etc.)
 */
export async function loadMeta(versionId: string): Promise<BibleMeta> {
  const cached = metaCache.get(versionId);
  if (cached) return cached;

  const resp = await fetch(`${basePath(versionId)}/meta.json`);
  if (!resp.ok) throw new Error(`Failed to load meta for ${versionId}`);
  const meta: BibleMeta = await resp.json();
  metaCache.set(versionId, meta);
  return meta;
}

/**
 * Load all chapters for a specific book (lazy, cached).
 */
export async function loadBook(versionId: string, bookIndex: number): Promise<BookData> {
  const key = `${versionId}:${bookIndex}`;
  const cached = bookCache.get(key);
  if (cached) return cached;

  const resp = await fetch(`${basePath(versionId)}/${bookIndex}.json`);
  if (!resp.ok) throw new Error(`Failed to load book ${bookIndex} for ${versionId}`);
  const data: BookData = await resp.json();
  bookCache.set(key, data);
  return data;
}

/**
 * Get a single chapter's verses.
 * Returns string[] of verse texts (0-indexed, i.e. [0] = verse 1).
 */
export async function getChapter(
  versionId: string,
  bookIndex: number,
  chapterIndex: number
): Promise<string[]> {
  const book = await loadBook(versionId, bookIndex);
  return book[chapterIndex] ?? [];
}

/**
 * Get chapter count for a specific book.
 */
export async function getChapterCount(versionId: string, bookIndex: number): Promise<number> {
  const meta = await loadMeta(versionId);
  return meta.books[bookIndex]?.chapters ?? 0;
}

/**
 * Pre-load metadata for all installed versions for fast UI rendering.
 * Call this at app startup.
 */
export async function preloadAllMeta(): Promise<Map<string, BibleMeta>> {
  const results = await Promise.all(
    INSTALLED_VERSIONS.map(async (id) => {
      try {
        const meta = await loadMeta(id);
        return [id, meta] as const;
      } catch {
        console.warn(`Could not load meta for Bible version: ${id}`);
        return null;
      }
    })
  );

  const map = new Map<string, BibleMeta>();
  for (const result of results) {
    if (result) map.set(result[0], result[1]);
  }
  return map;
}
