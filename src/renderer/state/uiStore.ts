import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import type { PanelState } from '../../shared/schema';
import { DEFAULT_MESSAGE_STYLE, DEFAULT_PANELS } from '../../shared/schema';
import { hydrate, persist } from './persist';
import { uid } from '../lib/util';
import type { Cue } from '../../shared/types';

/** What a panel would put on screen if Enviar were pressed now. */
export interface PreviewPick {
  cue: Cue;
  slideIndex?: number;
}

export type LibraryTab =
  | 'home'
  | 'hymnal'
  | 'bible'
  | 'assets'
  | 'downloads'
  | 'messages'
  | 'stream'
  | 'timer'
  | 'services'
  | 'settings';

/** The phone dialog: choosing, pairing a remote, or receiving a presenter's files. */
export type PhoneView = 'pick' | 'remote' | 'stage' | 'share' | 'devices';

export interface Toast {
  id: string;
  message: string;
  tone: 'info' | 'good' | 'warn';
  /** Shown as a button on the toast. */
  action?: { label: string; run(): void };
}

/**
 * The two ways of working. Preparar plans: the library is in front. Culto runs
 * the service: the screen is in front, big, with Siguiente under it.
 */
export type WorkMode = 'prep' | 'live';

interface UiState {
  tab: LibraryTab;
  mode: WorkMode;
  setMode(mode: WorkMode): void;
  /**
   * Open a page because the operator asked for it: every library page lives
   * in Preparar, so asking for one from Culto brings Preparar back. Pages
   * opened on their own (a USB stick, a phone's files) use `setTab` and leave
   * Culto where it is.
   */
  go(tab: LibraryTab): void;
  /** The library page that was open before Configuración or Transmisión. */
  backTab: LibraryTab;
  /** Leave Configuración or Transmisión for the page that was open before. */
  goBack(): void;
  paletteOpen: boolean;
  /** Text the palette opens with, for a search example the operator clicked. */
  paletteSeed: string;
  shortcutsOpen: boolean;
  /** The full-window presenter view: current and next slide, notes, timer. */
  presenterOpen: boolean;
  /** The Transmisión controls in a window of their own, off the tab. */
  streamWindowOpen: boolean;
  /** Bumped to bring that window to the front when it is already open. */
  streamWindowFocus: number;
  toasts: Toast[];

  /**
   * Each panel's current pick, by tab. With nothing on screen the big monitor
   * shows the pick of the tab in front, dimmed, so the operator sees how it
   * will look before sending it.
   */
  previews: Partial<Record<LibraryTab, PreviewPick | null>>;
  setPreview(tab: LibraryTab, pick: PreviewPick | null): void;

  /**
   * Where the operator had got to in each library panel.
   *
   * Panels read and write this instead of holding their own `useState`, so
   * leaving a tab and coming back no longer throws the work away — and because
   * it is persisted, neither does closing the app.
   */
  panels: PanelState;
  /** False until the stored panel state has been read, so the shell can wait. */
  panelsReady: boolean;

  /** A Settings section to open on the next visit, then forgotten. */
  settingsSection: string | null;
  /** Open Settings, at one section when given. */
  openSettings(section?: string): void;

  /** The phone dialog, open at one of its views, or closed. */
  phone: PhoneView | null;
  openPhone(view?: PhoneView): void;
  closePhone(): void;

  setTab(tab: LibraryTab): void;
  /** Merge a patch into one panel's remembered state. */
  setPanel<K extends keyof PanelState>(key: K, patch: Partial<PanelState[K]>): void;
  /** Read the stored panel state. Call once, at startup. */
  initPanels(): Promise<void>;

  openPalette(seed?: string): void;
  closePalette(): void;
  togglePalette(): void;
  setShortcutsOpen(open: boolean): void;
  setPresenterOpen(open: boolean): void;
  setStreamWindowOpen(open: boolean): void;

  toast(message: string, options?: { tone?: Toast['tone']; action?: Toast['action'] }): void;
  dismissToast(id: string): void;
}

const TOAST_MS = 5000;

/**
 * Merge stored panel state over the defaults, one level deep.
 *
 * A stored file written before a panel gained a field is missing that field,
 * and a panel handed `undefined` where it expects a string turns an input
 * uncontrolled mid-life. Everything is filled in here instead.
 */
function mergePanels(stored: Partial<PanelState> | null | undefined): PanelState {
  const s = stored ?? {};
  return {
    tab: s.tab ?? DEFAULT_PANELS.tab,
    hymnal: { ...DEFAULT_PANELS.hymnal, ...(s.hymnal ?? {}) },
    bible: { ...DEFAULT_PANELS.bible, ...(s.bible ?? {}) },
    assets: { ...DEFAULT_PANELS.assets, ...(s.assets ?? {}) },
    messages: {
      ...DEFAULT_PANELS.messages,
      ...(s.messages ?? {}),
      style: { ...DEFAULT_MESSAGE_STYLE, ...(s.messages?.style ?? {}) },
    },
    timer: { ...DEFAULT_PANELS.timer, ...(s.timer ?? {}) },
  };
}

export const useUi = create<UiState>((set, get) => ({
  tab: DEFAULT_PANELS.tab,
  mode: 'prep',
  setMode: (mode) => set({ mode }),
  go(tab) {
    get().setTab(tab);
    set({ mode: 'prep' });
  },
  backTab: 'home',
  goBack() {
    get().go(get().backTab);
  },
  paletteOpen: false,
  paletteSeed: '',
  shortcutsOpen: false,
  presenterOpen: false,
  streamWindowOpen: false,
  streamWindowFocus: 0,
  toasts: [],
  previews: {},
  setPreview: (tab, pick) => set((s) => ({ previews: { ...s.previews, [tab]: pick } })),
  panels: DEFAULT_PANELS,
  panelsReady: false,
  settingsSection: null,
  phone: null,

  openPhone: (view = 'pick') => set({ phone: view }),
  closePhone: () => set({ phone: null }),

  openSettings(section) {
    // Phones left Ajustes for the Teléfono dialog.
    if (section === 'remote') {
      set({ phone: 'devices' });
      return;
    }
    set({ settingsSection: section ?? null });
    get().go('settings');
  },

  setTab: (tab) => {
    const from = get().tab;
    if (from !== 'settings' && from !== 'stream' && from !== 'services') set({ backTab: from });
    set({ tab });
    // Settings is chrome rather than a library panel, but reopening onto it is
    // still where the operator was, so it is remembered like the rest.
    const panels = { ...get().panels, tab: tab === 'services' ? get().panels.tab : tab };
    set({ panels });
    persist('ui', panels);
  },

  setPanel(key, patch) {
    // `tab` is the one scalar in the shape, and it is set through `setTab`;
    // everything else is an object this merges a patch into.
    const panels: PanelState = {
      ...get().panels,
      [key]: { ...(get().panels[key] as object), ...(patch as object) },
    };
    set({ panels });
    persist('ui', panels);
  },

  async initPanels() {
    const stored = mergePanels(await hydrate<Partial<PanelState>>('ui', DEFAULT_PANELS));
    // Vea opens on its start page, not on last week's hymn: the search and the
    // open hymn are kept while moving between tabs, not across a restart.
    const panels = { ...stored, hymnal: { ...stored.hymnal, query: '', selected: null } };
    // It opens on Hoy: the program to run and whether Vea is ready for it.
    set({ panels, tab: 'home', panelsReady: true });
  },

  openPalette: (seed = '') => set({ paletteOpen: true, paletteSeed: seed }),
  closePalette: () => set({ paletteOpen: false }),
  togglePalette: () => set({ paletteOpen: !get().paletteOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setPresenterOpen: (presenterOpen) => set({ presenterOpen }),
  setStreamWindowOpen: (open) =>
    set(
      open && get().streamWindowOpen
        ? { streamWindowFocus: get().streamWindowFocus + 1 }
        : { streamWindowOpen: open },
    ),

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

/**
 * Publish a panel's pick for the idle monitor while the panel is mounted.
 * `key` says when the pick really changed, so a fresh cue object each render
 * does not resolve the slide again.
 */
export function usePreviewPick(tab: LibraryTab, pick: PreviewPick | null, key: string): void {
  const setPreview = useUi((s) => s.setPreview);
  const latest = useRef(pick);
  latest.current = pick;
  useEffect(() => {
    setPreview(tab, latest.current);
  }, [tab, key, setPreview]);
  useEffect(() => () => setPreview(tab, null), [tab, setPreview]);
}
