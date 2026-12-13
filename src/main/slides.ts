/**
 * PowerPoint (and PDF) decks, turned into one picture per slide.
 *
 * Vea never draws a .pptx itself: nothing short of PowerPoint draws one the way
 * PowerPoint does. So the deck is rendered once, when it is imported, by the
 * best engine on this computer, and the projector shows the pictures:
 *
 *   1. PowerPoint. On Windows it is driven over COM and exports each slide as a
 *      picture: pixel-exact. On a Mac it is asked over AppleScript for a PDF,
 *      which the control window rasterises like LibreOffice's.
 *   2. LibreOffice, headless, to a PDF that the control window rasterises with
 *      pdf.js. Close, and free, for the PCs without Office.
 *   3. A PDF is already pictures: it skips straight to the rasteriser.
 *
 * Hidden slides are left out, as they are in a slideshow. Speaker notes are
 * kept for the presenter view. Animations do not play: a slide is shown in its
 * finished state. Embedded videos and sounds do: they are copied out of the
 * .pptx and played over the picture (`pptxMedia.ts`).
 *
 * Each deck lives in `userData/slides/<hash of its path>/` with a manifest. It
 * is rebuilt when the source file changes, and kept when the source vanishes so
 * a program still runs after the USB stick is pulled.
 */

import { app } from 'electron';
import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { DeckMedia, SlideDeck, SlideDeckEngine } from '../shared/types';
import type { SlidesConvertResult } from '../shared/ipc';
import { ensureDir, isAllowedPath } from './paths';
import { appendErrorLog } from './store';
import { extractPptxMedia, parseRels, relsPathOf, resolvePart, visibleSlides, decodeXml } from './pptxMedia';
import { ZipFile } from './zip';
import { readPptxLinks } from './pptxLinks';

/**
 * Bumped when the cache layout changes, so old renders are redone. Version 1
 * had no media; it is brought up to date without rendering again.
 */
const CACHE_VERSION = 2;

/** Width every slide is rendered at. 1080p is what projectors take. */
export const SLIDE_WIDTH = 1920;

const PRESENTATION_EXT = new Set(['pptx', 'ppt', 'pptm', 'ppsx', 'pps', 'ppsm', 'potx', 'odp']);

export function isPresentation(file: string): boolean {
  return PRESENTATION_EXT.has(path.extname(file).slice(1).toLowerCase());
}

export function isDeckSource(file: string): boolean {
  return isPresentation(file) || path.extname(file).toLowerCase() === '.pdf';
}

function slidesRoot(): string {
  return path.join(app.getPath('userData'), 'slides');
}

function deckDir(source: string): string {
  let key = path.resolve(source);
  if (process.platform === 'win32' || process.platform === 'darwin') key = key.toLowerCase();
  const hash = crypto.createHash('sha1').update(key).digest('hex').slice(0, 16);
  return path.join(slidesRoot(), hash);
}

function manifestPath(dir: string): string {
  return path.join(dir, 'manifest.json');
}

function pageName(index: number): string {
  return `${String(index + 1).padStart(3, '0')}.png`;
}

function validSource(source: unknown): source is string {
  return typeof source === 'string' && source.length > 0 && isDeckSource(source) && isAllowedPath(source);
}

// ── Cache ───────────────────────────────────────────────────────────────────

/**
 * Bumped when slide links are read differently. Links are read from the .pptx
 * on the first load of a deck that has none yet, without rendering again, so
 * decks imported before links existed gain their buttons too.
 */
const LINKS_VERSION = 1;

type Manifest = SlideDeck & { version?: number; linksVersion?: number };

function readManifest(dir: string): Manifest | null {
  try {
    return JSON.parse(fs.readFileSync(manifestPath(dir), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * The rendered deck, as `loadDeck`, after bringing a deck rendered before
 * media were kept up to date: its videos are taken out of the .pptx and the
 * pictures are kept, so nobody waits for a render they already sat through.
 */
export async function openRenderedDeck(source: string): Promise<SlideDeck | null> {
  const current = loadDeck(source);
  if (current || !validSource(source)) return current;

  const dir = deckDir(source);
  const old = readManifest(dir);
  if (!old || old.version !== 1 || !Array.isArray(old.slides)) return null;
  let media: DeckMedia[][] = [];
  try {
    const stat = fs.statSync(source);
    if (stat.size !== old.sourceSize || Math.round(stat.mtimeMs) !== old.sourceMtime) return null;
    if (old.engine !== 'pdf') media = await extractPptxMedia(source, dir);
  } catch {
    // source gone: the pictures are all there is, and they still show
  }
  const slides = old.slides.map((slide, index) => ({
    image: pageName(index),
    notes: slide.notes,
    ...(media[index]?.length ? { media: media[index] } : {}),
  }));
  fs.writeFileSync(manifestPath(dir), JSON.stringify({ ...old, version: CACHE_VERSION, slides }, null, 1));
  return loadDeck(source);
}

/** The rendered deck, when one exists and still matches its source file. */
export function loadDeck(source: string): SlideDeck | null {
  if (!validSource(source)) return null;
  const dir = deckDir(source);
  const deck = readManifest(dir);
  if (!deck || deck.version !== CACHE_VERSION || !Array.isArray(deck.slides) || deck.slides.length === 0) return null;

  // A changed source means a re-render; a missing one means the cache is all
  // there is, so it is used as is.
  let present = false;
  try {
    const stat = fs.statSync(source);
    if (stat.size !== deck.sourceSize || Math.round(stat.mtimeMs) !== deck.sourceMtime) return null;
    present = true;
  } catch {
    // source gone: fall through
  }
  if (present && deck.linksVersion !== LINKS_VERSION) addLinks(source, dir, deck);

  // Files are addressed absolutely so the renderer can load them directly. A
  // linked video plays from where it is, and is already absolute.
  const slides = deck.slides.map((slide, index) => ({
    ...slide,
    image: path.join(dir, pageName(index)),
    ...(slide.media
      ? { media: slide.media.map((m) => ({ ...m, src: path.isAbsolute(m.src) ? m.src : path.join(dir, m.src) })) }
      : {}),
  }));
  if (!fs.existsSync(slides[0].image)) return null;
  return { ...deck, slides };
}

/** Reads the deck's slide links into its manifest, once. */
function addLinks(source: string, dir: string, deck: Manifest): void {
  const links = deck.engine === 'pdf' || !isPresentation(source) ? [] : readPptxLinks(source);
  deck.slides = deck.slides.map((slide, index) => {
    const { links: _old, ...rest } = slide;
    return links[index]?.length ? { ...rest, links: links[index] } : rest;
  });
  deck.linksVersion = LINKS_VERSION;
  try {
    fs.writeFileSync(manifestPath(dir), JSON.stringify(deck, null, 1));
  } catch {
    // read-only cache: the links still apply this time
  }
}

function writeManifest(
  source: string,
  dir: string,
  engine: SlideDeckEngine,
  notes: string[],
  media: DeckMedia[][],
  count: number,
  width: number,
  height: number,
): SlideDeck {
  const stat = fs.statSync(source);
  const deck = {
    version: CACHE_VERSION,
    source,
    name: path.basename(source).replace(/\.[^.]+$/, ''),
    engine,
    width,
    height,
    sourceSize: stat.size,
    sourceMtime: Math.round(stat.mtimeMs),
    createdAt: new Date().toISOString(),
    slides: Array.from({ length: count }, (_, index) => ({
      image: pageName(index),
      notes: (notes[index] ?? '').trim(),
      ...(media[index]?.length ? { media: media[index] } : {}),
    })),
  };
  fs.writeFileSync(manifestPath(dir), JSON.stringify(deck, null, 1));
  const loaded = loadDeck(source);
  if (!loaded) throw new Error('El manifiesto no se pudo leer tras escribirlo');
  return loaded;
}

function freshDir(source: string): string {
  const dir = deckDir(source);
  fs.rmSync(dir, { recursive: true, force: true });
  ensureDir(dir);
  return dir;
}

// ── Conversion ──────────────────────────────────────────────────────────────

/**
 * Renders waiting on the control window's rasteriser, keyed by source. They
 * hold the notes read at conversion time, until the pages arrive.
 */
const pending = new Map<string, { dir: string; engine: SlideDeckEngine; notes: string[]; media: DeckMedia[][] }>();

export async function convertDeck(source: string): Promise<SlidesConvertResult> {
  if (!validSource(source)) return { ok: false, reason: 'unsupported', message: 'Archivo no permitido' };
  if (!fs.existsSync(source)) return { ok: false, reason: 'missing', message: 'El archivo ya no está en esa ubicación' };

  const ext = path.extname(source).slice(1).toLowerCase();

  if (ext === 'pdf') {
    const dir = freshDir(source);
    pending.set(source, { dir, engine: 'pdf', notes: [], media: [] });
    return { ok: true, pdf: source };
  }

  const errors: string[] = [];

  if (process.platform === 'win32' && process.env.VEA_SKIP_POWERPOINT !== '1') {
    try {
      const dir = freshDir(source);
      const result = await renderWithPowerPoint(source, dir);
      const media = await extractPptxMedia(source, dir);
      return {
        ok: true,
        deck: writeManifest(source, dir, 'powerpoint', result.notes, media, result.count, result.width, result.height),
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(`PowerPoint: ${message}`);
      appendErrorLog(`slides: PowerPoint could not render ${source}`, message);
    }
  }

  if (process.platform === 'darwin' && findMacPowerPoint() && process.env.VEA_SKIP_POWERPOINT !== '1') {
    try {
      const dir = freshDir(source);
      const pdf = await convertWithMacPowerPoint(source, dir);
      const media = await extractPptxMedia(source, dir);
      pending.set(source, { dir, engine: 'powerpoint', notes: readPptxNotes(source), media });
      return { ok: true, pdf };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(`PowerPoint: ${message}`);
      appendErrorLog(`slides: PowerPoint could not render ${source}`, message);
    }
  }

  const soffice = findLibreOffice();
  if (soffice) {
    try {
      const dir = freshDir(source);
      const pdf = await convertWithLibreOffice(soffice, source, dir);
      const media = await extractPptxMedia(source, dir);
      pending.set(source, { dir, engine: 'libreoffice', notes: readPptxNotes(source), media });
      return { ok: true, pdf };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(`LibreOffice: ${message}`);
      appendErrorLog(`slides: LibreOffice could not render ${source}`, message);
    }
  }

  if (errors.length === 0) {
    return {
      ok: false,
      reason: 'no-converter',
      message: 'Para abrir presentaciones hace falta PowerPoint o LibreOffice (gratis). También puedes guardarla como PDF.',
    };
  }
  return { ok: false, reason: 'failed', message: errors.join(' · ') };
}

/** One rasterised page from the control window. */
export function writeDeckPage(source: string, index: number, png: Uint8Array): boolean {
  const job = pending.get(source);
  if (!job || !Number.isInteger(index) || index < 0 || index > 2000) return false;
  if (!(png instanceof Uint8Array) || png.length < 8) return false;
  fs.writeFileSync(path.join(job.dir, pageName(index)), png);
  return true;
}

/** All pages are in: write the manifest and hand back the deck. */
export function commitDeck(source: string, count: number, width: number, height: number): SlideDeck | null {
  const job = pending.get(source);
  if (!job) return null;
  pending.delete(source);
  if (!Number.isInteger(count) || count < 1) return null;
  return writeManifest(source, job.dir, job.engine, job.notes, job.media, count, width, height);
}

// ── PowerPoint ──────────────────────────────────────────────────────────────

/**
 * Drives PowerPoint without showing it. If the operator already has PowerPoint
 * open we borrow that instance and leave it running; otherwise we quit it.
 * Output goes to a UTF-8 file rather than stdout, because Windows PowerShell
 * writes stdout in the console code page and would mangle every accent.
 */
const POWERPOINT_SCRIPT = String.raw`
param([string]$Source, [string]$OutDir, [int]$Width)
$ErrorActionPreference = 'Stop'
$wasRunning = $null -ne (Get-Process POWERPNT -ErrorAction SilentlyContinue)
$app = New-Object -ComObject PowerPoint.Application
$pres = $null
try {
  # ReadOnly, Untitled, WithWindow = false
  $pres = $app.Presentations.Open($Source, -1, 0, 0)
  $ratio = $pres.PageSetup.SlideHeight / $pres.PageSetup.SlideWidth
  $height = [int][Math]::Round($Width * $ratio)
  $notes = New-Object System.Collections.ArrayList
  $n = 0
  foreach ($slide in $pres.Slides) {
    if ($slide.SlideShowTransition.Hidden -eq -1) { continue }
    $n++
    $file = Join-Path $OutDir ('{0:D3}.png' -f $n)
    $slide.Export($file, 'PNG', $Width, $height)
    $text = ''
    try {
      foreach ($shape in $slide.NotesPage.Shapes) {
        try {
          if ($shape.PlaceholderFormat.Type -eq 2 -and $shape.HasTextFrame) {
            $text = $shape.TextFrame.TextRange.Text
          }
        } catch {}
      }
    } catch {}
    [void]$notes.Add(($text -replace '\r\n?|\x0B', ([string][char]10)))
  }
  $json = @{ count = $n; width = $Width; height = $height; notes = @($notes) } | ConvertTo-Json -Compress
  [IO.File]::WriteAllText((Join-Path $OutDir 'powerpoint.json'), $json, (New-Object Text.UTF8Encoding $false))
} finally {
  if ($pres) { $pres.Close() }
  if (-not $wasRunning -and $app.Presentations.Count -eq 0) { $app.Quit() }
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app)
}
`;

async function renderWithPowerPoint(
  source: string,
  dir: string,
): Promise<{ count: number; width: number; height: number; notes: string[] }> {
  const script = path.join(os.tmpdir(), `vea-pptx-${process.pid}.ps1`);
  // A BOM so Windows PowerShell 5 reads the script as UTF-8.
  fs.writeFileSync(script, '\uFEFF' + POWERPOINT_SCRIPT, 'utf8');
  await run(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Source', path.resolve(source), '-OutDir', dir, '-Width', String(SLIDE_WIDTH)],
    180_000,
  );
  const result = JSON.parse(fs.readFileSync(path.join(dir, 'powerpoint.json'), 'utf8'));
  const count = Number(result.count);
  if (!Number.isInteger(count) || count < 1) throw new Error('La presentación no tiene diapositivas visibles');
  const notes = Array.isArray(result.notes) ? result.notes.map(String) : typeof result.notes === 'string' ? [result.notes] : [];
  return { count, width: Number(result.width), height: Number(result.height), notes };
}

/** PowerPoint for Mac, when it is installed where Office puts it. */
function findMacPowerPoint(): boolean {
  return ['/Applications/Microsoft PowerPoint.app', path.join(os.homedir(), 'Applications/Microsoft PowerPoint.app')].some(
    (candidate) => fs.existsSync(candidate),
  );
}

/**
 * Asks PowerPoint for Mac to save the deck as a PDF. PowerPoint is sandboxed
 * and asks the operator before it opens or writes a file anywhere new, so the
 * deck is copied into one fixed folder and the PDF written beside it: macOS
 * asks once ("Vea wants to control PowerPoint") and PowerPoint asks once for
 * that folder, and both remember. PowerPoint is quit afterwards unless the
 * operator already had it open.
 */
const MAC_POWERPOINT_SCRIPT = `
on run argv
  set srcPath to item 1 of argv
  set outPath to item 2 of argv
  set wasRunning to application "Microsoft PowerPoint" is running
  tell application "Microsoft PowerPoint"
    with timeout of 170 seconds
      -- File references must be made inside the tell: one made outside is
      -- accepted by save, which then silently writes nothing.
      open (POSIX file srcPath)
      set pres to active presentation
      save pres in (POSIX file outPath) as save as PDF
      close pres saving no
      if not wasRunning then quit
    end timeout
  end tell
end run
`;

async function convertWithMacPowerPoint(source: string, dir: string): Promise<string> {
  const stage = path.join(app.getPath('userData'), 'powerpoint');
  ensureDir(stage);
  for (const old of fs.readdirSync(stage)) fs.rmSync(path.join(stage, old), { force: true, recursive: true });
  const input = path.join(stage, `deck${path.extname(source).toLowerCase()}`);
  const output = path.join(stage, 'deck.pdf');
  fs.copyFileSync(source, input);
  try {
    const args = ['-e', MAC_POWERPOINT_SCRIPT, input, output];
    try {
      await run('/usr/bin/osascript', args, 180_000);
    } catch (err) {
      // The first time, PowerPoint starts cold and asks the operator for this
      // folder while the save is already running, which fails with error -50.
      // Once they have answered, the same request works.
      appendErrorLog('slides: PowerPoint for Mac failed once, trying again', String(err));
      await run('/usr/bin/osascript', args, 180_000);
    }
    if (!fs.existsSync(output)) throw new Error('PowerPoint no produjo un PDF');
    const pdf = path.join(dir, 'deck.pdf');
    fs.copyFileSync(output, pdf);
    return pdf;
  } finally {
    fs.rmSync(input, { force: true });
    fs.rmSync(output, { force: true });
  }
}

// ── LibreOffice ─────────────────────────────────────────────────────────────

export function findLibreOffice(): string | null {
  const candidates: string[] = [];
  if (process.env.VEA_SOFFICE) candidates.push(process.env.VEA_SOFFICE);
  if (process.platform === 'win32') {
    for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], 'C:\\Program Files', 'C:\\Program Files (x86)']) {
      if (base) candidates.push(path.join(base, 'LibreOffice', 'program', 'soffice.exe'));
    }
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/LibreOffice.app/Contents/MacOS/soffice');
  } else {
    candidates.push('/usr/bin/soffice', '/usr/bin/libreoffice', '/usr/local/bin/soffice', '/snap/bin/libreoffice');
  }
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // try the next
    }
  }
  return null;
}

async function convertWithLibreOffice(soffice: string, source: string, dir: string): Promise<string> {
  // A private profile, so a LibreOffice the operator already has open neither
  // blocks the conversion nor sees it.
  const profile = path.join(os.tmpdir(), `vea-lo-${process.pid}`);
  const profileUrl = 'file:///' + profile.replace(/\\/g, '/').replace(/^\/+/, '');
  await run(
    soffice,
    ['--headless', '--norestore', '--nologo', '--nodefault', `-env:UserInstallation=${profileUrl}`, '--convert-to', 'pdf', '--outdir', dir, path.resolve(source)],
    180_000,
  );
  const pdf = fs.readdirSync(dir).find((file) => file.toLowerCase().endsWith('.pdf'));
  if (!pdf) throw new Error('LibreOffice no produjo un PDF');
  return path.join(dir, pdf);
}

// ── Speaker notes, straight from the .pptx ──────────────────────────────────

/** Text of the notes body placeholder, one line per paragraph. */
function notesText(xml: string): string {
  for (const sp of xml.matchAll(/<p:sp\b[\s\S]*?<\/p:sp>/g)) {
    const shape = sp[0];
    if (!/<p:ph\b[^>]*type="body"/.test(shape)) continue;
    const paragraphs = [...shape.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>|<a:p\b[^>]*\/>/g)].map((p) => {
      const inner = p[1] ?? '';
      return [...inner.matchAll(/<a:t>([\s\S]*?)<\/a:t>|<a:t\/>|<a:br\b[^>]*\/>/g)]
        .map((r) => (r[0].startsWith('<a:br') ? '\n' : decodeXml(r[1] ?? '')))
        .join('');
    });
    return paragraphs.join('\n').trim();
  }
  return '';
}

/**
 * Speaker notes for the visible slides, in slideshow order. Only Office Open
 * XML (.pptx and friends) can be read here; an old .ppt has no notes outside
 * PowerPoint, and gets none.
 */
export function readPptxNotes(source: string): string[] {
  let zip: ZipFile | null = null;
  try {
    zip = ZipFile.open(source);
    const notes: string[] = [];
    for (const { part } of visibleSlides(zip)) {
      const rels = parseRels(zip.text(relsPathOf(part)));
      const notesRel = [...rels.values()].find((rel) => rel.type.endsWith('/notesSlide'));
      notes.push(notesRel ? notesText(zip.text(resolvePart(part, notesRel.target))) : '');
    }
    return notes;
  } catch (err) {
    appendErrorLog(`slides: could not read notes from ${source}`, String(err));
    return [];
  } finally {
    zip?.close();
  }
}

// ── Process helper ──────────────────────────────────────────────────────────

function run(file: string, args: string[], timeout: number): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const detail = String(stderr || stdout || '').trim().split('\n').slice(-3).join(' ');
        reject(new Error(detail || err.message));
        return;
      }
      resolve();
    });
  });
}
