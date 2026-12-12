/**
 * Services, assets and saved messages.
 *
 * Deletes are real deletes plus an undo snapshot, rather than the soft-delete /
 * archive / trash / purge machinery 1.x carried. An operator who removes the
 * wrong cue two minutes before the service wants one keystroke to put it back,
 * not a trash folder to go and visit.
 */

import { create } from 'zustand';
import type { Asset, Cue, MessagePreset, Service, SlideSet, TickerPreset, ServiceFolder } from '../../shared/types';
import type { SyncPull } from '../../shared/programSync';
import { DEFAULT_RECENTS, type Recents } from '../../shared/schema';
import { expandCues } from '../domain/deck';
import { kindOf } from '../lib/assetUrl';
import { reorder, uid } from '../lib/util';
import { hydrate, persist } from './persist';
import { usePlayback } from './playbackStore';
import { toast } from './uiStore';
import { t } from '../lib/i18n';

export interface UndoEntry {
  message: string;
  undo(): void;
}

/** Programs and folders as they were before one change, and what the change was. */
interface Snapshot {
  services: Service[];
  folders: ServiceFolder[];
  activeServiceId: string | null;
  label: string;
}

/** Enough for a whole morning of edits; a snapshot shares every unchanged program. */
const HISTORY_LIMIT = 50;
/** Edits to the same thing this close together (typing a name) undo as one. */
const COALESCE_MS = 1500;

interface LibraryState {
  services: Service[];
  /** Drawers services are filed in. They nest; a folder holds nothing else. */
  folders: ServiceFolder[];
  assets: Asset[];
  presets: MessagePreset[];
  tickerPresets: TickerPreset[];
  /** Sets made in the slide builder. */
  slideSets: SlideSet[];
  recents: Recents;
  ready: boolean;
  /** The service open in the rundown pane. */
  activeServiceId: string | null;
  /** The most recent reversible action, surfaced as a toast. */
  lastUndo: UndoEntry | null;
  /** What Deshacer would undo, newest last. Programs and folders only. */
  past: Snapshot[];
  /** What Rehacer would put back, after an undo. */
  future: Snapshot[];

  /** Put programs and folders back as they were before the last change. */
  undo(): void;
  redo(): void;

  init(): Promise<void>;

  // Services
  createService(name?: string, folderId?: string | null): string;
  updateService(id: string, patch: Partial<Service>): void;
  deleteService(id: string): void;
  duplicateService(id: string): void;
  setActiveService(id: string | null): void;

  // Folders
  createFolder(name: string, parentId: string | null): string;
  renameFolder(id: string, name: string): void;
  /** Removes the folder; what was inside it moves up to its parent. */
  deleteFolder(id: string): void;
  moveService(id: string, folderId: string | null): void;
  moveFolder(id: string, parentId: string | null): void;

  // Cues
  addCues(serviceId: string, cues: Cue[], at?: number): void;
  updateCue(serviceId: string, cueId: string, patch: Partial<Cue>): void;
  removeCue(serviceId: string, cueId: string): void;
  moveCue(serviceId: string, from: number, to: number): void;
  /** A presentation finished rendering: rows of it that lack a count get one. Not an undo step. */
  setSlideCount(path: string, count: number): void;

  // Assets
  addAssets(files: { path: string; name?: string; receivedFrom?: string; forDate?: string; receivedNote?: string }[]): Asset[];
  updateAsset(id: string, patch: Partial<Asset>): void;
  removeAsset(id: string): void;

  // Presets
  savePreset(preset: Omit<MessagePreset, 'id'>): void;
  removePreset(id: string): void;
  saveTickerPreset(preset: Omit<TickerPreset, 'id'>): void;
  removeTickerPreset(id: string): void;

  // Slide builder
  /** Add or replace a set, and refresh the copies of it in this computer's programs. */
  saveSlideSet(set: SlideSet): void;
  removeSlideSet(id: string): void;

  // Recents
  noteHymn(number: number): void;
  /** A hymn reached the screen today: kept for the history. */
  noteHymnSung(number: number): void;
  noteBible(ref: string): void;
  noteService(id: string): void;

  clearUndo(): void;

  /** Take in what the shared folder had that was newer. Stamps nothing. */
  applySync(pull: SyncPull): void;
}

const RECENT_LIMIT = 12;

function stamp(service: Service): Service {
  return { ...service, updatedAt: new Date().toISOString() };
}

function stampFolder(folder: ServiceFolder): ServiceFolder {
  return { ...folder, updatedAt: new Date().toISOString() };
}

/** Today on this computer's calendar, "YYYY-MM-DD". */
export function localDay(at = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

function pushFront<T>(list: T[], value: T, limit = RECENT_LIMIT): T[] {
  return [value, ...list.filter((item) => item !== value)].slice(0, limit);
}

export const useLibrary = create<LibraryState>((set, get) => {
  const set_ = set;
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  /** Apply a change to one service, persist the result, and keep a live deck in step. */
  function withService(id: string, change: (service: Service) => Service): void {
    const services = get().services.map((service) =>
      service.id === id ? stamp(change(service)) : service,
    );
    set({ services });
    persist('services', services);
    resyncLiveDeck(services);
  }

  /**
   * Rebuild the running deck from whatever the services now say.
   *
   * It is not enough to hand the edited service's own cues over: a service can
   * be nested inside the one that is live, so editing a service nobody is
   * looking at can still change what comes next on the screen. Re-expanding
   * from the running service covers both cases with one rule.
   */
  function resyncLiveDeck(services: Service[]): void {
    const playback = usePlayback.getState();
    const source = playback.source;
    if (!playback.live || source.kind !== 'service') return;
    const running = services.find((service) => service.id === source.serviceId);
    if (running) playback.syncDeck(expandCues(running.cues, services), running.id);
  }

  function remember(message: string, undo: () => void): void {
    set({ lastUndo: { message, undo } });
  }

  let lastKey = '';
  let lastAt = 0;

  /**
   * Note how programs and folders are before a change, so Deshacer can put
   * them back. `key` names what is being edited: a second edit of the same
   * thing straight after the first (each letter of a new name) is one step.
   */
  function record(label: string, key = ''): void {
    const now = Date.now();
    if (key && key === lastKey && now - lastAt < COALESCE_MS) {
      lastAt = now;
      return;
    }
    lastKey = key;
    lastAt = now;
    const { services, folders, activeServiceId, past } = get();
    set({ past: [...past, { services, folders, activeServiceId, label }].slice(-HISTORY_LIMIT), future: [] });
  }

  /** Swap the current programs and folders for a snapshot, and save. */
  function restore(to: Snapshot): Snapshot {
    const { services, folders, activeServiceId } = get();
    const stamp = new Date().toISOString();
    // Stamped, so a shared folder takes the undo as the newer edit.
    const touched = new Set(
      [...to.services, ...services]
        .filter((s) => !services.includes(s) || !to.services.includes(s))
        .map((s) => s.id),
    );
    const next = to.services.map((s) => (touched.has(s.id) ? { ...s, updatedAt: stamp } : s));
    const active =
      to.activeServiceId && next.some((s) => s.id === to.activeServiceId)
        ? to.activeServiceId
        : activeServiceId && next.some((s) => s.id === activeServiceId)
          ? activeServiceId
          : (next[0]?.id ?? null);
    set({ services: next, folders: to.folders, activeServiceId: active, lastUndo: null });
    persist('services', next);
    persist('service-folders', to.folders);
    resyncLiveDeck(next);
    lastKey = '';
    return { services, folders, activeServiceId, label: to.label };
  }

  return {
    services: [],
    folders: [],
    assets: [],
    presets: [],
    tickerPresets: [],
    slideSets: [],
    recents: DEFAULT_RECENTS,
    ready: false,
    activeServiceId: null,
    lastUndo: null,
    past: [],
    future: [],

    undo() {
      const { past, future } = get();
      const to = past[past.length - 1];
      if (!to) return;
      const now = restore(to);
      set({ past: past.slice(0, -1), future: [...future, now] });
      toast(`${t('undo.done')}: ${to.label}`);
    },

    redo() {
      const { past, future } = get();
      const to = future[future.length - 1];
      if (!to) return;
      const now = restore(to);
      set({ future: future.slice(0, -1), past: [...past, now] });
      toast(`${t('undo.redone')}: ${to.label}`);
    },

    async init() {
      const [services, folders, assets, presets, recents, tickerPresets, slideSets] = await Promise.all([
        hydrate<Service[]>('services', []),
        hydrate<ServiceFolder[]>('service-folders', []),
        hydrate<Asset[]>('assets', []),
        hydrate<MessagePreset[]>('message-presets', []),
        hydrate<Recents>('recents', DEFAULT_RECENTS),
        hydrate<TickerPreset[]>('ticker-presets', []),
        hydrate<SlideSet[]>('slide-sets', []),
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
        folders,
        assets,
        presets,
        tickerPresets: Array.isArray(tickerPresets) ? tickerPresets : [],
        slideSets: Array.isArray(slideSets) ? slideSets : [],
        recents: { ...DEFAULT_RECENTS, ...recents },
        activeServiceId: active?.id ?? null,
        ready: true,
      });
    },

    // ── Services ────────────────────────────────────────────────────────────
    createService(name, folderId = null) {
      record(t('undo.createService'));
      const now = new Date().toISOString();
      const service: Service = {
        id: uid('svc'),
        name: name?.trim() || defaultServiceName(),
        cues: [],
        folderId,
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
      record(patch.name !== undefined ? t('undo.renameService') : t('undo.editService'), `service:${id}:${Object.keys(patch).join(',')}`);
      withService(id, (service) => ({ ...service, ...patch }));
    },

    deleteService(id) {
      const { services, activeServiceId } = get();
      const index = services.findIndex((service) => service.id === id);
      if (index === -1) return;
      const removed = services[index];
      record(`${t('undo.deleteService')} "${removed.name}"`);

      const next = services.filter((service) => service.id !== id);
      set({
        services: next,
        activeServiceId: activeServiceId === id ? (next[0]?.id ?? null) : activeServiceId,
      });
      persist('services', next);

      remember(`${t('undo.deletedService')} "${removed.name}"`, () => get().undo());
    },

    duplicateService(id) {
      const source = get().services.find((service) => service.id === id);
      if (!source) return;
      record(t('undo.duplicateService'));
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

    // ── Folders ─────────────────────────────────────────────────────────────
    createFolder(name, parentId) {
      record(t('undo.createFolder'));
      const folder: ServiceFolder = {
        id: uid('fld'),
        name: name.trim() || 'Carpeta',
        parentId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const folders = [...get().folders, folder];
      set({ folders });
      persist('service-folders', folders);
      return folder.id;
    },

    renameFolder(id, name) {
      record(t('undo.renameFolder'), `folder:${id}`);
      const folders = get().folders.map((folder) =>
        folder.id === id ? stampFolder({ ...folder, name: name.trim() || folder.name }) : folder,
      );
      set({ folders });
      persist('service-folders', folders);
    },

    /**
     * Deleting a drawer must not delete what is in it.
     *
     * Everything the folder held moves up to its parent instead, so a
     * mis-click on a folder icon can never take a service — the one thing in
     * this app that took real work to build — with it.
     */
    deleteFolder(id) {
      const removed = get().folders.find((folder) => folder.id === id);
      if (!removed) return;
      record(`${t('undo.deleteFolder')} "${removed.name}"`);
      const parentId = removed.parentId;

      const folders = get()
        .folders.filter((folder) => folder.id !== id)
        .map((folder) => (folder.parentId === id ? stampFolder({ ...folder, parentId }) : folder));
      const services = get().services.map((service) =>
        service.folderId === id ? stamp({ ...service, folderId: parentId }) : service,
      );

      set({ folders, services });
      persist('service-folders', folders);
      persist('services', services);

      remember(`${t('undo.deletedFolder')} "${removed.name}"`, () => get().undo());
    },

    moveService(id, folderId) {
      record(t('undo.move'));
      const services = get().services.map((service) =>
        service.id === id ? stamp({ ...service, folderId }) : service,
      );
      set({ services });
      persist('services', services);
    },

    moveFolder(id, parentId) {
      // A folder cannot be filed inside itself or inside its own descendants.
      if (id === parentId) return;
      const folders = get().folders;
      let walk = parentId;
      while (walk) {
        if (walk === id) return;
        walk = folders.find((folder) => folder.id === walk)?.parentId ?? null;
      }
      record(t('undo.move'));

      const next = folders.map((folder) => (folder.id === id ? stampFolder({ ...folder, parentId }) : folder));
      set({ folders: next });
      persist('service-folders', next);
    },

    // ── Cues ────────────────────────────────────────────────────────────────
    addCues(serviceId, cues, at) {
      if (cues.length === 0) return;
      record(cues.length === 1 ? `${t('undo.add')} "${cues[0].title ?? cues[0].label}"` : t('undo.addMany'));
      withService(serviceId, (service) => {
        const next = [...service.cues];
        next.splice(at ?? next.length, 0, ...cues);
        return { ...service, cues: next };
      });
    },

    updateCue(serviceId, cueId, patch) {
      record(t('undo.editCue'), `cue:${cueId}:${Object.keys(patch).join(',')}`);
      withService(serviceId, (service) => ({
        ...service,
        cues: service.cues.map((cue) => (cue.id === cueId ? { ...cue, ...patch } : cue)),
      }));
    },

    setSlideCount(path, count) {
      const lacks = (cue: Cue) => cue.kind === 'slides' && cue.ref === path && cue.options?.slideCount !== count;
      if (!get().services.some((service) => service.cues.some(lacks))) return;
      const services = get().services.map((service) =>
        service.cues.some(lacks)
          ? {
              ...service,
              cues: service.cues.map((cue) =>
                lacks(cue) ? { ...cue, options: { ...cue.options, slideCount: count } } : cue,
              ),
            }
          : service,
      );
      set({ services });
      persist('services', services);
      resyncLiveDeck(services);
    },

    removeCue(serviceId, cueId) {
      const service = get().services.find((s) => s.id === serviceId);
      const index = service?.cues.findIndex((cue) => cue.id === cueId) ?? -1;
      if (!service || index === -1) return;
      const removed = service.cues[index];
      record(`${t('undo.removeCue')} "${removed.title ?? removed.label}"`);

      withService(serviceId, (s) => ({ ...s, cues: s.cues.filter((cue) => cue.id !== cueId) }));

      remember(`${t('undo.removedCue')} "${removed.title ?? removed.label}"`, () => get().undo());
    },

    moveCue(serviceId, from, to) {
      if (from === to) return;
      record(t('undo.move'));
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
          ...(file.receivedFrom ? { receivedFrom: file.receivedFrom } : {}),
          ...(file.forDate ? { forDate: file.forDate } : {}),
          ...(file.receivedNote ? { receivedNote: file.receivedNote } : {}),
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

    saveTickerPreset(preset) {
      // Saving under a name already used replaces that one: it is this week's
      // version of the same notices.
      const rest = get().tickerPresets.filter((p) => p.name !== preset.name);
      const tickerPresets = [{ ...preset, id: uid('tkr') }, ...rest];
      set({ tickerPresets });
      persist('ticker-presets', tickerPresets);
    },

    removeTickerPreset(id) {
      const tickerPresets = get().tickerPresets.filter((p) => p.id !== id);
      set({ tickerPresets });
      persist('ticker-presets', tickerPresets);
    },

    saveSlideSet(set) {
      const saved = { ...set, updatedAt: new Date().toISOString() };
      const list = get().slideSets;
      const slideSets = list.some((item) => item.id === saved.id)
        ? list.map((item) => (item.id === saved.id ? saved : item))
        : [saved, ...list];
      set_({ slideSets });
      persist('slide-sets', slideSets);

      // A program holds a copy of the set, so it still plays on a computer it
      // was shared to. The copies here catch up once typing pauses, rather
      // than restamping every program that uses the set on each keystroke.
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        const latest = get().slideSets.find((item) => item.id === saved.id);
        if (!latest) return;
        for (const service of get().services) {
          const stale = service.cues.some(
            (cue) => cue.kind === 'custom' && cue.ref === latest.id && cue.options?.slideSet?.updatedAt !== latest.updatedAt,
          );
          if (!stale) continue;
          withService(service.id, (s) => ({
            ...s,
            cues: s.cues.map((cue) =>
              cue.kind === 'custom' && cue.ref === latest.id
                ? { ...cue, label: latest.name, options: { ...cue.options, slideSet: latest } }
                : cue,
            ),
          }));
        }
      }, 1200);
    },

    removeSlideSet(id) {
      const list = get().slideSets;
      const index = list.findIndex((item) => item.id === id);
      if (index === -1) return;
      const removed = list[index];
      const slideSets = list.filter((item) => item.id !== id);
      set_({ slideSets });
      persist('slide-sets', slideSets);

      remember(`Se eliminó "${removed.name}"`, () => {
        const restored = [...get().slideSets];
        restored.splice(Math.min(index, restored.length), 0, removed);
        set_({ slideSets: restored, lastUndo: null });
        persist('slide-sets', restored);
      });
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

    noteHymnSung(number) {
      const day = localDay();
      const dates = get().recents.hymnDates ?? {};
      const was = dates[String(number)] ?? [];
      if (was[0] === day) return;
      const hymnDates = { ...dates, [String(number)]: [day, ...was.filter((d) => d !== day)].slice(0, 24) };
      const recents = { ...get().recents, hymnDates };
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

    applySync(pull) {
      const state = get();
      const changed = pull.services.length + pull.removeServices.length > 0;
      const foldersChanged = pull.folders.length + pull.removeFolders.length > 0;
      if (!changed && !foldersChanged && pull.assets.length === 0) return;

      // The operator may have edited while the run was going: never replace a
      // program with an older copy of itself.
      const incoming = new Map(pull.services.map((service) => [service.id, service]));
      const removed = new Set(pull.removeServices);
      const services = state.services
        .filter((service) => !removed.has(service.id))
        .map((service) => {
          const next = incoming.get(service.id);
          if (!next) return service;
          incoming.delete(service.id);
          return next.updatedAt > service.updatedAt ? next : service;
        });
      services.unshift(...incoming.values());

      const incomingFolders = new Map(pull.folders.map((folder) => [folder.id, folder]));
      const removedFolders = new Set(pull.removeFolders);
      const folders = state.folders
        .filter((folder) => !removedFolders.has(folder.id))
        .map((folder) => {
          const next = incomingFolders.get(folder.id);
          if (!next) return folder;
          incomingFolders.delete(folder.id);
          return (next.updatedAt ?? next.createdAt) > (folder.updatedAt ?? folder.createdAt) ? next : folder;
        });
      folders.push(...incomingFolders.values());

      const known = new Set(state.assets.map((asset) => asset.id));
      const assets = [...pull.assets.filter((asset) => !known.has(asset.id)), ...state.assets];

      const activeServiceId =
        state.activeServiceId && services.some((service) => service.id === state.activeServiceId)
          ? state.activeServiceId
          : (services.find((service) => !service.archived)?.id ?? null);

      // Another computer's edits came in: an undo from before them would quietly
      // throw them away, so the history starts again from here.
      set({ services, folders, assets, activeServiceId, ...(changed || foldersChanged ? { past: [], future: [] } : {}) });
      if (changed) {
        persist('services', services);
        resyncLiveDeck(services);
      }
      if (foldersChanged) persist('service-folders', folders);
      if (pull.assets.length) persist('assets', assets);
    },
  };
});

function byUpdated(a: Service, b: Service): number {
  return b.updatedAt.localeCompare(a.updatedAt);
}

/**
 * "Culto del sábado 5 de diciembre" — the name an operator would have typed.
 *
 * Programs are usually prepared during the week for the coming Sabbath, so the
 * name is for the next Saturday (today, if today is Saturday), not for the day
 * the program happened to be made.
 */
function defaultServiceName(): string {
  const day = new Date();
  day.setDate(day.getDate() + ((6 - day.getDay() + 7) % 7));
  const weekday = day.toLocaleDateString('es', { weekday: 'long' });
  const date = day.toLocaleDateString('es', { day: 'numeric', month: 'long' });
  return `Culto del ${weekday} ${date}`;
}

/** Non-reactive read for callbacks. */
export function activeService(): Service | null {
  const { services, activeServiceId } = useLibrary.getState();
  return services.find((service) => service.id === activeServiceId) ?? null;
}
