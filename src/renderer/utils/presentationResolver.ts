import type { PresentationPayload } from '../../shared/types';
import type { ViewItem } from '../data/views';
import { hymnal, buildSlideSequence } from '../data/hymnal';
import { BIBLE_BOOKS, BIBLE_VERSIONS } from '../data/bible';
import { getChapter } from '../data/bible-loader';
import { parseVerseRange, toSuperscript } from './bibleUtils';

export async function resolvePresentationPayload(
  item: ViewItem,
  sub: number
): Promise<PresentationPayload | null> {
  if (item.type === 'hymn') {
    const hymnNum = parseInt(item.ref, 10);
    const hymn = hymnal.find((h) => h.number === hymnNum);
    if (hymn) {
      const slides = buildSlideSequence(hymn);
      const slideIdx = Math.max(0, Math.min(sub, slides.length - 1));
      const slide = slides[slideIdx];
      return {
        type: 'hymn',
        data: {
          number: hymn.number,
          title: hymn.title,
          bibleReference: hymn.bibleReference || null,
          content: slide.content,
          slideType: slide.type,
          slideLabel: slide.label,
          slideIndex: slideIdx,
          mode: 'lyrics',
        },
      };
    }
  }

  if (item.type === 'bible') {
    const refMatch = item.ref?.match(/^(.+?)\s+(\d+):(.+)$/);
    const versionsMatch = item.label?.match(/\(([^)]+)\)$/);
    if (refMatch) {
      const [, bookName, chapStr, verseSpec] = refMatch;
      const bookIdx = BIBLE_BOOKS.findIndex(
        (b) => b.toLowerCase() === bookName.toLowerCase()
      );
      const chapterIdx = parseInt(chapStr, 10) - 1;
      const versionIds = versionsMatch
        ? versionsMatch[1].toLowerCase().split('/')
        : BIBLE_VERSIONS.map((v) => v.id);

      if (bookIdx >= 0 && chapterIdx >= 0) {
        try {
          const chapterResults = await Promise.all(
            versionIds.map(async (vid) => {
              try {
                const verses = await getChapter(vid, bookIdx, chapterIdx);
                return {
                  vid,
                  versionName: BIBLE_VERSIONS.find((v) => v.id === vid)?.abbreviation || vid.toUpperCase(),
                  verses,
                };
              } catch {
                return { vid, versionName: vid.toUpperCase(), verses: [] as string[] };
              }
            })
          );

          const maxVerse = Math.max(...chapterResults.map((r) => r.verses.length), 0);
          const indices = parseVerseRange(verseSpec, maxVerse);
          if (indices.length === 1) {
            return {
              type: 'bible',
              data: {
                reference: item.ref,
                versions: chapterResults
                  .map((r) => ({ versionName: r.versionName, text: r.verses[indices[0]] || '' }))
                  .filter((r) => r.text),
              },
            };
          }

          if (indices.length > 1) {
            return {
              type: 'bible',
              data: {
                reference: item.ref,
                versions: chapterResults
                  .map((r) => ({
                    versionName: r.versionName,
                    text: indices
                      .map((i) => `${toSuperscript(i + 1)} ${r.verses[i] || ''}`)
                      .join(' '),
                  }))
                  .filter((r) => r.text.trim()),
              },
            };
          }
        } catch {
          return null;
        }
      }
    }
  }

  if (item.type === 'media') {
    return { type: 'media', data: { src: item.ref, name: item.displayName || item.label } };
  }

  if (item.type === 'message') {
    return { type: 'message', data: { text: item.ref, mode: 'full' } };
  }

  if (item.type === 'countdown') {
    return { type: 'countdown', data: { minutes: parseInt(item.ref, 10) || 5 } };
  }

  if (item.type === 'background') {
    return { type: 'background', data: { name: item.displayName || item.label || item.ref } };
  }

  return null;
}
