/**
 * Videos and sounds embedded in a PowerPoint, read straight from the .pptx.
 *
 * The slide pictures come from PowerPoint or LibreOffice, and a picture cannot
 * play. So at import the media files are copied out of the deck, and each
 * slide's XML says where they sit, whether they start on their own or on a
 * click, and whether they loop. The output window then plays them over the
 * picture, which already shows their poster frame in place.
 *
 * A format Chromium cannot play (the .wmv of older decks) is converted with the
 * ffmpeg Vea ships for the downloader. The bundled build is LGPL, so it has no
 * H.264 encoder: the conversion is to VP9 / Opus in WebM.
 */

import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { DeckMedia } from '../shared/types';
import { bundledBinDir } from './downloader';
import { appendErrorLog } from './store';
import { isAllowedPath } from './paths';
import { ZipFile } from './zip';

/** Containers Chromium plays as they are. */
const PLAYABLE = new Set(['mp4', 'm4v', 'mov', 'webm', 'ogv', 'ogg', 'oga', 'mp3', 'm4a', 'wav', 'aac', 'opus']);

// ── A small XML tree ────────────────────────────────────────────────────────

export interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  parent: XmlNode | null;
}

const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
    }
    return XML_ENTITIES[code] ?? whole;
  });
}

/** Elements and attributes only; text is not needed here. */
export function parseXml(xml: string): XmlNode {
  const root: XmlNode = { name: '#root', attrs: {}, children: [], parent: null };
  let current = root;
  const tags = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[?!][^>]*>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  for (const m of xml.matchAll(tags)) {
    const name = m[2];
    if (!name) continue;
    if (m[1]) {
      let node: XmlNode | null = current;
      while (node && node.name !== name) node = node.parent;
      if (node?.parent) current = node.parent;
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of (m[3] ?? '').matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attrs[a[1]] = decodeXml(a[2] ?? a[3] ?? '');
    }
    const node: XmlNode = { name, attrs, children: [], parent: current };
    current.children.push(node);
    if (!m[4]) current = node;
  }
  return root;
}

export function child(node: XmlNode | null | undefined, name: string): XmlNode | null {
  return node?.children.find((c) => c.name === name) ?? null;
}

export function descendants(node: XmlNode | null | undefined, name: string, out: XmlNode[] = []): XmlNode[] {
  if (!node) return out;
  for (const c of node.children) {
    if (c.name === name) out.push(c);
    descendants(c, name, out);
  }
  return out;
}

function ancestors(node: XmlNode): XmlNode[] {
  const out: XmlNode[] = [];
  for (let n = node.parent; n; n = n.parent) out.push(n);
  return out;
}

export function num(value: string | undefined, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

// ── Package parts ───────────────────────────────────────────────────────────

export interface Relationship {
  target: string;
  type: string;
  external: boolean;
}

export function parseRels(xml: string): Map<string, Relationship> {
  const map = new Map<string, Relationship>();
  for (const rel of descendants(parseXml(xml), 'Relationship')) {
    const { Id, Target, Type, TargetMode } = rel.attrs;
    if (Id && Target) map.set(Id, { target: Target, type: Type ?? '', external: TargetMode === 'External' });
  }
  return map;
}

export function relsPathOf(part: string): string {
  return path.posix.join(path.posix.dirname(part), '_rels', `${path.posix.basename(part)}.rels`);
}

export function resolvePart(from: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  return path.posix.normalize(path.posix.join(path.posix.dirname(from), target));
}

/** The visible slides' part names, in slideshow order. */
export function visibleSlides(zip: ZipFile): { part: string; xml: string }[] {
  const presentation = zip.text('ppt/presentation.xml');
  const rels = parseRels(zip.text('ppt/_rels/presentation.xml.rels'));
  const out: { part: string; xml: string }[] = [];
  for (const m of presentation.matchAll(/<p:sldId\b[^>]*r:id="([^"]+)"/g)) {
    const target = rels.get(m[1])?.target;
    if (!target) continue;
    const part = resolvePart('ppt/presentation.xml', target);
    const xml = zip.text(part);
    if (/<p:sld\b[^>]*\bshow="(0|false)"/.test(xml)) continue;
    out.push({ part, xml });
  }
  return out;
}

// ── Media on a slide ────────────────────────────────────────────────────────

/** Maps a box in a group's child space to its parent's space. */
type Transform = (box: Box) => Box;
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function readXfrm(xfrm: XmlNode | null): { off: Box; chOff?: Box } | null {
  const off = child(xfrm, 'a:off');
  const ext = child(xfrm, 'a:ext');
  if (!off || !ext) return null;
  const box = { x: num(off.attrs.x), y: num(off.attrs.y), w: num(ext.attrs.cx), h: num(ext.attrs.cy) };
  const chOff = child(xfrm, 'a:chOff');
  const chExt = child(xfrm, 'a:chExt');
  if (!chOff || !chExt) return { off: box };
  return {
    off: box,
    chOff: { x: num(chOff.attrs.x), y: num(chOff.attrs.y), w: num(chExt.attrs.cx), h: num(chExt.attrs.cy) },
  };
}

interface FoundMedia {
  shapeId: string;
  kind: 'video' | 'audio';
  box: Box;
  /** A part inside the deck, or an absolute path to a linked file. */
  part: string | null;
  linked: string | null;
  trimStart: number;
  trimEnd: number;
}

function findMedia(
  tree: XmlNode,
  transform: Transform,
  slidePart: string,
  rels: Map<string, Relationship>,
  deckFolder: string,
  out: FoundMedia[],
): void {
  for (const node of tree.children) {
    if (node.name === 'p:grpSp') {
      const xfrm = readXfrm(child(child(node, 'p:grpSpPr'), 'a:xfrm'));
      let inner = transform;
      if (xfrm?.chOff && xfrm.chOff.w > 0 && xfrm.chOff.h > 0) {
        const { off, chOff } = xfrm;
        const sx = off.w / chOff.w;
        const sy = off.h / chOff.h;
        inner = (b) =>
          transform({ x: off.x + (b.x - chOff.x) * sx, y: off.y + (b.y - chOff.y) * sy, w: b.w * sx, h: b.h * sy });
      }
      findMedia(node, inner, slidePart, rels, deckFolder, out);
      continue;
    }
    if (node.name === 'mc:AlternateContent') {
      // Newer shapes come with a fallback; the first choice is what PowerPoint shows.
      const choice = child(node, 'mc:Choice') ?? child(node, 'mc:Fallback');
      if (choice) findMedia(choice, transform, slidePart, rels, deckFolder, out);
      continue;
    }
    if (node.name !== 'p:pic') continue;

    const nvPicPr = child(node, 'p:nvPicPr');
    const nvPr = child(nvPicPr, 'p:nvPr');
    const file = child(nvPr, 'a:videoFile') ?? child(nvPr, 'a:quickTimeFile') ?? child(nvPr, 'a:audioFile');
    if (!file) continue;
    const xfrm = readXfrm(child(child(node, 'p:spPr'), 'a:xfrm'));
    if (!xfrm) continue;

    const p14 = descendants(nvPr, 'p14:media')[0] ?? null;
    const trim = child(p14, 'p14:trim');
    const embedded = rels.get(p14?.attrs['r:embed'] ?? '');
    const link = rels.get(file.attrs['r:link'] ?? '') ?? rels.get(file.attrs['r:embed'] ?? '');

    let part: string | null = null;
    let linked: string | null = null;
    for (const rel of [embedded, link]) {
      if (!rel || part || linked) continue;
      if (!rel.external) part = resolvePart(slidePart, rel.target);
      else linked = linkedPath(rel.target, deckFolder);
    }
    if (!part && !linked) continue;

    out.push({
      shapeId: child(nvPicPr, 'p:cNvPr')?.attrs.id ?? '',
      kind: file.name === 'a:audioFile' ? 'audio' : 'video',
      box: transform(xfrm.off),
      part,
      linked,
      trimStart: num(trim?.attrs.st) / 1000,
      trimEnd: num(trim?.attrs.end) / 1000,
    });
  }
}

/** A linked (not embedded) file: a file URL, or a path relative to the deck. */
function linkedPath(target: string, deckFolder: string): string | null {
  let file: string;
  try {
    file = /^file:/i.test(target) ? fileURLToPath(target) : path.resolve(deckFolder, decodeURIComponent(target));
  } catch {
    return null;
  }
  // A deck carried to another PC usually travels with its videos beside it.
  if (!fs.existsSync(file)) file = path.join(deckFolder, path.basename(file));
  return fs.existsSync(file) && isAllowedPath(file) ? file : null;
}

interface Playback {
  autoplay: boolean;
  loop: boolean;
  volume: number;
  muted: boolean;
  fullScreen: boolean;
}

/**
 * How each media shape plays, from the slide's animation timeline.
 *
 * Vea shows a slide in its finished state, so the click sequence collapses to
 * one question: does the video start without a click? It does when its play
 * command is reached with no click in the way — in the first step of the main
 * sequence, "with" or "after" whatever comes before it. A video with a trigger
 * of its own, or none at all, waits for the next press.
 */
function readTiming(slide: XmlNode): Map<string, Playback> {
  const timing = descendants(slide, 'p:timing')[0];
  const out = new Map<string, Playback>();
  if (!timing) return out;

  const spid = (node: XmlNode) => descendants(node, 'p:spTgt')[0]?.attrs.spid ?? '';

  for (const media of [...descendants(timing, 'p:video'), ...descendants(timing, 'p:audio')]) {
    const node = child(media, 'p:cMediaNode');
    const id = node ? spid(node) : '';
    if (!id) continue;
    const ctn = child(node, 'p:cTn');
    out.set(id, {
      autoplay: false,
      loop: ctn?.attrs.repeatCount === 'indefinite',
      volume: node?.attrs.vol !== undefined ? Math.max(0, Math.min(1, num(node.attrs.vol, 100000) / 100000)) : 1,
      muted: node?.attrs.mute === '1' || node?.attrs.mute === 'true',
      fullScreen: media.attrs.fullScrn === '1' || media.attrs.fullScrn === 'true',
    });
  }

  for (const cmd of descendants(timing, 'p:cmd')) {
    if (!/^playFrom/.test(cmd.attrs.cmd ?? '')) continue;
    const id = spid(cmd);
    if (!id) continue;
    const entry = out.get(id) ?? { autoplay: false, loop: false, volume: 1, muted: false, fullScreen: false };
    out.set(id, entry);

    const up = ancestors(cmd);
    const ctns = up.filter((n) => n.name === 'p:cTn');
    if (ctns.some((n) => n.attrs.nodeType === 'interactiveSeq')) continue;
    const main = ctns.find((n) => n.attrs.nodeType === 'mainSeq');
    if (!main) continue;
    // The step it belongs to is the main sequence's child that holds it.
    const steps = child(main, 'p:childTnLst')?.children ?? [];
    const step = steps.find((s) => up.includes(s));
    if (!step) continue;
    const before = steps.slice(0, steps.indexOf(step) + 1);
    const clicked = before.some((s) =>
      descendants(s, 'p:cTn').some((n) => n.attrs.nodeType === 'clickEffect'),
    );
    if (!clicked) entry.autoplay = true;
  }
  return out;
}

// ── Extraction ──────────────────────────────────────────────────────────────

/**
 * The media of each visible slide, in slideshow order, with the files copied
 * into `dir/media/`. Paths come back relative to `dir` (or absolute, for a
 * linked file that plays where it is). Never throws: a deck whose media cannot
 * be read still shows its slides.
 */
export async function extractPptxMedia(source: string, dir: string): Promise<DeckMedia[][]> {
  let zip: ZipFile;
  try {
    zip = ZipFile.open(source);
  } catch {
    return [];
  }
  try {
    const presentation = parseXml(zip.text('ppt/presentation.xml'));
    const size = descendants(presentation, 'p:sldSz')[0];
    const width = num(size?.attrs.cx, 12192000);
    const height = num(size?.attrs.cy, 6858000);
    const deckFolder = path.dirname(path.resolve(source));

    const copied = new Map<string, string | null>();
    const result: DeckMedia[][] = [];

    for (const { part, xml } of visibleSlides(zip)) {
      const slideMedia: DeckMedia[] = [];
      result.push(slideMedia);
      if (!/<a:(videoFile|audioFile|quickTimeFile)\b/.test(xml)) continue;

      const tree = parseXml(xml);
      const spTree = descendants(tree, 'p:spTree')[0];
      if (!spTree) continue;
      const rels = parseRels(zip.text(relsPathOf(part)));
      const found: FoundMedia[] = [];
      findMedia(spTree, (b) => b, part, rels, deckFolder, found);
      const timing = readTiming(tree);

      for (const media of found) {
        const key = media.part ?? media.linked!;
        if (!copied.has(key)) copied.set(key, await bringIn(zip, media, dir));
        const src = copied.get(key);
        if (!src) continue;
        const play = timing.get(media.shapeId);
        slideMedia.push({
          src,
          kind: media.kind,
          x: media.box.x / width,
          y: media.box.y / height,
          w: media.box.w / width,
          h: media.box.h / height,
          autoplay: play?.autoplay ?? false,
          loop: play?.loop ?? false,
          volume: play?.volume ?? 1,
          muted: play?.muted ?? false,
          trimStart: media.trimStart,
          trimEnd: media.trimEnd,
          fullScreen: play?.fullScreen ?? false,
        });
      }
    }
    return result;
  } catch (err) {
    appendErrorLog(`slides: could not read media from ${source}`, String(err));
    return [];
  } finally {
    zip.close();
  }
}

/** Copy (or convert) one media file into the deck folder. */
async function bringIn(zip: ZipFile, media: FoundMedia, dir: string): Promise<string | null> {
  const folder = path.join(dir, 'media');
  fs.mkdirSync(folder, { recursive: true });
  const name = path.basename(media.part ?? media.linked!).replace(/[^\w.-]+/g, '_');
  const ext = path.extname(name).slice(1).toLowerCase();

  try {
    if (media.linked && PLAYABLE.has(ext)) return media.linked;

    let input = media.linked;
    if (media.part) {
      const copy = path.join(folder, name);
      if (!(await zip.extract(media.part, copy))) return null;
      if (PLAYABLE.has(ext)) return path.posix.join('media', name);
      input = copy;
    }
    if (!input) return null;

    const converted = path.join(folder, `${path.basename(name, path.extname(name))}.${media.kind === 'audio' ? 'ogg' : 'webm'}`);
    await convert(input, converted, media.kind);
    if (media.part) fs.rmSync(input, { force: true });
    return path.posix.join('media', path.basename(converted));
  } catch (err) {
    appendErrorLog(`slides: could not prepare ${name}`, String(err));
    return null;
  }
}

function ffmpegPath(): string {
  const bundled = path.join(bundledBinDir(), process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  return fs.existsSync(bundled) ? bundled : 'ffmpeg';
}

function convert(input: string, output: string, kind: 'video' | 'audio'): Promise<void> {
  const codec =
    kind === 'audio'
      ? ['-vn', '-c:a', 'libopus', '-b:a', '160k']
      : ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-b:v', '0', '-crf', '30', '-c:a', 'libopus', '-b:a', '160k'];
  return new Promise((resolve, reject) => {
    execFile(
      ffmpegPath(),
      ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, ...codec, output],
      { timeout: 15 * 60_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      (err, _stdout, stderr) => (err ? reject(new Error(String(stderr || err.message).trim())) : resolve()),
    );
  });
}
