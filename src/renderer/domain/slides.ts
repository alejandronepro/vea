/**
 * Getting a PowerPoint or PDF ready to show.
 *
 * Main does the rendering it can (PowerPoint, or LibreOffice to a PDF). A PDF
 * is turned into pictures here, with pdf.js, because rasterising needs a canvas
 * and the control window has one. Either way the result is a `SlideDeck`: one
 * picture per visible slide, plus the speaker notes.
 */

import type { SlideDeck } from '../../shared/types';
import { assetUrl, extOf } from '../lib/assetUrl';

const PRESENTATION = new Set(['pptx', 'ppt', 'pptm', 'ppsx', 'pps', 'ppsm', 'potx', 'odp']);

/** True for the files that become a slide deck: presentations and PDFs. */
export function isDeckFile(path: string): boolean {
  const ext = extOf(path);
  return ext === 'pdf' || PRESENTATION.has(ext);
}

export function isPresentationFile(path: string): boolean {
  return PRESENTATION.has(extOf(path));
}

/** Rendered width of a PDF page, to match what PowerPoint is asked for. */
const PAGE_WIDTH = 1920;

/** Thrown with a message meant for the operator. */
export class DeckError extends Error {
  constructor(
    message: string,
    readonly reason: string,
  ) {
    super(message);
  }
}

const inFlight = new Map<string, Promise<SlideDeck>>();

/**
 * The deck for `source`, rendering it first if it has never been rendered or
 * the file has changed since. Concurrent calls for the same file share one
 * render.
 */
export function openDeck(source: string, onProgress?: (done: number, total: number) => void): Promise<SlideDeck> {
  const running = inFlight.get(source);
  if (running) return running;
  const job = load(source, onProgress).finally(() => inFlight.delete(source));
  inFlight.set(source, job);
  return job;
}

/** The deck if it is already rendered, without starting a render. */
export function cachedDeck(source: string): Promise<SlideDeck | null> {
  return window.vea.slidesLoad(source);
}

async function load(source: string, onProgress?: (done: number, total: number) => void): Promise<SlideDeck> {
  const cached = await window.vea.slidesLoad(source);
  if (cached) return cached;

  const result = await window.vea.slidesConvert(source);
  if (!result.ok) throw new DeckError(result.message, result.reason);
  if (result.deck) return result.deck;

  return rasterise(source, result.pdf, onProgress);
}

async function rasterise(
  source: string,
  pdfPath: string,
  onProgress?: (done: number, total: number) => void,
): Promise<SlideDeck> {
  const pdfjs = await loadPdfJs();
  const bytes = new Uint8Array(await (await fetch(assetUrl(pdfPath))).arrayBuffer());
  const pdf = await pdfjs.getDocument({ data: bytes }).promise;

  let width = PAGE_WIDTH;
  let height = Math.round((PAGE_WIDTH * 9) / 16);
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: PAGE_WIDTH / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const context = canvas.getContext('2d');
      if (!context) throw new DeckError('No se pudo dibujar la página', 'failed');
      // Pages without a background of their own are white on paper, and should
      // be on the projector too rather than transparent over black.
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      if (n === 1) {
        width = canvas.width;
        height = canvas.height;
      }
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new DeckError('No se pudo guardar la página', 'failed');
      const ok = await window.vea.slidesWritePage(source, n - 1, new Uint8Array(await blob.arrayBuffer()));
      if (!ok) throw new DeckError('No se pudo guardar la página', 'failed');
      page.cleanup();
      onProgress?.(n, pdf.numPages);
    }
  } finally {
    void pdf.destroy();
  }

  const deck = await window.vea.slidesCommit(source, pdf.numPages, width, height);
  if (!deck) throw new DeckError('No se pudo guardar la presentación', 'failed');
  return deck;
}

type PdfJs = typeof import('pdfjs-dist');
let pdfjsModule: Promise<PdfJs> | null = null;

/** pdf.js is large, and only needed on the PCs that import without PowerPoint. */
function loadPdfJs(): Promise<PdfJs> {
  pdfjsModule ??= Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]).then(([pdfjs, worker]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  });
  return pdfjsModule;
}
