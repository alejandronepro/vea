import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { UpdatesSection } from './UpdatesSection';
import {
  ArrowLeft,
  Database,
  Download,
  FolderOpen,
  Keyboard,
  ListMusic,
  MonitorPlay,
  Radio,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type {
  AppInfo,
  BackupInfo,
  HymnSyncStatus,
} from '../../../shared/ipc';
import { type ClockPosition, type OutputState, type OutputTheme } from '../../../shared/types';
import { DEFAULT_THEME } from '../../../shared/schema';
import { VERSIONS } from '../../domain/bible';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { useUi } from '../../state/uiStore';
import { useProgramSync } from '../../state/programSync';
import { useInbox } from '../../state/inbox';
import { toast } from '../../state/uiStore';
import { useLibrary } from '../../state/libraryStore';
import { flushAll } from '../../state/persist';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../../output/OutputCanvas';
import { Button, Field, IconButton, Input, Segmented, Select, Thumb, Toggle } from '../../ui';
import { parseCoordinates, sunset } from '../../domain/sunset';
import { t } from '../../lib/i18n';
import { MOD_KEY } from '../../lib/util';
import { SetupSteps } from '../stream/SetupSteps';
import { StreamSoundSettings } from '../stream/ObsControl';

const CLOCK_POSITIONS: { value: ClockPosition; label: string }[] = [
  { value: 'top-left', label: 'Arriba izq.' },
  { value: 'top-right', label: 'Arriba der.' },
  { value: 'bottom-left', label: 'Abajo izq.' },
  { value: 'bottom-center', label: 'Abajo centro' },
  { value: 'bottom-right', label: 'Abajo der.' },
];

/** The handful of stacks worth offering. Each names a real family plus fallbacks. */
const FONTS: { label: string; value: string }[] = [
  { label: 'IBM Plex Sans', value: DEFAULT_THEME.fontFamily },
  {
    label: 'Helvetica / Arial',
    value: "'Helvetica Neue', Helvetica, Arial, system-ui, sans-serif",
  },
  { label: 'Del sistema', value: "system-ui, -apple-system, 'Segoe UI', sans-serif" },
  { label: 'Georgia', value: "Georgia, 'Times New Roman', Times, serif" },
];

/** Colours the slide type is worth being. */
const TEXT_COLOURS = ['#F6F3EE', '#FFFFFF', '#F5E6C8', '#111111'];
const ACCENT_COLOURS = ['#35C6C0', '#F5A623', '#FF4A35', '#8FD46A', '#FFFFFF'];
const BACKDROPS = ['#080706', '#000000', '#101A2B', '#1B1030', '#2A1410', '#F6F3EE'];

type SectionId = 'general' | 'screen' | 'library' | 'stream' | 'data' | 'updates';

/**
 * Five places, not eleven. (The phone's page moved into the Teléfono dialog.) Five of the old sections held one or two controls
 * (Biblia was a version picker the Bible tab already has; Datos was a path),
 * and Tipografía and Colores each drew the same slide. Now each place is one
 * job: how the screen looks, what the library plays, the phone, the stream,
 * and the files.
 */
const SECTIONS: { id: SectionId; icon: LucideIcon; label(): string }[] = [
  { id: 'general', icon: Sliders, label: () => t('settings.general') },
  { id: 'screen', icon: MonitorPlay, label: () => t('settings.navScreen') },
  { id: 'library', icon: ListMusic, label: () => t('settings.navLibrary') },
  { id: 'stream', icon: Radio, label: () => t('nav.stream') },
  { id: 'data', icon: Database, label: () => t('settings.navData') },
  // Its own place: it is where the "update ready" pill lands, and it was
  // buried between the sync folder and the data folder.
  { id: 'updates', icon: Download, label: () => t('settings.updates') },
];

/** Sections asked for by their old names still land on the page that holds them. */
const OLD_SECTIONS: Record<string, SectionId> = {
  output: 'screen',
  type: 'screen',
  colours: 'screen',
  bible: 'library',
  hymnal: 'library',
  sync: 'data',
};

function sectionFor(asked: string | null): SectionId | null {
  if (!asked) return null;
  return OLD_SECTIONS[asked] ?? (SECTIONS.some((s) => s.id === asked) ? (asked as SectionId) : null);
}

/**
 * Settings.
 *
 * One page of eight headings scrolled badly and asked the operator to read all
 * of it to change one thing — and, because the scrolling box was the page
 * itself rather than a panel with a height, everything past the Bible versions
 * was simply unreachable. It is a rail and a pane now: the rail names the eight
 * places a setting can live, the pane holds one of them at a time and scrolls
 * on its own, and the two groups that change how the screen looks are drawn
 * against a real slide, so a size or a colour is judged by looking at it rather
 * than by reading a number.
 */
export function SettingsPanel() {
  const [section, setSection] = useState<SectionId>(() => {
    // Opened at a section from elsewhere (the phone chip in the title rail).
    const asked = sectionFor(useUi.getState().settingsSection);
    if (asked) useUi.setState({ settingsSection: null });
    return asked ?? 'general';
  });
  const refreshTheme = useOutput((s) => s.refreshTheme);
  const goBack = useUi((s) => s.goBack);
  const settings = useSettings((s) => s.settings);
  // Asked for a section while Settings is already open (the OBS row's button).
  const asked = sectionFor(useUi((s) => s.settingsSection));
  useEffect(() => {
    if (!asked) return;
    setSection(asked);
    useUi.setState({ settingsSection: null });
  }, [asked]);

  // Until OBS has answered once, the Transmisión tab is these very steps, so
  // the rail leaves them there. They come back here once the tab has moved on
  // to running the stream, or when the tab has been hidden and needs a way back.
  const streamUnset = useSettings((s) => !s.settings.obs?.ready && s.settings.showStream !== false);

  // A typography change is only believable when the screen follows it.
  useEffect(() => {
    refreshTheme();
  }, [settings.theme, settings.clock, refreshTheme]);

  return (
    <div className="flex h-full min-h-0">
      <nav className="rule-r relative flex w-[calc(210px*var(--ui-scale))] shrink-0 flex-col gap-0.5 overflow-y-auto p-2">
        {/* The way out: back to the page that was open before. */}
        <button
          type="button"
          data-settings-back
          onClick={goBack}
          className="press mb-2 flex h-row shrink-0 items-center gap-2 rounded-control px-2.5 text-left text-base font-medium text-bone-soft hover:bg-ink-750 hover:text-bone"
        >
          <ArrowLeft size={15} className="shrink-0" />
          {t('common.back')}
        </button>
        <h1 className="mb-1.5 px-2.5 text-lead font-bold tracking-[-0.02em] text-bone">{t('nav.settings')}</h1>
        <Thumb dep={section} className="!rounded-control" />
        {SECTIONS.filter(({ id }) => id !== 'stream' || !streamUnset).map(({ id, icon: Icon, label }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              aria-current={active ? 'page' : undefined}
              data-active={active}
              className={clsx(
                'relative flex h-[calc(36px*var(--ui-scale))] shrink-0 items-center gap-2.5 rounded-control px-2.5 text-left text-base transition-colors duration-200',
                active
                  ? 'font-semibold text-signal'
                  : 'text-bone-dim hover:bg-ink-750 hover:text-bone',
              )}
            >
              <Icon size={15} className="shrink-0" />
              <span className="truncate">{label()}</span>
            </button>
          );
        })}
      </nav>

      {/* The pane. `min-h-0` is the whole reason this scrolls at all: without
          it a flex child grows to its content and the overflow never engages. */}
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <div key={section} className="view-in mx-auto w-full max-w-[700px] px-6 py-5">
          {section === 'general' && <GeneralSection />}
          {section === 'screen' && (
            <div className="flex flex-col gap-4">
              {/* One slide for the whole page, held at the top while the
                  sizes and colours under it are changed. */}
              <div className="sticky top-0 z-10 -mx-6 -mt-5 bg-pane px-6 pb-3 pt-5">
                <SlidePreview />
              </div>
              <LookPresets />
              <OutputSection />
              <TypeSection />
              <ColourSection />
            </div>
          )}
          {section === 'library' && (
            <div className="flex flex-col gap-4">
              <HymnalSection />
              <BibleSection />
            </div>
          )}
          {section === 'stream' && <StreamSection />}
          {section === 'data' && (
            <div className="flex flex-col gap-4">
              <SyncSection />
              <InboxSection />
              <DataSection />
            </div>
          )}
          {section === 'updates' && <UpdatesSection />}
        </div>
      </div>
    </div>
  );
}

/** A heading and its controls. Every section opens with one. */
function Section({
  title,
  hint,
  actions,
  children,
}: {
  title: string;
  hint?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    // A card per section, centred in the pane: a column of loose rows hugging
    // the left edge left most of a laptop screen as an empty field.
    <section className="flex flex-col gap-3.5 card px-5 py-4" data-settings-card>
      <header className="flex items-baseline gap-2.5">
        <h2 className="min-w-0 flex-1 text-lead font-semibold text-bone">{title}</h2>
        {actions}
      </header>
      {hint && <p className="-mt-2 text-small leading-relaxed text-bone-faint">{hint}</p>}
      {children}
    </section>
  );
}

function GeneralSection() {
  const settings = useSettings((s) => s.settings);
  const update = useSettings((s) => s.update);
  const setShortcutsOpen = useUi((s) => s.setShortcutsOpen);

  return (
    <Section title={t('settings.general')}>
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
      <Field label={t('settings.uiScale')} hint={t('settings.uiScaleHelp').replace(/{mod}/g, MOD_KEY === '⌘' ? '⌘' : 'Ctrl')}>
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

      <ChurchLocation />

      <Toggle
        label={t('settings.previewFirst')}
        hint={t('settings.previewFirstHelp')}
        checked={settings.previewFirst}
        onChange={(previewFirst) => update({ previewFirst })}
      />

      <div className="rule-t flex items-center gap-2.5 pt-3.5">
        <Keyboard size={14} className="shrink-0 text-bone-faint" />
        <span className="min-w-0 flex-1 text-small text-bone-faint">
          {t('settings.keyboardHint')}
        </span>
        <Button tone="outline" onClick={() => setShortcutsOpen(true)}>
          {t('common.keyboard')}
        </Button>
      </div>
    </Section>
  );
}

/**
 * The church's coordinates, for the sunset times on the countdown page. Pasted
 * from Google Maps, because nobody knows their latitude by heart and Vea has
 * no business asking a web service where the church is.
 */
function ChurchLocation() {
  const location = useSettings((s) => s.settings.churchLocation ?? null);
  const update = useSettings((s) => s.update);
  const language = useSettings((s) => (s.settings.language === 'en' ? 'en' : 'es'));
  const [draft, setDraft] = useState(location ? `${location.lat}, ${location.lon}` : '');
  const parsed = parseCoordinates(draft);
  const bad = draft.trim() !== '' && !parsed;
  const today = parsed ? sunset(new Date(), parsed.lat, parsed.lon) : null;

  return (
    <Field
      label={t('sunset.location')}
      hint={bad ? (/goo\.gl\//i.test(draft) ? t('sunset.locationShort') : t('sunset.locationBad')) : t('sunset.locationHint')}
    >
      <div className="flex items-center gap-3">
        <Input
          value={draft}
          placeholder="https://www.google.com/maps/…"
          data-church-location
          onChange={(event) => {
            const next = parseCoordinates(event.target.value);
            // A pasted link becomes its numbers, so the field shows what was kept.
            setDraft(next && /^\s*https?:/i.test(event.target.value) ? `${next.lat}, ${next.lon}` : event.target.value);
            if (next || event.target.value.trim() === '') update({ churchLocation: next });
          }}
          className={clsx('w-56', bad && 'border-stage-edge')}
        />
        {today && (
          <span className="text-small text-bone-dim">
            {t('sunset.today')} {today.toLocaleTimeString(language, { hour: 'numeric', minute: '2-digit', hour12: true })}
          </span>
        )}
      </div>
    </Field>
  );
}

function OutputSection() {
  const settings = useSettings((s) => s.settings);
  const update = useSettings((s) => s.update);
  const displays = useSettings((s) => s.displays);
  const setOutputDisplay = useSettings((s) => s.setOutputDisplay);

  return (
    <Section title={t('settings.output')}>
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

      <div>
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
        <Field label={t('settings.clockPosition')}>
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
    </Section>
  );
}

/**
 * The livestream, set up once: where OBS is, the address OBS loads the lower
 * thirds from, and how to prepare OBS. What is used during a service is on the
 * Transmisión tab.
 */
function StreamSection() {
  const showStream = useSettings((s) => s.settings.showStream !== false);
  const update = useSettings((s) => s.update);
  return (
    <Section title={t('nav.stream')} hint={t('stream.settingsHint')}>
      <Toggle
        label={t('stream.showTab')}
        hint={t('stream.showTabHint')}
        checked={showStream}
        onChange={(on) => update({ showStream: on })}
      />
      <SetupSteps />
      <StreamSoundSettings />
    </Section>
  );
}

/**
 * Four looks to pick from, as cards, before any slider: most churches want
 * one of these, and judging a size by its number was never easy. The sliders
 * under it are still there to adjust by hand.
 */
const LOOKS: { id: string; label: Parameters<typeof t>[0]; theme: Partial<OutputTheme> }[] = [
  { id: 'classic', label: 'look.classic', theme: { lyricSize: 3.1, verseSize: 2.6, textColor: '#F6F3EE', textShadow: true, uppercase: false, safeArea: 64 } },
  { id: 'big', label: 'look.big', theme: { lyricSize: 3.9, verseSize: 3.3, textColor: '#F6F3EE', textShadow: true, uppercase: false, safeArea: 44 } },
  { id: 'contrast', label: 'look.contrast', theme: { lyricSize: 3.5, verseSize: 2.9, textColor: '#FFE36E', textShadow: true, uppercase: false, safeArea: 56 } },
  { id: 'caps', label: 'look.caps', theme: { lyricSize: 2.9, verseSize: 2.5, textColor: '#F6F3EE', textShadow: true, uppercase: true, safeArea: 64 } },
];

function LookPresets() {
  const theme = useSettings((s) => s.settings.theme);
  const updateTheme = useSettings((s) => s.updateTheme);
  const current = LOOKS.find(({ theme: look }) =>
    (Object.keys(look) as (keyof OutputTheme)[]).every((key) => theme[key] === look[key]),
  );
  return (
    <Section title={t('look.title')} hint={current ? undefined : t('look.custom')}>
      <div data-look-presets className="grid grid-cols-4 gap-2">
        {LOOKS.map(({ id, label, theme: look }) => {
          const active = current?.id === id;
          return (
            <button
              key={id}
              type="button"
              data-look={id}
              aria-pressed={active}
              onClick={() => updateTheme(look)}
              className={clsx(
                'flex flex-col gap-1.5 rounded-panel border p-1.5 text-left transition-colors',
                active ? 'border-signal bg-signal-soft' : 'border-ink-600 hover:border-ink-500',
              )}
            >
              <span
                className="flex aspect-video items-center justify-center rounded-[2px] bg-[linear-gradient(180deg,#2a2540,#8a5a4a)] px-1 text-center font-semibold leading-tight"
                style={{
                  color: look.textColor,
                  fontSize: `${(look.lyricSize ?? 3) * 3.6}px`,
                  textTransform: look.uppercase ? 'uppercase' : 'none',
                  textShadow: '0 1px 3px rgba(0,0,0,.8)',
                  fontFamily: theme.fontFamily,
                }}
              >
                Santo, santo, santo
              </span>
              <span className={clsx('px-0.5 text-small font-medium', active ? 'text-signal' : 'text-bone-soft')}>{t(label)}</span>
            </button>
          );
        })}
      </div>
    </Section>
  );
}

function TypeSection() {
  const settings = useSettings((s) => s.settings);
  const updateTheme = useSettings((s) => s.updateTheme);
  const resetTheme = useSettings((s) => s.resetTheme);

  return (
    <Section
      title={t('settings.type')}
      actions={
        <IconButton label={t('settings.resetTheme')} size="sm" onClick={resetTheme}>
          <RotateCcw size={12} />
        </IconButton>
      }
    >
      <Field label={t('settings.font')}>
        <Select
          value={settings.theme.fontFamily}
          onChange={(event) => updateTheme({ fontFamily: event.target.value })}
        >
          {FONTS.map((font) => (
            <option key={font.label} value={font.value}>
              {font.label}
            </option>
          ))}
          {/* A family imported from 1.x need not be one of ours. */}
          {!FONTS.some((font) => font.value === settings.theme.fontFamily) && (
            <option value={settings.theme.fontFamily}>{settings.theme.fontFamily}</option>
          )}
        </Select>
      </Field>

      <Slider
        label={t('settings.lyricSize')}
        value={settings.theme.lyricSize}
        min={1.8}
        max={5}
        step={0.05}
        format={(value) => sizeWord(value / DEFAULT_THEME.lyricSize)}
        onChange={(lyricSize) => updateTheme({ lyricSize })}
      />
      <Slider
        label={t('settings.verseSize')}
        value={settings.theme.verseSize}
        min={1.4}
        max={4.4}
        step={0.05}
        format={(value) => sizeWord(value / DEFAULT_THEME.verseSize)}
        onChange={(verseSize) => updateTheme({ verseSize })}
      />
      <Slider
        label={t('settings.safeArea')}
        value={settings.theme.safeArea}
        min={16}
        max={140}
        step={2}
        format={(value) => edgeWord(value / DEFAULT_THEME.safeArea)}
        onChange={(safeArea) => updateTheme({ safeArea })}
      />

      <div>
        <Toggle
          label={t('settings.uppercase')}
          checked={settings.theme.uppercase}
          onChange={(uppercase) => updateTheme({ uppercase })}
        />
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
    </Section>
  );
}

function ColourSection() {
  const settings = useSettings((s) => s.settings);
  const updateTheme = useSettings((s) => s.updateTheme);

  return (
    <Section
      title={t('settings.colours')}
      actions={
        <IconButton
          label={t('settings.resetColours')}
          size="sm"
          onClick={() =>
            updateTheme({
              textColor: DEFAULT_THEME.textColor,
              accentColor: DEFAULT_THEME.accentColor,
              backdrop: DEFAULT_THEME.backdrop,
            })
          }
        >
          <RotateCcw size={12} />
        </IconButton>
      }
    >
      <ColourRow
        label={t('settings.textColour')}
        choices={TEXT_COLOURS}
        value={settings.theme.textColor}
        onChange={(textColor) => updateTheme({ textColor })}
      />
      <ColourRow
        label={t('settings.accentColour')}
        choices={ACCENT_COLOURS}
        value={settings.theme.accentColor}
        onChange={(accentColor) => updateTheme({ accentColor })}
      />
      <ColourRow
        label={t('settings.backdropColour')}
        hint={t('settings.backdropHint')}
        choices={BACKDROPS}
        value={settings.theme.backdrop}
        onChange={(backdrop) => updateTheme({ backdrop })}
      />
    </Section>
  );
}

function BibleSection() {
  const settings = useSettings((s) => s.settings);
  const update = useSettings((s) => s.update);
  const updateTheme = useSettings((s) => s.updateTheme);

  return (
    <Section title={t('settings.bibleVersions')}>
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
      {settings.bibleVersions.length > 1 && (
        <Field label={t('bible.layout')}>
          <Segmented
            value={settings.theme.bibleLayout ?? 'stacked'}
            onChange={(bibleLayout) => updateTheme({ bibleLayout })}
            options={[
              { value: 'stacked', label: t('bible.stacked'), title: t('bible.layoutStacked') },
              { value: 'columns', label: t('bible.columns'), title: t('bible.layoutColumns') },
            ]}
          />
        </Field>
      )}
    </Section>
  );
}

function HymnalSection() {
  const settings = useSettings((s) => s.settings);
  const update = useSettings((s) => s.update);

  return (
    <Section title={t('settings.hymnal')}>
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

      <div>
        <Toggle
          label={t('settings.hymnAutoplay')}
          checked={settings.hymnAutoplay}
          disabled={settings.hymnTrack === 'none'}
          hint={settings.hymnTrack === 'none' ? t('hymnal.lyricsOnlyHint') : undefined}
          onChange={(hymnAutoplay) => update({ hymnAutoplay })}
        />
        <Toggle
          label={t('settings.clearAfterHymn')}
          checked={settings.clearAfterHymn}
          disabled={settings.hymnTrack === 'none' || !settings.hymnAutoplay}
          onChange={(clearAfterHymn) => update({ clearAfterHymn })}
        />
      </div>

      <Field label={t('settings.hymnLead')} hint={t('settings.hymnLeadHelp')}>
        <Segmented
          value={String(settings.hymnLeadMs)}
          onChange={(value) => update({ hymnLeadMs: Number(value) })}
          options={[
            { value: '-1000', label: '−1 s' },
            { value: '0', label: t('settings.hymnLeadNormal') },
            { value: '1000', label: '+1 s' },
            { value: '2000', label: '+2 s' },
          ]}
        />
      </Field>

      <HymnRecordings />
    </Section>
  );
}

/**
 * The recordings on this computer, and fetching the rest from the server.
 * Shown with the hymnal settings: it is about the hymns, and Actualizaciones
 * is only about Vea itself.
 */
function HymnRecordings() {
  const [status, setStatus] = useState<HymnSyncStatus | null>(null);

  useEffect(() => {
    void window.vea.hymnSyncStatus().then(setStatus);
    return window.vea.onHymnSyncStatus(setStatus);
  }, []);

  if (!status) return null;
  const downloading = status.state === 'downloading';
  const complete = status.state === 'bundled' || (status.total > 0 && status.have >= status.total);
  // Whole files on disk, plus the bytes of the batch still coming in.
  const share = complete
    ? 1
    : downloading
      ? status.progress ?? 0
      : status.total
        ? status.have / status.total
        : 0;

  return (
    <Field
      label={t('settings.hymnRecordings')}
      hint={status.state === 'bundled' ? undefined : t('settings.hymnRecordingsHint')}
    >
      <div className="flex flex-col gap-2">
        <div className="h-1.5 overflow-hidden rounded-full bg-ink-700" aria-hidden>
          <div
            className={clsx('h-full rounded-full transition-[width] duration-500', complete ? 'bg-good' : 'bg-signal')}
            style={{ width: `${Math.round(share * 100)}%` }}
          />
        </div>
        <div className="flex items-center gap-2.5">
          <p className="min-w-0 flex-1 text-small text-bone-dim" role="status">
            {describeHymnSync(status)}
          </p>
          {status.state !== 'bundled' && !complete && !downloading && (
            <Button
              tone="outline"
              size="sm"
              icon={<Download size={12} />}
              onClick={() => void window.vea.syncHymns().then(setStatus)}
            >
              {status.state === 'error' ? t('settings.hymnRetry') : t('settings.hymnDownload')}
            </Button>
          )}
        </div>
      </div>
    </Field>
  );
}

function describeHymnSync(status: HymnSyncStatus): string {
  const count = status.total ? `${status.have} ${t('settings.hymnOf')} ${status.total}` : `${status.have}`;
  switch (status.state) {
    case 'bundled':
      return `${t('settings.hymnBundled')} (${status.have})`;
    case 'downloading':
      return `${t('settings.hymnDownloading')} · ${count} · ${Math.round((status.progress ?? 0) * 100)} %`;
    case 'complete':
      return `${t('settings.hymnComplete')} (${count})`;
    case 'error':
      return `${count} ${t('settings.hymnOnComputer')}. ${t('settings.hymnError')} ${status.message ?? ''}`;
    default:
      return `${count} ${t('settings.hymnOnComputer')}`;
  }
}

/**
 * Program sync. One folder, picked once on each computer; after that it runs by
 * itself, so this pane mostly answers "did my program get there?".
 */
function SyncSection() {
  const info = useProgramSync((s) => s.info);
  const busy = useProgramSync((s) => s.busy);
  const choose = useProgramSync((s) => s.choose);
  const stop = useProgramSync((s) => s.stop);
  const syncNow = useProgramSync((s) => s.syncNow);
  const count = useLibrary((s) => s.services.length);
  // Re-render once a minute so "hace 2 min" keeps telling the truth.
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(timer);
  }, []);

  const on = !!info?.dir;

  return (
    <Section title={t('settings.sync')} hint={t('settings.syncHint')}>
      <Field label={t('settings.syncFolder')}>
        <div className="flex items-center gap-2.5">
          <code
            title={info?.root ?? undefined}
            className={clsx(
              'selectable min-w-0 flex-1 truncate rounded-control border border-ink-600 bg-ink-850 px-2 py-1.5 text-small',
              on ? 'text-bone-dim' : 'font-sans text-bone-faint',
            )}
          >
            {info?.root ?? t('settings.syncNone')}
          </code>
          {on && (
            <Button tone="outline" icon={<FolderOpen size={12} />} onClick={() => void window.vea.syncReveal()}>
              {t('settings.revealData')}
            </Button>
          )}
          <Button tone={on ? 'outline' : 'solid'} onClick={() => void choose()}>
            {on ? t('settings.syncChange') : t('settings.syncChoose')}
          </Button>
        </div>
      </Field>

      {on && (
        <>
          <div className="flex items-center gap-2.5">
            <p
              className={clsx('min-w-0 flex-1 text-small', info?.error ? 'text-warn' : 'text-bone-dim')}
              role="status"
            >
              {busy ? t('settings.syncBusy') : describeSync(info, count)}
            </p>
            <Button tone="outline" size="sm" disabled={busy} onClick={() => void syncNow()}>
              {t('settings.syncNow')}
            </Button>
          </div>

          <p className="text-small leading-relaxed text-bone-faint">{t('settings.syncHow')}</p>

          <div className="rule-t flex items-center gap-2.5 pt-3.5">
            <span className="min-w-0 flex-1 text-small text-bone-faint">{t('settings.syncStopHint')}</span>
            <Button tone="outline" size="sm" onClick={() => void stop()}>
              {t('settings.syncStop')}
            </Button>
          </div>
        </>
      )}
    </Section>
  );
}

function describeSync(info: { lastSync: string | null; error: string | null } | null, count: number): string {
  if (info?.error) return info.error;
  if (!info?.lastSync) return t('settings.syncWaiting');
  const minutes = Math.round((Date.now() - Date.parse(info.lastSync)) / 60_000);
  const when =
    minutes < 1
      ? t('settings.syncJustNow')
      : minutes < 60
        ? `${t('settings.syncAgo')} ${minutes} min`
        : new Date(info.lastSync).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return `${t('settings.syncDone')} ${when} · ${count} ${count === 1 ? t('settings.syncProgram') : t('settings.syncPrograms')}`;
}

/** The church's mailbox: members send files from home, Vea fetches them. */
function InboxSection() {
  const info = useInbox((s) => s.info);
  const connect = useInbox((s) => s.connect);
  const disconnect = useInbox((s) => s.disconnect);
  const check = useInbox((s) => s.check);
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(timer);
  }, []);

  const on = !!info?.connected && !!info.code;

  async function join() {
    setJoining(true);
    const result = await connect(key);
    setJoining(false);
    if (result?.code) {
      setKey('');
      setError(null);
    } else {
      setError(result?.error ?? t('inbox.keyHelp'));
    }
  }

  return (
    <Section title={t('inbox.title')} hint={t('inbox.hint')}>
      {!on ? (
        <Field label={t('inbox.keyLabel')} hint={error ?? t('inbox.keyHelp')}>
          <form
            className="flex items-center gap-2.5"
            onSubmit={(event) => {
              event.preventDefault();
              if (key.trim()) void join();
            }}
          >
            <Input
              value={key}
              onChange={(event) => setKey(event.target.value)}
              spellCheck={false}
              autoComplete="off"
              className="selectable font-mono"
            />
            <Button tone="solid" type="submit" disabled={!key.trim() || joining}>
              {t('inbox.connect')}
            </Button>
          </form>
        </Field>
      ) : (
        <>
          <Field label={`${t('inbox.link')} · ${info.church ?? ''}`}>
            <div className="flex items-center gap-2.5">
              <code
                className="selectable min-w-0 flex-1 truncate rounded-control border border-ink-600 bg-ink-850 px-2 py-1.5 text-small text-bone-dim"
                title={info.link ?? undefined}
              >
                {info.link}
              </code>
              <Button
                tone="outline"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(info.link ?? '')
                    .then(() => toast(t('inbox.copied'), { tone: 'good' }))
                }
              >
                {t('inbox.copy')}
              </Button>
            </div>
            <p className="text-small text-bone-faint">
              {t('inbox.code')}: <span className="selectable font-mono text-bone-dim">{info.code}</span>
            </p>
          </Field>

          <div className="flex items-center gap-2.5">
            <p className={clsx('min-w-0 flex-1 text-small', info.error ? 'text-warn' : 'text-bone-dim')} role="status">
              {info.busy ? t('inbox.checking') : describeInbox(info.lastCheck, info.error)}
            </p>
            <Button tone="outline" size="sm" disabled={info.busy} onClick={() => void check()}>
              {t('inbox.checkNow')}
            </Button>
          </div>

          <p className="text-small leading-relaxed text-bone-faint">{t('inbox.every')}</p>

          <div className="rule-t flex items-center gap-2.5 pt-3.5">
            <span className="min-w-0 flex-1 text-small text-bone-faint">{t('inbox.stopHint')}</span>
            <Button tone="outline" size="sm" onClick={() => void disconnect()}>
              {t('inbox.stop')}
            </Button>
          </div>
        </>
      )}
    </Section>
  );
}

function describeInbox(lastCheck: string | null, error: string | null): string {
  if (error) return error;
  if (!lastCheck) return t('inbox.notYet');
  const minutes = Math.round((Date.now() - Date.parse(lastCheck)) / 60_000);
  const when =
    minutes < 1
      ? t('settings.syncJustNow')
      : minutes < 60
        ? `${t('settings.syncAgo')} ${minutes} min`
        : new Date(lastCheck).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return `${t('inbox.checked')} ${when}`;
}

function DataSection() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [backup, setBackup] = useState<BackupInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useUi((s) => s.toast);

  useEffect(() => {
    void window.vea.appInfo().then(setInfo);
    void window.vea.backupInfo().then(setBackup);
  }, []);

  const saveCopy = async () => {
    setBusy(true);
    // A change typed a moment ago is still waiting to be written.
    flushAll();
    await new Promise((resolve) => setTimeout(resolve, 150));
    const result = await window.vea.backupSave();
    setBusy(false);
    if (result.ok) toast(t('settings.backupSaved'), { tone: 'good' });
    else if (result.error) toast(result.error, { tone: 'warn' });
  };

  const restore = async () => {
    setBusy(true);
    flushAll();
    const result = await window.vea.backupRestore();
    setBusy(false);
    if (result.error) toast(result.error, { tone: 'warn' });
  };

  return (
    <Section title={t('settings.data')}>
      {/* The version is under Actualizaciones and the path means nothing to
          a volunteer: the button that opens the folder is what they need. */}
      <div className="flex items-center gap-2.5">
        <p className="min-w-0 flex-1 text-small text-bone-dim" title={info?.dataDir}>
          {t('settings.dataWhere')}
          {info?.migratedFromLegacy && ` ${t('settings.dataMigrated')}`}
        </p>
        <Button tone="outline" icon={<FolderOpen size={12} />} onClick={() => void window.vea.revealDataDir()}>
          {t('settings.revealData')}
        </Button>
      </div>

      <div className="flex flex-col gap-2 border-t border-ink-700 pt-3" data-backup>
        <p className="text-small font-semibold text-bone">{t('settings.backup')}</p>
        <p className="text-small text-bone-dim" title={backup?.folder}>
          {t('settings.backupAuto')}{' '}
          {backup?.lastAuto ? `${t('settings.backupLast')} ${backupWhen(backup.lastAuto)}.` : t('settings.backupNone')}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button tone="outline" icon={<Download size={12} />} disabled={busy} onClick={() => void saveCopy()} data-backup-save>
            {t('settings.backupSave')}
          </Button>
          <Button tone="outline" icon={<RotateCcw size={12} />} disabled={busy} onClick={() => void restore()} data-backup-restore>
            {t('settings.backupRestore')}
          </Button>
          <Button tone="quiet" icon={<FolderOpen size={12} />} onClick={() => void window.vea.backupReveal()}>
            {t('settings.backupFolder')}
          </Button>
        </div>
      </div>
    </Section>
  );
}

function backupWhen(at: number): string {
  const day = new Date(at);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const time = day.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  if (day.toDateString() === now.toDateString()) return `${t('settings.backupToday')} ${time}`;
  if (day.toDateString() === yesterday.toDateString()) return `${t('settings.backupYesterday')} ${time}`;
  return day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

/**
 * A real slide, at the settings being edited.
 *
 * Every number on this page describes something the operator cannot see from
 * here — the projector is in another room, or showing something else. This is
 * the same `OutputCanvas` the output window mounts, so a lyric size is judged
 * the way it will be read.
 */
function SlidePreview() {
  const live = useOutput((s) => s.live);
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setScale(entry.contentRect.width / CANVAS_WIDTH),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const state: OutputState = {
    ...live,
    black: false,
    freeze: false,
    // The letter on the church's own background, the way the room will see
    // it. A video stays out: a second copy playing here would only cost the
    // projector frames.
    backdrop: live.backdropKind === 'image' ? live.backdrop : null,
    backdropKind: live.backdropKind === 'image' ? 'image' : null,
    slide: {
      kind: 'hymn',
      data: {
        number: 246,
        title: 'Cuán grande es Él',
        reference: 'Salmos 8:1',
        content: 'Señor, mi Dios, al contemplar los cielos,\nel firmamento y las estrellas mil',
        variant: 'stanza',
        marker: '1',
        index: 1,
        total: 9,
      },
    },
  };

  return (
    <div
      ref={ref}
      className="relative w-full overflow-hidden bg-black shadow-[inset_0_0_0_1px_var(--ink-600)]"
      style={{ aspectRatio: '16 / 9' }}
    >
      <div
        style={{
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          pointerEvents: 'none',
        }}
      >
        <OutputCanvas state={state} />
      </div>
    </div>
  );
}

/**
 * A slide size in words, from its ratio to the default. The operator is
 * matching what they see on the wall, not a number in rem.
 */
function sizeWord(ratio: number): string {
  if (ratio < 0.8) return t('settings.sizeSmaller');
  if (ratio < 0.94) return t('settings.sizeSmall');
  if (ratio <= 1.06) return t('settings.sizeNormal');
  if (ratio <= 1.25) return t('settings.sizeLarge');
  return t('settings.sizeLarger');
}

/** The space at the screen's edges, in words. */
function edgeWord(ratio: number): string {
  if (ratio < 0.75) return t('settings.edgeLess');
  if (ratio <= 1.25) return t('settings.sizeNormal');
  return t('settings.edgeMore');
}

/** Named colours to click, plus a picker for anything else. */
function ColourRow({
  label,
  hint,
  choices,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  choices: string[];
  value: string;
  onChange(value: string): void;
}) {
  const options = choices.includes(value.toUpperCase()) ? choices : [...choices, value];

  return (
    <Field label={label} hint={hint}>
      <div className="flex flex-wrap items-center gap-1.5">
        {options.map((colour) => (
          <button
            key={colour}
            type="button"
            title={colour}
            aria-label={colour}
            aria-pressed={colour.toLowerCase() === value.toLowerCase()}
            onClick={() => onChange(colour)}
            className={clsx(
              'h-7 w-7 rounded-control border-2 transition-colors',
              colour.toLowerCase() === value.toLowerCase()
                ? 'border-signal'
                : 'border-transparent hover:border-ink-500',
            )}
          >
            <span
              className="block h-full w-full rounded-[2px] border border-ink-500"
              style={{ background: colour }}
            />
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-ink-600" />
        <input
          type="color"
          value={value}
          aria-label={label}
          onChange={(event) => onChange(event.target.value)}
          className="h-7 w-9 cursor-pointer rounded-control border border-ink-600 bg-ink-850 p-0.5"
        />
      </div>
    </Field>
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
    <div className="flex items-center gap-3">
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
      <span className="w-[92px] shrink-0 text-right text-small text-bone-dim">
        {format(value)}
      </span>
    </div>
  );
}
