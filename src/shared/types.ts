/**
 * Type declarations for the Vea preload API exposed via contextBridge.
 */

export interface DisplayInfo {
  id: number;
  label: string;
  width: number;
  height: number;
  isPrimary: boolean;
}

export interface ClockSettings {
  show: boolean;
  position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'bottom-center';
}

// ── Presentation payload data shapes ─────────────────────────────────────────

export interface HymnPayloadData {
  number: number;
  title: string;
  bibleReference: string | null;
  content: string;
  slideType: 'title' | 'stanza' | 'chorus';
  slideLabel: string;
  slideIndex?: number;
  mode: 'lyrics' | string;
  _clockSettings?: ClockSettings;
  _hymnFontSize?: number; // lyric font size in rem (from settings)
}

export interface BiblePayloadData {
  reference: string;
  localizedReference?: string;
  label?: string;
  versions: { versionName: string; text: string }[];
  _clockSettings?: ClockSettings;
}

export interface MessagePayloadData {
  text: string;
  mode: 'full' | 'ticker' | 'lower-third';
  fontSize?: 'small' | 'medium' | 'large';
  bold?: boolean;
  italic?: boolean;
  uppercase?: boolean;
  _hideClock?: boolean;
  _clockSettings?: ClockSettings;
}

export interface CountdownPayloadData {
  minutes?: number;
  seconds?: number;
  paused?: boolean;
  action?: 'pause' | 'resume' | 'reset';
  _ts?: number;
  _clockSettings?: ClockSettings;
}

export interface BackgroundPayloadData {
  name: string;
  src?: string;
  bgType?: 'image' | 'video-loop' | 'document';
  videoPaused?: boolean;
  _clockSettings?: ClockSettings;
}

export interface MediaPayloadData {
  src?: string;
  format?: 'video' | 'audio';
  name?: string;
  duration?: string;
  action?: 'pause' | 'resume' | 'restart' | 'seek' | 'volume';
  volume?: number;
  seconds?: number;
  _clockSettings?: ClockSettings;
}

export interface SettingsPayloadData {
  _clockSettings: ClockSettings;
  _hymnFontSize?: number;
}

export interface ImportedFile {
  name: string;
  src: string;
  ext: string;
}

// ── Discriminated union for all presentation payloads ─────────────────────────

export type PresentationPayload =
  | { type: 'hymn'; data: HymnPayloadData }
  | { type: 'bible'; data: BiblePayloadData }
  | { type: 'media'; data: MediaPayloadData }
  | { type: 'message'; data: MessagePayloadData }
  | { type: 'countdown'; data: CountdownPayloadData }
  | { type: 'background'; data: BackgroundPayloadData }
  | { type: 'settings'; data: SettingsPayloadData }
  | { type: 'clear'; data: null };

export interface VeaAPI {
  sendToPresentation: (payload: PresentationPayload) => void;
  onPresentationUpdate: (callback: (payload: PresentationPayload) => void) => () => void;
  getDisplays: () => Promise<DisplayInfo[]>;
  onDisplaysChanged: (callback: (displays: DisplayInfo[]) => void) => () => void;
  setPresentationDisplay: (displayId: number | 'auto') => Promise<boolean>;
  renderPreview: (payload: PresentationPayload) => Promise<string>;
  dbLoad: (key: string) => Promise<unknown>;
  dbSave: (key: string, data: unknown) => Promise<boolean>;
  openFileDialog: (type: 'image' | 'video-loop' | 'media') => Promise<ImportedFile[] | null>;
  getHymnAudioPath: (hymnNumber: number, mode: 'cantado' | 'instrumental') => Promise<string | null>;
  getStandardDirs: () => Promise<{ name: string; path: string }[]>;
  readDir: (dirPath: string) => Promise<{ name: string; path: string; isDir: boolean; size?: number; mtime?: number }[]>;
}

declare global {
  interface Window {
    veaAPI: VeaAPI;
  }
}
