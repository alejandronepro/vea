import { useState, useEffect } from 'react';
import { useTheme } from '../context/ThemeContext';
import { useSettings } from '../context/SettingsContext';
import { BIBLE_VERSIONS } from '../data/bible';
import { tr } from '../utils/i18n';
import type { DisplayInfo } from '../../shared/types';
import {
  FaGear,
  FaSun,
  FaMoon,
  FaDesktop,
  FaCircleInfo,
  FaClock,
  FaBook,
  FaImage,
    FaMusic,
  FaChevronDown,
  FaChevronUp,
  FaTrash,
  FaGlobe,
  FaArrowsRotate,
} from 'react-icons/fa6';

export default function SettingsPanel() {
  const { theme, setTheme } = useTheme();
  const { settings, updateSettings, auditLog, clearAuditLog, backgrounds } = useSettings();
  const lang = settings.appLanguage;
  const [showAudit, setShowAudit] = useState(false);
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);

  // Load displays on mount + listen for changes
  useEffect(() => {
    const loadDisplays = async () => {
      try {
        const list = await window.veaAPI?.getDisplays();
        if (list) setDisplays(list);
      } catch { /* no API in browser */ }
    };
    loadDisplays();

    const cleanup = window.veaAPI?.onDisplaysChanged?.((list: unknown[]) => {
      setDisplays(list as DisplayInfo[]);
    });
    return () => cleanup?.();
  }, []);

  const refreshDisplays = async () => {
    try {
      const list = await window.veaAPI?.getDisplays();
      if (list) setDisplays(list);
    } catch { /* no API */ }
  };

  const themeOptions: { id: 'dark' | 'light'; label: string; icon: typeof FaSun; descKey: string }[] = [
    { id: 'dark', label: tr('settings.dark', lang), icon: FaMoon, descKey: 'settings.darkDesc' },
    { id: 'light', label: tr('settings.light', lang), icon: FaSun, descKey: 'settings.lightDesc' },
  ];

  const activeBgs = backgrounds.filter((b) => !b.deleted);

  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <div className="mb-6 flex items-center gap-3">
        <FaGear className="text-xl text-vea-accent" />
        <h2 className="text-2xl font-semibold">{tr('settings.title', lang)}</h2>
      </div>

      {/* App Language */}
      <section className="mb-6 rounded-xl border border-vea-border bg-vea-surface p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-vea-muted">
          <FaGlobe size={12} /> {tr('settings.language', lang)}
        </h3>
        <div className="flex items-center justify-between rounded-lg border border-vea-border bg-vea-bg px-4 py-3">
          <div>
            <p className="text-sm font-medium">{tr('settings.appLanguage', lang)}</p>
            <p className="text-xs text-vea-muted">{tr('settings.appLanguageDesc', lang)}</p>
          </div>
          <div className="flex gap-2">
            {([
              { id: 'es' as const, label: 'Español', flag: '🇪🇸' },
              { id: 'en' as const, label: 'English', flag: '🇺🇸' },
            ]).map((opt) => (
              <button
                key={opt.id}
                onClick={() => updateSettings({ appLanguage: opt.id })}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  settings.appLanguage === opt.id
                    ? 'border-vea-accent bg-vea-accent/20 text-vea-accent'
                    : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
                }`}
              >
                {opt.flag} {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>
      {/* Hymnal audio mode */}
      <section className="mb-6 rounded-xl border border-vea-border bg-vea-surface p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-vea-muted">
          <FaMusic size={12} /> {tr('hymnal.audioMode', lang)}
        </h3>
        <div className="flex items-center justify-between rounded-lg border border-vea-border bg-vea-bg px-4 py-3">
          <div>
            <p className="text-sm font-medium">{tr('hymnal.audioMode', lang)}</p>
            <p className="text-xs text-vea-muted">{tr('hymnal.audioModeDesc', lang)}</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => updateSettings({ hymnalAudioMode: 'instrumental' })}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                settings.hymnalAudioMode === 'instrumental'
                  ? 'border-vea-accent bg-vea-accent/20 text-vea-accent'
                  : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
              }`}
            >
              {tr('hymnal.instrumentalMode', lang)}
            </button>
            <button
              onClick={() => updateSettings({ hymnalAudioMode: 'sung' })}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                settings.hymnalAudioMode === 'sung'
                  ? 'border-vea-accent bg-vea-accent/20 text-vea-accent'
                  : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
              }`}
            >
              {tr('hymnal.sungMode', lang)}
            </button>
          </div>
        </div>

        <div className="mt-3 rounded-lg border border-vea-border bg-vea-bg px-4 py-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Tamaño de letra (himnos)</p>
              <p className="text-xs text-vea-muted">Tamaño del texto en las diapositivas de himnos</p>
            </div>
            <span className="text-xs font-medium text-vea-accent">{settings.hymnFontSize.toFixed(2)} rem</span>
          </div>
          <input
            type="range"
            min={1.5}
            max={4.5}
            step={0.05}
            value={settings.hymnFontSize}
            onChange={(e) => updateSettings({ hymnFontSize: parseFloat(e.target.value) })}
            className="mt-3 w-full accent-vea-accent"
          />
        </div>
      </section>


      {/* Appearance */}
      <section className="mb-6 rounded-xl border border-vea-border bg-vea-surface p-5">
        <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-vea-muted">{tr('settings.appearance', lang)}</h3>
        <div className="grid grid-cols-2 gap-3">
          {themeOptions.map((opt) => {
            const Icon = opt.icon;
            const isActive = theme === opt.id;
            return (
              <button
                key={opt.id}
                onClick={() => setTheme(opt.id)}
                className={`flex flex-col items-center gap-2 rounded-xl border p-5 text-center transition-all ${
                  isActive
                    ? 'border-vea-accent bg-vea-accent/10 shadow-md shadow-vea-accent/10'
                    : 'border-vea-border hover:border-vea-accent/30'
                }`}
              >
                <Icon size={24} className={isActive ? 'text-vea-accent' : 'text-vea-muted'} />
                <span className={`text-sm font-medium ${isActive ? 'text-vea-accent' : 'text-vea-text'}`}>
                  {opt.label}
                </span>
                <span className="text-xs text-vea-muted">{tr(opt.descKey, lang)}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Bible defaults */}
      <section className="mb-6 rounded-xl border border-vea-border bg-vea-surface p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-vea-muted">
          <FaBook size={12} /> {tr('settings.bibleDefaults', lang)}
        </h3>
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-vea-border bg-vea-bg px-4 py-3">
            <div>
              <p className="text-sm font-medium">{tr('settings.defaultVersion', lang)}</p>
              <p className="text-xs text-vea-muted">{tr('settings.defaultVersionDesc', lang)}</p>
            </div>
            <select
              value={settings.defaultBibleVersion}
              onChange={(e) => updateSettings({ defaultBibleVersion: e.target.value })}
              className="rounded-lg border border-vea-border bg-vea-bg px-3 py-1 text-sm text-vea-text outline-none focus:border-vea-accent"
            >
              {BIBLE_VERSIONS.map((v) => (
                <option key={v.id} value={v.id}>{v.name} ({v.abbreviation})</option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-vea-border bg-vea-bg px-4 py-3">
            <div>
              <p className="text-sm font-medium">{tr('settings.simultaneousVersions', lang)}</p>
              <p className="text-xs text-vea-muted">{tr('settings.simultaneousVersionsDesc', lang)}</p>
            </div>
            <div className="flex gap-2">
              {BIBLE_VERSIONS.map((version) => {
                const isOn = settings.defaultBibleLanguages.includes(version.id);
                return (
                  <button
                    key={version.id}
                    onClick={() => {
                      const next = isOn
                        ? settings.defaultBibleLanguages.filter((x) => x !== version.id)
                        : [...settings.defaultBibleLanguages, version.id];
                      if (next.length > 0) updateSettings({ defaultBibleLanguages: next });
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      isOn
                        ? 'border-vea-accent bg-vea-accent/20 text-vea-accent'
                        : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
                    }`}
                  >
                    {version.abbreviation}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Default background */}
      <section className="mb-6 rounded-xl border border-vea-border bg-vea-surface p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-vea-muted">
          <FaImage size={12} /> {tr('settings.defaultBg', lang)}
        </h3>
        <div className="flex items-center justify-between rounded-lg border border-vea-border bg-vea-bg px-4 py-3">
          <div>
            <p className="text-sm font-medium">{settings.defaultBackground || tr('settings.solidBlack', lang)}</p>
            <p className="text-xs text-vea-muted">{tr('settings.defaultBgDesc', lang)}</p>
          </div>
          <select
            value={settings.defaultBackground}
            onChange={(e) => updateSettings({ defaultBackground: e.target.value })}
            className="rounded-lg border border-vea-border bg-vea-bg px-3 py-1 text-sm text-vea-text outline-none focus:border-vea-accent"
          >
            {activeBgs.map((bg) => (
              <option key={bg.id} value={bg.name}>{bg.name}</option>
            ))}
          </select>
        </div>
      </section>

      {/* Clock */}
      <section className="mb-6 rounded-xl border border-vea-border bg-vea-surface p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-vea-muted">
          <FaClock size={12} /> {tr('settings.clockOverlay', lang)}
        </h3>
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-vea-border bg-vea-bg px-4 py-3">
            <div>
              <p className="text-sm font-medium">{tr('settings.showClock', lang)}</p>
              <p className="text-xs text-vea-muted">{tr('settings.showClockDesc', lang)}</p>
            </div>
            <button
              onClick={() => updateSettings({ showClockWhenLive: !settings.showClockWhenLive })}
              className={`relative h-6 w-11 rounded-full transition-colors ${
                settings.showClockWhenLive ? 'bg-vea-accent' : 'bg-vea-border'
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  settings.showClockWhenLive ? 'left-[22px]' : 'left-0.5'
                }`}
              />
            </button>
          </div>

          {settings.showClockWhenLive && (
            <div className="flex items-center justify-between rounded-lg border border-vea-border bg-vea-bg px-4 py-3">
              <p className="text-sm font-medium">{tr('settings.position', lang)}</p>
              <div className="flex gap-2">
                {(['top-left', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'] as const).map((pos) => (
                  <button
                    key={pos}
                    onClick={() => updateSettings({ clockPosition: pos })}
                    className={`rounded-lg border px-2.5 py-1 text-xs capitalize transition-colors ${
                      settings.clockPosition === pos
                        ? 'border-vea-accent bg-vea-accent/20 text-vea-accent'
                        : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
                    }`}
                  >
                    {pos.replace('-', ' ')}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Presentation display */}
      <section className="mb-6 rounded-xl border border-vea-border bg-vea-surface p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-vea-muted">
            <FaDesktop size={12} /> {tr('settings.outputDisplay', lang)}
          </h3>
          <button
            onClick={refreshDisplays}
            className="flex items-center gap-1 rounded-lg border border-vea-border px-2.5 py-1 text-xs text-vea-muted transition-colors hover:border-vea-accent/40 hover:text-vea-text"
            title="Refresh displays"
          >
            <FaArrowsRotate size={10} /> {tr('settings.refresh', lang)}
          </button>
        </div>
        <div className="space-y-2">
          {/* Auto option */}
          <button
            onClick={() => updateSettings({ presentationDisplay: 'auto' })}
            className={`flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left transition-all ${
              settings.presentationDisplay === 'auto'
                ? 'border-vea-accent bg-vea-accent/10'
                : 'border-vea-border bg-vea-bg hover:border-vea-accent/30'
            }`}
          >
            <FaDesktop className={settings.presentationDisplay === 'auto' ? 'text-vea-accent' : 'text-vea-muted'} />
            <div className="flex-1">
              <p className="text-sm font-medium">{tr('settings.autoDetect', lang)}</p>
              <p className="text-xs text-vea-muted">{tr('settings.autoDetectDesc', lang)}</p>
            </div>
            {settings.presentationDisplay === 'auto' && (
              <span className="rounded-full bg-vea-accent/20 px-2 py-0.5 text-xs font-medium text-vea-accent">{tr('settings.active', lang)}</span>
            )}
          </button>
          {/* Detected displays */}
          {displays.map((d) => (
            <button
              key={d.id}
              onClick={() => updateSettings({ presentationDisplay: d.id })}
              className={`flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left transition-all ${
                settings.presentationDisplay === d.id
                  ? 'border-vea-accent bg-vea-accent/10'
                  : 'border-vea-border bg-vea-bg hover:border-vea-accent/30'
              }`}
            >
              <FaDesktop className={settings.presentationDisplay === d.id ? 'text-vea-accent' : 'text-vea-muted'} />
              <div className="flex-1">
                <p className="text-sm font-medium">
                  {d.label || `Display ${d.id}`}
                  {d.isPrimary && <span className="ml-1.5 text-xs text-vea-muted">({tr('settings.primary', lang)})</span>}
                </p>
                <p className="text-xs text-vea-muted">{d.width} × {d.height}</p>
              </div>
              {settings.presentationDisplay === d.id && (
                <span className="rounded-full bg-vea-accent/20 px-2 py-0.5 text-xs font-medium text-vea-accent">{tr('settings.selected', lang)}</span>
              )}
            </button>
          ))}
          {displays.length === 0 && (
            <p className="rounded-lg border border-dashed border-vea-border px-4 py-3 text-center text-xs text-vea-muted">
              {tr('settings.noDisplays', lang)}
            </p>
          )}
        </div>
      </section>

      {/* Storage */}
      <section className="mb-6 rounded-xl border border-vea-border bg-vea-surface p-5">
        <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-vea-muted">{tr('settings.storage', lang)}</h3>
        <div className="space-y-2">
          <div className="flex items-center justify-between rounded-lg border border-vea-border bg-vea-bg px-4 py-3">
            <div>
              <p className="text-sm font-medium">{tr('settings.mediaDir', lang)}</p>
              <p className="text-xs text-vea-muted">{settings.mediaDirectory}</p>
            </div>
            <button className="rounded-lg border border-vea-border px-3 py-1.5 text-xs text-vea-muted hover:border-vea-accent/40 hover:text-vea-text">
              {tr('settings.change', lang)}
            </button>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-vea-border bg-vea-bg px-4 py-3">
            <div>
              <p className="text-sm font-medium">{tr('settings.importDir', lang)}</p>
              <p className="text-xs text-vea-muted">{settings.importDirectory}</p>
            </div>
            <button className="rounded-lg border border-vea-border px-3 py-1.5 text-xs text-vea-muted hover:border-vea-accent/40 hover:text-vea-text">
              {tr('settings.change', lang)}
            </button>
          </div>
        </div>
      </section>

      {/* Audit Log */}
      <section className="mb-6 rounded-xl border border-vea-border bg-vea-surface p-5">
        <button
          onClick={() => setShowAudit(!showAudit)}
          className="flex w-full items-center justify-between"
        >
          <h3 className="text-sm font-semibold uppercase tracking-wider text-vea-muted">
            {tr('settings.auditLog', lang)} ({auditLog.length})
          </h3>
          {showAudit ? <FaChevronUp size={12} className="text-vea-muted" /> : <FaChevronDown size={12} className="text-vea-muted" />}
        </button>

        {showAudit && (
          <div className="mt-4 space-y-2">
            {auditLog.length > 0 && (
              <div className="flex justify-end">
                <button
                  onClick={clearAuditLog}
                  className="flex items-center gap-1 text-xs text-red-400 hover:text-red-300"
                >
                  <FaTrash size={10} /> {tr('settings.clearLog', lang)}
                </button>
              </div>
            )}
            {auditLog.length === 0 ? (
              <p className="text-sm text-vea-muted">{tr('settings.noActions', lang)}</p>
            ) : (
              <div className="max-h-64 space-y-1 overflow-y-auto">
                {auditLog.slice().reverse().map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start gap-3 rounded-lg border border-vea-border bg-vea-bg px-3 py-2"
                  >
                    <span className="mt-0.5 whitespace-nowrap text-xs text-vea-muted">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                    <span className="rounded bg-vea-accent/10 px-2 py-1 text-xs font-medium text-vea-accent">
                      {entry.action}
                    </span>
                    <span className="flex-1 text-sm text-vea-text">{entry.detail}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* About */}
      <section className="rounded-xl border border-vea-border bg-vea-surface p-5">
        <div className="flex items-center gap-3">
          <FaCircleInfo className="text-vea-accent" />
          <div>
            <p className="text-sm font-medium">Vea</p>
            <p className="text-sm text-vea-muted">{tr('settings.version', lang)}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
