/**
 * Services, assets and saved messages.
 *
 * Deletes are real deletes plus an undo snapshot, rather than the soft-delete /
 * archive / trash / purge machinery 1.x carried. An operator who removes the
 * wrong cue two minutes before the service wants one keystroke to put it back,
 * not a trash folder to go and visit.
 */

import { create } from 'zustand';
import type { Asset, Cue, MessagePreset, Service } from '../../shared/types';
import { DEFAULT_RECENTS, type Recents } from '../../shared/schema';
import { kindOf } from '../lib/assetUrl';
import { reorder, uid } from '../lib/util';
import { hydrate, persist } from './persist';
import { usePlayback } from './playbackStore';

export interface UndoEntry {
  message: string;
  undo(): void;
}

interface LibraryState {
  services: Service[];
  assets: Asset[];
  presets: MessagePreset[];
  recents: Recents;
  ready: boolean;
  /** The service open in the rundown pane. */
  activeServiceId: string | null;
  /** The most recent reversible action, surfaced as a toast. */
  lastUndo: UndoEntry | null;

  init(): Promise<void>;

  // Services
  createService(name?: string): string;
  updateService(id: string, patch: Partial<Service>): void;
  deleteService(id: string): void;
  duplicateService(id: string): void;
  setActiveService(id: string | null): void;

  // Cues
  addCues(serviceId: string, cues: Cue[], at?: number): void;
  updateCue(serviceId: string, cueId: string, patch: Partial<Cue>): void;
  removeCue(serviceId: string, cueId: string): void;
  moveCue(serviceId: string, from: number, to: number): void;

  // Assets
  addAssets(files: { path: string; name?: string }[]): Asset[];
  updateAsset(id: string, patch: Partial<Asset>): void;
  removeAsset(id: string): void;

  // Presets
  savePreset(preset: Omit<MessagePreset, 'id'>): void;
  removePreset(id: string): void;

  // Recents
  noteHymn(number: number): void;
  noteBible(ref: string): void;
  noteService(id: string): void;

  clearUndo(): void;
}

const RECENT_LIMIT = 12;

function stamp(service: Service): Service {
  return { ...service, updatedAt: new Date().toISOString() };
}

function pushFront<T>(list: T[], value: T, limit = RECENT_LIMIT): T[] {
  return [value, ...list.filter((item) => item !== value)].slice(0, limit);
}

export const useLibrary = create<LibraryState>((set, get) => {
  /** Apply a change to one service, persist the result, and keep a live deck in step. */
  function withService(id: string, change: (service: Service) => Service): void {
    const services = get().services.map((service) =>
      service.id === id ? stamp(change(service)) : service,
    );
    set({ services });
    persist('services', services);

    const updated = services.find((service) => service.id === id);
    if (updated) usePlayback.getState().syncDeck(updated.cues, id);
  }

  function remember(message: string, undo: () => void): void {
    set({ lastUndo: { message, undo } });
  }

  return {
    services: [],
    assets: [],
    presets: [],
    recents: DEFAULT_RECENTS,
    ready: false,
    activeServiceId: null,
    lastUndo: null,

    async init() {
      const [services, assets, presets, recents] = await Promise.all([
        hydrate<Service[]>('services', []),
        hydrate<Asset[]>('assets', []),
        hydrate<MessagePreset[]>('message-presets', []),
        hydrate<Recents>('recents', DEFAULT_RECENTS),
      ]);

      // Open the service planned for today, else the most recently touched one,
      // so launching on a Saturday morning lands on the right rundown.
      const today = new Date().toISOString().slice(0, 10);
      const active =
        services.find((service) => !service.archived && service.date === today) ??
        services.find((service) => !service.archived && service.pinned) ??
        [...services].filter((s) => !s.archived).sort(byUpdated)[0];

      set({
        services,
        assets,
        presets,
        recents: { ...DEFAULT_RECENTS, ...recents },
        activeServiceId: active?.id ?? null,
        ready: true,
      });
    },

    // ── Services ────────────────────────────────────────────────────────────
    createService(name) {
      const now = new Date().toISOString();
      const service: Service = {
        id: uid('svc'),
        name: name?.trim() || defaultServiceName(),
        cues: [],
        date: now.slice(0, 10),
        createdAt: now,
        updatedAt: now,
      };
      const services = [service, ...get().services];
      set({ services, activeServiceId: service.id });
      persist('services', services);
      return service.id;
    },

    updateService(id, patch) {
      withService(id, (service) => ({ ...service, ...patch }));
    },

    deleteService(id) {
      const { services, activeServiceId } = get();
      const index = services.findIndex((service) => service.id === id);
      if (index === -1) return;
      const removed = services[index];

      const next = services.filter((service) => service.id !== id);
      set({
        services: next,
        activeServiceId: activeServiceId === id ? (next[0]?.id ?? null) : activeServiceId,
      });
      persist('services', next);

      remember(`Se eliminó "${removed.name}"`, () => {
        const restored = [...get().services];
        restored.splice(Math.min(index, restored.length), 0, removed);
        set({ services: restored, activeServiceId: removed.id, lastUndo: null });
        persist('services', restored);
      });
    },

    duplicateService(id) {
      const source = get().services.find((service) => service.id === id);
      if (!source) return;
      const now = new Date().toISOString();
      const copy: Service = {
        ...source,
        id: uid('svc'),
        name: `${source.name} (copia)`,
        cues: source.cues.map((cue) => ({ ...cue, id: uid('cue') })),
        pinned: false,
        createdAt: now,
        updatedAt: now,
      };
      const services = [copy, ...get().services];
      set({ services, activeServiceId: copy.id });
      persist('services', services);
    },

    setActiveService(id) {
      set({ activeServiceId: id });
      if (id) get().noteService(id);
    },

    // ── Cues ────────────────────────────────────────────────────────────────
    addCues(serviceId, cues, at) {
      if (cues.length === 0) return;
      withService(serviceId, (service) => {
        const next = [...service.cues];
        next.splice(at ?? next.length, 0, ...cues);
        return { ...service, cues: next };
      });
    },

    updateCue(serviceId, cueId, patch) {
      withService(serviceId, (service) => ({
        ...service,
        cues: service.cues.map((cue) => (cue.id === cueId ? { ...cue, ...patch } : cue)),
      }));
    },

    removeCue(serviceId, cueId) {
      const service = get().services.find((s) => s.id === serviceId);
      const index = service?.cues.findIndex((cue) => cue.id === cueId) ?? -1;
      if (!service || index === -1) return;
      const removed = service.cues[index];

      withService(serviceId, (s) => ({ ...s, cues: s.cues.filter((cue) => cue.id !== cueId) }));

      remember(`Se quitó "${removed.title ?? removed.label}"`, () => {
        withService(serviceId, (s) => {
          const cues = [...s.cues];
          cues.splice(Math.min(index, cues.length), 0, removed);
          return { ...s, cues };
        });
        set({ lastUndo: null });
      });
    },

    moveCue(serviceId, from, to) {
      withService(serviceId, (service) => ({ ...service, cues: reorder(service.cues, from, to) }));
    },

    // ── Assets ──────────────────────────────────────────────────────────────
    addAssets(files) {
      const existing = new Set(get().assets.map((asset) => asset.path));
      const added: Asset[] = [];

      for (const file of files) {
        if (existing.has(file.path)) continue;
        existing.add(file.path);
        added.push({
          id: uid('ast'),
          name: file.name ?? file.path.split(/[\\/]/).pop() ?? 'Recurso',
          kind: kindOf(file.path),
          path: file.path,
          addedAt: new Date().toISOString(),
        });
      }

      if (added.length === 0) return [];
      const assets = [...added, ...get().assets];
      set({ assets });
      persist('assets', assets);
      return added;
    },

    updateAsset(id, patch) {
      const assets = get().assets.map((asset) => (asset.id === id ? { ...asset, ...patch } : asset));
      set({ assets });
      persist('assets', assets);
    },

    removeAsset(id) {
      const { assets } = get();
      const index = assets.findIndex((asset) => asset.id === id);
      if (index === -1) return;
      const removed = assets[index];

      const next = assets.filter((asset) => asset.id !== id);
      set({ assets: next });
      persist('assets', next);

      remember(`Se quitó "${removed.name}"`, () => {
        const restored = [...get().assets];
        restored.splice(Math.min(index, restored.length), 0, removed);
        set({ assets: restored, lastUndo: null });
        persist('assets', restored);
      });
    },

    // ── Presets ─────────────────────────────────────────────────────────────
    savePreset(preset) {
      const presets = [{ ...preset, id: uid('msg') }, ...get().presets];
      set({ presets });
      persist('message-presets', presets);
    },

    removePreset(id) {
      const presets = get().presets.filter((preset) => preset.id !== id);
      set({ presets });
      persist('message-presets', presets);
    },

    // ── Recents ─────────────────────────────────────────────────────────────
    noteHymn(number) {
      const recents = { ...get().recents, hymns: pushFront(get().recents.hymns, number) };
      set({ recents });
      persist('recents', recents);
    },

    noteBible(ref) {
      const recents = { ...get().recents, bible: pushFront(get().recents.bible, ref) };
      set({ recents });
      persist('recents', recents);
    },

    noteService(id) {
      const recents = { ...get().recents, services: pushFront(get().recents.services, id, 6) };
      set({ recents });
      persist('recents', recents);
    },

    clearUndo() {
      set({ lastUndo: null });
    },
  };
});

function byUpdated(a: Service, b: Service): number {
  return b.updatedAt.localeCompare(a.updatedAt);
}

/** "Culto del sábado 26 de septiembre" — the name an operator would have typed. */
function defaultServiceName(): string {
  const now = new Date();
  const weekday = now.toLocaleDateString('es', { weekday: 'long' });
  const date = now.toLocaleDateString('es', { day: 'numeric', month: 'long' });
  return `Culto del ${weekday} ${date}`;
}

/** Non-reactive read for callbacks. */
export function activeService(): Service | null {
  const { services, activeServiceId } = useLibrary.getState();
  return services.find((service) => service.id === activeServiceId) ?? null;
}
