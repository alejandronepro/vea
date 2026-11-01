/**
 * Dragging library items into a programa.
 *
 * A drag carries a promise of cues rather than the cues themselves: a
 * presentation has to be rendered before it is a cue, and that should happen
 * when it is dropped, not when the drag starts. The payload lives here, in
 * module state, because both ends are in the same window; the dataTransfer
 * only carries a marker so the rundown can tell a cue drag from a stray one.
 */

import type { Cue } from '../../shared/types';
import { cueForFile, warmDecks } from './decks';
import { useLibrary } from './libraryStore';

export const CUE_DRAG_TYPE = 'application/x-vea-cues';

type Build = () => Cue[] | Promise<Cue[]>;

let pending: Build | null = null;

/** Start dragging whatever `build` will turn into cues on drop. */
export function startCueDrag(event: React.DragEvent, build: Build, label: string): void {
  pending = build;
  event.dataTransfer.effectAllowed = 'copy';
  event.dataTransfer.setData(CUE_DRAG_TYPE, '1');
  event.dataTransfer.setData('text/plain', label);
}

/** Forget the payload once the drag is over, dropped or not. */
export function endCueDrag(): void {
  pending = null;
}

/** Whether a drag is something a programa accepts: a library item or files. */
export function acceptsDrop(event: React.DragEvent): boolean {
  const types = event.dataTransfer.types;
  return types.includes(CUE_DRAG_TYPE) || types.includes('Files');
}

/**
 * The cues a drop stands for. Files from the desktop are added to the media
 * library as well, so they are there next week too.
 */
export async function cuesFromDrop(event: React.DragEvent): Promise<Cue[]> {
  if (event.dataTransfer.types.includes(CUE_DRAG_TYPE)) {
    const build = pending;
    pending = null;
    return build ? await build() : [];
  }

  const paths = Array.from(event.dataTransfer.files)
    .map((file) => window.vea?.pathForFile(file))
    .filter((path): path is string => !!path);
  if (paths.length === 0) return [];

  useLibrary.getState().addAssets(paths.map((path) => ({ path })));
  warmDecks(paths);
  return cuesForFiles(paths.map((path) => ({ path })));
}

/** Cues for files, in order, skipping any that cannot be shown. */
export async function cuesForFiles(files: { path: string; name?: string }[]): Promise<Cue[]> {
  const cues = await Promise.all(files.map((file) => cueForFile(file.path, file.name)));
  return cues.filter((cue): cue is Cue => !!cue);
}

/** Props that make an element draggable into a programa. */
export function cueDragProps(build: Build, label: string) {
  return {
    draggable: true,
    onDragStart: (event: React.DragEvent) => startCueDrag(event, build, label),
    onDragEnd: endCueDrag,
  };
}
