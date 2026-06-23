// Serve a local file path through the privileged vea-asset:// protocol so it loads in the
// renderer (raw absolute paths don't work from an http/file origin). Pass-through real URLs.
export function assetUrl(src: string | undefined | null): string {
  if (!src) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(src) || src.startsWith('data:')) return src;
  return `vea-asset://local/?p=${encodeURIComponent(src)}`;
}

export type AssetKind = 'image' | 'video' | 'pdf' | 'pptx' | 'other';

const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'];
const VIDEO_EXTS = ['mp4', 'webm', 'mov', 'avi', 'mkv'];

export function extOf(src: string): string {
  return src.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
}

export function assetKind(src: string): AssetKind {
  const ext = extOf(src);
  if (IMAGE_EXTS.includes(ext)) return 'image';
  if (VIDEO_EXTS.includes(ext)) return 'video';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'pptx' || ext === 'ppt') return 'pptx';
  return 'other';
}
