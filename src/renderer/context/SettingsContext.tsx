import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { DB_KEYS } from '../../shared/constants';

// ── Audit log ─────────────────────────────────────────

export interface AuditEntry {
  id: string;
  timestamp: string;
  action: string;
  detail: string;
}

// ── Message overlay style ─────────────────────────────

export type MessageStyle = 'full' | 'ticker' | 'lower-third';
export type MessageSize = 'small' | 'medium' | 'large';

// ── Global app settings ───────────────────────────────

export interface AppSettings {
  appLanguage: 'en' | 'es';
  defaultBibleVersion: string;
  defaultBibleLanguages: string[]; // version ids to display simultaneously
  defaultBackground: string; // background name to show on Go Live before first item
  showClockWhenLive: boolean;
  clockPosition: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'bottom-center';
  mediaDirectory: string;
  importDirectory: string;
    hymnalAudioMode: 'instrumental' | 'sung';
  presentationDisplay: number | 'auto'; // display id or 'auto' for first external
  hymnFontSize: number; // hymn lyric font size in rem
  presentMode: 'direct' | 'preview'; // 'preview' stages content before going to Output
}

const DEFAULT_SETTINGS: AppSettings = {
  appLanguage: 'es',
  defaultBibleVersion: 'rvr',
  defaultBibleLanguages: ['rvr', 'kjv'],
  defaultBackground: '',
  showClockWhenLive: false,
  clockPosition: 'bottom-left',
  mediaDirectory: '~/VeaMedia',
  importDirectory: '~/Downloads',
  presentationDisplay: 'auto',
  hymnalAudioMode: 'instrumental',
  hymnFontSize: 2.75,
  presentMode: 'direct',
};

// ── Downloaded file model ─────────────────────────────

export interface DownloadedFile {
  id: string;
  name: string;
  url: string;
  format: 'video' | 'audio';
  size?: string;
  thumbnail?: string;
  downloadedAt: string;
  deleted?: boolean;
}

export interface MessagePreset {
  id: string;
  name: string;
  text: string;
  mode: MessageStyle;
  fontSize: MessageSize;
  bold: boolean;
  italic: boolean;
  uppercase: boolean;
}

// ── Background / Asset model ──────────────────────────

export interface BackgroundAsset {
  id: string;
  name: string;
  type: 'image' | 'video-loop' | 'document';
  src: string;
  deleted?: boolean;
  addedAt?: number;
}

const INITIAL_BACKGROUNDS: BackgroundAsset[] = [];

const INITIAL_DOWNLOADS: DownloadedFile[] = [];

// ── Context value ─────────────────────────────────────

interface SettingsContextValue {
  settings: AppSettings;
  updateSettings: (partial: Partial<AppSettings>) => void;
  // Audit log
  auditLog: AuditEntry[];
  logAction: (action: string, detail: string) => void;
  clearAuditLog: () => void;
  // Downloads
  downloads: DownloadedFile[];
  addDownload: (file: Omit<DownloadedFile, 'id' | 'downloadedAt'>) => void;
  renameDownload: (id: string, name: string) => void;
  deleteDownload: (id: string) => void;
  restoreDownload: (id: string) => void;
  // Message presets
  messagePresets: MessagePreset[];
  saveMessagePreset: (preset: Omit<MessagePreset, 'id'>) => void;
  deleteMessagePreset: (id: string) => void;
  // Backgrounds
  backgrounds: BackgroundAsset[];
  addBackground: (asset: Omit<BackgroundAsset, 'id'>) => void;
  renameBackground: (id: string, name: string) => void;
  deleteBackground: (id: string) => void;
  restoreBackground: (id: string) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}

let auditCounter = 0;

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [downloads, setDownloads] = useState<DownloadedFile[]>(INITIAL_DOWNLOADS);
  const [backgrounds, setBackgrounds] = useState<BackgroundAsset[]>(INITIAL_BACKGROUNDS);
  const [messagePresets, setMessagePresets] = useState<MessagePreset[]>([]);
  const loadedRef = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        const savedSettings = await window.veaAPI?.dbLoad(DB_KEYS.SETTINGS);
        const savedDownloads = await window.veaAPI?.dbLoad(DB_KEYS.DOWNLOADS);
        const savedBackgrounds = await window.veaAPI?.dbLoad(DB_KEYS.BACKGROUNDS);
        const savedPresets = await window.veaAPI?.dbLoad(DB_KEYS.MESSAGE_PRESETS);

        if (savedSettings && typeof savedSettings === 'object') {
          const merged = { ...DEFAULT_SETTINGS, ...(savedSettings as Partial<AppSettings>) };
          const normalized = {
            ...merged,
            defaultBibleLanguages: (merged.defaultBibleLanguages || []).map((v) => {
              if (v === 'en') return 'kjv';
              if (v === 'es') return 'rvr';
              return v;
            }),
          };
          setSettings(normalized);
        }
        if (Array.isArray(savedDownloads) && savedDownloads.length >= 0) {
          setDownloads(savedDownloads as DownloadedFile[]);
        }
        if (Array.isArray(savedBackgrounds) && savedBackgrounds.length > 0) {
          setBackgrounds(savedBackgrounds as BackgroundAsset[]);
        }
        if (Array.isArray(savedPresets) && savedPresets.length >= 0) {
          setMessagePresets(savedPresets as MessagePreset[]);
        }
      } catch {
        // use defaults
      }
      loadedRef.current = true;
    })();
  }, []);

  useEffect(() => {
    if (!loadedRef.current) return;
    window.veaAPI?.dbSave(DB_KEYS.SETTINGS, settings);
  }, [settings]);

  useEffect(() => {
    if (!loadedRef.current) return;
    window.veaAPI?.dbSave(DB_KEYS.DOWNLOADS, downloads);
  }, [downloads]);

  useEffect(() => {
    if (!loadedRef.current) return;
    window.veaAPI?.dbSave(DB_KEYS.BACKGROUNDS, backgrounds);
  }, [backgrounds]);

  useEffect(() => {
    if (!loadedRef.current) return;
    window.veaAPI?.dbSave(DB_KEYS.MESSAGE_PRESETS, messagePresets);
  }, [messagePresets]);

  const updateSettings = useCallback((partial: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const logAction = useCallback((action: string, detail: string) => {
    auditCounter++;
    setAuditLog((prev) => [
      { id: `audit-${auditCounter}`, timestamp: new Date().toISOString(), action, detail },
      ...prev,
    ]);
  }, []);

  const clearAuditLog = useCallback(() => setAuditLog([]), []);

  // Downloads
  const addDownload = useCallback((file: Omit<DownloadedFile, 'id' | 'downloadedAt'>) => {
    const id = `dl-${Date.now()}`;
    setDownloads((prev) => [{ ...file, id, downloadedAt: new Date().toISOString() }, ...prev]);
  }, []);

  const renameDownload = useCallback((id: string, name: string) => {
    setDownloads((prev) => prev.map((d) => (d.id === id ? { ...d, name } : d)));
  }, []);

  const deleteDownload = useCallback((id: string) => {
    setDownloads((prev) => prev.map((d) => (d.id === id ? { ...d, deleted: true } : d)));
  }, []);

  const restoreDownload = useCallback((id: string) => {
    setDownloads((prev) => prev.map((d) => (d.id === id ? { ...d, deleted: false } : d)));
  }, []);

  const saveMessagePreset = useCallback((preset: Omit<MessagePreset, 'id'>) => {
    const id = `msg-${Date.now()}`;
    setMessagePresets((prev) => [{ id, ...preset }, ...prev]);
  }, []);

  const deleteMessagePreset = useCallback((id: string) => {
    setMessagePresets((prev) => prev.filter((p) => p.id !== id));
  }, []);

  // Backgrounds
  const addBackground = useCallback((asset: Omit<BackgroundAsset, 'id'>) => {
    const id = `bg-${Date.now()}`;
    setBackgrounds((prev) => [...prev, { ...asset, id, addedAt: Date.now() }]);
  }, []);

  const renameBackground = useCallback((id: string, name: string) => {
    setBackgrounds((prev) => prev.map((b) => (b.id === id ? { ...b, name } : b)));
  }, []);

  const deleteBackground = useCallback((id: string) => {
    setBackgrounds((prev) => prev.map((b) => (b.id === id ? { ...b, deleted: true } : b)));
  }, []);

  const restoreBackground = useCallback((id: string) => {
    setBackgrounds((prev) => prev.map((b) => (b.id === id ? { ...b, deleted: false } : b)));
  }, []);

  return (
    <SettingsContext.Provider
      value={{
        settings,
        updateSettings,
        auditLog,
        logAction,
        clearAuditLog,
        downloads,
        addDownload,
        renameDownload,
        deleteDownload,
        restoreDownload,
        messagePresets,
        saveMessagePreset,
        deleteMessagePreset,
        backgrounds,
        addBackground,
        renameBackground,
        deleteBackground,
        restoreBackground,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}
