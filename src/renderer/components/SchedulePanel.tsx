import { useState, useRef, useEffect } from 'react';
import { useViews } from '../context/ViewsContext';
import { useSettings } from '../context/SettingsContext';
import { hymnal, buildSlideSequence } from '../data/hymnal';
import { flyTo } from '../utils/flyTo';
import { tr } from '../utils/i18n';
import ImportModal from './ImportModal';
import type { ViewItem, ViewStatus } from '../data/views';
import {
  FaPlus,
  FaGripVertical,
  FaMusic,
  FaBookBible,
  FaFilm,
  FaBullhorn,
  FaClock,
  FaImage,
  FaXmark,
  FaLayerGroup,
  FaThumbtack,
  FaLock,
  FaLockOpen,
  FaCopy,
  FaPen,
  FaBoxArchive,
  FaTrash,
  FaTrashArrowUp,
  FaEllipsisVertical,
  FaChevronLeft,
  FaChevronDown,
  FaPlay,
} from 'react-icons/fa6';

// ── Types ──────────────────────────────────────────────────────────────────

type ServiceSection = 'active' | 'archived' | 'trash';

const TYPE_ICONS: Record<string, typeof FaMusic> = {
  hymn: FaMusic, bible: FaBookBible, media: FaFilm,
  message: FaBullhorn, countdown: FaClock, background: FaImage,
};
const TYPE_COLORS: Record<string, string> = {
  hymn: 'text-purple-400', bible: 'text-amber-400', media: 'text-blue-400',
  message: 'text-emerald-400', countdown: 'text-orange-400', background: 'text-pink-400',
};

function slideCount(item: ViewItem): number {
  if (item.type === 'hymn') {
    const h = hymnal.find((h) => h.number === parseInt(item.ref, 10));
    return h ? buildSlideSequence(h).length : 1;
  }
  return 1;
}

// ── SchedulePanel ──────────────────────────────────────────────────────────

export default function SchedulePanel() {
  const {
    views, activeViewId, isLive, isPaused,
    currentItemIndex, subIndex, completedItemIds,
    openView, createView, removeItem, moveItem, addItem,
    goToItem, goLive,
    activeViews, archivedViews, deletedViews,
    softDeleteView, restoreView, permanentDeleteView,
    archiveView, unarchiveView, renameView, duplicateView,
    togglePin, toggleLock,
    reorderActiveViews,
  } = useViews();
  const { settings } = useSettings();
  const lang = settings.appLanguage;

  // Service list state
  const [section, setSection] = useState<ServiceSection>('active');
  const [showNewView, setShowNewView] = useState(false);
  const [newViewName, setNewViewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [drillView, setDrillView] = useState<'list' | 'detail'>('list'); // programs list ↔ open program's items
  const [showSwitcher, setShowSwitcher] = useState(false); // quick program switcher in the detail header

  // Item list state
  const [showImport, setShowImport] = useState(false);
  const [dragInsertIdx, setDragInsertIdx] = useState<number | null>(null);
  const [externalDragOver, setExternalDragOver] = useState(false);
  const dragItemRef = useRef<number | null>(null);

  // Service list drag-to-reorder
  const serviceDragIdRef = useRef<string | null>(null);
  const [serviceDragInsertId, setServiceDragInsertId] = useState<string | null>(null);

  // Live "flow": the queue scrolls so completed items tuck above the fold and the
  // current item rises toward Output. Refs let us scroll/animate on advance.
  const itemScrollRef = useRef<HTMLDivElement>(null);
  const currentRowRef = useRef<HTMLDivElement>(null);

  const view = views.find((v) => v.id === activeViewId) ?? null;
  const visibleItems = view ? view.items.filter((i) => !i.hidden && !i.deleted) : [];

  // Close ⋯ menu on outside click
  useEffect(() => {
    if (!openMenuId) return;
    const h = () => setOpenMenuId(null);
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, [openMenuId]);

  // Close the program switcher on outside click
  useEffect(() => {
    if (!showSwitcher) return;
    const h = () => setShowSwitcher(false);
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, [showSwitcher]);

  // Always surface the live program's rundown (the detail view) when going live.
  useEffect(() => {
    if (isLive) setDrillView('detail');
  }, [isLive]);

  // On each item advance: tuck completed items above the fold (current item rises
  // to the top, scroll up to see what's done) and fly a ghost of the now-live item
  // up into the Output monitor — the "flows to air" cue.
  useEffect(() => {
    if (!isLive || currentItemIndex < 0 || drillView !== 'detail') return;
    const row = currentRowRef.current;
    if (!row) return;
    row.scrollIntoView({ behavior: 'smooth', block: 'start' });
    flyTo(row, document.querySelector('[data-fly-target="output"]'));
  }, [currentItemIndex, isLive, drillView]);

  // ── Service creation ──────────────────────────────────────────────────────
  const handleCreate = () => {
    const name = newViewName.trim() || `${tr('schedule.program', lang)} ${new Date().toLocaleDateString()}`;
    createView(name);
    setNewViewName('');
    setShowNewView(false);
    setDrillView('detail'); // jump straight into the new program so items can be added
  };

  const commitRename = (id: string) => {
    if (renameText.trim()) renameView(id, renameText.trim());
    setRenamingId(null);
  };

  // ── Internal drag (item reorder) ─────────────────────────────────────────
  const handleItemDragStart = (idx: number) => { dragItemRef.current = idx; };

  const handleItemDragOver = (e: React.DragEvent, idx: number) => {
    if (e.dataTransfer.types.includes('application/vea-item')) return;
    e.preventDefault();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    setDragInsertIdx(e.clientY < midY ? idx : idx + 1);
  };

  const handleItemDrop = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    const fromIdx = dragItemRef.current;
    if (fromIdx !== null && view && dragInsertIdx !== null) {
      const toIdx = dragInsertIdx > fromIdx ? dragInsertIdx - 1 : dragInsertIdx;
      if (toIdx !== fromIdx) {
        const globalFrom = view.items.findIndex((i) => i.id === visibleItems[fromIdx]?.id);
        const globalTo   = view.items.findIndex((i) => i.id === visibleItems[toIdx]?.id);
        if (globalFrom >= 0 && globalTo >= 0) moveItem(view.id, globalFrom, globalTo);
      }
    }
    dragItemRef.current = null;
    setDragInsertIdx(null);
  };

  const handleItemDragEnd = () => { dragItemRef.current = null; setDragInsertIdx(null); };

  // ── External drag (from library) ─────────────────────────────────────────
  const handleExternalDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('application/vea-item')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setExternalDragOver(true);
  };
  const handleExternalDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setExternalDragOver(false);
    try {
      const item = JSON.parse(e.dataTransfer.getData('application/vea-item')) as Omit<ViewItem, 'id'>;
      // If no service is selected, start one automatically so ad-hoc drops always work.
      const viewId = activeViewId ?? createView(`${tr('schedule.program', lang)} ${new Date().toLocaleDateString()}`);
      addItem(viewId, item);
      setDrillView('detail');
    } catch { /* ignore */ }
  };

  // Determine which service list to show
  const sectionViews =
    section === 'active' ? activeViews :
    section === 'archived' ? archivedViews : deletedViews;

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {/* ── LIST VIEW: every program ── */}
      {drillView === 'list' && (
      <div className="flex min-h-0 flex-1 flex-col">
        {/* Section header */}
        <div className="flex items-center gap-1.5 px-3 py-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-vea-muted/70">{tr('schedule.programs', lang)}</span>
          <span className="rounded-full bg-vea-bg px-1.5 py-0.5 text-[10px] font-medium text-vea-muted/50">{activeViews.length}</span>
          <div className="flex-1" />
          {/* Section toggles + new */}
          <div className="flex items-center gap-0.5">
            {([
              { id: 'active' as ServiceSection, label: tr('schedule.programs', lang), Icon: FaLayerGroup },
              { id: 'archived' as ServiceSection, label: tr('schedule.archive', lang), Icon: FaBoxArchive },
              { id: 'trash' as ServiceSection, label: tr('schedule.trash', lang), Icon: FaTrash },
            ]).map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setSection(id)}
                title={label}
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                  section === id ? 'bg-vea-accent/15 text-vea-accent' : 'text-vea-muted/50 hover:bg-vea-border/30 hover:text-vea-muted'
                }`}
              >
                <Icon size={11} />
              </button>
            ))}
            <button
              onClick={() => { setSection('active'); setShowNewView(true); }}
              title={tr('schedule.newProgram', lang)}
              className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-lg bg-vea-accent text-white transition-colors hover:bg-vea-accent-hover"
            >
              <FaPlus size={10} />
            </button>
          </div>
        </div>

        {/* Inline new-program form */}
        {showNewView && (
          <div className="border-b border-vea-border bg-vea-accent/5 p-2">
            <input
              autoFocus
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreate();
                if (e.key === 'Escape') { setShowNewView(false); setNewViewName(''); }
              }}
              placeholder={tr('schedule.programName', lang)}
              className="mb-1.5 w-full rounded border border-vea-border bg-vea-bg px-2 py-1 text-[11px] text-vea-text outline-none focus:border-vea-accent"
            />
            <div className="flex gap-1">
              <button onClick={handleCreate} className="flex-1 rounded bg-vea-accent py-1 text-[10px] font-medium text-white hover:bg-vea-accent-hover">
                {tr('common.create', lang)}
              </button>
              <button onClick={() => { setShowNewView(false); setNewViewName(''); }} className="rounded p-1 text-vea-muted hover:text-vea-text">
                <FaXmark size={9} />
              </button>
            </div>
          </div>
        )}

        {/* Program rows — fill the pane */}
        <div className="min-h-0 flex-1 overflow-y-auto" onClick={() => setOpenMenuId(null)}>
          {sectionViews.length === 0 && (
            <div className="p-3 text-center">
              <FaLayerGroup className="mx-auto mb-2 text-xl text-vea-muted/20" />
              <p className="text-[10px] text-vea-muted/40">
                {section === 'active' ? tr('schedule.noPrograms', lang) : section === 'archived' ? tr('schedule.nothingArchived', lang) : tr('schedule.trashEmpty', lang)}
              </p>
            </div>
          )}

          {sectionViews.map((v) => {
            const isSelected = activeViewId === v.id;
            const isThisLive = isLive && activeViewId === v.id;
            const isRenaming = renamingId === v.id;
            const itemCount = v.items.filter((i) => !i.hidden && !i.deleted).length;
            const showInsertBefore = section === 'active' && serviceDragInsertId === v.id;

            return (
              <div key={v.id}>
                {/* Drag insertion line */}
                {showInsertBefore && (
                  <div className="mx-2 h-0.5 rounded-full bg-vea-accent shadow-sm" />
                )}
              <div className={`group relative ${isThisLive ? 'bg-red-500/10' : isSelected ? 'bg-vea-accent/10' : 'hover:bg-vea-border/20'}`}>
                {/* Left accent bar */}
                {(isSelected || isThisLive) && <span className={`absolute left-0 top-0 h-full w-[3px] rounded-r ${isThisLive ? 'bg-red-400' : 'bg-vea-accent'}`} />}

                <div
                  draggable={section === 'active' && !isRenaming}
                  onDragStart={(e) => {
                    if (section !== 'active') return;
                    e.dataTransfer.effectAllowed = 'move';
                    serviceDragIdRef.current = v.id;
                  }}
                  onDragOver={(e) => {
                    if (!serviceDragIdRef.current || serviceDragIdRef.current === v.id) return;
                    e.preventDefault();
                    setServiceDragInsertId(v.id);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (serviceDragIdRef.current && serviceDragIdRef.current !== v.id) {
                      reorderActiveViews(serviceDragIdRef.current, v.id);
                    }
                    serviceDragIdRef.current = null;
                    setServiceDragInsertId(null);
                  }}
                  onDragEnd={() => { serviceDragIdRef.current = null; setServiceDragInsertId(null); }}
                  className={`flex cursor-pointer items-center gap-2 px-3 py-2 pl-3.5 text-vea-text`}
                  onClick={() => { openView(v.id); setDrillView('detail'); }}
                  onDoubleClick={() => {
                    if (!isRenaming && section === 'active') {
                      setRenamingId(v.id);
                      setRenameText(v.name);
                    }
                  }}
                >
                  {/* Leading tile — item count, or a live pulse */}
                  <div
                    title={`${itemCount} ${itemCount === 1 ? tr('views.item', lang) : tr('views.items', lang)}`}
                    className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums transition-colors ${
                      isThisLive ? 'bg-red-500/20 text-red-400'
                        : isSelected ? 'bg-vea-accent/20 text-vea-accent'
                        : itemCount > 0 ? 'bg-vea-bg text-vea-muted/70'
                        : 'bg-vea-bg text-vea-muted/30'
                    }`}
                  >
                    {isThisLive ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" /> : itemCount}
                  </div>

                  {isRenaming ? (
                    <input
                      autoFocus
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(v.id);
                        if (e.key === 'Escape') setRenamingId(null);
                      }}
                      onBlur={() => commitRename(v.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="min-w-0 flex-1 rounded border border-vea-accent bg-vea-bg px-1 py-0.5 text-[11px] text-vea-text outline-none"
                    />
                  ) : (
                    <span className="flex min-w-0 flex-1 items-center gap-1.5">
                      {v.pinned && <FaThumbtack className="flex-shrink-0 text-[8px] text-vea-accent/60" />}
                      <span className={`truncate text-sm leading-tight ${isSelected || isThisLive ? 'font-semibold' : 'font-medium'}`}>{v.name}</span>
                      {v.locked && <FaLock className="flex-shrink-0 text-[8px] text-amber-400/60" />}
                      {isThisLive && <span className="flex-shrink-0 rounded-full bg-red-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-red-400">{tr('common.live', lang)}</span>}
                    </span>
                  )}

                  {/* ⋯ menu button */}
                  {!isRenaming && (
                    <div className="relative flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => setOpenMenuId(openMenuId === v.id ? null : v.id)}
                        className="rounded p-0.5 text-vea-muted/30 opacity-0 transition-opacity hover:text-vea-muted group-hover:opacity-100"
                      >
                        <FaEllipsisVertical size={10} />
                      </button>

                      {openMenuId === v.id && (
                        <div className="absolute right-0 top-full z-30 mt-0.5 w-40 overflow-hidden rounded-xl border border-vea-border bg-vea-surface shadow-xl">
                          {section === 'active' && (
                            <>
                              <button onClick={() => { setRenamingId(v.id); setRenameText(v.name); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-vea-text hover:bg-vea-border/30">
                                <FaPen size={10} className="text-vea-muted" /> {tr('common.rename', lang)}
                              </button>
                              <button onClick={() => { duplicateView(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-vea-text hover:bg-vea-border/30">
                                <FaCopy size={10} className="text-vea-muted" /> {tr('views.duplicate', lang)}
                              </button>
                              <button onClick={() => { togglePin(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-vea-text hover:bg-vea-border/30">
                                <FaThumbtack size={10} className="text-vea-muted" />
                                {v.pinned ? tr('views.unpin', lang) : tr('schedule.pinTop', lang)}
                              </button>
                              <button onClick={() => { toggleLock(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-vea-text hover:bg-vea-border/30">
                                {v.locked
                                  ? <><FaLockOpen size={10} className="text-amber-400" /> {tr('views.unlock', lang)}</>
                                  : <><FaLock size={10} className="text-vea-muted" /> {tr('views.lock', lang)}</>}
                              </button>
                              <button onClick={() => { archiveView(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-vea-text hover:bg-vea-border/30">
                                <FaBoxArchive size={10} className="text-vea-muted" /> {tr('schedule.archiveAction', lang)}
                              </button>
                              <div className="mx-2 border-t border-vea-border" />
                              <button onClick={() => { softDeleteView(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-red-400 hover:bg-red-500/10">
                                <FaTrash size={10} /> {tr('schedule.moveToTrash', lang)}
                              </button>
                            </>
                          )}
                          {section === 'archived' && (
                            <>
                              <button onClick={() => { unarchiveView(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-vea-text hover:bg-vea-border/30">
                                <FaTrashArrowUp size={10} className="text-vea-muted" /> {tr('views.restore', lang)}
                              </button>
                              <button onClick={() => { softDeleteView(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-red-400 hover:bg-red-500/10">
                                <FaTrash size={10} /> {tr('schedule.moveToTrash', lang)}
                              </button>
                            </>
                          )}
                          {section === 'trash' && (
                            <>
                              <button onClick={() => { restoreView(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-vea-text hover:bg-vea-border/30">
                                <FaTrashArrowUp size={10} className="text-vea-muted" /> {tr('views.restore', lang)}
                              </button>
                              {deleteConfirmId === v.id ? (
                                <div className="flex gap-1 px-2 pb-2">
                                  <button onClick={() => { permanentDeleteView(v.id); setOpenMenuId(null); setDeleteConfirmId(null); }}
                                    className="flex-1 rounded bg-red-500 py-1 text-[10px] text-white hover:bg-red-600">
                                    {tr('schedule.deleteForever', lang)}
                                  </button>
                                  <button onClick={() => setDeleteConfirmId(null)}
                                    className="rounded border border-vea-border px-2 py-1 text-[10px] text-vea-muted">
                                    {tr('common.cancel', lang)}
                                  </button>
                                </div>
                              ) : (
                                <button onClick={() => setDeleteConfirmId(v.id)}
                                  className="flex w-full items-center gap-2 px-3 py-2 text-xs text-red-400 hover:bg-red-500/10">
                                  <FaXmark size={10} /> {tr('schedule.deleteForever', lang)}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
              </div>
            );
          })}
        </div>
      </div>
      )}{/* /LIST VIEW */}

      {/* ── DETAIL VIEW: the open program's items ── */}
      {drillView === 'detail' && view && (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">

        {/* Detail header — back to the program list + quick program switcher */}
        <div className="flex items-center gap-1.5 border-b border-vea-border/60 px-2 py-2">
          <button
            onClick={() => setDrillView('list')}
            title={tr('schedule.programs', lang)}
            className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-lg text-vea-muted/70 transition-colors hover:bg-vea-border/30 hover:text-vea-text"
          >
            <FaChevronLeft size={12} />
          </button>
          {/* Quick switcher — jump between programs without going back to the list */}
          <div className="relative min-w-0 flex-1" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setShowSwitcher((s) => !s)}
              title={tr('schedule.switchProgram', lang)}
              className="flex min-w-0 max-w-full items-center gap-1.5 rounded-lg px-1.5 py-1 transition-colors hover:bg-vea-border/30"
            >
              <FaLayerGroup className="flex-shrink-0 text-vea-accent" size={11} />
              <span className="truncate text-sm font-semibold text-vea-text">{view.name}</span>
              <FaChevronDown size={9} className="flex-shrink-0 text-vea-muted/50" />
            </button>
            {showSwitcher && (
              <div className="absolute left-0 top-full z-30 mt-0.5 max-h-72 w-60 overflow-y-auto rounded-xl border border-vea-border bg-vea-surface shadow-xl">
                {activeViews.map((v) => {
                  const count = v.items.filter((i) => !i.hidden && !i.deleted).length;
                  const thisLive = isLive && activeViewId === v.id;
                  return (
                    <button
                      key={v.id}
                      onClick={() => { openView(v.id); setShowSwitcher(false); }}
                      className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-vea-border/30 ${
                        activeViewId === v.id ? 'text-vea-accent' : 'text-vea-text'
                      }`}
                    >
                      <span className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded text-[10px] font-bold tabular-nums ${
                        thisLive ? 'bg-red-500/20 text-red-400' : 'bg-vea-bg text-vea-muted/70'
                      }`}>{count}</span>
                      <span className="truncate font-medium">{v.name}</span>
                      {thisLive && <span className="ml-auto h-1.5 w-1.5 flex-shrink-0 animate-pulse rounded-full bg-red-400" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {isLive && (
            <span className="flex flex-shrink-0 items-center gap-1 text-[10px] font-bold text-red-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" /> {tr('common.live', lang)}
            </span>
          )}
          <span className="flex-shrink-0 text-[11px] text-vea-muted/50">
            {visibleItems.length} {visibleItems.length === 1 ? tr('views.item', lang) : tr('views.items', lang)}
          </span>
        </div>

        {/* Drop zone overlay */}
        <div
          className={`relative flex min-h-0 flex-1 flex-col transition-colors ${externalDragOver ? 'bg-vea-accent/5' : ''}`}
          onDragOver={handleExternalDragOver}
          onDrop={handleExternalDrop}
          onDragLeave={() => setExternalDragOver(false)}
        >
          {externalDragOver && (
            <div className="pointer-events-none absolute inset-0 z-10 m-2 flex items-center justify-center rounded-xl border-2 border-dashed border-vea-accent/50">
              <p className="text-xs font-semibold text-vea-accent">{activeViewId ? tr('schedule.dropToAdd', lang) : tr('schedule.dropToCreate', lang)}</p>
            </div>
          )}

          {/* Empty program */}
          {visibleItems.length === 0 && !externalDragOver && (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              <p className="text-sm font-medium text-vea-text">{view.name}</p>
              <p className="text-xs text-vea-muted/60">{tr('schedule.emptyDesc', lang)}</p>
            </div>
          )}

          {/* Item list */}
          {view && visibleItems.length > 0 && (
            <div ref={itemScrollRef} className="flex-1 overflow-y-auto p-2">
              {visibleItems.map((item, idx) => {
                const isCurrent   = isLive && currentItemIndex === idx;
                const isCompleted = completedItemIds.has(item.id);
                const count = slideCount(item);
                const Icon  = TYPE_ICONS[item.type] ?? FaFilm;
                const color = TYPE_COLORS[item.type] ?? 'text-vea-muted';
                const label = item.displayName || item.label;
                // Show insertion line above this item
                const showLineBefore = dragInsertIdx === idx;
                // Show insertion line after last item
                const showLineAfter  = idx === visibleItems.length - 1 && dragInsertIdx === visibleItems.length;

                return (
                  <div key={item.id}>
                    {/* Insertion line — before */}
                    {showLineBefore && (
                      <div className="mx-1 my-0.5 h-0.5 rounded-full bg-vea-accent shadow-sm shadow-vea-accent/40" />
                    )}

                    <div
                      ref={isCurrent ? currentRowRef : undefined}
                      draggable={!isLive}
                      onDragStart={(e) => {
                        if (e.dataTransfer.types.includes('application/vea-item')) return;
                        e.dataTransfer.effectAllowed = 'move';
                        handleItemDragStart(idx);
                      }}
                      onDragOver={(e) => handleItemDragOver(e, idx)}
                      onDrop={(e) => handleItemDrop(e, idx)}
                      onDragEnd={handleItemDragEnd}
                      onClick={() => { if (isLive) goToItem(idx); }}
                      onDoubleClick={() => { if (!isLive && view) { goLive(idx); } }}
                      title={isLive ? tr('schedule.jumpHint', lang) : tr('schedule.goLiveHint', lang)}
                      className={`group flex items-center gap-2 rounded-lg border px-2 transition-all ${
                        isCurrent
                          ? 'border-vea-accent/40 bg-vea-accent/10 py-1.5'
                          : isCompleted
                          ? 'border-transparent py-1 opacity-30'
                          : 'border-transparent py-1.5 hover:bg-vea-border/20'
                      } cursor-pointer`}
                    >
                      {/* Position / live indicator */}
                      <span className="flex w-4 flex-shrink-0 items-center justify-center">
                        {isLive ? (
                          isCurrent
                            ? <span className="h-2 w-2 animate-pulse rounded-full bg-red-400" />
                            : <span className="text-xs font-medium text-vea-muted/35">{idx + 1}</span>
                        ) : (
                          <FaGripVertical className="cursor-grab text-[10px] text-vea-muted/20 transition-opacity group-hover:text-vea-muted/60" />
                        )}
                      </span>

                      <Icon className={`flex-shrink-0 text-[11px] ${color}`} />

                      {/* Single-line label */}
                      <p className="min-w-0 flex-1 truncate text-sm font-medium leading-tight text-vea-text">{label}</p>

                      {/* Trailing meta — live/paused status, else slide count */}
                      {isCurrent && !isPaused ? (
                        <span className="flex-shrink-0 text-[10px] font-bold text-red-400">
                          {tr('common.live', lang)}{count > 1 ? ` ${subIndex + 1}/${count}` : ''}
                        </span>
                      ) : isCurrent && isPaused ? (
                        <span className="flex-shrink-0 text-[10px] font-bold text-amber-400">{tr('common.paused', lang)}</span>
                      ) : count > 1 ? (
                        <span className="flex-shrink-0 text-[10px] tabular-nums text-vea-muted/35">{count}</span>
                      ) : null}

                      {/* Remove button — always slightly visible */}
                      {!isLive && (
                        <button
                          onClick={(e) => { e.stopPropagation(); removeItem(view.id, item.id); }}
                          title={tr('schedule.remove', lang)}
                          className="flex-shrink-0 rounded p-1 text-vea-muted/30 transition-colors hover:bg-red-500/20 hover:text-red-400 group-hover:text-vea-muted/60"
                        >
                          <FaXmark size={10} />
                        </button>
                      )}
                    </div>

                    {/* Insertion line — after last item */}
                    {showLineAfter && (
                      <div className="mx-1 my-0.5 h-0.5 rounded-full bg-vea-accent shadow-sm shadow-vea-accent/40" />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Go Live footer (live playback then runs from the bottom transport bar) ── */}
        {visibleItems.length > 0 && !isLive && (
          <div className="flex flex-shrink-0 items-center gap-3 border-t border-vea-border px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-vea-text">{view.name}</p>
              <p className="text-[10px] text-vea-muted/50">
                {visibleItems.length} {visibleItems.length === 1 ? `${tr('views.item', lang)} ${tr('schedule.itemReady', lang)}` : `${tr('views.items', lang)} ${tr('schedule.itemsReady', lang)}`}
              </p>
            </div>
            <button
              onClick={() => goLive()}
              className="flex flex-shrink-0 items-center gap-2 rounded-lg bg-vea-accent px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-vea-accent/25 transition-colors hover:bg-vea-accent-hover"
            >
              <FaPlay size={11} /> {tr('control.goLive', lang)}
            </button>
          </div>
        )}
      </div>
      )}{/* /DETAIL VIEW */}

      {showImport && view && (
        <ImportModal viewId={view.id} onClose={() => setShowImport(false)} />
      )}
    </div>
  );
}
