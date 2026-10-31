import type { AssetKind } from '../../shared/types';

/**
 * Absolute local paths cannot be loaded from the renderer's origin, so they go
 * through the privileged `vea-file://` protocol. Real URLs pass through.
 */
export function assetUrl(src: string | null | undefined): string {
  if (!src) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(src)) return src;
  return `vea-file://local/?p=${encodeURIComponent(src)}`;
}

export function hymnAudioUrl(number: number, track: 'instrumental' | 'sung'): string {
  return `vea-hymn://${track}/${number}`;
}

const IMAGE = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'avif', 'svg']);
const VIDEO = new Set(['mp4', 'webm', 'mov', 'm4v', 'mkv', 'avi']);
const AUDIO = new Set(['mp3', 'm4a', 'wav', 'ogg', 'aac', 'flac']);

export function extOf(src: string): string {
  return src.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
}

export function kindOf(src: string): AssetKind {
  const ext = extOf(src);
  if (IMAGE.has(ext)) return 'image';
  if (VIDEO.has(ext)) return 'video';
  if (AUDIO.has(ext)) return 'audio';
  return 'document';
}

/** Strip the directory and extension: "/a/b/Sunset Loop.mp4" -> "Sunset Loop". */
export function baseName(path: string): string {
  const file = path.split(/[\\/]/).pop() ?? path;
  return file.replace(/\.[^.]+$/, '');
}
