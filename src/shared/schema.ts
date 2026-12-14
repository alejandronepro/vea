/**
 * Persisted data shapes, defaults, and migrations.
 *
 * Every file the app writes to disk carries `{ version, data }`. `migrate()` is
 * pure and runs in the main process on load, so a file written by an older build
 * is upgraded once and rewritten, and the renderer only ever sees current shapes.
 */

import type {
  Asset,
  Cue,
  CountdownStyle,
  MessagePreset,
  TickerPreset,
  MessageSlideData,
  OutputTheme,
  Service,
  ServiceFolder,
  Settings,
  SlideSet,
} from './types';

/** Bump when a stored shape changes, and add a step to `MIGRATIONS`. */
export const SCHEMA_VERSION = 4;

/** The only keys the store will read or write. Anything else is rejected. */
export const STORE_KEYS = [
  'settings',
  'services',
  'service-folders',
  'assets',
  'message-presets',
  'ticker-presets',
  'slide-sets',
  'recents',
  'session',
  'ui',
  'hymn-timing',
] as const;

export type StoreKey = (typeof STORE_KEYS)[number];

export function isStoreKey(key: unknown): key is StoreKey {
  return typeof key === 'string' && (STORE_KEYS as readonly string[]).includes(key);
}

export interface Envelope<T> {
  version: number;
  data: T;
}

// ── Defaults ────────────────────────────────────────────────────────────────

export const DEFAULT_THEME: OutputTheme = {
  fontFamily:
    "'IBM Plex Sans', 'Helvetica Neue', Helvetica, Arial, system-ui, sans-serif",
  lyricSize: 3.1,
  verseSize: 2.6,
  textColor: '#F6F3EE',
  accentColor: '#35C6C0',
  backdrop: '#080706',
  textShadow: true,
  safeArea: 64,
  uppercase: false,
  showSlideLabel: false,
  showReference: true,
  bibleLayout: 'stacked',
};

export const DEFAULT_SETTINGS: Settings = {
  language: 'es',
  appearance: 'dark',
  bibleVersions: ['rvr1960'],
  hymnTrack: 'instrumental',
  hymnAutoplay: true,
  clearAfterHymn: true,
  hymnLeadMs: 0,
  uiScale: 'normal',
  previewFirst: false,
  outputDisplay: 'auto',
  openOutputOnLaunch: false,
  houseBackgroundId: null,
  clock: { show: false, position: 'bottom-right' },
  ticker: { show: false, text: '', label: 'Avisos', position: 'bottom', speed: 'normal' },
  effect: { show: false, kind: 'snow', assetId: null },
  theme: DEFAULT_THEME,
  lastBrowseDir: null,
  phoneRemote: false,
  stream: { enabled: false, follow: true, names: [], style: 'clasico', lan: false, key: '' },
  obs: {
    enabled: false,
    host: '',
    port: 4455,
    password: '',
    auto: false,
    scenes: { black: '', hymn: '', bible: '', media: '', other: '' },
    youtubeKey: '',
    facebookKey: '',
  },
};

/** Recently used items, surfaced by the command palette. */
export interface Recents {
  hymns: number[];
  bible: string[];
  services: string[];
  /**
   * The days each hymn was on the screen, newest first, as local "YYYY-MM-DD",
   * keyed by hymn number. Added in 0.1.63; older files have none.
   */
  hymnDates?: Record<string, string[]>;
}

export const DEFAULT_RECENTS: Recents = { hymns: [], bible: [], services: [] };

/** Enough state to restore a service after a crash mid-program. */
export interface SessionState {
  serviceId: string | null;
  cueIndex: number;
  slideIndex: number;
  savedAt: number;
  /**
   * A single item sent from the library, outside a program, when that is what
   * was on the screen. Added in 0.1.78; older files have none.
   */
  cue?: Cue;
  /** The words for what was on the screen, e.g. "246 · Castillo fuerte — Estrofa 3". */
  label?: string;
}

/**
 * How an announcement looks before the operator touches anything.
 *
 * It lives here rather than beside the composer because the panel state below
 * persists a whole style object, and a stored style written by an older build
 * has to be merged over something.
 */
export const DEFAULT_MESSAGE_STYLE: Omit<MessageSlideData, 'text'> = {
  layout: 'full',
  scale: 'md',
  bold: false,
  italic: false,
  uppercase: false,
  align: 'center',
  vAlign: 'middle',
  color: null,
  scrim: 'none',
  lineHeight: 1.34,
  tickerSeconds: 18,
};

/**
 * How a countdown is painted before the operator touches anything.
 *
 * Kept here for the same reason the message style is: a countdown cue saved by
 * an older build carries none of these fields, and what it is missing has to be
 * merged over something.
 */
export const DEFAULT_COUNTDOWN_STYLE: Required<CountdownStyle> = {
  vAlign: 'middle',
  align: 'center',
  color: null,
  warnColor: null,
  scale: 1,
  messagePlacement: 'above',
  scrim: 'none',
};

/**
 * Where the operator had got to in each library panel.
 *
 * A volunteer sets up the announcement, goes to find the hymn number, and comes
 * back — and in 2.0 the announcement was gone, because each panel held its
 * state in component state that unmounted with the tab. This is that state,
 * lifted out and written to disk, so switching tabs and relaunching the app
 * both land back where the work was left.
 *
 * It is deliberately separate from `session`: that one restores a *service*
 * mid-crash and is offered rather than applied. This one never touches the
 * screen.
 */
export interface PanelState {
  tab: 'home' | 'hymnal' | 'bible' | 'assets' | 'downloads' | 'messages' | 'stream' | 'timer' | 'settings';
  hymnal: { query: string; selected: number | null };
  bible: {
    book: number;
    chapter: number;
    selected: number[];
    combine: boolean;
    panes: boolean;
  };
  /** `setId` is the slide set open in Diapositivas. */
  assets: { mode: 'library' | 'browse' | 'download' | 'effects' | 'slides'; setId?: string; filter: 'all' | 'image' | 'video' | 'document' | 'audio' | 'received'; query: string };
  messages: { text: string; style: Omit<MessageSlideData, 'text'>; /** 'stream' and 'obs' are read from files written before Transmisión had its own tab. */
    mode?: 'message' | 'ticker' | 'loop' | 'stream' | 'obs';
    /** Avisos en bucle: the saved notices picked, in order, and how they run. Added in 0.1.63. */
    loopIds?: string[];
    loopSeconds?: number;
    loopUntil?: string;
    loopCountdown?: boolean;
  };
  timer: {
    mode: 'duration' | 'until';
    /** The clock time an "until" countdown ends at, "HH:MM". Empty until set. */
    until: string;
    minutes: string;
    seconds: string;
    message: string;
    doneMessage: string;
    style: CountdownStyle;
  };
}

export const DEFAULT_PANELS: PanelState = {
  tab: 'hymnal',
  hymnal: { query: '', selected: null },
  // Psalms 23 — where most readings start.
  bible: { book: 18, chapter: 23, selected: [], combine: false, panes: true },
  assets: { mode: 'library', filter: 'all', query: '' },
  messages: { text: '', style: DEFAULT_MESSAGE_STYLE },
  timer: {
    mode: 'duration',
    until: '',
    minutes: '05',
    seconds: '00',
    message: '',
    doneMessage: '',
    style: DEFAULT_COUNTDOWN_STYLE,
  },
};

export const DEFAULT_SESSION: SessionState = {
  serviceId: null,
  cueIndex: -1,
  slideIndex: 0,
  savedAt: 0,
};

/**
 * Slide marks the operator re-timed by hand, keyed by hymn number. They replace
 * the generated `timing` for that hymn, in the same shape: `marks[i]` is when
 * content slide `i + 1` appears, in ms.
 */
export type HymnTimingOverrides = Record<string, number[]>;

export const DEFAULTS: { [K in StoreKey]: unknown } = {
  settings: DEFAULT_SETTINGS,
  services: [] as Service[],
  'service-folders': [] as ServiceFolder[],
  assets: [] as Asset[],
  'message-presets': [] as MessagePreset[],
  'ticker-presets': [] as TickerPreset[],
  'slide-sets': [] as SlideSet[],
  recents: DEFAULT_RECENTS,
  session: DEFAULT_SESSION,
  ui: DEFAULT_PANELS,
  'hymn-timing': {} as HymnTimingOverrides,
};

// ── Migrations ──────────────────────────────────────────────────────────────

type MigrationStep = (key: StoreKey, data: unknown) => unknown;

/**
 * `MIGRATIONS[n]` upgrades data written at version `n` to version `n + 1`.
 * Steps must be total: given anything, return something usable.
 */
const MIGRATIONS: Record<number, MigrationStep> = {
  /**
   * v0/v1 → v2 — the 1.x layout.
   *
   * 1.x wrote bare JSON with no envelope, used `views`/`groups` for rundowns,
   * `backgrounds` for assets, and a flat settings object. Anything we cannot map
   * confidently falls back to the default rather than half-importing.
   */
  1: (key, data) => {
    if (key === 'settings') return migrateSettingsV1(data);
    if (key === 'services') return migrateServicesV1(data);
    if (key === 'assets') return migrateAssetsV1(data);
    if (key === 'message-presets') return migratePresetsV1(data);
    return data;
  },
  /**
   * v2 → v3 — the faint stanza mark in the corner of a hymn slide is off.
   * It was on by default and too small to read from the pews, so nobody had
   * chosen it; it can be turned back on in Ajustes.
   */
  2: (key, data) => {
    if (key !== 'settings') return data;
    const settings = asRecord(data);
    const theme = asRecord(settings.theme);
    if (!('theme' in settings)) return data;
    return { ...settings, theme: { ...theme, showSlideLabel: false } };
  },
  /**
   * v3 → v4 — the projector no longer opens by itself when Vea starts. The
   * operator opens it with Proyector when the service begins; Ajustes ›
   * Pantalla turns the old behaviour back on.
   */
  3: (key, data) => {
    if (key !== 'settings') return data;
    const settings = asRecord(data);
    if (!('openOutputOnLaunch' in settings)) return data;
    return { ...settings, openOutputOnLaunch: false };
  },
};

/** Run every step needed to bring `data` from `fromVersion` to current. */
export function migrate(key: StoreKey, data: unknown, fromVersion: number): unknown {
  let out = data;
  // Version 0 and version 1 both mean "the 1.x layout", so a file with no
  // envelope enters the chain at step 1 rather than running it twice.
  for (let v = Math.max(1, fromVersion); v < SCHEMA_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) continue;
    try {
      out = step(key, out);
    } catch {
      return DEFAULTS[key];
    }
  }
  return out;
}

// ── 1.x import helpers ──────────────────────────────────────────────────────

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function migrateSettingsV1(data: unknown): Settings {
  const old = asRecord(data);
  const versions = Array.isArray(old.defaultBibleLanguages)
    ? (old.defaultBibleLanguages as unknown[])
        .map((v) => (v === 'en' ? 'kjv' : v === 'es' ? 'rvr' : v))
        .filter((v): v is string => typeof v === 'string')
    : DEFAULT_SETTINGS.bibleVersions;

  const clockPosition = old.clockPosition;
  const lyricSize = typeof old.hymnFontSize === 'number' ? old.hymnFontSize : DEFAULT_THEME.lyricSize;

  return {
    ...DEFAULT_SETTINGS,
    language: old.appLanguage === 'en' ? 'en' : 'es',
    bibleVersions: versions.length > 0 ? versions : DEFAULT_SETTINGS.bibleVersions,
    hymnTrack: old.hymnalAudioMode === 'sung' ? 'sung' : 'instrumental',
    previewFirst: old.presentMode === 'preview',
    outputDisplay:
      typeof old.presentationDisplay === 'number' ? old.presentationDisplay : 'auto',
    clock: {
      show: old.showClockWhenLive === true,
      position:
        typeof clockPosition === 'string' &&
        ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'bottom-center'].includes(
          clockPosition,
        )
          ? (clockPosition as Settings['clock']['position'])
          : DEFAULT_SETTINGS.clock.position,
    },
    theme: { ...DEFAULT_THEME, lyricSize },
  };
}

/** 1.x `views` → 2.x `services`. Item kinds map 1:1 except `background` → `image`. */
function migrateServicesV1(data: unknown): Service[] {
  if (!Array.isArray(data)) return [];
  const now = new Date().toISOString();

  return data.flatMap((raw): Service[] => {
    const v = asRecord(raw);
    if (typeof v.id !== 'string' || typeof v.name !== 'string') return [];
    if (v.status === 'deleted') return [];

    const items = Array.isArray(v.items) ? v.items : [];
    const cues = items.flatMap((rawItem): Service['cues'] => {
      const i = asRecord(rawItem);
      if (i.deleted === true) return [];
      const kind = mapCueKind(i.type);
      if (!kind) return [];
      const ref = typeof i.ref === 'string' ? i.ref : '';
      if (!ref) return [];
      return [
        {
          id: typeof i.id === 'string' ? i.id : `cue-${Math.random().toString(36).slice(2, 10)}`,
          kind,
          label: typeof i.label === 'string' ? i.label : ref,
          title: typeof i.displayName === 'string' ? i.displayName : undefined,
          ref: kind === 'bible' ? (migrateBibleRef(ref) ?? ref) : ref,
          skipped: i.hidden === true,
        },
      ];
    });

    const schedule = asRecord(v.schedule);
    return [
      {
        id: v.id,
        name: v.name,
        cues,
        date: typeof schedule.date === 'string' ? schedule.date : undefined,
        time: typeof schedule.time === 'string' ? schedule.time : undefined,
        repeatDays: Array.isArray(schedule.days)
          ? (schedule.days as unknown[])
              .map((d) => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(String(d)))
              .filter((n) => n >= 0)
          : undefined,
        pinned: v.pinned === true,
        archived: v.status === 'archived',
        createdAt: typeof v.createdAt === 'string' ? v.createdAt : now,
        updatedAt: now,
      },
    ];
  });
}

function mapCueKind(type: unknown): Service['cues'][number]['kind'] | null {
  switch (type) {
    case 'hymn':
      return 'hymn';
    case 'bible':
      return 'bible';
    case 'message':
      return 'message';
    case 'countdown':
      return 'countdown';
    case 'media':
      return 'media';
    case 'background':
      return 'image';
    default:
      return null;
  }
}

/**
 * 1.x stored Bible refs as display strings ("Psalms 23:1-6"). 2.x stores
 * "<bookIndex>:<chapter>:<verses>" so a ref survives a language change.
 * Returns null when the book name is unrecognised, so the caller can keep the
 * original string rather than lose the cue.
 */
export function migrateBibleRef(ref: string): string | null {
  const m = /^(.+?)\s+(\d+):(.+)$/.exec(ref.trim());
  if (!m) return null;
  const idx = BOOK_LOOKUP.indexOf(m[1].trim().toLowerCase());
  if (idx < 0) return null;
  return `${idx}:${m[2]}:${m[3]}`;
}

/** English then Spanish book names, in canonical order, for 1.x ref parsing. */
const BOOK_LOOKUP = [
  'genesis','exodus','leviticus','numbers','deuteronomy','joshua','judges','ruth','1 samuel','2 samuel',
  '1 kings','2 kings','1 chronicles','2 chronicles','ezra','nehemiah','esther','job','psalms','proverbs',
  'ecclesiastes','song of solomon','isaiah','jeremiah','lamentations','ezekiel','daniel','hosea','joel',
  'amos','obadiah','jonah','micah','nahum','habakkuk','zephaniah','haggai','zechariah','malachi',
  'matthew','mark','luke','john','acts','romans','1 corinthians','2 corinthians','galatians','ephesians',
  'philippians','colossians','1 thessalonians','2 thessalonians','1 timothy','2 timothy','titus','philemon',
  'hebrews','james','1 peter','2 peter','1 john','2 john','3 john','jude','revelation',
];

function migrateAssetsV1(data: unknown): Asset[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((raw): Asset[] => {
    const b = asRecord(raw);
    if (b.deleted === true) return [];
    const src = typeof b.src === 'string' ? b.src : '';
    if (!src) return [];
    const kind: Asset['kind'] =
      b.type === 'video-loop' ? 'video' : b.type === 'document' ? 'document' : 'image';
    return [
      {
        id: typeof b.id === 'string' ? b.id : `asset-${Math.random().toString(36).slice(2, 10)}`,
        name: typeof b.name === 'string' ? b.name : src.split('/').pop() || 'Sin nombre',
        kind,
        path: src,
        addedAt:
          typeof b.addedAt === 'number'
            ? new Date(b.addedAt).toISOString()
            : new Date().toISOString(),
      },
    ];
  });
}

function migratePresetsV1(data: unknown): MessagePreset[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((raw): MessagePreset[] => {
    const p = asRecord(raw);
    if (typeof p.text !== 'string') return [];
    const layout = p.mode === 'ticker' ? 'ticker' : p.mode === 'lower-third' ? 'lower-third' : 'full';
    const scale = p.fontSize === 'small' ? 'sm' : p.fontSize === 'large' ? 'lg' : 'md';
    return [
      {
        id: typeof p.id === 'string' ? p.id : `preset-${Math.random().toString(36).slice(2, 10)}`,
        name: typeof p.name === 'string' ? p.name : p.text.slice(0, 32),
        text: p.text,
        layout,
        scale,
        bold: p.bold === true,
        italic: p.italic === true,
        uppercase: p.uppercase === true,
      },
    ];
  });
}

/** 1.x files the migrator reads from, mapped to their 2.x key. */
export const LEGACY_SOURCES: Partial<Record<StoreKey, string>> = {
  settings: 'settings',
  services: 'views',
  assets: 'backgrounds',
  'message-presets': 'message-presets',
};
