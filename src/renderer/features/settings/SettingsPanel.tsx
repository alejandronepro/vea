import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  Check,
  Copy,
  Database,
  Download,
  FolderOpen,
  Keyboard,
  Laptop,
  ListMusic,
  MonitorPlay,
  Radio,
  Pencil,
  RotateCcw,
  Sliders,
  Smartphone,
  Tablet,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { LucideIcon } from 'lucide-react';
import type {
  AppInfo,
  HymnSyncStatus,
  RemoteDevice,
  RemoteInfo,
  RemotePairing,
  RemoteScope,
  UpdateStatus,
} from '../../../shared/ipc';
import { obsWhere, type ClockPosition, type OutputState } from '../../../shared/types';
import { DEFAULT_THEME } from '../../../shared/schema';
import { VERSIONS } from '../../domain/bible';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { useUi } from '../../state/uiStore';
import { useProgramSync } from '../../state/programSync';
import { useLibrary } from '../../state/libraryStore';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../../output/OutputCanvas';
import { Button, Field, IconButton, Segmented, Select, Toggle } from '../../ui';
import { t, type MessageKey } from '../../lib/i18n';
import { ObsConnection, ObsGuide, ObsHere } from '../stream/ObsControl';
import { ObsOverlayScenes, ObsSetupHere, ObsSetupTool, ObsStreamKeys, ObsWhere } from '../stream/ObsSetup';
import { LowerThirdsOutput } from '../stream/StreamControl';
import { DEFAULT_SETTINGS } from '../../../shared/schema';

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

type SectionId = 'general' | 'screen' | 'library' | 'remote' | 'stream' | 'data';

/**
 * Six places, not eleven. Five of the old sections held one or two controls
 * (Biblia was a version picker the Bible tab already has; Datos was a path),
 * and Tipografía and Colores each drew the same slide. Now each place is one
 * job: how the screen looks, what the library plays, the phone, the stream,
 * and the files.
 */
const SECTIONS: { id: SectionId; icon: LucideIcon; label(): string }[] = [
  { id: 'general', icon: Sliders, label: () => t('settings.general') },
  { id: 'screen', icon: MonitorPlay, label: () => t('settings.navScreen') },
  { id: 'library', icon: ListMusic, label: () => t('settings.navLibrary') },
  { id: 'remote', icon: Smartphone, label: () => t('settings.remote') },
  { id: 'stream', icon: Radio, label: () => t('nav.stream') },
  { id: 'data', icon: Database, label: () => t('settings.navData') },
];

/** Sections asked for by their old names still land on the page that holds them. */
const OLD_SECTIONS: Record<string, SectionId> = {
  output: 'screen',
  type: 'screen',
  colours: 'screen',
  bible: 'library',
  hymnal: 'library',
  updates: 'data',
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
  const settings = useSettings((s) => s.settings);
  // Asked for a section while Settings is already open (the OBS row's button).
  const asked = sectionFor(useUi((s) => s.settingsSection));
  useEffect(() => {
    if (!asked) return;
    setSection(asked);
    useUi.setState({ settingsSection: null });
  }, [asked]);

  // A typography change is only believable when the screen follows it.
  useEffect(() => {
    refreshTheme();
  }, [settings.theme, settings.clock, refreshTheme]);

  return (
    <div className="flex h-full min-h-0">
      <nav className="rule-r flex w-[calc(210px*var(--ui-scale))] shrink-0 flex-col gap-0.5 overflow-y-auto p-2">
        {SECTIONS.map(({ id, icon: Icon, label }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              aria-current={active ? 'page' : undefined}
              className={clsx(
                'flex h-row shrink-0 items-center gap-2.5 rounded-control px-2.5 text-left text-base transition-colors',
                active
                  ? 'bg-signal-soft font-medium text-signal'
                  : 'text-bone-dim hover:bg-ink-800 hover:text-bone',
              )}
            >
              <Icon size={14} className="shrink-0" />
              <span className="truncate">{label()}</span>
            </button>
          );
        })}
      </nav>

      {/* The pane. `min-h-0` is the whole reason this scrolls at all: without
          it a flex child grows to its content and the overflow never engages. */}
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <div className="w-full max-w-[660px] px-6 py-5">
          {section === 'general' && <GeneralSection />}
          {section === 'screen' && (
            <div className="flex flex-col gap-10">
              {/* One slide for the whole page, held at the top while the
                  sizes and colours under it are changed. */}
              <div className="sticky top-0 z-10 -mx-6 -mt-5 bg-ink-900 px-6 pb-3 pt-5">
                <SlidePreview />
              </div>
              <OutputSection />
              <TypeSection />
              <ColourSection />
            </div>
          )}
          {section === 'library' && (
            <div className="flex flex-col gap-10">
              <HymnalSection />
              <BibleSection />
            </div>
          )}
          {section === 'remote' && <RemoteSection />}
          {section === 'stream' && <StreamSection />}
          {section === 'data' && (
            <div className="flex flex-col gap-10">
              <SyncSection />
              <UpdatesSection />
              <DataSection />
            </div>
          )}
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
    <section className="flex flex-col gap-3.5">
      <header className="flex items-baseline gap-2.5">
        <h2 className="text-lead font-semibold text-bone">{title}</h2>
        <div className="h-px flex-1 bg-ink-600" />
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
  const where = useSettings((s) => obsWhere(s.settings.obs ?? DEFAULT_SETTINGS.obs!));
  return (
    <Section title={t('nav.stream')} hint={t('stream.settingsHint')}>
      <ObsWhere />
      {where === 'here' && (
        <>
          <ObsHere />
          <ObsSetupHere />
          <ObsStreamKeys />
        </>
      )}
      {where === 'other' && (
        <>
          <ObsStreamKeys />
          <ObsSetupTool />
          <ObsConnection />
        </>
      )}
      {where !== null && (
        <>
          <ObsOverlayScenes />
          <LowerThirdsOutput here={where === 'here'} />
          <section className="flex flex-col gap-2 rounded-panel border border-ink-600 bg-ink-800 p-2.5">
            <h3 className="label">{t('obs.manual')}</h3>
            <ObsGuide here={where === 'here'} />
          </section>
        </>
      )}
    </Section>
  );
}

function RemoteSection() {
  const enabled = useSettings((s) => s.settings.phoneRemote);
  const update = useSettings((s) => s.update);
  const [info, setInfo] = useState<RemoteInfo | null>(null);

  // Devices come and go while this page is open, so it is read again.
  useEffect(() => {
    let alive = true;
    const read = () => void window.vea.remoteInfo().then((next) => alive && setInfo(next));
    read();
    const timer = setInterval(read, 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const toggle = async (on: boolean) => {
    update({ phoneRemote: on });
    setInfo(await window.vea.setRemoteEnabled(on));
  };

  return (
    <Section title={t('settings.remote')} hint={t('settings.remoteHint')}>
      <Toggle
        label={t('settings.remoteEnable')}
        hint={enabled ? t('settings.remoteEnableHelp') : t('settings.remoteOff')}
        checked={enabled}
        onChange={(on) => void toggle(on)}
      />

      {enabled && info?.error && (
        <p className="text-small text-bone-dim" role="alert">
          {t('settings.remoteError')} {info.error}
        </p>
      )}

      {enabled && info?.enabled && <PairPanel />}

      {info && (enabled || info.devices.length > 0) && <DeviceList info={info} onChange={setInfo} />}
    </Section>
  );
}

const SCOPE_HELP: Record<RemoteScope, MessageKey> = {
  service: 'settings.remoteScopeServiceHelp',
  day: 'settings.remoteScopeDayHelp',
  always: 'settings.remoteScopeAlwaysHelp',
};

/** The code a new device scans, for the length of time the operator picks. */
function PairPanel() {
  const [scope, setScope] = useState<RemoteScope>('service');
  const [pairing, setPairing] = useState<RemotePairing | null>(null);
  const [choice, setChoice] = useState(0);
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);

  // Main hands back the same code while it has time left and a new one after,
  // so asking often keeps the code on screen valid.
  useEffect(() => {
    let alive = true;
    const read = () => void window.vea.remotePair(scope).then((next) => alive && setPairing(next));
    read();
    const timer = setInterval(read, 20_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [scope]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const url = pairing?.urls[Math.min(choice, pairing.urls.length - 1)] ?? '';

  useEffect(() => {
    if (!url) {
      setQr('');
      return;
    }
    let alive = true;
    void QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }).then(
      (svg) => alive && setQr(svg),
    );
    return () => {
      alive = false;
    };
  }, [url]);

  if (pairing && pairing.urls.length === 0) {
    return (
      <p className="text-small text-bone-dim" role="status">
        {t('settings.remoteNoNetwork')}
      </p>
    );
  }

  const until = pairing
    ? new Date(pairing.expiresAt).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })
    : '';

  return (
    <div className="flex flex-col gap-4 rounded-panel border border-ink-600 bg-ink-800 p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h3 className="text-base font-semibold text-bone">{t('settings.remoteAdd')}</h3>
        <div className="flex-1" />
        <span className="text-small text-bone-dim">{t('settings.remoteFor')}</span>
        <Segmented<RemoteScope>
          value={scope}
          onChange={setScope}
          options={[
            { value: 'service', label: t('settings.remoteScopeService') },
            { value: 'day', label: t('settings.remoteScopeDay') },
            { value: 'always', label: t('settings.remoteScopeAlways') },
          ]}
        />
      </div>

      <div className="flex gap-5">
        {/* A code reads as dark on light; the white is the quiet zone a camera needs. */}
        <div
          className="h-[164px] w-[164px] shrink-0 overflow-hidden rounded-control bg-white p-1 [&>svg]:h-full [&>svg]:w-full"
          role="img"
          aria-label={url}
          dangerouslySetInnerHTML={{ __html: qr }}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <p className="text-small leading-snug text-signal">{t(SCOPE_HELP[scope])}</p>
          <ol className="flex flex-col gap-2">
            {[t('settings.remoteStep1'), t('settings.remoteStep2'), t('settings.remoteStep3')].map((step, index) => (
              <li key={index} className="flex items-start gap-2.5 text-small leading-snug text-bone-soft">
                <span className="num flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-ink-700 text-micro text-bone-dim">
                  {index + 1}
                </span>
                <span className="pt-px">{step}</span>
              </li>
            ))}
          </ol>
          <div className="mt-auto flex items-center gap-2">
            {pairing && pairing.urls.length > 1 ? (
              <Select
                aria-label={t('settings.remoteAddress')}
                value={String(choice)}
                onChange={(event) => setChoice(Number(event.target.value))}
              >
                {pairing.urls.map((address, index) => (
                  <option key={address} value={index}>
                    {address}
                  </option>
                ))}
              </Select>
            ) : (
              <code className="selectable num min-w-0 flex-1 truncate rounded-control border border-ink-600 bg-ink-850 px-2 py-1.5 text-small text-bone-dim">
                {url || '…'}
              </code>
            )}
            <Button
              tone="outline"
              disabled={!url}
              icon={copied ? <Check size={12} /> : <Copy size={12} />}
              onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}
            >
              {copied ? t('settings.remoteCopied') : t('settings.remoteCopy')}
            </Button>
          </div>
          {until && (
            <p className="text-micro text-bone-faint">
              {t('settings.remoteCodeUntil')} {until}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

const DEVICE_ICON = { phone: Smartphone, tablet: Tablet, computer: Laptop } as const;

/** Every device allowed to control Vea, and a way to stop each one. */
function DeviceList({ info, onChange }: { info: RemoteInfo; onChange(info: RemoteInfo): void }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const until = (device: RemoteDevice) =>
    device.scope === 'always'
      ? t('settings.remoteForever')
      : device.scope === 'day'
        ? t('settings.remoteUntilMidnight')
        : t('settings.remoteUntilClose');

  const commitRename = async (id: string) => {
    setRenaming(null);
    if (draft.trim()) onChange(await window.vea.remoteRename(id, draft));
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline gap-2.5">
        <h3 className="text-base font-semibold text-bone">{t('settings.remoteDevices')}</h3>
        <div className="flex-1" />
        {info.devices.length > 1 && (
          <Button tone="quiet" size="sm" onClick={() => void window.vea.remoteForget('all').then(onChange)}>
            {t('settings.remoteRemoveAll')}
          </Button>
        )}
      </div>

      {info.devices.length === 0 ? (
        <p className="text-small text-bone-faint">{t('settings.remoteNoDevices')}</p>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-panel border border-ink-600">
          {info.devices.map((device) => {
            const Icon = DEVICE_ICON[device.kind];
            return (
              <li
                key={device.id}
                className="flex h-[calc(44px*var(--ui-scale))] items-center gap-3 border-b border-ink-600 bg-ink-850 px-3 last:border-b-0"
              >
                <Icon size={16} className={device.online ? 'shrink-0 text-signal' : 'shrink-0 text-bone-dim'} />
                <div className="min-w-0 flex-1">
                  {renaming === device.id ? (
                    <input
                      autoFocus
                      value={draft}
                      maxLength={60}
                      aria-label={t('settings.remoteRename')}
                      onChange={(event) => setDraft(event.target.value)}
                      onBlur={() => void commitRename(device.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void commitRename(device.id);
                        if (event.key === 'Escape') setRenaming(null);
                      }}
                      className="h-6 w-full rounded-control border border-signal-edge bg-ink-750 px-1.5 text-base text-bone outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      title={t('settings.remoteRename')}
                      onClick={() => {
                        setDraft(device.name);
                        setRenaming(device.id);
                      }}
                      className="group flex max-w-full items-center gap-1.5 text-left text-base text-bone"
                    >
                      <span className="truncate">{device.sender ? `${device.sender} (${device.name})` : device.name}</span>
                      {device.role === 'guest' && (
                        <span className="shrink-0 text-small text-bone-dim">· {t('settings.remoteGuest')}</span>
                      )}
                      <Pencil size={11} className="shrink-0 text-bone-faint opacity-0 group-hover:opacity-100" />
                    </button>
                  )}
                </div>
                <span className="flex w-[130px] shrink-0 items-center gap-1.5 text-small">
                  <span className={clsx('h-1.5 w-1.5 rounded-full', device.online ? 'bg-signal' : 'bg-ink-500')} />
                  <span className={device.online ? 'text-signal' : 'text-bone-faint'}>
                    {device.online ? t('settings.remoteOnline') : t('settings.remoteOffline')}
                  </span>
                </span>
                <span className="w-[130px] shrink-0 text-small text-bone-dim">{until(device)}</span>
                <Button tone="outline" size="sm" onClick={() => void window.vea.remoteForget(device.id).then(onChange)}>
                  {t('settings.remoteRemove')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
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
          hint={t('settings.clearAfterHymnHelp')}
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
    </Section>
  );
}

/**
 * The recordings on this computer, and fetching the rest from the server.
 * Shown with the updates because it is the same kind of thing: something Vea
 * downloads on its own, which the operator only needs to see progress on.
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

function UpdatesSection() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    void window.vea.updateStatus().then(setStatus);
    return window.vea.onUpdateStatus(setStatus);
  }, []);

  // A confirm left armed is a trap for the next click.
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 5000);
    return () => clearTimeout(timer);
  }, [confirming]);

  const busy = status?.state === 'checking' || status?.state === 'downloading';
  const unsupported = status?.state === 'unsupported';

  return (
    <Section title={t('settings.updates')} hint={t('settings.updatesHint')}>
      <Field label={t('settings.updateVersion')}>
        <div className="flex items-center gap-2.5">
          <p className="min-w-0 flex-1 text-small text-bone-dim" role="status">
            {status && describeUpdate(status)}
          </p>
          {status?.state === 'ready' ? (
            <Button
              tone={confirming ? 'live' : 'solid'}
              size="sm"
              icon={<Download size={12} />}
              onClick={() => (confirming ? void window.vea.installUpdate() : setConfirming(true))}
            >
              {confirming ? t('settings.updateConfirm') : t('settings.updateInstall')}
            </Button>
          ) : (
            <Button
              tone="outline"
              size="sm"
              disabled={busy || unsupported}
              onClick={() => void window.vea.checkForUpdates().then(setStatus)}
            >
              {t('settings.updateCheck')}
            </Button>
          )}
        </div>
      </Field>

      <HymnRecordings />
    </Section>
  );
}

function describeUpdate(status: UpdateStatus): string {
  switch (status.state) {
    case 'unsupported':
      return `Vea ${status.current}. ${status.message === 'portable' ? t('settings.updatePortable') : t('settings.updateUnsupported')}`;
    case 'checking':
      return t('settings.updateChecking');
    case 'downloading':
      return `${t('settings.updateDownloading')} ${status.version} · ${Math.round((status.progress ?? 0) * 100)} %`;
    case 'ready':
      return `${t('settings.updateReady')} (${status.version})`;
    case 'up-to-date':
      return `${t('settings.updateUpToDate')} (${status.current})`;
    case 'error':
      return `${t('settings.updateError')} ${status.message ?? ''}`;
    default:
      return `Vea ${status.current}`;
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
      <Field label={t('settings.syncFolder')} hint={on ? undefined : t('settings.syncFolderHelp')}>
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

function DataSection() {
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    void window.vea.appInfo().then(setInfo);
  }, []);

  return (
    <Section title={t('settings.data')}>
      <Field label={t('settings.dataFolder')}>
        <div className="flex items-center gap-2.5">
          <code className="selectable min-w-0 flex-1 truncate rounded-control border border-ink-600 bg-ink-850 px-2 py-1.5 text-small text-bone-dim">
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
      </Field>

      {info && (
        <p className="num text-small text-bone-faint">
          Vea {info.version} · Electron {info.electron}
          {info.migratedFromLegacy && ' · datos importados de la versión anterior'}
        </p>
      )}
    </Section>
  );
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
    backdrop: null,
    backdropKind: null,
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
        <span className="num text-small uppercase text-bone-faint">{value}</span>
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
      <span className="num w-[68px] shrink-0 text-right text-small text-bone-dim">
        {format(value)}
      </span>
    </div>
  );
}
