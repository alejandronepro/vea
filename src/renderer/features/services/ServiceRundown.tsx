import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  CornerDownRight,
  Folder,
  Heading,
  StickyNote,
  FolderPlus,
  GripVertical,
  ListChecks,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  SkipForward,
  Trash2,
  Undo2,
  Share2,
} from 'lucide-react';
import {
  BookOpen,
  Film,
  Image as ImageIcon,
  LayoutTemplate,
  ListMusic,
  Megaphone,
  Presentation,
  Timer,
  MonitorUp,
  type LucideIcon,
} from 'lucide-react';
import type { Asset, Cue, CueKind, Service, ServiceFolder } from '../../../shared/types';
import {
  cueCount,
  cueTitle,
  estimateSlideCount,
  isRundownOnly,
  noteCue,
  sectionCue,
  serviceCue,
} from '../../domain/deck';
import { insertCues, sendCue, startService } from '../../state/actions';
import { acceptsDrop, cuesFromDrop, endCueDrag } from '../../state/cueDrag';
import { useLibrary } from '../../state/libraryStore';
import { receivedFor } from '../../state/inbox';
import { cueForFileNow, useDeckProgress } from '../../state/decks';
import { usePlayback } from '../../state/playbackStore';
import { Button, Chip, Dialog, Empty, Field, IconButton, Input, Select, Textarea } from '../../ui';
import { t } from '../../lib/i18n';
import { ShareProgramDialog } from './ShareProgram';
import { SermonVersesDialog } from './SermonVerses';
import { MOD_KEY } from '../../lib/util';

/** Programs, not counting archived ones, before the menu offers folders. */
const FOLDERS_FROM = 6;

/**
 * Deshacer, beside the program's name, once there is something to undo: the
 * toast that offered it after a delete is gone in a few seconds, and a cue
 * dragged to the wrong place never had one. Ctrl+Z does the same.
 */
function UndoButton() {
  const last = useLibrary((s) => s.past[s.past.length - 1]);
  const undo = useLibrary((s) => s.undo);
  if (!last) return null;
  return (
    // An icon, so the program's name beside it is not cut short.
    <IconButton
      size="sm"
      label={`${t('undo.button')}: ${t('undo.hint').replace('{what}', last.label)} (${MOD_KEY}+Z)`}
      onClick={undo}
      data-undo
    >
      <Undo2 size={13} />
    </IconButton>
  );
}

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
  const [adding, setAdding] = useState<AddKind | null>(null);

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <ServicePicker service={service} onAdd={setAdding} />

      {adding === 'verses' && service && (
        <SermonVersesDialog
          onClose={() => setAdding(null)}
          onDone={(cues) => {
            insertCues(service.id, cues, service.cues.length);
            setAdding(null);
          }}
        />
      )}

      {adding && adding !== 'verses' && service && (
        <AddItemDialog
          kind={adding}
          onClose={() => setAdding(null)}
          onDone={(value) => {
            const made =
              adding === 'section' ? sectionCue(value) : noteCue(value);
            void insertCues(service.id, [made], service.cues.length);
            setAdding(null);
          }}
        />
      )}

      {!service ? (
        // The button sits with the words, not at the panel's foot: there it
        // fell under the bottom bar on a laptop and could not be pressed.
        // A new install's setup is on the start page, in "¿Listo para el culto?".
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-8 py-4 text-center">
          <ListChecks size={22} className="text-bone-faint opacity-50" />
          <p className="max-w-[34ch] text-base leading-relaxed text-bone-dim">{t('service.noneSelected')}</p>
          <Button tone="outline" icon={<Plus size={12} />} onClick={() => createService()}>
            {t('service.new')}
          </Button>
        </div>
      ) : (
        <CueList service={service} />
      )}
    </section>
  );
}

function ServicePicker({ service, onAdd }: { service: Service | null; onAdd(kind: AddKind): void }) {
  const updateService = useLibrary((s) => s.updateService);
  const duplicateService = useLibrary((s) => s.duplicateService);
  const deleteService = useLibrary((s) => s.deleteService);
  const folders = useLibrary((s) => s.folders);

  const playback = usePlayback();
  const runningHere =
    !!service &&
    playback.live &&
    playback.source.kind === 'service' &&
    playback.source.serviceId === service.id;

  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [addMenu, setAddMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open && !menu && !addMenu) return;
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setMenu(false);
        setAddMenu(false);
      }
    };
    // Escape closes it too, and so does the programa starting from anywhere
    // else (the bar, the phone, a key).
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setMenu(false);
        setAddMenu(false);
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open, menu, addMenu]);

  useEffect(() => {
    if (runningHere) setOpen(false);
  }, [runningHere]);

  // Where the open service is filed, said once beside its name. Without it a
  // rundown gives no clue which of three folders called "Culto" it came from.
  const where = service?.folderId
    ? (folders.find((folder) => folder.id === service.folderId)?.name ?? null)
    : null;

  return (
    <header className="rule-b relative flex h-12 shrink-0 items-center gap-1 px-2.5" ref={menuRef}>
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
          title={t('service.browse')}
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-control px-1.5 py-1 text-left transition-colors hover:bg-ink-700"
        >
          {where && (
            <span className="flex shrink-0 items-center gap-1 text-small text-bone-faint">
              <Folder size={11} />
              <span className="max-w-[90px] truncate">{where}</span>
              <span>/</span>
            </span>
          )}
          <span data-rundown-name className="truncate text-mid font-semibold text-bone">
            {service?.name ?? t('nav.services')}
          </span>
          <ChevronDown size={12} className="shrink-0 text-bone-faint" />
        </button>
      )}

      {/*
       * One way to start the programa, beside its name. It used to be a
       * full-width teal bar under the list, right next to each panel's Enviar,
       * and it turned into a second Terminar once running: the bottom bar
       * already has the one Terminar.
       */}
      {/* With nothing running, the big button under the monitor already
          starts this programa, so a second Comenzar here only appears while
          something else is on screen. */}
      {service && !runningHere && !!playback.current && service.cues.length > 0 && (
        <Button
          tone="outline"
          size="sm"
          icon={<Play size={11} />}
          className="!border-signal-edge !text-signal hover:!border-signal"
          onClick={() => {
            // The picker sits over the list; starting the programa is the
            // moment the list is needed, so the picker gets out of the way.
            setOpen(false);
            setMenu(false);
            void startService(service.id);
          }}
        >
          {t('service.start')}
        </Button>
      )}

      <UndoButton />

      {/* Headers and notes belong only to a programa, so they are added from
          the programa's own bar. Text for the screen is made in Mensajes,
          which has the styles and templates, and comes in with Al programa. */}
      {service && (
        <div className="relative shrink-0">
          <IconButton
            label={t('service.addOwn')}
            size="sm"
            aria-haspopup="menu"
            aria-expanded={addMenu}
            active={addMenu}
            data-add-own
            onClick={() => {
              setMenu(false);
              setAddMenu(!addMenu);
            }}
          >
            <Plus size={13} />
          </IconButton>
          {addMenu && (
            <div
              role="menu"
              className="rise absolute right-0 top-[calc(100%+4px)] z-30 w-[250px] rounded-float border border-ink-600 bg-ink-800 p-1 shadow-lift"
            >
              {(
                [
                  ['section', <Heading size={13} />, t('service.addSection'), t('service.addSectionHint')],
                  ['note', <StickyNote size={13} />, t('service.addNote'), t('service.addNoteHint')],
                  ['verses', <BookOpen size={13} />, t('service.addVerses'), t('service.addVersesHint')],
                ] as const
              ).map(([kind, icon, label, hint]) => (
                <button
                  key={kind}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAddMenu(false);
                    onAdd(kind);
                  }}
                  className="flex w-full items-start gap-2.5 rounded-control px-2.5 py-1.5 text-left transition-colors hover:bg-ink-700"
                >
                  <span className="mt-0.5 shrink-0 text-bone-faint">{icon}</span>
                  <span className="flex min-w-0 flex-col">
                    <span className="text-base text-bone">{label}</span>
                    <span className="text-small leading-snug text-bone-faint">{hint}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Rename, date, duplicate and delete are weekly-at-most chores, so they
          sit behind one menu rather than as four bare icons beside the name. */}
      {service && (
        <div className="relative shrink-0">
          <IconButton
            label={t('service.more')}
            size="sm"
            aria-haspopup="menu"
            aria-expanded={menu}
            active={menu}
            onClick={() => {
              setAddMenu(false);
              setMenu(!menu);
            }}
          >
            <MoreHorizontal size={13} />
          </IconButton>
          {menu && (
            <div
              role="menu"
              className="rise absolute right-0 top-[calc(100%+4px)] z-30 w-[200px] rounded-float border border-ink-600 bg-ink-800 p-1 shadow-lift"
            >
              {(
                [
                  [<Pencil size={13} />, t('service.rename'), () => setRenaming(true), false],
                  [<CalendarDays size={13} />, t('service.date'), () => setDetailsOpen(true), false],
                  [<Copy size={13} />, t('service.duplicate'), () => duplicateService(service.id), false],
                  [<Share2 size={13} />, t('programShare.menu'), () => setSharing(true), false],
                  [<Trash2 size={13} />, t('service.delete'), () => deleteService(service.id), true],
                ] as const
              ).map(([icon, label, run, danger]) => (
                <button
                  key={label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    run();
                  }}
                  className={clsx(
                    'flex w-full items-center gap-2.5 rounded-control px-2.5 py-1.5 text-left text-base transition-colors',
                    danger
                      ? 'text-bone-soft hover:bg-onair-soft hover:text-onair'
                      : 'text-bone-soft hover:bg-ink-700 hover:text-bone',
                  )}
                >
                  <span className="shrink-0 text-bone-faint">{icon}</span>
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {service && (
        <ServiceDetailsDialog
          open={detailsOpen}
          service={service}
          onClose={() => setDetailsOpen(false)}
          onSave={(patch) => updateService(service.id, patch)}
        />
      )}

      {service && sharing && <ShareProgramDialog service={service} onClose={() => setSharing(false)} />}

      {open && <ServiceBrowser open={service} onClose={() => setOpen(false)} />}
    </header>
  );
}

/**
 * The shelf the services are kept on.
 *
 * A church plans in drawers — a year, a month, "Semana santa" — and 2.0 offered
 * one flat list with no way to make a second one. This is that list turned into
 * a place you walk through: one folder at a time, with the trail back along the
 * top, so there is always a way out of wherever you have gone. Folders and
 * services are made here rather than in a dialog, because the moment you want a
 * new one is the moment you are already looking at where it belongs.
 */
function ServiceBrowser({ open, onClose }: { open: Service | null; onClose(): void }) {
  const services = useLibrary((s) => s.services);
  const folders = useLibrary((s) => s.folders);
  const setActive = useLibrary((s) => s.setActiveService);
  const createService = useLibrary((s) => s.createService);
  const createFolder = useLibrary((s) => s.createFolder);
  const renameFolder = useLibrary((s) => s.renameFolder);
  const deleteFolder = useLibrary((s) => s.deleteFolder);
  const moveService = useLibrary((s) => s.moveService);
  const addCues = useLibrary((s) => s.addCues);

  // Start in the folder the open service lives in: browsing almost always
  // begins next to whatever is already being worked on.
  const [here, setHere] = useState<string | null>(open?.folderId ?? null);
  const [naming, setNaming] = useState(false);

  const trail = useMemo(() => pathOf(here, folders), [here, folders]);
  const childFolders = folders
    .filter((folder) => (folder.parentId ?? null) === here)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const childServices = services
    .filter((service) => !service.archived && (service.folderId ?? null) === here)
    .sort(byUpdatedDesc);

  const empty = childFolders.length === 0 && childServices.length === 0;
  // Folders are for a church with a long list. Until there is one, the menu is
  // a plain list of programs: no trail, no "Nueva carpeta", no empty folder.
  const showFolders =
    folders.length > 0 || services.filter((service) => !service.archived).length >= FOLDERS_FROM;

  return (
    <div className="rise absolute left-2 right-2 top-8 z-30 overflow-hidden card shadow-lift">
      {/* The trail. Every level is a click back, and the arrow at the left is
          the one control that always means "up one". */}
      {showFolders && <div className="rule-b flex h-8 items-center gap-0.5 px-1.5">
        <IconButton
          label={t('common.back')}
          size="sm"
          disabled={here === null}
          onClick={() => setHere(trail.length > 1 ? trail[trail.length - 2].id : null)}
        >
          <ChevronLeft size={13} />
        </IconButton>
        <button
          type="button"
          onClick={() => setHere(null)}
          className={clsx(
            'shrink-0 rounded-control px-1 text-small transition-colors hover:text-bone',
            here === null ? 'font-medium text-bone' : 'text-bone-dim',
          )}
        >
          {t('service.allServices')}
        </button>
        {trail.map((folder, index) => (
          <span key={folder.id} className="flex min-w-0 items-center gap-0.5">
            <ChevronRight size={11} className="shrink-0 text-bone-faint" />
            <button
              type="button"
              onClick={() => setHere(folder.id)}
              className={clsx(
                'truncate rounded-control px-1 text-small transition-colors hover:text-bone',
                index === trail.length - 1 ? 'font-medium text-bone' : 'text-bone-dim',
              )}
            >
              {folder.name}
            </button>
          </span>
        ))}
      </div>}

      <div className="max-h-[340px] overflow-y-auto py-1">
        {empty && (
          <p className="px-3 py-4 text-small leading-relaxed text-bone-faint">
            {showFolders ? t('service.emptyFolder') : t('service.noneYet')}
          </p>
        )}

        {childFolders.map((folder) => (
          <FolderRow
            key={folder.id}
            folder={folder}
            count={countIn(folder.id, folders, services)}
            onOpen={() => setHere(folder.id)}
            onRename={(name) => renameFolder(folder.id, name)}
            onDelete={() => deleteFolder(folder.id)}
            onDropHere={open ? () => moveService(open.id, folder.id) : undefined}
          />
        ))}

        {/* Each program is a card: its name, when it is for, how long it
            is and what is in it, so the right one is picked by looking
            rather than by reading every title. */}
        {childServices.length > 0 && (
          <div className="flex flex-col gap-1.5 px-1.5 py-1" data-program-cards>
            {childServices.map((item) => {
              const current = item.id === open?.id;
              const kinds = item.cues.filter((cue) => cue.kind !== 'section' && cue.kind !== 'note');
              return (
                <div
                  key={item.id}
                  className={clsx(
                    'group flex items-start gap-1 rounded-control border px-2.5 py-2 transition-colors',
                    current
                      ? 'border-signal-edge bg-signal-soft'
                      : 'border-ink-600 bg-ink-850 hover:border-ink-500 hover:bg-ink-750',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActive(item.id);
                      onClose();
                    }}
                    className="flex min-w-0 flex-1 flex-col gap-1 text-left"
                  >
                    <span className="flex items-center gap-2">
                      <span className={clsx('min-w-0 flex-1 truncate text-base', current ? 'font-medium text-signal' : 'text-bone')}>
                        {item.name}
                      </span>
                      {current && <Check size={12} className="shrink-0 text-signal" />}
                    </span>
                    <span className="flex items-center gap-2 text-small text-bone-faint">
                      <span className="shrink-0">
                        {kinds.length} {kinds.length === 1 ? t('service.item') : t('service.items')}
                      </span>
                      {kinds.length > 0 && (
                        <span className="flex min-w-0 items-center gap-1 overflow-hidden">
                          {kinds.slice(0, 8).map((cue, index) => {
                            const Icon = KIND_ICONS[cue.kind];
                            return Icon ? <Icon key={index} size={11} className="shrink-0" /> : null;
                          })}
                          {kinds.length > 8 && <span className="shrink-0">…</span>}
                        </span>
                      )}
                    </span>
                  </button>
                  {/* Nesting, where the service to nest is: pick the one you want
                      inside the open rundown from the same list you browse with. */}
                  {open && !current && (
                    <IconButton
                      label={t('service.nest')}
                      size="sm"
                      className="reveal"
                      onClick={() => {
                        addCues(open.id, [serviceCue(item)]);
                        onClose();
                      }}
                    >
                      <CornerDownRight size={12} />
                    </IconButton>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="rule-t flex items-center gap-1 p-1.5">
        {naming ? (
          <input
            autoFocus
            placeholder={t('service.folderName')}
            onBlur={(event) => {
              const name = event.target.value.trim();
              if (name) createFolder(name, here);
              setNaming(false);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') {
                event.currentTarget.value = '';
                event.currentTarget.blur();
              }
            }}
            className="h-6 min-w-0 flex-1 rounded-control border border-signal bg-ink-850 px-1.5 text-base text-bone focus:outline-none"
          />
        ) : (
          <>
            {showFolders && (
              <Button size="sm" icon={<FolderPlus size={12} />} onClick={() => setNaming(true)}>
                {t('service.newFolder')}
              </Button>
            )}
            <Button
              size="sm"
              className="text-signal"
              icon={<Plus size={12} />}
              onClick={() => {
                createService(undefined, here);
                onClose();
              }}
            >
              {t('service.new')}
            </Button>
            {open && (open.folderId ?? null) !== here && (
              <Button
                size="sm"
                className="ml-auto"
                onClick={() => {
                  moveService(open.id, here);
                  onClose();
                }}
              >
                {t('service.moveHere')}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function FolderRow({
  folder,
  count,
  onOpen,
  onRename,
  onDelete,
  onDropHere,
}: {
  folder: ServiceFolder;
  count: number;
  onOpen(): void;
  onRename(name: string): void;
  onDelete(): void;
  onDropHere?(): void;
}) {
  const [renaming, setRenaming] = useState(false);

  if (renaming) {
    return (
      <div className="px-1.5 py-1">
        <input
          autoFocus
          defaultValue={folder.name}
          onBlur={(event) => {
            onRename(event.target.value);
            setRenaming(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') setRenaming(false);
          }}
          className="h-6 w-full rounded-control border border-signal bg-ink-850 px-1.5 text-base text-bone focus:outline-none"
        />
      </div>
    );
  }

  return (
    <div className="group flex items-center gap-1 px-1.5 hover:bg-ink-700">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left"
      >
        <Folder size={13} className="shrink-0 text-bone-faint" />
        <span className="min-w-0 flex-1 truncate text-base text-bone">{folder.name}</span>
        <span className="num shrink-0 text-micro text-bone-faint">{count}</span>
        <ChevronRight size={12} className="shrink-0 text-bone-faint" />
      </button>
      {onDropHere && (
        <IconButton label={t('service.moveTo')} size="sm" className="reveal" onClick={onDropHere}>
          <CornerDownRight size={12} />
        </IconButton>
      )}
      <IconButton
        label={t('service.renameFolder')}
        size="sm"
        className="reveal"
        onClick={() => setRenaming(true)}
      >
        <Pencil size={11} />
      </IconButton>
      <IconButton
        label={t('service.deleteFolder')}
        title={t('service.deleteFolderHint')}
        size="sm"
        tone="danger"
        className="reveal"
        onClick={onDelete}
      >
        <Trash2 size={11} />
      </IconButton>
    </div>
  );
}

function CueList({ service }: { service: Service }) {
  const services = useLibrary((s) => s.services);
  const setActive = useLibrary((s) => s.setActiveService);
  const removeCue = useLibrary((s) => s.removeCue);
  const updateCue = useLibrary((s) => s.updateCue);
  const moveCue = useLibrary((s) => s.moveCue);

  const playback = usePlayback();
  const runningHere =
    playback.live && playback.source.kind === 'service' && playback.source.serviceId === service.id;

  // One drag model for both kinds of drop: a row being moved within the
  // programa, and a hymn, verse or file dragged in from the library. Either
  // way, `insertAt` is the gap the line is drawn in (0 = above the first row,
  // length = below the last), which is where the item lands.
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [insertAt, setInsertAt] = useState<number | null>(null);
  const [editing, setEditing] = useState<Cue | null>(null);
  // Headers and notes are edited as their words; other rows get rename + note.
  const [rewording, setRewording] = useState<Cue | null>(null);

  /**
   * Where each row starts in the deck the engine is actually running.
   *
   * A row can be a whole nested service, so row 3 is not deck position 3. Every
   * row knows the span of the deck it stands for, and live / done are read off
   * that span — which keeps one flat engine and a rundown that can nest.
   */
  const spans = useMemo(() => {
    let at = 0;
    return service.cues.map((cue) => {
      const start = at;
      at += cueCount(cue, services);
      return { start, end: at };
    });
  }, [service.cues, services]);

  const count = service.cues.length;
  // Headers are not items, so the numbers run 1, 2, 3 across them.
  const numbers = useMemo(() => {
    let n = 0;
    return service.cues.map((cue) => (isRundownOnly(cue) ? 0 : ++n));
  }, [service.cues]);
  // Dropping a row next to itself changes nothing, so no line is drawn there.
  const line =
    insertAt !== null && dragIndex !== null && (insertAt === dragIndex || insertAt === dragIndex + 1)
      ? null
      : insertAt;

  function resetDrag() {
    setDragIndex(null);
    setInsertAt(null);
  }

  function canDrop(event: React.DragEvent) {
    return dragIndex !== null || acceptsDrop(event);
  }

  function drop(event: React.DragEvent) {
    event.preventDefault();
    // The window-wide drop zone would otherwise add the files a second time.
    event.stopPropagation();
    const at = insertAt ?? count;
    const from = dragIndex;
    resetDrag();

    if (from !== null) {
      const to = at > from ? at - 1 : at;
      if (to !== from) moveCue(service.id, from, to);
      return;
    }
    void cuesFromDrop(event).then((cues) => insertCues(service.id, cues, Math.min(at, count)));
  }

  return (
    <>
      <div
        data-cue-drop
        className="flex min-h-0 flex-1 flex-col"
        // Over the rows, each row places the line; anywhere else in the
        // list (the space under the last row) means "at the end".
        onDragOver={(event) => {
          if (!canDrop(event)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = dragIndex !== null ? 'move' : 'copy';
          if (!(event.target as Element).closest?.('li')) setInsertAt(count);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setInsertAt(null);
        }}
        onDrop={(event) => {
          if (canDrop(event)) drop(event);
        }}
      >
      {count === 0 ? (
        <div
          className={clsx(
            'm-2 flex-1 rounded-panel border border-dashed transition-colors',
            insertAt !== null ? 'border-signal bg-signal-soft' : 'border-transparent',
          )}
        >
          <Empty icon={<ListChecks size={22} />}>
            {insertAt !== null ? t('service.dropHere') : t('service.empty')}
          </Empty>
        </div>
      ) : (
      <ol className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1.5">
        {service.cues.map((cue, index) => {
          const span = spans[index];
          const isLive =
            runningHere && playback.cueIndex >= span.start && playback.cueIndex < span.end;
          const isDone = runningHere && playback.cueIndex >= span.end;
          const nested = cue.kind === 'service';
          const inside = nested ? cueCount(cue, services) : 0;

          if (isRundownOnly(cue)) {
            return (
              <RundownOnlyRow
                key={cue.id}
                cue={cue}
                first={index === 0}
                dragging={dragIndex === index}
                lineAbove={line === index}
                lineBelow={line === count && index === count - 1}
                onDragStart={(event) => {
                  setDragIndex(index);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', cueTitle(cue));
                }}
                onDragOver={(event) => {
                  if (!canDrop(event)) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = dragIndex !== null ? 'move' : 'copy';
                  const box = event.currentTarget.getBoundingClientRect();
                  setInsertAt(event.clientY < box.top + box.height / 2 ? index : index + 1);
                }}
                onDragEnd={() => {
                  resetDrag();
                  endCueDrag();
                }}
                onEdit={() => setRewording(cue)}
                onRemove={() => removeCue(service.id, cue.id)}
              />
            );
          }

          return (
            <li
              key={cue.id}
              draggable
              onDragStart={(event) => {
                setDragIndex(index);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', cueTitle(cue));
              }}
              onDragOver={(event) => {
                if (!canDrop(event)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = dragIndex !== null ? 'move' : 'copy';
                const box = event.currentTarget.getBoundingClientRect();
                setInsertAt(event.clientY < box.top + box.height / 2 ? index : index + 1);
              }}
              onDragEnd={() => {
                resetDrag();
                endCueDrag();
              }}
              className={clsx(
                'row-in group relative flex shrink-0 items-center gap-2 rounded-control px-1.5 py-[6px] transition-colors duration-150',
                isLive && 'live-row bg-onair-soft',
                !isLive && 'hover:bg-ink-750',
                dragIndex === index && 'opacity-35',
                line === index &&
                  'before:absolute before:inset-x-2 before:top-0 before:h-[2px] before:bg-signal',
                line === count && index === count - 1 &&
                  'after:absolute after:inset-x-2 after:bottom-0 after:h-[2px] after:bg-signal',
                cue.skipped && 'opacity-45',
              )}
            >
              <GripVertical
                size={11}
                className="reveal shrink-0 cursor-grab text-bone-faint"
              />

              {/* Position column. This is a real sequence, so it is numbered —
                  and the number is replaced by state once the service runs. */}
              <span className="flex w-4 shrink-0 justify-center">
                {isLive ? (
                  <span className="ping h-2 w-2 rounded-full bg-onair text-onair" />
                ) : isDone ? (
                  <Check size={11} className="text-bone-faint" />
                ) : (
                  <span className="num text-micro text-bone-faint">{numbers[index]}</span>
                )}
              </span>

              <button
                type="button"
                // While the service is running this moves the live position;
                // otherwise it behaves like picking the item from the library,
                // so a cue row is never a dead click. A nested service opens
                // rather than being sent: it is a rundown, not a slide.
                onClick={() => {
                  if (runningHere) void playback.go(span.start, 0);
                  else if (nested) setActive(cue.ref);
                  else void sendCue(cue);
                }}
                onDoubleClick={() => void startService(service.id, index)}
                className="min-w-0 flex-1 text-left"
              >
                <p
                  className={clsx(
                    'flex items-center gap-1.5 truncate text-base',
                    // Done items step back, so the eye lands on what is
                    // live and what is still to come.
                    isLive ? 'font-semibold text-bone' : isDone ? 'text-bone-faint' : 'text-bone-soft',
                    cue.skipped && 'line-through',
                  )}
                >
                  {nested ? (
                    <CornerDownRight size={11} className="shrink-0 text-signal" />
                  ) : (
                    <KindIcon kind={cue.kind} live={isLive} />
                  )}
                  <span className="min-w-0 truncate">{cueTitle(cue)}</span>
                </p>
                {cue.note && <p className="truncate text-small text-bone-faint">{cue.note}</p>}
                {cue.kind === 'slides' && <DeckPreparing path={cue.ref} />}
              </button>

              {nested ? (
                <Chip tone={isLive ? 'live' : 'quiet'}>
                  <span className="num">{inside}</span>
                </Chip>
              ) : (
                slideBadge(cue, isLive ? playback.slideIndex : null)
              )}

              <div
                // Over the end of the row, not beside it: hidden buttons
                // that kept their room cut every title short.
                className="pointer-events-none absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5 rounded-control bg-ink-750 pl-1 opacity-0 shadow-[-10px_0_10px_var(--ink-750)] transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100"
              >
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
      )}
      </div>

      <ReceivedForDay service={service} />

      {rewording && (
        <AddItemDialog
          kind={rewording.kind === 'note' ? 'note' : 'section'}
          initial={cueTitle(rewording)}
          onClose={() => setRewording(null)}
          onDone={(value) => {
            updateCue(service.id, rewording.id, { label: value, title: undefined });
            setRewording(null);
          }}
        />
      )}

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

    </>
  );
}

/**
 * Files members sent from home for this program's date, not in it yet. They
 * wait here, under the rows, until the operator adds them: a file is never
 * put into a program on its own, because only the operator knows where it goes.
 */
function ReceivedForDay({ service }: { service: Service }) {
  const assets = useLibrary((s) => s.assets);
  const waiting = useMemo(
    () => receivedFor(service.date, assets, new Set(service.cues.map((cue) => cue.ref))),
    [service.date, service.cues, assets],
  );
  const [adding, setAdding] = useState(false);
  if (waiting.length === 0) return null;

  async function add(list: Asset[]) {
    setAdding(true);
    try {
      const cues = list.map((asset) => cueForFileNow(asset.path, asset.name));
      // The member's note says what it is for; it rides along as the row's note.
      cues.forEach((cue, i) => {
        const note = list[i]?.receivedNote;
        if (note && !cue.note) cue.note = note;
      });
      void insertCues(service.id, cues);
    } finally {
      setAdding(false);
    }
  }

  return (
    <section className="rule-t shrink-0 px-2 pb-2 pt-1.5" data-received-for-day>
      <header className="flex h-row items-center gap-2 px-1">
        <span className="label min-w-0 flex-1 truncate">
          {t('inbox.forThisDay')} · <span className="num">{waiting.length}</span>
        </span>
        {waiting.length > 1 && (
          <Button tone="quiet" size="sm" disabled={adding} onClick={() => void add(waiting)}>
            {t('inbox.addAll')}
          </Button>
        )}
      </header>
      <ul className="flex max-h-[calc(var(--row)*4)] flex-col overflow-y-auto">
        {waiting.map((asset) => {
          const Icon = asset.kind === 'video' ? Film : asset.kind === 'image' ? ImageIcon : Presentation;
          return (
            <li key={asset.id} className="flex items-center gap-2 rounded-control px-1 py-[3px] hover:bg-ink-800">
              <Icon size={12} aria-hidden className="shrink-0 text-bone-faint" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-base text-bone-soft" title={asset.path}>
                  {asset.name}
                </p>
                <p className="truncate text-small text-bone-faint">
                  {t('assets.receivedFrom')} {asset.receivedFrom}
                  {asset.receivedNote ? ` · ${asset.receivedNote}` : ''}
                </p>
              </div>
              <Button tone="outline" size="sm" icon={<Plus size={11} />} disabled={adding} onClick={() => void add([asset])}>
                {t('inbox.add')}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The same pictures as the tabs the items come from, so a row reads at a glance. */
const KIND_ICONS: Partial<Record<CueKind, LucideIcon>> = {
  hymn: ListMusic,
  bible: BookOpen,
  message: Megaphone,
  countdown: Timer,
  media: Film,
  image: ImageIcon,
  slides: Presentation,
  screen: MonitorUp,
  custom: LayoutTemplate,
};

function KindIcon({ kind, live }: { kind: CueKind; live: boolean }) {
  const Icon = KIND_ICONS[kind];
  if (!Icon) return null;
  return <Icon size={14} aria-hidden className={clsx('shrink-0', live ? 'text-onair' : 'text-bone-dim')} />;
}

/**
 * A row that is for the operator only: a header ("Escuela Sabática") or a
 * note ("El pastor anuncia la ofrenda"). Neither has a number, a state or a
 * click, because there is nothing in it to send, and playback steps over
 * both. They drag like any row, so a part of the programa moves with its header.
 */
function RundownOnlyRow({
  cue,
  first,
  dragging,
  lineAbove,
  lineBelow,
  onDragStart,
  onDragOver,
  onDragEnd,
  onEdit,
  onRemove,
}: {
  cue: Cue;
  first: boolean;
  dragging: boolean;
  lineAbove: boolean;
  lineBelow: boolean;
  onDragStart(event: React.DragEvent): void;
  onDragOver(event: React.DragEvent): void;
  onDragEnd(): void;
  onEdit(): void;
  onRemove(): void;
}) {
  const header = cue.kind === 'section';
  return (
    <li
      draggable
      data-rundown-only={cue.kind}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDoubleClick={onEdit}
      className={clsx(
        'group relative flex shrink-0 items-center gap-2 rounded-control px-1.5 hover:bg-ink-750',
        header ? (first ? 'pb-1 pt-1' : 'pb-1 pt-3') : 'py-[5px]',
        dragging && 'opacity-35',
        lineAbove && 'before:absolute before:inset-x-2 before:top-0 before:h-[2px] before:bg-signal',
        lineBelow && 'after:absolute after:inset-x-2 after:bottom-0 after:h-[2px] after:bg-signal',
      )}
    >
      <GripVertical size={11} className="reveal shrink-0 cursor-grab text-bone-faint" />
      {header ? (
        <span className="min-w-0 flex-1 border-b border-ink-600 pb-1">
          <span className="block truncate text-small font-semibold uppercase tracking-wider text-bone-dim">
            {cueTitle(cue)}
          </span>
        </span>
      ) : (
        <>
          <span className="flex w-4 shrink-0 justify-center self-start pt-[3px]">
            <StickyNote size={11} className="text-bone-faint" />
          </span>
          <p className="line-clamp-2 min-w-0 flex-1 whitespace-pre-line text-small italic leading-snug text-bone-dim">
            {cueTitle(cue)}
          </p>
        </>
      )}
      <div
                // Over the end of the row, not beside it: hidden buttons
                // that kept their room cut every title short.
                className="pointer-events-none absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5 rounded-control bg-ink-750 pl-1 opacity-0 shadow-[-10px_0_10px_var(--ink-750)] transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100"
              >
        <IconButton label={t('service.edit')} size="sm" onClick={onEdit}>
          <Pencil size={11} />
        </IconButton>
        <IconButton label={t('service.removeCue')} size="sm" tone="danger" onClick={onRemove}>
          <Trash2 size={11} />
        </IconButton>
      </div>
    </li>
  );
}

type AddKind = 'section' | 'note' | 'verses';

/** Name a header or write a note. */
function AddItemDialog({
  kind,
  initial,
  onClose,
  onDone,
}: {
  kind: Exclude<AddKind, 'verses'>;
  /** Present when editing an existing header or note. */
  initial?: string;
  onClose(): void;
  onDone(value: string): void;
}) {
  const [value, setValue] = useState(initial ?? '');
  const section = kind === 'section';
  const ready = value.trim().length > 0;
  const submit = () => {
    if (ready) onDone(section ? value.trim() : value.trim().replace(/\n{3,}/g, '\n\n'));
  };
  const editing = initial !== undefined;
  const title = {
    section: editing ? t('service.editSection') : t('service.newSection'),
    note: editing ? t('service.editNote') : t('service.newNote'),
  }[kind];

  return (
    <Dialog open onClose={onClose} title={title}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {section ? (
          <Field label={t('service.sectionName')} hint={t('service.sectionHint')}>
            <Input
              data-autofocus
              value={value}
              placeholder={t('service.sectionExample')}
              onChange={(event) => setValue(event.target.value)}
            />
          </Field>
        ) : (
          <Field
            label={t('service.noteLabel')}
            hint={t('service.noteHint')}
          >
            <Textarea
              data-autofocus
              rows={3}
              value={value}
              placeholder={t('service.noteExample')}
              onChange={(event) => setValue(event.target.value)}
            />
          </Field>
        )}
        <div className="flex justify-end gap-1.5">
          <Button tone="outline" type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button tone="solid" type="submit" disabled={!ready}>
            {editing ? t('common.save') : t('service.addItem')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** "3/9" while live, otherwise the total — only when there is more than one. */
/**
 * A presentation still rendering, under its row: the row is there the moment
 * the file is added, and this says how far along it is (or why it failed).
 */
function DeckPreparing({ path }: { path: string }) {
  const progress = useDeckProgress((s) => s[path]);
  if (!progress) return null;
  if (progress.error !== undefined) {
    return (
      <p data-deck-failed className="truncate text-small text-warn" title={progress.error}>
        {progress.error}
      </p>
    );
  }
  const known = progress.total > 0;
  const percent = known ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <span data-deck-progress className="mt-1 flex items-center gap-2">
      <span
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known ? percent : undefined}
        className="relative h-1 w-24 shrink-0 overflow-hidden rounded-full bg-ink-600"
      >
        <span
          className={clsx('absolute inset-y-0 left-0 rounded-full bg-signal', !known && 'deck-indeterminate')}
          style={known ? { width: `${Math.max(4, percent)}%` } : undefined}
        />
      </span>
      <span className="num truncate text-micro text-signal">
        {t('slides.preparing')}
        {known ? ` ${progress.done}/${progress.total}` : '…'}
      </span>
    </span>
  );
}

function slideBadge(cue: Cue, slideIndex: number | null) {
  const total = estimateSlideCount(cue);
  if (total <= 1) return null;
  return (
    <Chip tone={slideIndex === null ? 'quiet' : 'live'}>
      <span className="num">{slideIndex === null ? total : `${slideIndex + 1}/${total}`}</span>
    </Chip>
  );
}

/** The folders from the top down to `id`, so the trail can be walked back. */
function pathOf(id: string | null, folders: ServiceFolder[]): ServiceFolder[] {
  const out: ServiceFolder[] = [];
  const seen = new Set<string>();
  let walk = id;
  while (walk && !seen.has(walk)) {
    seen.add(walk);
    const folder = folders.find((item) => item.id === walk);
    if (!folder) break;
    out.unshift(folder);
    walk = folder.parentId;
  }
  return out;
}

/** Everything filed under a folder, at any depth. */
function countIn(id: string, folders: ServiceFolder[], services: Service[]): number {
  const children = folders.filter((folder) => (folder.parentId ?? null) === id);
  return (
    services.filter((service) => !service.archived && (service.folderId ?? null) === id).length +
    children.reduce((sum, folder) => sum + countIn(folder.id, folders, services), 0)
  );
}

function byUpdatedDesc(a: Service, b: Service): number {
  return b.updatedAt.localeCompare(a.updatedAt);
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
  const [background, setBackground] = useState(service.backgroundId ?? '');
  const backgrounds = useLibrary((s) => s.assets).filter(
    (asset) => asset.kind === 'image' || asset.kind === 'video',
  );

  useEffect(() => {
    if (!open) return;
    setDate(service.date ?? '');
    setTime(service.time ?? '');
    setNotes(service.notes ?? '');
    setBackground(service.backgroundId ?? '');
  }, [open, service.date, service.time, service.notes, service.backgroundId]);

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
        <Field label={t('service.background')} hint={t('service.backgroundHint')}>
          <Select value={background} onChange={(event) => setBackground(event.target.value)}>
            <option value="">{t('service.backgroundHouse')}</option>
            {backgrounds.map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.name}
              </option>
            ))}
          </Select>
        </Field>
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
                backgroundId: background || undefined,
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
