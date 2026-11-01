/**
 * Reading hymns from a church's own file.
 *
 * Vea ships only the English hymns whose words are public domain. A church
 * with its own licensed copy of the rest loads it from a file, in either of
 * two shapes:
 *
 * Plain text. Each hymn starts with its number and title on one line; blank
 * lines separate stanzas; a stanza that opens with "Chorus", "Refrain" or
 * "Coro" is the chorus. Lines that only number a stanza ("1", "Verse 2") are
 * dropped.
 *
 *     100 Great Is Thy Faithfulness
 *
 *     1
 *     Great is Thy faithfulness, O God my Father,
 *     ...
 *
 *     Chorus
 *     Great is Thy faithfulness! Great is Thy faithfulness!
 *     ...
 *
 * JSON. An array of `{ number, title, stanzas, chorus }`, which is also what
 * `hymnal-en.json` holds, or of `{ hymnNumber, hymnTitle, verses: [{ verseName,
 * text }] }`, the shape of the `sda-hymnal` package.
 */

import type { ImportedHymn } from '../../shared/schema';

export interface ImportResult {
  hymns: ImportedHymn[];
  /** Why nothing was read, when nothing was. */
  error?: 'empty' | 'unreadable';
}

const MAX_HYMNS = 2000;
const MAX_NUMBER = 9999;

export function parseHymnFile(text: string): ImportResult {
  const trimmed = text.replace(/^﻿/, '').trim();
  if (!trimmed) return { hymns: [], error: 'empty' };

  let hymns: ImportedHymn[];
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      hymns = fromJson(JSON.parse(trimmed));
    } catch {
      return { hymns: [], error: 'unreadable' };
    }
  } else {
    hymns = fromText(trimmed);
  }

  // One hymn per number; a later entry for the same number wins.
  const byNumber = new Map<number, ImportedHymn>();
  for (const hymn of hymns) byNumber.set(hymn.number, hymn);
  const out = [...byNumber.values()].sort((a, b) => a.number - b.number).slice(0, MAX_HYMNS);
  return out.length ? { hymns: out } : { hymns: [], error: 'unreadable' };
}

// ── Text ────────────────────────────────────────────────────────────────────

const HEADER = /^(\d{1,4})[.)\-:\s]+(\S.*)$/;
const CHORUS_LABEL = /^(chorus|refrain|coro|estribillo)\b[\s.:]*/i;
const STANZA_LABEL = /^((verse|stanza|estrofa)\s*)?\d{1,2}[.):]?$/i;

function fromText(text: string): ImportedHymn[] {
  const blocks = text.replace(/\r/g, '').split(/\n\s*\n/);
  const out: ImportedHymn[] = [];
  let current: ImportedHymn | null = null;

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (!lines.length) continue;

    const header = HEADER.exec(lines[0]);
    // A header is a number with a title. A bare "1" numbers a stanza instead.
    if (header && !STANZA_LABEL.test(lines[0])) {
      current = blankHymn(parseInt(header[1], 10), header[2]);
      if (current.number >= 1 && current.number <= MAX_NUMBER) out.push(current);
      else current = null;
      lines.shift();
      if (!lines.length) continue;
    }
    if (!current) continue;

    if (STANZA_LABEL.test(lines[0])) lines.shift();
    if (!lines.length) continue;

    if (CHORUS_LABEL.test(lines[0])) {
      const rest = lines[0].replace(CHORUS_LABEL, '');
      if (rest) lines[0] = rest;
      else lines.shift();
      if (lines.length && !current.chorus) current.chorus = lines.join('\n');
      continue;
    }
    current.stanzas.push(lines.join('\n'));
  }

  return out.filter((hymn) => hymn.stanzas.length > 0);
}

function blankHymn(number: number, title: string): ImportedHymn {
  return { number, title: title.trim().slice(0, 200), stanzas: [], chorus: null };
}

// ── JSON ────────────────────────────────────────────────────────────────────

function fromJson(value: unknown): ImportedHymn[] {
  const list = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as { hymns?: unknown }).hymns)
      ? (value as { hymns: unknown[] }).hymns
      : [];
  const out: ImportedHymn[] = [];
  for (const item of list.slice(0, MAX_HYMNS)) {
    if (!item || typeof item !== 'object') continue;
    const hymn = fromJsonItem(item as Record<string, unknown>);
    if (hymn) out.push(hymn);
  }
  return out;
}

function fromJsonItem(item: Record<string, unknown>): ImportedHymn | null {
  const number = Number(item.number ?? item.hymnNumber);
  const title = String(item.title ?? item.hymnTitle ?? '').trim();
  if (!Number.isInteger(number) || number < 1 || number > MAX_NUMBER || !title) return null;

  const hymn = blankHymn(number, title);
  if (Array.isArray(item.stanzas)) {
    hymn.stanzas = item.stanzas.map(lyric).filter((s): s is string => !!s);
    hymn.chorus = lyric(item.chorus);
  } else if (Array.isArray(item.verses)) {
    for (const verse of item.verses as Array<Record<string, unknown>>) {
      const text = lyric(verse?.text);
      if (!text) continue;
      if (CHORUS_LABEL.test(String(verse.verseName ?? ''))) hymn.chorus ??= text;
      else hymn.stanzas.push(text);
    }
  }
  return hymn.stanzas.length ? hymn : null;
}

function lyric(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 4000);
  return text || null;
}
