/**
 * Vea domain types.
 *
 * These are shared verbatim between the Electron main process and the renderer.
 * Nothing here may import from `electron` or from React.
 */

// ── Displays ────────────────────────────────────────────────────────────────

export interface DisplayInfo {
  id: number;
  label: string;
  width: number;
  height: number;
  scaleFactor: number;
  isPrimary: boolean;
}

/** Where the output window currently lives. */
export interface OutputWindowState {
  open: boolean;
  /** Display id the output window is on, or null when it floats on the primary. */
  displayId: number | null;
  /** True when the window is filling a real second display. */
  fullscreen: boolean;
}

// ── Output theme ────────────────────────────────────────────────────────────

export type ClockPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'bottom-center';

export interface ClockSettings {
  show: boolean;
  position: ClockPosition;
}

export type TickerPosition = 'top' | 'bottom';
export type TickerSpeed = 'slow' | 'normal' | 'fast';

/**
 * The announcements ticker: a strip that crawls over whatever is on screen,
 * independent of the slide, until the operator takes it off.
 */
export interface TickerSettings {
  show: boolean;
  /** One announcement per line; the lines crawl one after another. */
  text: string;
  /** Short heading held still at the strip's left edge. Empty hides it. */
  label?: string;
  position: TickerPosition;
  speed: TickerSpeed;
}

/**
 * A moving layer between the background and the words: snow falling over the
 * church picture, say. Like the ticker it is the operator's own overlay,
 * switched on by hand, and it stays across slides until switched off.
 *
 * Every kind but `video` is drawn by the app; `video` loops one of the
 * operator's own clips, blended so its black parts disappear.
 */
export type EffectKind =
  | 'snow'
  | 'sparkles'
  | 'baptism'
  | 'communion'
  | 'stars'
  | 'petals'
  | 'rays'
  | 'video';

export interface EffectSettings {
  show: boolean;
  kind: EffectKind;
  /** The library video used when `kind` is `video`. */
  assetId: string | null;
}

/** The effect as the output window paints it: nothing to look up. */
export interface EffectFrame {
  kind: EffectKind;
  /** Absolute path of the clip, for `video`. */
  src?: string;
}

/**
 * Everything about how a slide is painted, independent of what it says.
 * Travels with every payload so the output window — which shares no React
 * context with the control window — always renders exactly what the operator
 * previewed.
 */
export interface OutputTheme {
  /** Family stack used for lyrics and verse bodies. */
  fontFamily: string;
  /** Lyric size in rem against the fixed 1280x720 canvas. */
  lyricSize: number;
  /** Verse size in rem. */
  verseSize: number;
  textColor: string;
  accentColor: string;
  /** Backdrop painted under every slide when the slide has no media of its own. */
  backdrop: string;
  /** Drop shadow behind text, for legibility over imagery. */
  textShadow: boolean;
  /** Safe-area inset in px against the 1280x720 canvas. */
  safeArea: number;
  /** Uppercase all lyric/verse body text. */
  uppercase: boolean;
  /** Show the stanza/chorus marker in the corner of lyric slides. */
  showSlideLabel: boolean;
  /** Show the reference line under Bible verses. */
  showReference: boolean;
  /**
   * How two or more Bible versions share a slide: one above the other (the
   * whole width each, so the type stays large) or side by side.
   */
  bibleLayout: BibleLayout;
}

export type BibleLayout = 'stacked' | 'columns';

// ── Slide payloads ──────────────────────────────────────────────────────────

export type SlideKind =
  | 'blank'
  | 'hymn'
  | 'bible'
  | 'message'
  | 'countdown'
  | 'media'
  | 'image'
  | 'deck';

export interface HymnSlideData {
  number: number;
  title: string;
  reference: string | null;
  /** Lyric body. Empty on the title slide. */
  content: string;
  variant: 'title' | 'stanza' | 'chorus';
  /** Short marker shown in the corner, e.g. "2" or "Coro". */
  marker: string;
  index: number;
  total: number;
}

export interface BibleVerseColumn {
  versionId: string;
  versionLabel: string;
  /** The reference in this version's own language ("Juan 3:16", "John 3:16"). */
  reference?: string;
  text: string;
}

export interface BibleSlideData {
  reference: string;
  columns: BibleVerseColumn[];
  index: number;
  total: number;
}

export type MessageLayout = 'full' | 'lower-third' | 'ticker' | 'banner';
export type MessageScale = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type MessageAlign = 'left' | 'center' | 'right';
export type MessageVAlign = 'top' | 'middle' | 'bottom';
/** The panel painted behind the words, so text stays legible over any backdrop. */
export type MessageScrim = 'none' | 'shade' | 'solid' | 'accent';

export interface MessageSlideData {
  text: string;
  layout: MessageLayout;
  scale: MessageScale;
  bold: boolean;
  italic: boolean;
  uppercase: boolean;
  /** Horizontal alignment of the text block. */
  align: MessageAlign;
  /** Where the block sits in the frame. Ignored by ticker and lower third. */
  vAlign: MessageVAlign;
  /** Text colour. `null` means the theme's own text colour. */
  color: string | null;
  scrim: MessageScrim;
  /** Line spacing multiplier, 1 to 2. */
  lineHeight: number;
  /** Seconds for one ticker pass. Ignored by the other layouts. */
  tickerSeconds: number;
}

/**
 * How a countdown is painted.
 *
 * Every field is optional: a countdown cue saved before these existed, and a
 * frame replayed from an older output state, must still land on the screen
 * looking the way it did. `countdownDefaults()` fills the gaps.
 */
export interface CountdownStyle {
  /** Where the clock sits in the frame. */
  vAlign?: MessageVAlign;
  align?: MessageAlign;
  /** Clock colour. `null` means the theme's own text colour. */
  color?: string | null;
  /** Colour the clock turns in its last minute. `null` means the theme accent. */
  warnColor?: string | null;
  /** Clock size as a multiple of the default. 0.5 to 1.5. */
  scale?: number;
  /** Whether the caption reads above the clock or under it. */
  messagePlacement?: 'above' | 'below';
  /** The panel painted behind the clock, so it reads over any backdrop. */
  scrim?: MessageScrim;
}

export interface CountdownSlideData extends CountdownStyle {
  /** Absolute epoch ms the countdown ends at. Survives window reloads. */
  endsAt: number;
  /** Frozen remaining ms while paused; null when running. */
  frozenMs: number | null;
  message: string;
  /** Shown once the clock reaches zero. */
  doneMessage: string;
}

export interface MediaSlideData {
  /** Absolute local path or http(s) URL. */
  src: string;
  name: string;
  loop: boolean;
  muted: boolean;
  /** 0..1 */
  volume: number;
  /** Monotonic counter — bumping it re-issues the transport command. */
  commandId: number;
  command: 'play' | 'pause' | 'restart' | 'stop' | null;
  /** Absolute seek target in seconds, applied when command is 'play'. */
  seekTo: number | null;
}

export interface ImageSlideData {
  src: string;
  name: string;
  /** How the image sits in the 16:9 frame. */
  fit: 'cover' | 'contain';
}

/**
 * A video or sound embedded in a PowerPoint slide, played over the slide's
 * picture where PowerPoint would have played it.
 */
export interface DeckMedia {
  /** Absolute path of the media file, taken out of the deck at import. */
  src: string;
  kind: 'video' | 'audio';
  /** Where it sits on the slide, as fractions of the slide's width and height. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Starts by itself with the slide. Otherwise the next press starts it, as a click does in PowerPoint. */
  autoplay: boolean;
  loop: boolean;
  /** 0..1 */
  volume: number;
  muted: boolean;
  /** Seconds PowerPoint's trim cuts from the start and from the end. */
  trimStart: number;
  trimEnd: number;
  /** "Play full screen": the whole frame while it plays. */
  fullScreen: boolean;
}

/**
 * An operator's command to a slide's media. It is state, like a media slide's
 * transport, so it carries an id and each window applies it once.
 */
export interface DeckMediaControl {
  id: number;
  command: 'play' | 'pause' | 'restart' | 'seek';
  /** Seconds from the start of the file, for `seek`. */
  at?: number;
}

/**
 * Where a button or link on a PowerPoint slide goes: a visible slide (0-based,
 * in slideshow order), or one of PowerPoint's relative jumps. `back` is
 * "Last slide viewed".
 */
export type DeckLinkTarget = number | 'next' | 'previous' | 'first' | 'last' | 'back';

/** A clickable area on a slide, as fractions of the slide's width and height. */
export interface DeckLink {
  x: number;
  y: number;
  w: number;
  h: number;
  to: DeckLinkTarget;
}

/** One slide of an imported PowerPoint or PDF, already rendered to a picture. */
export interface DeckSlideData {
  /** Absolute path of the rendered slide image. */
  src: string;
  /** The following slide's image, so the output window can have it decoded in advance. */
  next: string | null;
  name: string;
  index: number;
  total: number;
  /** Width over height of the slide, to place its media over the picture. */
  aspect?: number;
  /** Videos and sounds on this slide. */
  media?: DeckMedia[];
  /** Buttons and links that jump to another slide. */
  links?: DeckLink[];
  /** The last command to them; null until the operator gives one. */
  mediaControl?: DeckMediaControl | null;
}

/**
 * A presenter's screen, live from their laptop. The picture itself never
 * passes through the output state: each window that paints this slide opens
 * its own connection to the presenter by `id`.
 */
export interface ScreenSlideData {
  /** The share, as main numbers it. */
  id: string;
  /** Who is sharing: the name they typed, or their computer's. */
  name: string;
}

// ── Custom slides ───────────────────────────────────────────────────────────

/**
 * How a custom slide arranges its words and its picture. Fixed layouts, not
 * free placement: a volunteer picks one and the slide is tidy by construction.
 */
export type CustomLayout = 'title' | 'title-text' | 'image-text' | 'image' | 'video';

/** What fills the frame behind a custom slide. */
export interface CustomBackground {
  /** `none` lets whatever is behind the slides (the house background) show. */
  kind: 'none' | 'color' | 'image' | 'video';
  /** A CSS colour or gradient, for `color`. */
  color?: string;
  /** Absolute path of the picture or video, for `image` and `video`. */
  src?: string;
}

/** One slide the operator built. */
export interface CustomSlide {
  id: string;
  layout: CustomLayout;
  title: string;
  text: string;
  /** The picture (`image-text`, `image`) or the clip (`video`). */
  media: string | null;
  background: CustomBackground;
  /** `null` means the theme's own text colour. */
  textColor: string | null;
  align: MessageAlign;
}

/** A saved set of custom slides for an occasion: a baptism, a wedding. */
export interface SlideSet {
  id: string;
  name: string;
  slides: CustomSlide[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomSlideData extends CustomSlide {
  /** The set's name, for labels. */
  name: string;
  index: number;
  total: number;
}

/** A slide, fully resolved and ready to paint. */
export type SlidePayload =
  | { kind: 'blank'; data: null }
  | { kind: 'hymn'; data: HymnSlideData }
  | { kind: 'bible'; data: BibleSlideData }
  | { kind: 'message'; data: MessageSlideData }
  | { kind: 'countdown'; data: CountdownSlideData }
  | { kind: 'media'; data: MediaSlideData }
  | { kind: 'image'; data: ImageSlideData }
  | { kind: 'deck'; data: DeckSlideData }
  | { kind: 'screen'; data: ScreenSlideData }
  | { kind: 'custom'; data: CustomSlideData };

/**
 * Output screen state. One object fully describes the projector at any instant,
 * which is what makes replay-on-reload and pixel-identical preview possible.
 */
export interface OutputState {
  slide: SlidePayload;
  /** Painted behind the slide. Cleared with the slide unless pinned. */
  backdrop: ImageSlideData | MediaSlideData | null;
  backdropKind: 'image' | 'media' | null;
  /** Operator kill switches, applied on top of everything. */
  black: boolean;
  freeze: boolean;
  theme: OutputTheme;
  clock: ClockSettings;
  /** Optional so a frame from an older build still paints. */
  ticker?: TickerSettings;
  /** Overlay effect over the background. Optional so an older frame still paints. */
  effect?: EffectFrame | null;
  /** Bumped on every send; lets the output window ignore stale frames. */
  revision: number;
}

// ── Library / rundown ───────────────────────────────────────────────────────

export type CueKind =
  | 'hymn'
  | 'bible'
  | 'message'
  | 'countdown'
  | 'media'
  | 'image'
  /** A PowerPoint or PDF, one picture per slide. */
  | 'slides'
  /** Another service, run inline where this cue sits. */
  | 'service'
  /** A presenter's laptop screen, live. Never saved in a service: it lasts as long as they share. */
  | 'screen'
  /** Slides built in Recursos › Diapositivas. */
  | 'custom'
  /** A header that splits a program into parts ("Escuela Sabática"). Shown in the rundown only, never projected. */
  | 'section'
  /** A reminder for the operator, shown in the rundown only, never projected. */
  | 'note';

/**
 * One entry in a service rundown. `ref` is interpreted per kind:
 *   hymn      → hymn number, e.g. "246"
 *   bible     → "<bookIndex>:<chapter>:<verseSpec>", e.g. "18:22:1-6"
 *   message   → the message text
 *   countdown → duration in seconds
 *   media     → absolute file path or URL
 *   image     → absolute file path
 *   slides    → absolute path of the .pptx / .pdf
 *   service   → the id of another service, run inline here
 *   screen    → the id of a live screen share
 *   custom    → the id of the slide set; the slides travel in `options.slideSet`
 *   section   → unused; the header's words are its label
 *   note      → unused; the note's words are its label
 */
export interface Cue {
  id: string;
  kind: CueKind;
  /** Auto-derived label, e.g. "Himno 246". */
  label: string;
  /** Operator override shown instead of `label`. */
  title?: string;
  ref: string;
  /** Free-form operator note, shown in the rundown. */
  note?: string;
  /** Skipped during playback but kept in the list. */
  skipped?: boolean;
  /** Per-cue overrides, merged over the service theme. */
  options?: CueOptions;
}

export interface CueOptions {
  /** Bible: which version ids to show side by side. */
  versions?: string[];
  /** Bible: put the whole selection on one slide instead of one verse per slide. */
  combineVerses?: boolean;
  /** Hymn: play the backing track and auto-advance with it. */
  autoplay?: boolean;
  /** Hymn: which recording to play. `none` is lyrics only. */
  track?: HymnTrack;
  /** Message: layout + emphasis. */
  message?: Partial<MessageSlideData>;
  /** Countdown: the lines under and after the clock. Absent means no text. */
  countdownMessage?: string;
  countdownDone?: string;
  /** Countdown: where it sits and how it is coloured. */
  countdownStyle?: CountdownStyle;
  /** Media: loop / mute. */
  loop?: boolean;
  muted?: boolean;
  /** Slides: how many slides the deck had when it was added, for the rundown. */
  slideCount?: number;
  /** Screen: who is sharing. */
  presenter?: string;
  /**
   * Custom: the set as it was when added. A copy rather than a link, so the
   * program still plays on another computer it was shared to; saving the set
   * refreshes the copies in this computer's programs.
   */
  slideSet?: SlideSet;
}

/**
 * A drawer services are filed in.
 *
 * Folders nest — "2026 / Marzo / Semana santa" is a shape a church plans in —
 * and a folder holds nothing but other folders and services: there is no
 * separate "group" object to keep in step with the services inside it.
 */
export interface ServiceFolder {
  id: string;
  name: string;
  /** Parent folder, or null at the top level. */
  parentId: string | null;
  createdAt: string;
  /** Last rename or move. Absent on folders made before program sync. */
  updatedAt?: string;
}

export interface Service {
  id: string;
  name: string;
  cues: Cue[];
  /** Folder the service is filed in, or null at the top level. */
  folderId?: string | null;
  /** ISO date the service is planned for, e.g. "2026-09-26". */
  date?: string;
  /** "HH:MM" local start time. */
  time?: string;
  /** Recurring weekday indices, 0 = Sunday. */
  repeatDays?: number[];
  notes?: string;
  pinned?: boolean;
  archived?: boolean;
  /**
   * Library image or video put behind the slides when this service starts.
   * Absent means the house background.
   */
  backgroundId?: string | null;
  createdAt: string;
  updatedAt: string;
}

// ── Slide decks ─────────────────────────────────────────────────────────────

export type SlideDeckEngine = 'powerpoint' | 'libreoffice' | 'pdf';

/** A PowerPoint or PDF rendered to pictures, as stored next to the app's data. */
export interface SlideDeck {
  /** The file it was rendered from. */
  source: string;
  name: string;
  /** Which program rendered it. */
  engine: SlideDeckEngine;
  /** Pixel size of every rendered slide. */
  width: number;
  height: number;
  sourceSize: number;
  sourceMtime: number;
  createdAt: string;
  /** Visible slides in slideshow order. `image` and media paths are absolute. */
  slides: { image: string; notes: string; media?: DeckMedia[]; links?: DeckLink[] }[];
}

// ── Assets ──────────────────────────────────────────────────────────────────

export type AssetKind = 'image' | 'video' | 'audio' | 'document';

export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  /** Absolute path on disk. */
  path: string;
  sizeBytes?: number;
  addedAt: string;
  /** A video saved to the Efectos gallery as an overlay loop. */
  effect?: boolean;
  /** Sent from a presenter's phone, or by a member from home: who sent it. */
  receivedFrom?: string;
  /** A member's file: the ISO date of the service it was sent for. */
  forDate?: string;
  /** A member's file: what it is for, in their words. */
  receivedNote?: string;
}

/** A notices ticker the operator saved to bring back another week. */
export interface TickerPreset {
  id: string;
  name: string;
  label: string;
  text: string;
  position: TickerPosition;
  speed: TickerSpeed;
}

export interface MessagePreset {
  id: string;
  name: string;
  text: string;
  layout: MessageLayout;
  scale: MessageScale;
  bold: boolean;
  italic: boolean;
  uppercase: boolean;
  /** Added after 2.0 shipped, so every reader must tolerate their absence. */
  align?: MessageAlign;
  vAlign?: MessageVAlign;
  color?: string | null;
  scrim?: MessageScrim;
  lineHeight?: number;
  tickerSeconds?: number;
}

// ── Settings ────────────────────────────────────────────────────────────────

export type Language = 'es' | 'en';
export type Appearance = 'dark' | 'light';

/**
 * Which recording plays behind a hymn.
 *
 * `none` is lyrics only: nothing plays and nothing auto-advances, which is the
 * mode for a live pianist — the operator moves the slides by hand, following
 * the congregation rather than a file.
 */
export type HymnTrack = 'none' | 'instrumental' | 'sung';

/** Panel size. The whole instrument scales from this one value. */
export type UiScale = 'compact' | 'normal' | 'large' | 'xlarge';

export interface Settings {
  language: Language;
  appearance: Appearance;
  /** Bible versions shown by default, in column order. */
  bibleVersions: string[];
  /** Hymn recording used when a cue does not override it. */
  hymnTrack: HymnTrack;
  /** Size of the control panel's own type and rows. */
  uiScale: UiScale;
  /** Play the backing track automatically when a hymn goes live. */
  hymnAutoplay: boolean;
  /**
   * Fade the screen out when a hymn's recording reaches its end.
   *
   * Without it the last stanza stays projected into the silence after the
   * music stops, which is the moment the operator is least likely to be
   * looking at the panel.
   */
  clearAfterHymn: boolean;
  /**
   * Extra read-ahead, in ms, on top of the lead already built into each
   * hymn's `timing`. Positive shows every line sooner; negative, later.
   */
  hymnLeadMs: number;
  /** Where the church is, for Friday and Saturday sunset. Added in 0.1.63. */
  churchLocation?: { lat: number; lon: number } | null;
  /** Preview-first workflow: content stages to Preview before it can go live. */
  previewFirst: boolean;
  /** Display id for the output window, or 'auto' for the first non-primary. */
  outputDisplay: number | 'auto';
  /** Open the output window as soon as the app starts. */
  openOutputOnLaunch: boolean;
  /** Asset id painted behind slides when nothing else is set. */
  houseBackgroundId: string | null;
  /**
   * The operator picked Sin fondo: nothing behind the words, so the projector
   * opens on black. Without it Vea puts up its own picture. Added in 0.1.76.
   */
  houseBackgroundOff?: boolean;
  /**
   * Vea chose the house background itself (the computer's wallpaper, or its
   * own picture when that cannot be read), not the operator. Added in 0.1.77.
   */
  houseBackgroundAuto?: boolean;
  clock: ClockSettings;
  ticker: TickerSettings;
  effect: EffectSettings;
  theme: OutputTheme;
  /** Last directory used by the file browser. */
  lastBrowseDir: string | null;
  /** Serve the phone remote on the local network. */
  phoneRemote: boolean;
  /** Lower thirds for the livestream. Optional so older files still load. */
  stream?: StreamSettings;
  /** Remote control of OBS on the streaming computer. Optional so older files still load. */
  obs?: ObsSettings;
  /**
   * Show the Transmisión tab. False once a church says it does not stream;
   * unset (older files, new installs) shows it.
   */
  showStream?: boolean;
}

/** What is on the projector, as far as choosing a stream scene goes. */
export type ObsSceneMoment = 'black' | 'hymn' | 'bible' | 'media' | 'other';

export interface ObsSettings {
  /** Keep a connection to OBS. */
  enabled: boolean;
  /** The streaming computer's address; 'localhost' when OBS runs on this one. */
  host: string;
  port: number;
  /** The password from OBS › Tools › WebSocket Server Settings. */
  password: string;
  /** Switch scenes by what is on the projector. */
  auto: boolean;
  /** The scene for each moment; '' leaves the scene alone. */
  scenes: Record<ObsSceneMoment, string>;
  /** Stream keys. Optional so older files still load. */
  youtubeKey?: string;
  facebookKey?: string;
  /**
   * Where OBS runs: on this computer, or on a streaming computer on the
   * network. Unset in files written before the choice existed; see `obsWhere`.
   */
  where?: 'here' | 'other';
  /**
   * The scenes shown big at the top of Transmisión, in order. Unset: guessed
   * from the names (camera, camera + projector, projector).
   */
  pinned?: string[];
  /** With OBS on this computer: open it when Vea opens. */
  launchWithVea?: boolean;
  /**
   * OBS has answered at least once, so setup is done. Until then the
   * Transmisión tab is the setup steps and nothing else.
   */
  ready?: boolean;
  /**
   * Sources going to the stream also play on OBS's monitor ("Monitor and
   * Output"). Unset means on. Microphones and this computer's own sound stay
   * out, since they would echo.
   */
  listen?: boolean;
  /** Microphones on the monitor too, for an operator with headphones. */
  listenMics?: boolean;
  /** Per source, the operator's own choice from the sound bar. */
  listenPick?: Record<string, boolean>;
  /** With leveling on, raise or lower a microphone slowly toward an even voice. Unset means on. */
  autoVolume?: boolean;
}

/** Where OBS runs, reading settings written before the choice existed from the address. */
export function obsWhere(obs: Pick<ObsSettings, 'where' | 'host'>): 'here' | 'other' | null {
  if (obs.where) return obs.where;
  const host = obs.host.trim().toLowerCase();
  if (!host) return null;
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' ? 'here' : 'other';
}

/** A name kept for the livestream's name card. */
export interface StreamName {
  id: string;
  name: string;
  /** "Predicador", "Primer anciano", a sermon title… */
  role: string;
}

export interface StreamSettings {
  /** Serve the OBS overlay page on this computer. */
  enabled: boolean;
  /** Carry the hymn lyrics and Bible passages on the projector into the stream. */
  follow: boolean;
  names: StreamName[];
  /** Look of the band. Optional so older files still load. */
  style?: LowerThirdStyle;
  /** How solid the band's panel is, 0.3–1; unset uses each design's own. */
  opacity?: number;
  /** From 0.1.66, when the entrance was chosen apart; each design has its own now. Ignored. */
  motion?: string;
  /** Also serve the page to a streaming computer on the local network. */
  lan?: boolean;
  /** Secret part of the network address, so only who has it can load the page. */
  key?: string;
}

export type LowerThirdStyle = 'clasico' | 'claro' | 'franja' | 'minimo' | 'destello' | 'cinta' | 'doble';

// ── Filesystem browsing ─────────────────────────────────────────────────────

export interface DirEntry {
  name: string;
  path: string;
  isDir: boolean;
  sizeBytes: number;
  modifiedAt: number;
}

export interface PickedFile {
  name: string;
  path: string;
  ext: string;
  sizeBytes: number;
}
