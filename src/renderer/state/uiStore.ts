import { create } from 'zustand';
import { uid } from '../lib/util';

export type LibraryTab =
  | 'hymnal'
  | 'bible'
  | 'assets'
  | 'messages'
  | 'timer'
  | 'services'
  | 'settings';

export interface Toast {
  id: string;
  message: string;
  tone: 'info' | 'good' | 'warn';
  /** Shown as a button on the toast. */
  action?: { label: string; run(): void };
}

interface UiState {
  tab: LibraryTab;
  paletteOpen: boolean;
  shortcutsOpen: boolean;
  toasts: Toast[];

  setTab(tab: LibraryTab): void;
  openPalette(): void;
  closePalette(): void;
  togglePalette(): void;
  setShortcutsOpen(open: boolean): void;

  toast(message: string, options?: { tone?: Toast['tone']; action?: Toast['action'] }): void;
  dismissToast(id: string): void;
}

const TOAST_MS = 5000;

export const useUi = create<UiState>((set, get) => ({
  tab: 'hymnal',
  paletteOpen: false,
  shortcutsOpen: false,
  toasts: [],

  setTab: (tab) => set({ tab }),
  openPalette: () => set({ paletteOpen: true }),
  closePalette: () => set({ paletteOpen: false }),
  togglePalette: () => set({ paletteOpen: !get().paletteOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),

  toast(message, options) {
    const entry: Toast = {
      id: uid('t'),
      message,
      tone: options?.tone ?? 'info',
      action: options?.action,
    };
    // One toast at a time: a stack of them covers the rundown, which is the one
    // thing the operator needs to keep seeing.
    set({ toasts: [entry] });
    setTimeout(() => get().dismissToast(entry.id), TOAST_MS);
  },

  dismissToast(id) {
    set({ toasts: get().toasts.filter((toast) => toast.id !== id) });
  },
}));

export function toast(message: string, options?: { tone?: Toast['tone']; action?: Toast['action'] }): void {
  useUi.getState().toast(message, options);
}
