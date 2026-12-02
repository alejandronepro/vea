import { useEffect, useState, type ReactNode } from 'react';
import { clsx } from 'clsx';
import { AlertCircle, Check, CalendarDays, Download, Monitor, Music, Play, Plus, Search } from 'lucide-react';
import type { HymnSyncStatus } from '../../../shared/ipc';
import { cueTitle, isRundownOnly } from '../../domain/deck';
import { startService } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { usePlayback } from '../../state/playbackStore';
import { useSettings } from '../../state/settingsStore';
import { useUi } from '../../state/uiStore';
import { Button } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * The cards at the top of the start page: the program for this week, and
 * whether Vea is ready for it.
 *
 * Vea used to open on the hymn list, with the program a column away and its
 * Comenzar under the monitor. On a Saturday the first thing to do is start the
 * program, so it is the first thing on the page.
 */
export function ThisWeek() {
  const services = useLibrary((s) => s.services);
  const activeServiceId = useLibrary((s) => s.activeServiceId);
  const running = usePlayback((s) => s.live && !!s.current);
  const service = services.find((s) => s.id === activeServiceId) ?? null;
  if (!service || running) return null;

  const parts = service.cues.filter((cue) => !isRundownOnly(cue));
  const first = parts.find((cue) => !cue.skipped);

  return (
    <section
      data-start-program
      className="flex items-center gap-4 rounded-panel border border-signal-edge bg-signal-soft px-4 py-3.5"
    >
      <CalendarDays size={22} className="shrink-0 text-signal" />
      <div className="min-w-0 flex-1">
        <p className="label text-signal">{t('start.thisWeek')}</p>
        <h2 className="truncate text-mid font-semibold text-bone">{service.name}</h2>
        <p className="truncate text-small text-bone-dim">
          {[`${parts.length} ${parts.length === 1 ? t('start.part') : t('start.parts')}`, first ? `${t('start.opens')} ${cueTitle(first)}` : '']
            .filter(Boolean)
            .join('  ·  ')}
        </p>
      </div>
      {first ? (
        <Button tone="solid" icon={<Play size={13} />} onClick={() => void startService(service.id)}>
          {t('service.start')}
        </Button>
      ) : (
        <p className="shrink-0 text-small text-bone-dim">{t('start.emptyProgram')}</p>
      )}
    </section>
  );
}

/**
 * "¿Listo para el culto?": the three things that go wrong on a Saturday
 * morning, checked where they can be fixed. The projector, the recordings for
 * a church with no internet, and a program to run.
 */
export function ReadyCheck() {
  const displays = useSettings((s) => s.displays);
  const outputWindow = useSettings((s) => s.outputWindow);
  const openOutput = useSettings((s) => s.openOutput);
  const services = useLibrary((s) => s.services);
  const activeServiceId = useLibrary((s) => s.activeServiceId);
  const createService = useLibrary((s) => s.createService);
  const showStream = useSettings((s) => s.settings.showStream !== false);
  const openPhone = useUi((s) => s.openPhone);
  const setTab = useUi((s) => s.setTab);
  const [sync, setSync] = useState<HymnSyncStatus | null>(null);

  useEffect(() => {
    void window.vea.hymnSyncStatus().then(setSync).catch(() => undefined);
    return window.vea.onHymnSyncStatus(setSync);
  }, []);

  const service = services.find((s) => s.id === activeServiceId) ?? null;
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
  const left = rows.filter((row) => !row.ok).length;
  const link = 'text-small text-signal underline-offset-2 hover:underline';

  return (
    <section data-ready-check className="rounded-panel border border-ink-600 bg-ink-850 px-4 py-3">
      <header className="mb-1.5 flex items-center gap-2">
        <h2 className="text-base font-semibold text-bone">{t('ready.title')}</h2>
        <span className={clsx('ml-auto text-small', left ? 'text-warn' : 'text-good')} data-ready-left={left}>
          {left ? (left === 1 ? t('ready.oneLeft') : t('ready.left').replace('{n}', String(left))) : t('ready.allGood')}
        </span>
      </header>
      <ul className="flex flex-col">
        {rows.map((row) => (
          <li key={row.key} data-ready={row.key} data-ok={row.ok} className="flex min-h-row items-center gap-3 py-1.5">
            <span
              className={clsx(
                'flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                row.ok ? 'bg-ink-700 text-good' : 'bg-ink-700 text-warn',
              )}
            >
              {row.ok ? <Check size={11} strokeWidth={3} /> : <AlertCircle size={12} />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-base text-bone">{row.title}</span>
              {row.hint && <span className="truncate text-small text-bone-dim">{row.hint}</span>}
            </span>
            {row.action}
          </li>
        ))}
        {/* Only some churches need these, so they never count as missing. */}
        <li data-ready="optional" className="flex min-h-row items-center gap-3 py-1.5">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink-700 text-bone-faint">
            <Plus size={11} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-base text-bone-dim">{t('first.optional')}</span>
            <span className="flex flex-wrap gap-x-4 gap-y-0.5">
              <button type="button" className={link} onClick={() => openPhone()}>
                {t('first.phone')}
              </button>
              {showStream && (
                <button type="button" className={link} onClick={() => setTab('stream')}>
                  {t('first.stream')}
                </button>
              )}
            </span>
          </span>
        </li>
      </ul>
    </section>
  );
}

interface Row {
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
