import { create } from 'zustand';
import { DEFAULT_SETTINGS, DEFAULT_THEME } from '../../shared/schema';
import type {
  DisplayInfo,
  OutputTheme,
  OutputWindowState,
  Settings,
  UiScale,
} from '../../shared/types';
import { setLanguage } from '../lib/i18n';
import { hydrate, persist } from './persist';

interface SettingsState {
  settings: Settings;
  ready: boolean;
  displays: DisplayInfo[];
  outputWindow: OutputWindowState;

  init(): Promise<void>;
  update(patch: Partial<Settings>): void;
  updateTheme(patch: Partial<OutputTheme>): void;
  resetTheme(): void;
  setOutputDisplay(displayId: number | 'auto'): Promise<void>;
  openOutput(): Promise<void>;
  closeOutput(): Promise<void>;
}

/** The multiplier behind every type step and row height in the panel. */
const SCALE: Record<UiScale, number> = {
  compact: 0.88,
  normal: 1,
  large: 1.14,
  xlarge: 1.3,
};

/** Appearance, language and panel size are side effects of settings, applied in one place. */
function applyChrome(settings: Settings): void {
  const root = document.documentElement;
  root.dataset.appearance = settings.appearance;
  root.style.setProperty('--ui-scale', String(SCALE[settings.uiScale] ?? 1));
  setLanguage(settings.language);
}

export const useSettings = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  ready: false,
  displays: [],
  outputWindow: { open: false, displayId: null, fullscreen: false },

  async init() {
    const stored = await hydrate<Settings>('settings', DEFAULT_SETTINGS);
    // Merge over the defaults so a key added in a later build is present even
    // when the stored file predates it.
    const settings: Settings = {
      ...DEFAULT_SETTINGS,
      ...stored,
      clock: { ...DEFAULT_SETTINGS.clock, ...(stored.clock ?? {}) },
      // The words are kept, but the strip never comes back on by itself: a
      // notice from last week reappearing over this week's service is the
      // kind of surprise the operator cannot see coming.
      ticker: { ...DEFAULT_SETTINGS.ticker, ...(stored.ticker ?? {}), show: false },
      // The same for the effect: chosen once, switched on by hand each time.
      effect: { ...DEFAULT_SETTINGS.effect, ...(stored.effect ?? {}), show: false },
      theme: { ...DEFAULT_THEME, ...(stored.theme ?? {}) },
      stream: { ...DEFAULT_SETTINGS.stream!, ...(stored.stream ?? {}) },
      obs: {
        ...DEFAULT_SETTINGS.obs!,
        ...(stored.obs ?? {}),
        scenes: { ...DEFAULT_SETTINGS.obs!.scenes, ...(stored.obs?.scenes ?? {}) },
      },
    };
    applyChrome(settings);
    set({ settings, ready: true });

    // `setOutputDisplay` re-applies the stored display preference and reports
    // the window state without opening anything — main decides at startup
    // whether the output window should exist.
    const [displays, windowState] = await Promise.all([
      window.vea.listDisplays(),
      window.vea.setOutputDisplay(settings.outputDisplay).catch(() => get().outputWindow),
    ]);
    set({ displays, outputWindow: windowState });

    window.vea.onDisplaysChanged((next) => set({ displays: next }));
    window.vea.onOutputWindowState((next) => set({ outputWindow: next }));
  },

  update(patch) {
    const settings = { ...get().settings, ...patch };
    applyChrome(settings);
    set({ settings });
    persist('settings', settings);
  },

  updateTheme(patch) {
    get().update({ theme: { ...get().settings.theme, ...patch } });
  },

  resetTheme() {
    get().update({ theme: DEFAULT_THEME });
  },

  async setOutputDisplay(displayId) {
    get().update({ outputDisplay: displayId });
    const state = await window.vea.setOutputDisplay(displayId);
    set({ outputWindow: state });
  },

  async openOutput() {
    set({ outputWindow: await window.vea.openOutput() });
  },

  async closeOutput() {
    set({ outputWindow: await window.vea.closeOutput() });
  },
}));

/** Non-reactive read, for callbacks that must not re-subscribe. */
export function currentSettings(): Settings {
  return useSettings.getState().settings;
}
