/**
 * Buttons and links on PowerPoint slides that jump to another slide.
 *
 * A slide is shown as a picture, and a picture has no buttons. So the links
 * are read from the slide XML, with the box of the shape that carries each one,
 * and the slide views lay clickable areas over the picture in the same place.
 *
 * Only jumps inside the show are kept: to a given slide, and PowerPoint's
 * next / previous / first / last / last viewed. Web pages, other files, macros
 * and "End show" have no place on a church projector and are left out. A jump
 * to a hidden slide is left out too, because hidden slides are not rendered.
 *
 * A link can sit on the shape itself, on a run of its text (the whole shape is
 * used then), on a group, or on a shape of the slide's layout or master, such
 * as a "home" button repeated on every slide.
 */

import type { DeckLink, DeckLinkTarget } from '../shared/types';
import {
  child,
  descendants,
  num,
  parseRels,
  parseXml,
  relsPathOf,
  resolvePart,
  visibleSlides,
  type Relationship,
  type XmlNode,
} from './pptxMedia';
import { appendErrorLog } from './store';
import { ZipFile } from './zip';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
type Transform = (box: Box) => Box;

const SHAPES = new Set(['p:sp', 'p:pic', 'p:cxnSp', 'p:graphicFrame']);

const JUMPS: Record<string, DeckLinkTarget> = {
  nextslide: 'next',
  previousslide: 'previous',
  firstslide: 'first',
  lastslide: 'last',
  lastslideviewed: 'back',
};

/** One list of links per visible slide, in slideshow order. Never throws. */
export function readPptxLinks(source: string): DeckLink[][] {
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

    const slides = visibleSlides(zip);
    const order = new Map(slides.map((slide, index) => [slide.part, index]));
    const parts = new Map<string, { tree: XmlNode; rels: Map<string, Relationship> }>();
    const load = (part: string) => {
      let loaded = parts.get(part);
      if (!loaded) {
        loaded = { tree: parseXml(zip.text(part)), rels: parseRels(zip.text(relsPathOf(part))) };
        parts.set(part, loaded);
      }
      return loaded;
    };
    const related = (part: string, type: string): string | null => {
      const rel = [...load(part).rels.values()].find((r) => r.type.endsWith(`/${type}`) && !r.external);
      return rel ? resolvePart(part, rel.target) : null;
    };

    return slides.map(({ part }) => {
      const slide = load(part);
      const layoutPart = related(part, 'slideLayout');
      const masterPart = layoutPart ? related(layoutPart, 'slideMaster') : null;
      const layout = layoutPart ? load(layoutPart) : null;
      const master = masterPart ? load(masterPart) : null;

      // Placeholders on a slide usually take their box from the layout, and
      // the layout's from the master.
      const boxes = new Map<string, Box>();
      for (const source of [master, layout]) {
        const tree = source && spTree(source.tree);
        if (tree) placeholderBoxes(tree, boxes);
      }

      const found: { box: Box; to: DeckLinkTarget }[] = [];
      const showMaster = (node: XmlNode | null) => node?.attrs.showMasterSp !== '0' && node?.attrs.showMasterSp !== 'false';
      const slideRoot = child(slide.tree, 'p:sld');
      if (showMaster(slideRoot)) {
        if (master && layout && showMaster(child(layout.tree, 'p:sldLayout'))) {
          collect(spTree(master.tree), (b) => b, masterPart!, master.rels, order, null, found, true);
        }
        if (layout) collect(spTree(layout.tree), (b) => b, layoutPart!, layout.rels, order, null, found, true);
      }
      collect(spTree(slide.tree), (b) => b, part, slide.rels, order, boxes, found, false);

      return found
        .filter(({ box }) => box.w > 0 && box.h > 0)
        .map(({ box, to }) => ({
          x: clamp(box.x / width),
          y: clamp(box.y / height),
          w: clamp(box.w / width),
          h: clamp(box.h / height),
          to,
        }));
    });
  } catch (err) {
    appendErrorLog(`slides: could not read links from ${source}`, String(err));
    return [];
  } finally {
    zip.close();
  }
}

function clamp(n: number): number {
  return Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000;
}

function spTree(tree: XmlNode | null): XmlNode | null {
  return descendants(tree, 'p:spTree')[0] ?? null;
}

/** A shape's non-visual properties: p:nvSpPr, p:nvPicPr, p:nvGrpSpPr… */
function nonVisual(node: XmlNode): XmlNode | null {
  return node.children.find((c) => c.name.startsWith('p:nv')) ?? null;
}

function placeholderOf(node: XmlNode): XmlNode | null {
  return child(child(nonVisual(node), 'p:nvPr'), 'p:ph');
}

function placeholderKeys(ph: XmlNode): string[] {
  const keys: string[] = [];
  if (ph.attrs.idx) keys.push(`idx:${ph.attrs.idx}`);
  keys.push(`type:${ph.attrs.type ?? 'body'}`);
  return keys;
}

function placeholderBoxes(tree: XmlNode, boxes: Map<string, Box>): void {
  for (const node of descendants(tree, 'p:sp')) {
    const ph = placeholderOf(node);
    const box = ph && readBox(node);
    if (ph && box) for (const key of placeholderKeys(ph)) boxes.set(key, box);
  }
}

/** The shape's box on the slide, turned a quarter when the shape is. */
function readBox(node: XmlNode): Box | null {
  const xfrm = node.name === 'p:graphicFrame' ? child(node, 'p:xfrm') : child(child(node, 'p:spPr'), 'a:xfrm');
  const off = child(xfrm, 'a:off');
  const ext = child(xfrm, 'a:ext');
  if (!off || !ext) return null;
  const box = { x: num(off.attrs.x), y: num(off.attrs.y), w: num(ext.attrs.cx), h: num(ext.attrs.cy) };
  const turns = Math.round(num(xfrm?.attrs.rot) / 5400000) % 2;
  if (turns === 0) return box;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return { x: cx - box.h / 2, y: cy - box.w / 2, w: box.h, h: box.w };
}

function targetOf(
  link: XmlNode,
  part: string,
  rels: Map<string, Relationship>,
  order: Map<string, number>,
): DeckLinkTarget | null {
  const action = link.attrs.action ?? '';
  if (action.startsWith('ppaction://hlinkshowjump')) {
    const jump = /jump=(\w+)/.exec(action)?.[1]?.toLowerCase() ?? '';
    return JUMPS[jump] ?? null;
  }
  const rel = rels.get(link.attrs['r:id'] ?? '');
  if (!rel || rel.external) return null;
  if (action && !action.startsWith('ppaction://hlinksldjump')) return null;
  if (!action && !rel.type.endsWith('/slide')) return null;
  return order.get(resolvePart(part, rel.target)) ?? null;
}

/** The shape's own link, or else the first link on a run of its text. */
function linkOf(
  node: XmlNode,
  part: string,
  rels: Map<string, Relationship>,
  order: Map<string, number>,
): DeckLinkTarget | null {
  const own = child(child(nonVisual(node), 'p:cNvPr'), 'a:hlinkClick');
  if (own) return targetOf(own, part, rels, order);
  for (const run of descendants(child(node, 'p:txBody'), 'a:hlinkClick')) {
    const to = targetOf(run, part, rels, order);
    if (to !== null) return to;
  }
  return null;
}

function collect(
  tree: XmlNode | null,
  transform: Transform,
  part: string,
  rels: Map<string, Relationship>,
  order: Map<string, number>,
  placeholders: Map<string, Box> | null,
  out: { box: Box; to: DeckLinkTarget }[],
  /** Layout and master: their placeholders are not drawn on the slide. */
  skipPlaceholders: boolean,
): void {
  if (!tree) return;
  for (const node of tree.children) {
    if (node.name === 'mc:AlternateContent') {
      const choice = child(node, 'mc:Choice') ?? child(node, 'mc:Fallback');
      collect(choice, transform, part, rels, order, placeholders, out, skipPlaceholders);
      continue;
    }
    if (node.name === 'p:grpSp') {
      const xfrm = child(child(node, 'p:grpSpPr'), 'a:xfrm');
      const off = child(xfrm, 'a:off');
      const ext = child(xfrm, 'a:ext');
      const chOff = child(xfrm, 'a:chOff');
      const chExt = child(xfrm, 'a:chExt');
      let inner = transform;
      if (off && ext && chOff && chExt && num(chExt.attrs.cx) > 0 && num(chExt.attrs.cy) > 0) {
        const o = { x: num(off.attrs.x), y: num(off.attrs.y), w: num(ext.attrs.cx), h: num(ext.attrs.cy) };
        const c = { x: num(chOff.attrs.x), y: num(chOff.attrs.y), w: num(chExt.attrs.cx), h: num(chExt.attrs.cy) };
        const sx = o.w / c.w;
        const sy = o.h / c.h;
        inner = (b) => transform({ x: o.x + (b.x - c.x) * sx, y: o.y + (b.y - c.y) * sy, w: b.w * sx, h: b.h * sy });
        const own = child(child(nonVisual(node), 'p:cNvPr'), 'a:hlinkClick');
        const to = own ? targetOf(own, part, rels, order) : null;
        if (to !== null) out.push({ box: transform(o), to });
      }
      collect(node, inner, part, rels, order, placeholders, out, skipPlaceholders);
      continue;
    }
    if (!SHAPES.has(node.name)) continue;
    const ph = placeholderOf(node);
    if (ph && skipPlaceholders) continue;
    const to = linkOf(node, part, rels, order);
    if (to === null) continue;
    let box = readBox(node);
    if (!box && ph && placeholders) {
      box = placeholderKeys(ph).map((key) => placeholders.get(key)).find(Boolean) ?? null;
    }
    if (box) out.push({ box: transform(box), to });
  }
}
