import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  GripVertical,
  ListChecks,
  Pencil,
  Play,
  Plus,
  SkipForward,
  Trash2,
} from 'lucide-react';
import type { Cue, Service } from '../../../shared/types';
import { cueTitle, estimateSlideCount } from '../../domain/deck';
import { sendCue, startService } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { usePlayback } from '../../state/playbackStore';
import { Button, Chip, Dialog, Empty, Field, IconButton, Input, Textarea } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * The rundown.
 *
 * This is the one panel that stays on screen throughout a service, so it shows
 * position rather than options: what has been used, what is on air, what comes
 * next. Editing controls stay out of the way until the row is hovered.
 */
export function ServiceRundown() {
  const services = useLibrary((s) => s.services);
  const activeServiceId = useLibrary((s) => s.activeServiceId);
  const createService = useLibrary((s) => s.createService);

  const service = services.find((s) => s.id === activeServiceId) ?? null;

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <ServicePicker service={service} />

      {!service ? (
        <div className="flex-1">
          <Empty icon={<ListChecks size={22} />}>
            {services.length === 0 ? t('service.listEmpty') : t('service.noneSelected')}
          </Empty>
          <div className="flex justify-center pb-4">
            <Button tone="outline" icon={<Plus size={12} />} onClick={() => createService()}>
              {t('service.new')}
            </Button>
          </div>
        </div>
      ) : (
        <CueList service={service} />
      )}
    </section>
  );
}

function ServicePicker({ service }: { service: Service | null }) {
  const services = useLibrary((s) => s.services);
  const setActive = useLibrary((s) => s.setActiveService);
  const createService = useLibrary((s) => s.createService);
  const updateService = useLibrary((s) => s.updateService);
  const duplicateService = useLibrary((s) => s.duplicateService);
  const deleteService = useLibrary((s) => s.deleteService);

  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const visible = services.filter((item) => !item.archived);

  return (
    <header className="rule-b relative flex h-9 shrink-0 items-center gap-1 px-2.5" ref={menuRef}>
      {renaming && service ? (
        <input
          autoFocus
          defaultValue={service.name}
          onBlur={(event) => {
            updateService(service.id, { name: event.target.value.trim() || service.name });
            setRenaming(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') setRenaming(false);
          }}
          className="h-6 min-w-0 flex-1 rounded-control border border-signal bg-ink-850 px-1.5 text-base text-bone focus:outline-none"
        />
      ) : (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-control px-1 py-0.5 text-left transition-colors hover:bg-ink-700"
        >
          <span className="truncate text-base font-medium text-bone">
            {service?.name ?? t('nav.services')}
          </span>
          <ChevronDown size={12} className="shrink-0 text-bone-faint" />
        </button>
      )}

      {service && (
        <>
          <IconButton label={t('service.rename')} size="sm" onClick={() => setRenaming(true)}>
            <span className="text-micro">Aa</span>
          </IconButton>
          <IconButton label={t('service.date')} size="sm" onClick={() => setDetailsOpen(true)}>
            <CalendarDays size={12} />
          </IconButton>
          <IconButton
            label={t('service.duplicate')}
            size="sm"
            onClick={() => duplicateService(service.id)}
          >
            <Copy size={12} />
          </IconButton>
          <IconButton
            label={t('service.delete')}
            size="sm"
            tone="danger"
            onClick={() => deleteService(service.id)}
          >
            <Trash2 size={12} />
          </IconButton>
        </>
      )}

      {service && (
        <ServiceDetailsDialog
          open={detailsOpen}
          service={service}
          onClose={() => setDetailsOpen(false)}
          onSave={(patch) => updateService(service.id, patch)}
        />
      )}

      {open && (
        <div className="rise absolute left-2 right-2 top-8 z-30 overflow-hidden rounded-panel border border-ink-600 bg-ink-800 py-1 shadow-lift">
          <ul className="max-h-[280px] overflow-y-auto">
            {visible.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    setActive(item.id);
                    setOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition-colors hover:bg-ink-700"
                >
                  <span className="min-w-0 flex-1 truncate text-base text-bone-soft">{item.name}</span>
                  <span className="num shrink-0 text-micro text-bone-faint">{item.cues.length}</span>
                  {item.id === service?.id && <Check size={12} className="shrink-0 text-signal" />}
                </button>
              </li>
            ))}
          </ul>
          <div className="rule-t mt-1 pt-1">
            <button
              type="button"
              onClick={() => {
                createService();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-base text-signal transition-colors hover:bg-ink-700"
            >
              <Plus size={12} />
              {t('service.new')}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

function CueList({ service }: { service: Service }) {
  const removeCue = useLibrary((s) => s.removeCue);
  const updateCue = useLibrary((s) => s.updateCue);
  const moveCue = useLibrary((s) => s.moveCue);

  const playback = usePlayback();
  const runningHere =
    playback.live && playback.source.kind === 'service' && playback.source.serviceId === service.id;

  const [dragging, setDragging] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  const [editing, setEditing] = useState<Cue | null>(null);

  if (service.cues.length === 0) {
    return (
      <div className="flex-1">
        <Empty icon={<ListChecks size={22} />}>{t('service.empty')}</Empty>
      </div>
    );
  }

  return (
    <>
      <ol className="min-h-0 flex-1 overflow-y-auto py-1">
        {service.cues.map((cue, index) => {
          const isLive = runningHere && playback.cueIndex === index;
          const isDone = runningHere && index < playback.cueIndex;

          return (
            <li
              key={cue.id}
              draggable
              onDragStart={(event) => {
                setDragging(index);
                event.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(event) => {
                event.preventDefault();
                setDropTarget(index);
              }}
              onDragEnd={() => {
                setDragging(null);
                setDropTarget(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragging !== null && dragging !== index) moveCue(service.id, dragging, index);
                setDragging(null);
                setDropTarget(null);
              }}
              className={clsx(
                'group relative flex items-center gap-2 px-2 py-[5px] transition-colors',
                isLive && 'bg-onair-soft',
                !isLive && 'hover:bg-ink-800',
                dragging === index && 'opacity-35',
                dropTarget === index && dragging !== null && dragging !== index &&
                  'before:absolute before:inset-x-2 before:top-0 before:h-[2px] before:bg-signal',
                cue.skipped && 'opacity-45',
              )}
            >
              <GripVertical
                size={11}
                className="shrink-0 cursor-grab text-bone-faint opacity-0 group-hover:opacity-100"
              />

              {/* Position column. This is a real sequence, so it is numbered —
                  and the number is replaced by state once the service runs. */}
              <span className="flex w-4 shrink-0 justify-center">
                {isLive ? (
                  <span className="lamp h-1.5 w-1.5 rounded-full bg-onair" />
                ) : isDone ? (
                  <Check size={11} className="text-bone-faint" />
                ) : (
                  <span className="num text-micro text-bone-faint">{index + 1}</span>
                )}
              </span>

              <button
                type="button"
                // While the service is running this moves the live position;
                // otherwise it behaves like picking the item from the library,
                // so a cue row is never a dead click.
                onClick={() =>
                  runningHere ? void playback.go(index, 0) : void sendCue(cue)
                }
                onDoubleClick={() => void startService(service.id, index)}
                className="min-w-0 flex-1 text-left"
              >
                <p
                  className={clsx(
                    'truncate text-base',
                    isLive ? 'font-medium text-bone' : 'text-bone-soft',
                    cue.skipped && 'line-through',
                  )}
                >
                  {cueTitle(cue)}
                </p>
                {cue.note && <p className="truncate text-small text-bone-faint">{cue.note}</p>}
              </button>

              {slideBadge(cue, isLive ? playback.slideIndex : null)}

              <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                <IconButton label={t('service.rename')} size="sm" onClick={() => setEditing(cue)}>
                  <Pencil size={11} />
                </IconButton>
                <IconButton
                  label={cue.skipped ? t('service.unskip') : t('service.skip')}
                  size="sm"
                  active={cue.skipped}
                  onClick={() => updateCue(service.id, cue.id, { skipped: !cue.skipped })}
                >
                  <SkipForward size={11} />
                </IconButton>
                <IconButton
                  label={t('service.removeCue')}
                  size="sm"
                  tone="danger"
                  onClick={() => removeCue(service.id, cue.id)}
                >
                  <Trash2 size={11} />
                </IconButton>
              </div>
            </li>
          );
        })}
      </ol>

      {editing && (
        <CueDialog
          cue={editing}
          onClose={() => setEditing(null)}
          onSave={(patch) => {
            updateCue(service.id, editing.id, patch);
            setEditing(null);
          }}
        />
      )}

      <div className="rule-t shrink-0 p-2">
        {runningHere ? (
          <Button tone="live" block icon={<Play size={12} />} onClick={playback.stop}>
            {t('transport.stop')}
          </Button>
        ) : (
          <Button
            tone="solid"
            block
            icon={<Play size={12} />}
            onClick={() => void startService(service.id)}
          >
            {t('transport.goLive')}
          </Button>
        )}
      </div>
    </>
  );
}

/** "3/9" while live, otherwise the total — only when there is more than one. */
function slideBadge(cue: Cue, slideIndex: number | null) {
  const total = estimateSlideCount(cue);
  if (total <= 1) return null;
  return (
    <Chip tone={slideIndex === null ? 'quiet' : 'live'}>
      <span className="num">{slideIndex === null ? total : `${slideIndex + 1}/${total}`}</span>
    </Chip>
  );
}


/**
 * Rename a cue and leave a note for whoever runs the service.
 *
 * The note is the reason this exists: "entra el coro" or "esperar al pastor" is
 * the kind of thing that lives on a sticky note taped to the laptop otherwise.
 */
function CueDialog({
  cue,
  onClose,
  onSave,
}: {
  cue: Cue;
  onClose(): void;
  onSave(patch: Partial<Cue>): void;
}) {
  const [title, setTitle] = useState(cue.title ?? '');
  const [note, setNote] = useState(cue.note ?? '');

  return (
    <Dialog open onClose={onClose} title={cueTitle(cue)}>
      <div className="flex flex-col gap-3">
        <Field label={t('service.rename')}>
          <Input
            data-autofocus
            value={title}
            placeholder={cue.label}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
        <Field label={t('service.cueNote')}>
          <Textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <div className="flex justify-end gap-1.5">
          <Button tone="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            tone="solid"
            onClick={() =>
              onSave({ title: title.trim() || undefined, note: note.trim() || undefined })
            }
          >
            {t('common.save')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** When the service is planned for, and anything the operator should know. */
function ServiceDetailsDialog({
  open,
  service,
  onClose,
  onSave,
}: {
  open: boolean;
  service: Service;
  onClose(): void;
  onSave(patch: Partial<Service>): void;
}) {
  const [date, setDate] = useState(service.date ?? '');
  const [time, setTime] = useState(service.time ?? '');
  const [notes, setNotes] = useState(service.notes ?? '');

  useEffect(() => {
    if (!open) return;
    setDate(service.date ?? '');
    setTime(service.time ?? '');
    setNotes(service.notes ?? '');
  }, [open, service.date, service.time, service.notes]);

  return (
    <Dialog open={open} onClose={onClose} title={service.name}>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('service.date')}>
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
          <Field label={t('service.time')}>
            <Input type="time" value={time} onChange={(event) => setTime(event.target.value)} />
          </Field>
        </div>
        <Field label={t('service.notes')}>
          <Textarea rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <div className="flex justify-end gap-1.5">
          <Button tone="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            tone="solid"
            onClick={() => {
              onSave({
                date: date || undefined,
                time: time || undefined,
                notes: notes.trim() || undefined,
              });
              onClose();
            }}
          >
            {t('common.save')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
