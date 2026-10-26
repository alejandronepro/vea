/**
 * Local-file protocols.
 *
 * `vea-file://` serves anything under an allowed root; `vea-hymn://` serves the
 * bundled hymn recordings. Both stream from disk with real HTTP range support:
 * 1.x read whole files into a Buffer per request, which meant a 900 MB service
 * video was copied into memory on every seek.
 */

import { net, protocol } from 'electron';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { hymnAudioDir, isAllowedPath } from './paths';
import { remoteHymnUrl } from './hymnSync';

export const SCHEMES = {
  file: 'vea-file',
  hymn: 'vea-hymn',
} as const;

const MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  m4v: 'video/x-m4v', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg',
  aac: 'audio/aac', flac: 'audio/flac',
  pdf: 'application/pdf',
};

export function mimeFor(file: string): string | null {
  return MIME[path.extname(file).slice(1).toLowerCase()] ?? null;
}

/**
 * Must run before `app.whenReady()`. `corsEnabled` is what lets a page loaded
 * from file:// make a CORS request to these schemes at all — the video levels
 * in the preview need one — and newer Chromium refuses without it.
 */
export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEMES.file,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, bypassCSP: true },
    },
    {
      scheme: SCHEMES.hymn,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, bypassCSP: true },
    },
  ]);
}

interface Range {
  start: number;
  end: number;
}

/** Parse a single-range `Range: bytes=a-b` header against a known total size. */
function parseRange(header: string | null, total: number): Range | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null;

  const hasStart = m[1] !== '';
  const hasEnd = m[2] !== '';
  if (!hasStart && !hasEnd) return null;

  let start: number;
  let end: number;
  if (!hasStart) {
    // Suffix range: the last N bytes.
    const suffix = parseInt(m[2], 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = parseInt(m[1], 10);
    end = hasEnd ? parseInt(m[2], 10) : total - 1;
  }

  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (start < 0 || start >= total) return null;
  if (end >= total) end = total - 1;
  if (end < start) return null;
  return { start, end };
}

/** Stream `file` as a Response, honouring `Range` when present. */
function serveFile(file: string, request: Request): Response {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(file);
  } catch {
    return new Response('Not found', { status: 404 });
  }
  if (!stat.isFile()) return new Response('Not found', { status: 404 });

  const total = stat.size;
  const type = mimeFor(file);
  // Nothing outside the media types this app can actually show is servable.
  // The directory allowlist includes the whole home folder, so the extension is
  // what keeps a stray request for a key or a document from being answered.
  if (!type) return new Response('Unsupported media type', { status: 415 });

  const base: Record<string, string> = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
    // The preview monitor reads a video's audio through Web Audio to draw its
    // levels, which needs the element to be loaded as a CORS request. The
    // scheme is only reachable from this app's own windows — it is not exposed
    // to the web — and the path allowlist above is what actually guards it.
    'Access-Control-Allow-Origin': '*',
  };

  // An empty file has no byte range to serve; hand back an empty 200 rather
  // than building a read stream whose end index is -1.
  if (total === 0) {
    return new Response(null, { status: 200, headers: { ...base, 'Content-Length': '0' } });
  }

  const rangeHeader = request.headers.get('range');
  const range = parseRange(rangeHeader, total);

  if (rangeHeader && !range) {
    return new Response(null, {
      status: 416,
      headers: { ...base, 'Content-Range': `bytes */${total}` },
    });
  }

  const { start, end } = range ?? { start: 0, end: total - 1 };
  const length = end - start + 1;
  const stream = fs.createReadStream(file, { start, end });
  // Readable.toWeb gives protocol.handle a body it can stream instead of a Buffer.
  const body = Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;

  return new Response(body, {
    status: range ? 206 : 200,
    headers: range
      ? { ...base, 'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Length': String(length) }
      : { ...base, 'Content-Length': String(total) },
  });
}

/** Build a `vea-file://` URL for an absolute path. Mirrors the renderer helper. */
export function fileUrl(absolutePath: string): string {
  return `${SCHEMES.file}://local/?p=${encodeURIComponent(absolutePath)}`;
}

/** Must run after `app.whenReady()`. */
export function registerHandlers(): void {
  protocol.handle(SCHEMES.file, (request) => {
    let target: string;
    try {
      target = decodeURIComponent(new URL(request.url).searchParams.get('p') ?? '');
    } catch {
      return new Response('Bad request', { status: 400 });
    }
    if (!target) return new Response('Bad request', { status: 400 });

    const resolved = path.resolve(target);
    if (!isAllowedPath(resolved)) {
      console.warn(`[vea] refused to serve path outside allowed roots: ${resolved}`);
      return new Response('Forbidden', { status: 403 });
    }
    return serveFile(resolved, request);
  });

  protocol.handle(SCHEMES.hymn, (request) => {
    // vea-hymn://instrumental/246
    const url = new URL(request.url);
    const track = url.hostname === 'sung' ? 'sung' : 'instrumental';
    const raw = url.pathname.replace(/^\/+/, '');
    const num = parseInt(raw, 10);
    if (!Number.isInteger(num) || num < 1 || num > 999) {
      return new Response('Bad request', { status: 400 });
    }
    const name = `${String(num).padStart(3, '0')}.mp3`;
    const file = path.join(hymnAudioDir(track), name);
    if (!fs.existsSync(file)) {
      // Not downloaded yet: play it from the church's server meanwhile.
      const remote = remoteHymnUrl(`${track === 'sung' ? 'cantado' : 'instrumental'}/${name}`);
      if (remote) {
        const headers: Record<string, string> = {};
        const range = request.headers.get('range');
        if (range) headers.Range = range;
        if (remote.auth) headers.Authorization = remote.auth;
        return net.fetch(remote.url, { headers }).catch(() => new Response('Not found', { status: 404 }));
      }
    }
    return serveFile(file, request);
  });
}
