import { useEffect, useState, type ReactNode } from 'react';
import { clsx } from 'clsx';
import { CalendarDays, Download, Monitor, Music, Plus, Search } from 'lucide-react';
import type { HymnSyncStatus } from '../../../shared/ipc';
import { isRundownOnly } from '../../domain/deck';
import { useLibrary } from '../../state/libraryStore';
import { useSettings } from '../../state/settingsStore';
import { useUi } from '../../state/uiStore';
import { Button } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * "¿Listo para el culto?": the three things that go wrong on a Saturday
 * morning, checked where they can be fixed. The projector, the recordings for
 * a church with no internet, and a program to run.
 */
/** The checks behind "¿Listo para el culto?", for the page that shows them. */
export function useReadyRows(serviceId?: string | null): Row[] {
  const displays = useSettings((s) => s.displays);
  const outputWindow = useSettings((s) => s.outputWindow);
  const openOutput = useSettings((s) => s.openOutput);
  const services = useLibrary((s) => s.services);
  const activeServiceId = useLibrary((s) => s.activeServiceId);
  const createService = useLibrary((s) => s.createService);
  const [sync, setSync] = useState<HymnSyncStatus | null>(null);

  useEffect(() => {
    void window.vea.hymnSyncStatus().then(setSync).catch(() => undefined);
    return window.vea.onHymnSyncStatus(setSync);
  }, []);

  const service = services.find((s) => s.id === (serviceId === undefined ? activeServiceId : serviceId)) ?? null;
  const parts = service ? service.cues.filter((cue) => !isRundownOnly(cue)).length : 0;

  const screen = displays.find((d) => d.id === outputWindow.displayId) ?? displays.find((d) => !d.isPrimary);
  const projectorOk = displays.length > 1;
  const projectorOpen = outputWindow.open && outputWindow.fullscreen;

  const recordingsOk = !!sync && (sync.state === 'bundled' || (sync.total > 0 && sync.have >= sync.total));
  const downloading = sync?.state === 'downloading';

  const rows: Row[] = [
    {
      key: 'projector',
      icon: <Monitor size={14} />,
      ok: projectorOk && projectorOpen,
      title: projectorOk
        ? `${t('ready.projector')}: ${screenName(screen)}`
        : t('ready.noProjector'),
      hint: projectorOk ? (projectorOpen ? t('ready.projectorOn') : t('ready.projectorClosed')) : t('ready.noProjectorHint'),
      action:
        projectorOk && !projectorOpen ? (
          <Button size="sm" tone="outline" onClick={() => void openOutput()}>
            {t('live.go')}
          </Button>
        ) : null,
    },
    {
      key: 'recordings',
      icon: <Music size={14} />,
      ok: recordingsOk,
      title: recordingsOk ? t('ready.recordings') : downloading ? t('ready.recordingsComing') : t('ready.recordingsMissing'),
      hint: !sync
        ? ''
        : recordingsOk
          ? t('ready.recordingsHint')
          : downloading
            ? `${sync.have} ${t('settings.hymnOf')} ${sync.total} · ${Math.round((sync.progress ?? 0) * 100)} %`
            : sync.total
              ? `${sync.have} ${t('settings.hymnOf')} ${sync.total}. ${t('ready.recordingsNeedNet')}`
              : t('ready.recordingsNeedNet'),
      action:
        sync && !recordingsOk && !downloading ? (
          <Button size="sm" tone="outline" icon={<Download size={12} />} onClick={() => void window.vea.syncHymns().then(setSync)}>
            {t('settings.hymnDownload')}
          </Button>
        ) : null,
    },
    {
      key: 'program',
      icon: <CalendarDays size={14} />,
      ok: parts > 0,
      title: service ? service.name : t('ready.noProgram'),
      hint: service ? (parts > 0 ? `${parts} ${parts === 1 ? t('start.part') : t('start.parts')}` : t('start.emptyProgram')) : t('ready.noProgramHint'),
      action: !service ? (
        <Button size="sm" tone="outline" icon={<Plus size={12} />} onClick={() => createService()}>
          {t('service.new')}
        </Button>
      ) : null,
    },
  ];
  return rows;
}

export interface Row {
  key: string;
  icon: ReactNode;
  ok: boolean;
  title: string;
  hint: string;
  action: ReactNode;
}

/** The name a display goes by: what the projector reports, else its place. */
export function screenName(screen: { label: string; width: number; height: number } | undefined): string {
  if (!screen) return t('ready.secondScreen');
  const label = screen.label.trim();
  return label || `${t('ready.secondScreen')} (${screen.width}×${screen.height})`;
}

/**
 * Three searches to copy, in place of an empty box: the whole navigation is
 * typing, and the examples show what kinds of typing work. Each one runs.
 */
export function SearchExamples({ onSearch }: { onSearch(text: string): void }) {
  const openPalette = useUi((s) => s.openPalette);
  const examples: { text: string; hint: string; run(): void }[] = [
    { text: '246', hint: t('hymnal.byNumber'), run: () => onSearch('246') },
    { text: 'Cristo', hint: t('start.byWord'), run: () => onSearch('Cristo') },
    { text: 'sal 23', hint: t('start.byPassage'), run: () => openPalette('sal 23') },
  ];
  return (
    <section>
      <header className="mb-2 flex items-center gap-2">
        <Search size={13} className="text-bone-faint" />
        <h2 className="label">{t('hymnal.howTo')}</h2>
      </header>
      <div data-search-examples className="grid grid-cols-3 gap-2">
        {examples.map((example) => (
          <button
            key={example.text}
            type="button"
            onClick={example.run}
            className="flex min-w-0 flex-col items-start gap-0.5 rounded-panel border border-dashed border-ink-600 px-3 py-2.5 text-left transition-colors hover:border-signal-edge"
          >
            <span className={clsx('truncate text-mid text-signal', /^\d+$/.test(example.text) && 'num')}>{example.text}</span>
            <span className="truncate text-small text-bone-dim">{example.hint}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
