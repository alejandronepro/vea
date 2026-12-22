import { useMemo, useState } from 'react';
import { clsx } from 'clsx';
import { AlertCircle, ArrowRight, BookOpenText, CalendarDays, Check, Church, HandHeart, ListPlus, Play, Plus, Repeat, Sparkles, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Service } from '../../../shared/types';
import { cueTitle, isRundownOnly } from '../../domain/deck';
import { startService } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { usePlayback } from '../../state/playbackStore';
import { useSettings } from '../../state/settingsStore';
import { useUi } from '../../state/uiStore';
import { Button, Dialog, Field, Input, Toggle } from '../../ui';
import { t } from '../../lib/i18n';
import { useReadyRows } from '../hymnal/StartCards';

/**
 * Hoy: the first page of Preparar.
 *
 * The program to run, big, with its Empezar; whether Vea is ready for it, as
 * cards; and the other programs. A program is not only the Saturday service:
 * a prayer meeting on Wednesday, a youth program, a wedding. The program for
 * today is whichever one is planned for today, by its date or its weekly day,
 * and otherwise the one that is open.
 */
export function HomePage() {
  const services = useLibrary((s) => s.services);
  const activeServiceId = useLibrary((s) => s.activeServiceId);
  const setActiveService = useLibrary((s) => s.setActiveService);
  const running = usePlayback((s) => s.live && !!s.current);
  const go = useUi((s) => s.go);
  const setMode = useUi((s) => s.setMode);
  const openPalette = useUi((s) => s.openPalette);
  const [creating, setCreating] = useState(false);

  const now = new Date();
  const { service, today } = pickProgram(services, activeServiceId, now);
  const rows = useReadyRows(service?.id ?? null);
  const left = rows.filter((row) => !row.ok).length;

  const parts = service ? service.cues.filter((cue) => !isRundownOnly(cue)) : [];
  const first = parts.find((cue) => !cue.skipped);

  const others = useMemo(
    () =>
      services
        .filter((s) => !s.archived && s.id !== service?.id)
        .sort((a, b) => rank(a, now) - rank(b, now) || b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 5),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [services, service?.id],
  );

  const when = service ? whenLabel(service, now) : '';

  return (
    <div data-home className="h-full overflow-y-auto">
      <div className="stagger mx-auto flex w-full max-w-[780px] flex-col gap-5 px-7 py-7">
        <header>
          <p className="text-base font-medium text-bone-dim">
            {t(now.getHours() < 12 ? 'home.morning' : now.getHours() < 19 ? 'home.afternoon' : 'home.evening')}
            {' · '}
            {now.toLocaleDateString(t('home.locale'), { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <h1 data-home-title className="mt-1 text-[calc(30px*var(--ui-scale))] font-bold leading-[1.15] tracking-[-0.025em] text-bone">
            {left === 0 ? t('home.allSet') : left === 1 ? t('home.oneLeft') : t('home.left').replace('{n}', String(left))}
          </h1>
        </header>

        {/* The program, and its Empezar. */}
        {service ? (
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,200px)] gap-3">
            <button
              type="button"
              data-start-program
              disabled={!first}
              onClick={() => {
                if (running) return setMode('live');
                void startService(service.id);
              }}
              className="home-hero press group flex min-h-[calc(112px*var(--ui-scale))] items-center gap-4 rounded-float px-5 py-4 text-left disabled:cursor-default"
            >
              <span className="home-hero-play flex h-14 w-14 shrink-0 items-center justify-center rounded-full">
                <Play size={22} fill="currentColor" className="translate-x-0.5" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-micro font-bold uppercase tracking-[0.06em] opacity-70">
                  {today ? t('home.today') : t('home.open')}
                  {when && ` · ${when}`}
                </span>
                <span data-start-title className="line-clamp-2 text-[calc(22px*var(--ui-scale))] font-bold leading-snug tracking-[-0.02em]">
                  {running ? t('home.backToLive') : `${t('home.start')}: ${service.name}`}
                </span>
                <span className="truncate text-base opacity-80">
                  {first
                    ? `${parts.length} ${parts.length === 1 ? t('start.part') : t('start.parts')} · ${t('start.opens')} ${cueTitle(first)}`
                    : t('start.emptyProgram')}
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => go('hymnal')}
              className="card card-press group flex flex-col justify-center gap-1 px-4 py-3 text-left"
            >
              <span className="mb-1 flex h-8 w-8 items-center justify-center rounded-full bg-signal-soft text-signal">
                <ListPlus size={16} />
              </span>
              <span className="flex items-center gap-1.5 text-mid font-semibold text-bone">
                {t('home.keepPreparing')}
                <ArrowRight size={14} className="text-bone-faint transition-transform duration-200 group-hover:translate-x-1 group-hover:text-signal" />
              </span>
              <span className="text-small leading-snug text-bone-dim">{t('home.keepPreparingHint')}</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-start-program
            data-new-program
            onClick={() => setCreating(true)}
            className="home-hero press group flex min-h-[calc(112px*var(--ui-scale))] items-center gap-4 rounded-float px-5 py-5 text-left"
          >
            <span className="home-hero-play flex h-14 w-14 shrink-0 items-center justify-center rounded-full">
              <Plus size={24} strokeWidth={2.4} />
            </span>
            <span className="flex flex-col">
              <span className="text-[calc(22px*var(--ui-scale))] font-bold leading-snug tracking-[-0.02em]">{t('service.new')}</span>
              <span className="text-base opacity-80">{t('ready.noProgramHint')}</span>
            </span>
          </button>
        )}

        {/* Whether Vea is ready, as cards: green done, amber to do. */}
        <section data-ready-check className="grid grid-cols-2 gap-2.5">
          {rows
            // The big card above already says whether there is a program.
            .filter((row) => row.key !== 'program')
            .map((row) => (
              <div
                key={row.key}
                data-ready={row.key}
                data-ok={row.ok}
                className={clsx(
                  'card flex min-h-[calc(68px*var(--ui-scale))] items-center gap-3 px-3.5 py-3',
                  !row.ok && '!border-stage-edge',
                )}
              >
                <span
                  className={clsx(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                    row.ok ? 'bg-signal-soft text-signal' : 'bg-stage-soft text-stage',
                  )}
                >
                  {row.ok ? <Check size={16} strokeWidth={3} className="check-draw" /> : <AlertCircle size={17} />}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="line-clamp-2 text-base font-semibold leading-snug text-bone">{row.title}</span>
                  {row.hint && <span className="line-clamp-2 text-small leading-snug text-bone-dim">{row.hint}</span>}
                </span>
                {row.action}
              </div>
            ))}
        </section>

        {/* Every other program: Wednesday's, the youth's, next week's. With no
            program at all, the big card is the one way to make one. */}
        {service && (
        <section>
          <h2 className="label mb-2">{t('home.programs')}</h2>
          <div data-home-programs className="grid grid-cols-3 gap-2.5">
            {others.map((other) => (
              <button
                key={other.id}
                type="button"
                data-home-program
                onClick={() => setActiveService(other.id)}
                className="card card-press flex min-w-0 flex-col gap-0.5 px-3.5 py-3 text-left"
              >
                <span className="line-clamp-2 text-base font-semibold leading-snug text-bone">{other.name}</span>
                <span className="flex items-center gap-1 truncate text-small text-bone-dim">
                  {other.repeatDays?.length ? <Repeat size={11} className="shrink-0" /> : null}
                  {[whenLabel(other, now), partsLabel(other)].filter(Boolean).join(' · ')}
                </span>
              </button>
            ))}
            <button
              type="button"
              data-new-program
              onClick={() => setCreating(true)}
              className="press flex min-h-[calc(58px*var(--ui-scale))] items-center gap-2 rounded-panel border border-dashed border-ink-500 px-3.5 py-3 text-base text-bone-dim hover:border-signal-edge hover:bg-signal-soft hover:text-signal"
            >
              <Plus size={15} />
              {t('service.new')}
            </button>
          </div>
        </section>
        )}

        <button
          type="button"
          onClick={() => openPalette()}
          className="press flex items-center gap-3 rounded-panel border border-dashed border-ink-600 px-4 py-3 text-left text-base text-bone-dim hover:border-signal-edge hover:bg-signal-soft"
        >
          <Sparkles size={16} className="shrink-0 text-signal" />
          <span>
            {t('home.tip')} <span className="num text-signal">246</span>, <span className="text-signal">sal 23</span>{' '}
            {t('home.or')} <span className="text-signal">{t('home.tipWord')}</span>.
          </span>
        </button>
      </div>

      <NewProgramDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

// ── Choosing the program ────────────────────────────────────────────────────

function isoDay(day: Date): string {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

/** Planned for that day: by its weekly day, or by its date with a time set. */
function plannedFor(service: Service, day: Date): boolean {
  if (service.repeatDays?.includes(day.getDay())) return true;
  return service.date === isoDay(day) && !!service.time;
}

export function pickProgram(
  services: Service[],
  activeId: string | null,
  now: Date,
): { service: Service | null; today: boolean } {
  const live = services.filter((s) => !s.archived);
  const active = live.find((s) => s.id === activeId) ?? null;
  if (active && plannedFor(active, now)) return { service: active, today: true };
  const todays = live
    .filter((s) => plannedFor(s, now))
    .sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  // Of today's programs, the next one still to start (or the last of the day).
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const pick = todays.find((s) => !s.time || s.time >= clock || addHour(s.time) >= clock) ?? todays[todays.length - 1];
  if (pick) return { service: pick, today: true };
  return { service: active ?? null, today: false };
}

function addHour(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return `${String(Math.min(23, h + 2)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Sooner programs first: today, then the coming days, then the rest. */
function rank(service: Service, now: Date): number {
  const days = daysUntil(service, now);
  return days === null ? 1000 : days;
}

function daysUntil(service: Service, now: Date): number | null {
  let best: number | null = null;
  for (const day of service.repeatDays ?? []) {
    const d = (day - now.getDay() + 7) % 7;
    if (best === null || d < best) best = d;
  }
  if (service.date && service.time) {
    const [y, m, d] = service.date.split('-').map(Number);
    const diff = Math.round((new Date(y, m - 1, d).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000);
    if (diff >= 0 && (best === null || diff < best)) best = diff;
  }
  return best;
}

/** "Hoy 11:00", "Miércoles 19:00", "Cada sábado 9:30", or the date. */
export function whenLabel(service: Service, now: Date): string {
  const time = service.time ? ` ${service.time}` : '';
  if (service.repeatDays?.length) {
    if (service.repeatDays.includes(now.getDay())) return `${t('home.todayShort')}${time}`;
    const day = new Date(2026, 0, 4 + service.repeatDays[0]); // 4 Jan 2026 was a Sunday
    return `${t('home.every')} ${day.toLocaleDateString(t('home.locale'), { weekday: 'long' })}${time}`;
  }
  if (!service.date || !service.time) return '';
  const days = daysUntil(service, now);
  if (days === 0) return `${t('home.todayShort')}${time}`;
  const [y, m, d] = service.date.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return capital(
    date.toLocaleDateString(t('home.locale'), days !== null && days < 7 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' }),
  ) + time;
}

function partsLabel(service: Service): string {
  const n = service.cues.filter((cue) => !isRundownOnly(cue)).length;
  return n === 0 ? t('home.empty') : `${n} ${n === 1 ? t('start.part') : t('start.parts')}`;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ── A new program ───────────────────────────────────────────────────────────

interface Kind {
  id: string;
  name: string;
  hint: string;
  /** Weekday it usually falls on, 0 = Sunday; null for any day. */
  day: number | null;
  time: string;
}

function kinds(): Kind[] {
  return [
    { id: 'divine', name: t('kind.divine'), hint: t('kind.divineHint'), day: 6, time: '11:00' },
    { id: 'school', name: t('kind.school'), hint: t('kind.schoolHint'), day: 6, time: '09:30' },
    { id: 'prayer', name: t('kind.prayer'), hint: t('kind.prayerHint'), day: 3, time: '19:00' },
    { id: 'youth', name: t('kind.youth'), hint: t('kind.youthHint'), day: 6, time: '16:00' },
    { id: 'other', name: '', hint: t('kind.otherHint'), day: null, time: '' },
  ];
}

const KIND_ICONS: Record<string, LucideIcon> = {
  divine: Church,
  school: BookOpenText,
  prayer: HandHeart,
  youth: Users,
  other: Plus,
};

function KindIcon({ id }: { id: string }) {
  const Icon = KIND_ICONS[id] ?? CalendarDays;
  return <Icon size={18} />;
}

function nextDay(weekday: number | null, from: Date): Date {
  const day = new Date(from);
  if (weekday === null) return day;
  day.setDate(day.getDate() + ((weekday - day.getDay() + 7) % 7));
  return day;
}

/**
 * Nuevo programa: what kind of program, then its day. The kind fills in the
 * usual day and time; "Otro programa" is any day, any name.
 */
function NewProgramDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const createService = useLibrary((s) => s.createService);
  const updateService = useLibrary((s) => s.updateService);
  const [kind, setKind] = useState<Kind | null>(null);
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [weekly, setWeekly] = useState(false);
  const language = useSettings((s) => s.settings.language);
  const list = useMemo(kinds, [language]);

  const choose = (next: Kind) => {
    setKind(next);
    const day = nextDay(next.day, new Date());
    // "Culto divino · 19 dic": short enough to stay whole beside the
    // program's buttons; the full date is the program's own field.
    setName(next.name ? `${next.name} · ${day.toLocaleDateString(t('home.locale'), { day: 'numeric', month: 'short' }).replace('.', '')}` : '');
    setDate(isoDay(day));
    setTime(next.time);
    setWeekly(false);
  };

  const close = () => {
    setKind(null);
    onClose();
  };

  const create = () => {
    if (!kind) return;
    const id = createService(name.trim() || kind.name || t('kind.other'));
    const [y, m, d] = date.split('-').map(Number);
    updateService(id, {
      date: date || undefined,
      time: time || undefined,
      repeatDays: weekly && date ? [new Date(y, m - 1, d).getDay()] : undefined,
    });
    close();
  };

  return (
    <Dialog open={open} onClose={close} title={kind ? t('kind.when') : t('kind.title')} width={560}>
      {!kind ? (
        <div data-program-kinds className="stagger grid grid-cols-2 gap-2.5">
          {list.map((entry) => (
            <button
              key={entry.id}
              type="button"
              data-kind={entry.id}
              onClick={() => choose(entry)}
              className={clsx(
                'press group flex min-h-[calc(76px*var(--ui-scale))] items-center gap-3 rounded-panel border px-3.5 py-3 text-left',
                entry.id === 'other'
                  ? 'border-dashed border-ink-500 hover:border-signal-edge hover:bg-signal-soft'
                  : 'border-ink-600 bg-ink-750 hover:border-signal-edge hover:bg-signal-soft',
              )}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-signal-soft text-signal transition-transform duration-300 ease-[var(--spring)] group-hover:scale-110">
                <KindIcon id={entry.id} />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-mid font-semibold text-bone">{entry.name || t('kind.other')}</span>
                <span className="text-small leading-snug text-bone-dim">{entry.hint}</span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <Field label={t('kind.name')}>
            <Input
              autoFocus
              value={name}
              placeholder={t('kind.namePlaceholder')}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && create()}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('service.date')}>
              <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            </Field>
            <Field label={t('service.time')}>
              <Input type="time" value={time} onChange={(event) => setTime(event.target.value)} />
            </Field>
          </div>
          <Toggle label={t('kind.weekly')} hint={t('kind.weeklyHint')} checked={weekly} onChange={setWeekly} />
          <div className="flex justify-between gap-1.5">
            <Button tone="outline" onClick={() => setKind(null)}>
              {t('kind.back')}
            </Button>
            <Button tone="solid" data-create-program onClick={create}>
              {t('kind.create')}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
