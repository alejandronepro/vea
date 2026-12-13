import { useEffect } from 'react';
import { create } from 'zustand';
import type { UsbDrive } from '../../shared/ipc';
import type { Cue } from '../../shared/types';
import { t } from '../lib/i18n';
import { baseName } from '../lib/assetUrl';
import { useLibrary } from './libraryStore';
import { useUi, toast } from './uiStore';
import { cueForFileNow, warmDecks } from './decks';
import { insertCues } from './actions';

/**
 * USB sticks, as the control window sees them.
 *
 * Plugging one in says so, with a button that opens its files in Recursos.
 * Anything taken from a stick is copied into Vea first (`bring`), so pulling
 * the stick out never breaks the program or the screen.
 */
interface UsbState {
  drives: UsbDrive[];
  /** The stick open in Recursos › Explorar, or null for the computer's folders. */
  open: string | null;
  setOpen(path: string | null): void;
}

export const useUsb = create<UsbState>((set) => ({
  drives: [],
  open: null,
  setOpen: (open) => set({ open }),
}));

export function driveName(drive: UsbDrive): string {
  return drive.letter ? `${drive.label} (${drive.letter})` : drive.label;
}

/** Open a stick's files in Recursos. */
export function showUsb(path: string): void {
  const ui = useUi.getState();
  ui.setTab('assets');
  ui.setPanel('assets', { mode: 'browse' });
  useUsb.setState({ open: path });
}

function apply(drives: UsbDrive[], announce: boolean): void {
  const before = useUsb.getState();
  const fresh = drives.filter((drive) => !before.drives.some((d) => d.path === drive.path));
  useUsb.setState({
    drives,
    open: before.open && drives.some((d) => d.path === before.open) ? before.open : null,
  });
  if (!announce) return;
  const added = fresh[fresh.length - 1];
  if (added) {
    toast(t('usb.connected').replace('{name}', driveName(added)), {
      tone: 'good',
      action: { label: t('usb.show'), run: () => showUsb(added.path) },
    });
  } else if (before.drives.some((drive) => !drives.some((d) => d.path === drive.path))) {
    toast(t('usb.removed'));
  }
}

/** Mounted once, at the App root. */
export function useUsbWatch(): void {
  useEffect(() => {
    if (!window.vea?.usbDrives) return;
    void window.vea.usbDrives().then((drives) => apply(drives, false));
    return window.vea.onUsbDrives((drives) => apply(drives, true));
  }, []);
}

/** Copy files off the stick. Paths that could not be copied are left out, with a warning. */
export async function bring(paths: string[]): Promise<string[]> {
  if (paths.length === 0) return [];
  const copied = await window.vea.usbImport(paths);
  const ok = copied.filter((p): p is string => !!p);
  if (ok.length < paths.length) toast(t('usb.copyFailed'), { tone: 'warn' });
  return ok;
}

/** Copy, then add to Recursos. */
export async function addUsbToLibrary(paths: string[]): Promise<void> {
  const copied = await bring(paths);
  if (copied.length === 0) return;
  useLibrary.getState().addAssets(copied.map((path) => ({ path, name: baseName(path) })));
  warmDecks(copied);
  toast(
    copied.length === 1
      ? t('usb.addedOne').replace('{name}', baseName(copied[0]))
      : t('usb.addedMany').replace('{n}', String(copied.length)),
    { tone: 'good' },
  );
}

/** Copy, then add to the end of the program that is open, and to Recursos. */
export async function addUsbToService(paths: string[]): Promise<void> {
  const serviceId = useLibrary.getState().activeServiceId;
  if (!serviceId) {
    toast(t('service.noneSelected'), { tone: 'warn' });
    return;
  }
  const copied = await bring(paths);
  if (copied.length === 0) return;
  useLibrary.getState().addAssets(copied.map((path) => ({ path, name: baseName(path) })));
  const cues: Cue[] = copied.map((path) => cueForFileNow(path, baseName(path)));
  insertCues(serviceId, cues);
}

/** Copy one file, then hand its cue on (to Vista previa or the screen). */
export async function withUsbCue(path: string, act: (cue: Cue) => unknown): Promise<void> {
  const [copied] = await bring([path]);
  if (copied) void act(cueForFileNow(copied, baseName(copied)));
}
