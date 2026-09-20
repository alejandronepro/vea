import { useEffect, useState } from 'react';
import { FolderOpen, RotateCcw } from 'lucide-react';
import type { AppInfo } from '../../../shared/ipc';
import type { ClockPosition } from '../../../shared/types';
import { VERSIONS } from '../../domain/bible';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { Button, Divider, Field, Segmented, Select, Toggle } from '../../ui';
import { t } from '../../lib/i18n';

const CLOCK_POSITIONS: { value: ClockPosition; label: string }[] = [
  { value: 'top-left', label: 'Arriba izq.' },
  { value: 'top-right', label: 'Arriba der.' },
  { value: 'bottom-left', label: 'Abajo izq.' },
  { value: 'bottom-center', label: 'Abajo centro' },
  { value: 'bottom-right', label: 'Abajo der.' },
];

/**
 * Settings.
 *
 * Grouped by what the operator is trying to change, not by where the value is
 * stored: how the app behaves, which screen it projects to, and how the slides
 * are set. Typography changes push to the live screen as they are made, so the
 * result is visible while the slider is still moving.
 */
export function SettingsPanel() {
  const settings = useSettings((s) => s.settings);
  const update = useSettings((s) => s.update);
  const updateTheme = useSettings((s) => s.updateTheme);
  const resetTheme = useSettings((s) => s.resetTheme);
  const displays = useSettings((s) => s.displays);
  const setOutputDisplay = useSettings((s) => s.setOutputDisplay);
  const refreshTheme = useOutput((s) => s.refreshTheme);

  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    void window.vea.appInfo().then(setInfo);
  }, []);

  // A typography change is only believable when the screen follows it.
  useEffect(() => {
    refreshTheme();
  }, [settings.theme, settings.clock, refreshTheme]);

  return (
    <div className="mx-auto min-h-0 w-full max-w-[640px] overflow-y-auto px-5 py-4">
      <Divider>{t('settings.general')}</Divider>

      <div className="grid grid-cols-2 gap-3.5">
        <Field label={t('settings.language')}>
          <Segmented
            value={settings.language}
            onChange={(language) => update({ language })}
            options={[
              { value: 'es', label: 'Español' },
              { value: 'en', label: 'English' },
            ]}
          />
        </Field>

        <Field label={t('settings.appearance')}>
          <Segmented
            value={settings.appearance}
            onChange={(appearance) => update({ appearance })}
            options={[
              { value: 'dark', label: t('settings.dark') },
              { value: 'light', label: t('settings.light') },
            ]}
          />
        </Field>
      </div>

      {/* Panel size. The volunteer running the screen may be seventy, and the
          room is dim; this is the first thing they should be able to fix. */}
      <div className="mt-3.5">
        <Field label={t('settings.uiScale')} hint={t('settings.uiScaleHelp')}>
          <Segmented
            value={settings.uiScale}
            onChange={(uiScale) => update({ uiScale })}
            options={[
              { value: 'compact', label: t('settings.scaleCompact') },
              { value: 'normal', label: t('settings.scaleNormal') },
              { value: 'large', label: t('settings.scaleLarge') },
              { value: 'xlarge', label: t('settings.scaleXLarge') },
            ]}
          />
        </Field>
      </div>

      <div className="mt-3">
        <Toggle
          label={t('settings.previewFirst')}
          hint={t('settings.previewFirstHelp')}
          checked={settings.previewFirst}
          onChange={(previewFirst) => update({ previewFirst })}
        />
      </div>

      <Divider>{t('settings.output')}</Divider>

      <Field label={t('settings.display')}>
        <Select
          value={String(settings.outputDisplay)}
          onChange={(event) => {
            const value = event.target.value;
            void setOutputDisplay(value === 'auto' ? 'auto' : Number(value));
          }}
        >
          <option value="auto">{t('settings.displayAuto')}</option>
          {displays.map((display) => (
            <option key={display.id} value={display.id}>
              {display.label} — {display.width}×{display.height}
              {display.isPrimary ? ' (principal)' : ''}
            </option>
          ))}
        </Select>
      </Field>

      <div className="mt-2">
        <Toggle
          label={t('settings.openOnLaunch')}
          checked={settings.openOutputOnLaunch}
          onChange={(openOutputOnLaunch) => update({ openOutputOnLaunch })}
        />
        <Toggle
          label={t('settings.clock')}
          checked={settings.clock.show}
          onChange={(show) => update({ clock: { ...settings.clock, show } })}
        />
      </div>

      {settings.clock.show && (
        <Field label={t('settings.clockPosition')} className="mt-2">
          <Select
            value={settings.clock.position}
            onChange={(event) =>
              update({ clock: { ...settings.clock, position: event.target.value as ClockPosition } })
            }
          >
            {CLOCK_POSITIONS.map((position) => (
              <option key={position.value} value={position.value}>
                {position.label}
              </option>
            ))}
          </Select>
        </Field>
      )}

      <Divider>{t('settings.type')}</Divider>

      <Slider
        label={t('settings.lyricSize')}
        value={settings.theme.lyricSize}
        min={1.8}
        max={5}
        step={0.05}
        format={(value) => `${value.toFixed(2)} rem`}
        onChange={(lyricSize) => updateTheme({ lyricSize })}
      />
      <Slider
        label={t('settings.verseSize')}
        value={settings.theme.verseSize}
        min={1.4}
        max={4.4}
        step={0.05}
        format={(value) => `${value.toFixed(2)} rem`}
        onChange={(verseSize) => updateTheme({ verseSize })}
      />
      <Slider
        label={t('settings.safeArea')}
        value={settings.theme.safeArea}
        min={16}
        max={140}
        step={2}
        format={(value) => `${value} px`}
        onChange={(safeArea) => updateTheme({ safeArea })}
      />

      <div className="mt-2">
        <Toggle
          label={t('settings.textShadow')}
          checked={settings.theme.textShadow}
          onChange={(textShadow) => updateTheme({ textShadow })}
        />
        <Toggle
          label={t('settings.showSlideLabel')}
          checked={settings.theme.showSlideLabel}
          onChange={(showSlideLabel) => updateTheme({ showSlideLabel })}
        />
        <Toggle
          label={t('settings.showReference')}
          checked={settings.theme.showReference}
          onChange={(showReference) => updateTheme({ showReference })}
        />
      </div>

      <Button tone="outline" icon={<RotateCcw size={12} />} className="mt-3" onClick={resetTheme}>
        {t('settings.resetTheme')}
      </Button>

      <Divider>{t('settings.bibleVersions')}</Divider>

      <div className="flex flex-wrap gap-1.5">
        {VERSIONS.map((version) => {
          const on = settings.bibleVersions.includes(version.id);
          return (
            <button
              key={version.id}
              type="button"
              onClick={() => {
                const next = on
                  ? settings.bibleVersions.filter((id) => id !== version.id)
                  : [...settings.bibleVersions, version.id];
                update({ bibleVersions: next.length ? next : [version.id] });
              }}
              className={
                on
                  ? 'h-row rounded-control border border-signal-edge bg-signal-soft px-2.5 text-base text-signal'
                  : 'h-row rounded-control border border-ink-600 px-2.5 text-base text-bone-dim hover:text-bone'
              }
            >
              {version.name}
            </button>
          );
        })}
      </div>

      <Divider>{t('settings.hymnTrack')}</Divider>

      <Field label={t('settings.hymnTrack')}>
        <Segmented
          value={settings.hymnTrack}
          onChange={(hymnTrack) => update({ hymnTrack })}
          options={[
            { value: 'none', label: t('hymnal.lyricsOnly'), title: t('hymnal.lyricsOnlyHint') },
            { value: 'instrumental', label: t('hymnal.instrumental') },
            { value: 'sung', label: t('hymnal.sung') },
          ]}
        />
      </Field>

      <div className="mt-2">
        <Toggle
          label={t('settings.hymnAutoplay')}
          checked={settings.hymnAutoplay}
          disabled={settings.hymnTrack === 'none'}
          hint={settings.hymnTrack === 'none' ? t('hymnal.lyricsOnlyHint') : undefined}
          onChange={(hymnAutoplay) => update({ hymnAutoplay })}
        />
        <Toggle
          label={t('settings.clearAfterHymn')}
          hint={t('settings.clearAfterHymnHelp')}
          checked={settings.clearAfterHymn}
          disabled={settings.hymnTrack === 'none' || !settings.hymnAutoplay}
          onChange={(clearAfterHymn) => update({ clearAfterHymn })}
        />
      </div>

      <Divider>{t('settings.data')}</Divider>

      <div className="flex items-center gap-2.5">
        <code className="min-w-0 flex-1 truncate rounded-control border border-ink-600 bg-ink-850 px-2 py-1.5 text-small text-bone-dim">
          {info?.dataDir ?? '…'}
        </code>
        <Button
          tone="outline"
          icon={<FolderOpen size={12} />}
          onClick={() => void window.vea.revealDataDir()}
        >
          {t('settings.revealData')}
        </Button>
      </div>

      {info && (
        <p className="num mt-4 pb-6 text-small text-bone-faint">
          Vea {info.version} · Electron {info.electron}
          {info.migratedFromLegacy && ' · datos importados de la versión anterior'}
        </p>
      )}
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format(value: number): string;
  onChange(value: number): void;
}) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <label className="label w-[150px] shrink-0">{label}</label>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1 flex-1 cursor-pointer accent-[var(--signal)]"
      />
      <span className="num w-[68px] shrink-0 text-right text-small text-bone-dim">
        {format(value)}
      </span>
    </div>
  );
}
