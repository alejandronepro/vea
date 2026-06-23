import { useState, useEffect, type CSSProperties } from 'react';
import LibraryTabs from './components/LibraryTabs';
import LivePreviewPanel from './components/LivePreviewPanel';
import SchedulePanel from './components/SchedulePanel';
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
import { setClockSettingsGetter, setHymnFontSizeGetter } from './utils/presentationBus';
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

export default function App() {
  const [activeTab, setActiveTab] = useState<LibraryTab>('hymnal');
  const { settings } = useSettings();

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

  const handleTabSelect = (tab: LibraryTab) => {
    if (tab === activeTab) {
      window.dispatchEvent(new CustomEvent(PANEL_RESET_EVENT, { detail: tab }));
    } else {
      setActiveTab(tab);
    }
  };

  return (
    <div className="relative flex h-screen w-screen flex-col bg-vea-bg text-vea-text">
      {/* Transparent drag region over the top of the nav rail + center (not the right column, so the
          preview's top buttons stay clickable). Columns fill behind it so dividers reach the top. */}
      <div
        className="absolute left-0 right-[600px] top-0 z-40 h-7"
        style={{ WebkitAppRegion: 'drag' } as CSSProperties}
      />
      <div className="flex flex-1 overflow-hidden">

        {/* Left: content-type tabs */}
        <LibraryTabs activeTab={activeTab} onSelect={handleTabSelect} />

        {/* Center: library browser */}
        <main className="flex-1 overflow-y-auto p-4">
          {activeTab === 'hymnal'    && <HymnalPanel />}
          {activeTab === 'bible'     && <BiblePanel />}
          {activeTab === 'assets'    && <AssetsPanel />}
          {activeTab === 'messages'  && <MessagesPanel />}
          {activeTab === 'countdown' && <CountdownPanel />}
          {activeTab === 'media'     && <DownloaderPanel />}
          {activeTab === 'services'  && <ViewsPanel />}
          {activeTab === 'settings'  && <SettingsPanel />}
        </main>

        {/* Right: preview (top 16:9) + schedule (fills rest) */}
        <div className="flex w-[600px] flex-shrink-0 flex-col border-l border-vea-border">
          <LivePreviewPanel />
          <SchedulePanel />
        </div>

      </div>
    </div>
  );
}
