import { useState, useEffect, type CSSProperties } from 'react';
import { FaUpload } from 'react-icons/fa6';
import LibraryTabs from './components/LibraryTabs';
import LivePreviewPanel from './components/LivePreviewPanel';
import PreviewOutputPanel from './components/PreviewOutputPanel';
import SchedulePanel from './components/SchedulePanel';
import TransportBar from './components/TransportBar';
import ViewsPanel from './panels/ViewsPanel';
import HymnalPanel from './panels/HymnalPanel';
import BiblePanel from './panels/BiblePanel';
import DownloaderPanel from './panels/DownloaderPanel';
import AssetsPanel from './panels/AssetsPanel';
import MessagesPanel from './panels/MessagesPanel';
import CountdownPanel from './panels/CountdownPanel';
import SettingsPanel from './panels/SettingsPanel';
import { useSettings } from './context/SettingsContext';
import { setLanguage } from './utils/i18n';
import { setClockSettingsGetter, setHymnFontSizeGetter, setPresentModeGetter, takePreviewToLive, hasStagedPreview } from './utils/presentationBus';
import { PANEL_RESET_EVENT } from '../shared/constants';

export type LibraryTab =
  | 'hymnal'
  | 'bible'
  | 'assets'
  | 'messages'
  | 'countdown'
  | 'media'
  | 'services'
  | 'settings';

/** Alias kept for any panel that still imports PanelId from App */
export type PanelId = LibraryTab;

const FILE_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg']);
const FILE_VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'avi', 'mkv']);
const FILE_DOC_EXTS   = new Set(['pdf', 'pptx', 'ppt']);

export default function App() {
  const [activeTab, setActiveTab] = useState<LibraryTab>('hymnal');
  const [globalDragOver, setGlobalDragOver] = useState(false);
  const { settings, addBackground, logAction } = useSettings();

  const handleGlobalDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setGlobalDragOver(true);
  };

  const handleGlobalDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setGlobalDragOver(false);
    let imported = 0;
    for (const f of Array.from(e.dataTransfer.files)) {
      const src = (f as unknown as { path?: string }).path || '';
      if (!src) continue;
      const ext = src.split('.').pop()?.toLowerCase() ?? '';
      const type = FILE_IMAGE_EXTS.has(ext) ? 'image' : FILE_VIDEO_EXTS.has(ext) ? 'video-loop' : FILE_DOC_EXTS.has(ext) ? 'document' : null;
      if (!type) continue;
      addBackground({ name: f.name.replace(/\.[^.]+$/, ''), type, src });
      logAction('asset:import', `Imported ${type} "${f.name}"`);
      imported++;
    }
    if (imported > 0) setActiveTab('assets');
  };

  useEffect(() => {
    setLanguage(settings.appLanguage);
  }, [settings.appLanguage]);

  useEffect(() => {
    setClockSettingsGetter(() => ({
      show: settings.showClockWhenLive,
      position: settings.clockPosition,
    }));
    setHymnFontSizeGetter(() => settings.hymnFontSize);
    window.veaAPI?.sendToPresentation({
      type: 'settings',
      data: {
        _clockSettings: {
          show: settings.showClockWhenLive,
          position: settings.clockPosition,
        },
        _hymnFontSize: settings.hymnFontSize,
      },
    });
  }, [settings.showClockWhenLive, settings.clockPosition, settings.hymnFontSize]);

  useEffect(() => {
    window.veaAPI?.setPresentationDisplay?.(settings.presentationDisplay);
  }, [settings.presentationDisplay]);

  // Keep the presentation bus aware of the current present mode (direct vs preview-first).
  useEffect(() => {
    setPresentModeGetter(() => settings.presentMode);
  }, [settings.presentMode]);

  // Space (or Enter) takes the staged Preview slide to the live Output.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (!hasStagedPreview()) return;
      e.preventDefault();
      takePreviewToLive();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const handleTabSelect = (tab: LibraryTab) => {
    if (tab === activeTab) {
      window.dispatchEvent(new CustomEvent(PANEL_RESET_EVENT, { detail: tab }));
    } else {
      setActiveTab(tab);
    }
  };

  return (
    <div
      className="relative flex h-screen w-screen flex-col bg-vea-bg text-vea-text"
      onDragOver={handleGlobalDragOver}
      onDrop={handleGlobalDrop}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setGlobalDragOver(false); }}
    >
      {/* Global file-drop overlay */}
      {globalDragOver && (
        <div className="pointer-events-none absolute inset-0 z-[100] flex items-center justify-center bg-vea-bg/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-vea-accent/60 px-16 py-10">
            <FaUpload className="text-4xl text-vea-accent" />
            <p className="text-lg font-semibold text-vea-accent">
              {settings.appLanguage === 'es' ? 'Suelta para importar' : 'Drop to import'}
            </p>
          </div>
        </div>
      )}

      {/* Window title / brand bar */}
      <div
        className="flex h-9 flex-shrink-0 items-center border-b border-vea-border bg-vea-surface pr-3"
        style={{ WebkitAppRegion: 'drag' } as CSSProperties}
      >
        {/* clear the macOS traffic lights */}
        <div className="w-[78px] flex-shrink-0" />
        <div className="flex items-center gap-2">
          <div className="flex h-[18px] w-[18px] items-center justify-center rounded-md bg-vea-accent text-[9px] font-extrabold leading-none text-white shadow-sm shadow-vea-accent/30">V</div>
          <span className="text-[12px] font-bold tracking-wide text-vea-text">Vea</span>
        </div>
      </div>

      {/* Main area — left→right pipeline: pick (browser) → arrange (programs) → preview/output */}
      <div className="flex flex-1 overflow-hidden">

        {/* Left: content browser — the library you pick from (tabs sit directly atop it) */}
        <div className="flex flex-1 flex-col overflow-hidden border-r border-vea-border">
          <LibraryTabs activeTab={activeTab} onSelect={handleTabSelect} />
          <main className="flex-1 overflow-y-auto p-5">
            {activeTab === 'hymnal'    && <HymnalPanel />}
            {activeTab === 'bible'     && <BiblePanel />}
            {activeTab === 'assets'    && <AssetsPanel />}
            {activeTab === 'messages'  && <MessagesPanel />}
            {activeTab === 'countdown' && <CountdownPanel />}
            {activeTab === 'media'     && <DownloaderPanel />}
            {activeTab === 'services'  && <ViewsPanel />}
            {activeTab === 'settings'  && <SettingsPanel />}
          </main>
        </div>

        {/* Right: live rail — Output (primary) + Up Next (compact) + Programs (drill-down) */}
        <aside className="flex w-[380px] flex-shrink-0 flex-col overflow-hidden bg-vea-surface/40">
          {/* Output monitor — always-on view of what's on the projector */}
          <div data-fly-target="output" className="flex h-[300px] flex-shrink-0 flex-col overflow-hidden border-b border-vea-border">
            <LivePreviewPanel />
          </div>
          {/* Up Next — compact, adaptive (thumbnail when staging, label otherwise) */}
          <div className="flex flex-shrink-0 flex-col overflow-hidden border-b border-vea-border">
            <PreviewOutputPanel />
          </div>
          {/* Programs / rundown — fills the rest */}
          <div data-fly-target="programs" className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <SchedulePanel />
          </div>
        </aside>
      </div>

      {/* Full-width transport / live-control bar */}
      <TransportBar />
    </div>
  );
}
