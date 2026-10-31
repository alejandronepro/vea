/**
 * Downloads from the web, as main reports them.
 *
 * Main runs yt-dlp and owns the queue; this mirrors it and does the one thing
 * main cannot: put each finished file into the media library, so a video
 * downloaded for Saturday is waiting in Mis recursos like any other.
 */

import { create } from 'zustand';
import type { DownloadJob } from '../../shared/ipc';
import { useLibrary } from './libraryStore';
import { toast } from './uiStore';
import { t } from '../lib/i18n';

interface DownloadState {
  jobs: DownloadJob[];
  init(): void;
}

/** Files already handed to the library, so a removed asset stays removed. */
const added = new Set<string>();
/** Jobs already announced as finished. */
const announced = new Set<string>();
let started = false;

/**
 * Add new finished files to the library. `quiet` is the first read after a
 * renderer reload: those files were added before it, and one the operator has
 * since removed must stay removed.
 */
function absorb(jobs: DownloadJob[], quiet: boolean): void {
  const files: { path: string; name: string }[] = [];
  for (const job of jobs) {
    for (const file of job.files) {
      if (added.has(file.path)) continue;
      added.add(file.path);
      files.push({ path: file.path, name: file.title });
    }
    if (job.state === 'done' && !announced.has(job.id)) {
      announced.add(job.id);
      if (!quiet) toast(`${t('download.finished')}: ${job.title}`, { tone: 'good' });
    }
  }
  if (files.length && !quiet) useLibrary.getState().addAssets(files);
}

export const useDownloads = create<DownloadState>((set) => ({
  jobs: [],
  init() {
    if (started || !window.vea?.onDownloads) return;
    started = true;
    window.vea.onDownloads((jobs) => {
      absorb(jobs, false);
      set({ jobs });
    });
    void window.vea.listDownloads().then((jobs) => {
      absorb(jobs, true);
      set({ jobs });
    });
  },
}));
