import { useState, useRef, useEffect } from 'react';
import { useViews } from '../context/ViewsContext';
import { useSettings } from '../context/SettingsContext';
import { onPresentationEvent, sendToScreen } from '../utils/presentationBus';
import { hymnal, buildSlideSequence } from '../data/hymnal';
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
  FaChevronRight,
  FaChevronDown,
  FaPlay,
  FaPause,
  FaStop,
  FaCheck,
  FaRotateLeft,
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
    views, groups, activeViewId, isLive, isPaused,
    currentItemIndex, subIndex, completedItemIds,
    openView, createView, removeItem, moveItem, addItem,
    goToItem, goLive, stopLive, pauseLive, resumeLive, goNext, goPrevious,
    activeViews, archivedViews, deletedViews,
    softDeleteView, restoreView, permanentDeleteView,
    archiveView, unarchiveView, renameView, duplicateView,
    togglePin, toggleLock, getSubSlideCount,
    createGroup, deleteGroup, reorderActiveViews,
  } = useViews();
  const { settings } = useSettings();

  // Service list state
  const [section, setSection] = useState<ServiceSection>('active');
  const [showNewView, setShowNewView] = useState(false);
  const [newViewName, setNewViewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [showServiceMenu, setShowServiceMenu] = useState(false); // service-selector dropdown

  // Item list state
  const [showImport, setShowImport] = useState(false);
  const [dragInsertIdx, setDragInsertIdx] = useState<number | null>(null);
  const [externalDragOver, setExternalDragOver] = useState(false);
  const dragItemRef = useRef<number | null>(null);
  const isGoingLiveRef = useRef(false);

  // Service list drag-to-reorder
  const serviceDragIdRef = useRef<string | null>(null);
  const [serviceDragInsertId, setServiceDragInsertId] = useState<string | null>(null);

  // On-demand presentation tracking (when not in a service)
  const [onDemandActive, setOnDemandActive] = useState(false);
  const [onDemandType, setOnDemandType] = useState<string | null>(null);

  // Hymn playback state from HymnalPanel broadcast
  const [hymnState, setHymnState] = useState<{
    hymnNumber: number;
    hymnTitle: string;
    slideIndex: number;
    slideTotal: number;
    slideName: string;
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    hasAudio: boolean;
    sectionMarkers?: { label: string; slideIndex: number; type: 'stanza' | 'chorus' }[];
  } | null>(null);

  const view = views.find((v) => v.id === activeViewId) ?? null;
  const visibleItems = view ? view.items.filter((i) => !i.hidden && !i.deleted) : [];
  const totalSub = (currentItemIndex >= 0 && visibleItems[currentItemIndex])
    ? getSubSlideCount(visibleItems[currentItemIndex])
    : 1;
  const isFirstSlide = currentItemIndex <= 0 && subIndex <= 0;
  const isLastSlide  = currentItemIndex >= visibleItems.length - 1 && subIndex >= totalSub - 1;

  // Close ⋯ menu on outside click
  useEffect(() => {
    if (!openMenuId) return;
    const h = () => setOpenMenuId(null);
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, [openMenuId]);

  // Close the service-selector dropdown on outside click
  useEffect(() => {
    if (!showServiceMenu) return;
    const h = () => { setShowServiceMenu(false); setOpenMenuId(null); };
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, [showServiceMenu]);

  // Track on-demand presentations (from panels, outside of a service)
  useEffect(() => {
    return onPresentationEvent((event) => {
      if (event.type === 'bible-browse' || event.type === 'settings') return;
      if (event.type === 'clear') { setOnDemandActive(false); setOnDemandType(null); return; }
      setOnDemandActive(true);
      setOnDemandType(event.type);
    });
  }, []);

  // Subscribe to hymn playback state from HymnalPanel
  useEffect(() => {
    const handler = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d.hymnNumber === null) {
        setHymnState(null);
      } else {
        setHymnState({
          hymnNumber: d.hymnNumber,
          hymnTitle: d.hymnTitle,
          slideIndex: d.slideIndex,
          slideTotal: d.slideTotal,
          slideName: d.slideName,
          isPlaying: d.isPlaying,
          currentTime: d.currentTime,
          duration: d.duration,
          hasAudio: d.hasAudio,
          sectionMarkers: d.sectionMarkers,
        });
      }
    };
    window.addEventListener('vea:hymn-state', handler);
    return () => window.removeEventListener('vea:hymn-state', handler);
  }, []);

  const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // ── Service creation ──────────────────────────────────────────────────────
  const handleCreate = () => {
    const name = newViewName.trim() || `Schedule ${new Date().toLocaleDateString()}`;
    createView(name);
    setNewViewName('');
    setShowNewView(false);
    setShowServiceMenu(false);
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
      const viewId = activeViewId ?? createView(`Programa ${new Date().toLocaleDateString()}`);
      addItem(viewId, item);
    } catch { /* ignore */ }
  };

  // ── Live controls ─────────────────────────────────────────────────────────
  const handleGoLive = () => {
    if (isGoingLiveRef.current) return;
    isGoingLiveRef.current = true;
    goLive();
    setTimeout(() => { isGoingLiveRef.current = false; }, 400);
  };

  // Determine which service list to show
  const sectionViews =
    section === 'active' ? activeViews :
    section === 'archived' ? archivedViews : deletedViews;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col border-t border-vea-border">
      {/* ── Service selector header ── */}
      <div className="flex items-center gap-2 border-b border-vea-border px-3 py-2">
        <button
          onClick={(e) => { e.stopPropagation(); setShowServiceMenu((s) => !s); }}
          className="flex min-w-0 max-w-[55%] items-center gap-2 rounded-lg border border-vea-border bg-vea-bg px-3 py-1.5 text-sm hover:border-vea-accent/40"
        >
          <FaLayerGroup className="flex-shrink-0 text-vea-accent" size={12} />
          <span className="truncate font-medium text-vea-text">{view ? view.name : 'Sin programa'}</span>
          <FaChevronDown size={9} className={`flex-shrink-0 text-vea-muted/60 transition-transform ${showServiceMenu ? 'rotate-180' : ''}`} />
        </button>
        {view && (
          isLive
            ? <span className="flex items-center gap-1 text-[10px] font-bold text-red-400"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" /> EN VIVO</span>
            : <span className="text-[11px] text-vea-muted/50">{visibleItems.length} {visibleItems.length === 1 ? 'item' : 'items'}</span>
        )}
        <div className="flex-1" />
        <button
          onClick={(e) => { e.stopPropagation(); setSection('active'); setShowServiceMenu(true); setShowNewView(true); }}
          title="Nuevo servicio"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-vea-border text-vea-muted hover:border-vea-accent/40 hover:text-vea-accent"
        >
          <FaPlus size={11} />
        </button>

        {/* Service overlay — bounded by the panel, scrolls internally (no clipping) */}
        {showServiceMenu && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-40 flex flex-col overflow-hidden bg-vea-surface"
          >

        {/* Overlay header */}
        <div className="flex items-center gap-2 border-b border-vea-border px-3 py-2">
          <span className="text-sm font-semibold text-vea-text">Programas</span>
          <div className="flex-1" />
          {section === 'active' && (
            <button
              onClick={() => setShowNewView((s) => !s)}
              title="Nuevo programa"
              className="flex h-7 items-center gap-1.5 rounded-lg bg-vea-accent px-2.5 text-xs font-semibold text-white hover:bg-vea-accent-hover"
            >
              <FaPlus size={9} /> Nuevo
            </button>
          )}
          <button onClick={() => setShowServiceMenu(false)} title="Cerrar" className="rounded-lg p-1.5 text-vea-muted hover:bg-vea-border/30 hover:text-vea-text">
            <FaXmark size={13} />
          </button>
        </div>

        {/* Section tabs (icons) */}
        <div className="flex items-center gap-1 border-b border-vea-border px-2 py-1.5">
          {([
            { id: 'active' as ServiceSection, label: 'Programas', Icon: FaLayerGroup },
            { id: 'archived' as ServiceSection, label: 'Archivo', Icon: FaBoxArchive },
            { id: 'trash' as ServiceSection, label: 'Papelera', Icon: FaTrash },
          ]).map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => setSection(id)}
              title={label}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                section === id
                  ? 'bg-vea-accent/15 text-vea-accent'
                  : 'text-vea-muted/60 hover:bg-vea-border/30 hover:text-vea-muted'
              }`}
            >
              <Icon size={11} /> {label}
            </button>
          ))}
        </div>

        {/* Inline new-service form */}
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
              placeholder="Schedule name…"
              className="mb-1.5 w-full rounded border border-vea-border bg-vea-bg px-2 py-1 text-[11px] text-vea-text outline-none focus:border-vea-accent"
            />
            <div className="flex gap-1">
              <button onClick={handleCreate} className="flex-1 rounded bg-vea-accent py-1 text-[10px] font-medium text-white hover:bg-vea-accent-hover">
                Create
              </button>
              <button onClick={() => { setShowNewView(false); setNewViewName(''); }} className="rounded p-1 text-vea-muted hover:text-vea-text">
                <FaXmark size={9} />
              </button>
            </div>
          </div>
        )}

        {/* Service rows */}
        <div className="flex-1 overflow-y-auto" onClick={() => setOpenMenuId(null)}>
          {sectionViews.length === 0 && (
            <div className="p-3 text-center">
              <FaLayerGroup className="mx-auto mb-2 text-xl text-vea-muted/20" />
              <p className="text-[10px] text-vea-muted/40">
                {section === 'active' ? 'No schedules' : section === 'archived' ? 'Nothing archived' : 'Trash is empty'}
              </p>
            </div>
          )}

          {sectionViews.map((v) => {
            const isSelected = activeViewId === v.id;
            const isRenaming = renamingId === v.id;
            const itemCount = v.items.filter((i) => !i.hidden && !i.deleted).length;
            const showInsertBefore = section === 'active' && serviceDragInsertId === v.id;

            return (
              <div key={v.id}>
                {/* Drag insertion line */}
                {showInsertBefore && (
                  <div className="mx-2 h-0.5 rounded-full bg-vea-accent shadow-sm" />
                )}
              <div className={`group relative ${isSelected ? 'bg-vea-accent/10' : 'hover:bg-vea-border/20'}`}>
                {/* Left accent bar */}
                {isSelected && <span className="absolute left-0 top-0 h-full w-[3px] rounded-r bg-vea-accent" />}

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
                  className={`flex cursor-pointer items-start gap-1.5 px-3 py-3 pl-4 text-vea-text`}
                  onClick={() => { openView(v.id); setShowServiceMenu(false); }}
                  onDoubleClick={() => {
                    if (!isRenaming && section === 'active') {
                      setRenamingId(v.id);
                      setRenameText(v.name);
                    }
                  }}
                >
                  {v.pinned && <FaThumbtack className="mt-0.5 flex-shrink-0 text-[8px] text-vea-accent/60" />}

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
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-sm font-medium leading-tight">{v.name}</span>
                        {v.locked && <FaLock className="flex-shrink-0 text-[8px] text-amber-400/60" />}
                      </div>
                      <span className="text-[11px] text-vea-muted/40">{itemCount} {itemCount === 1 ? 'item' : 'items'}</span>
                    </div>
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
                                <FaPen size={10} className="text-vea-muted" /> Rename
                              </button>
                              <button onClick={() => { duplicateView(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-vea-text hover:bg-vea-border/30">
                                <FaCopy size={10} className="text-vea-muted" /> Duplicate
                              </button>
                              <button onClick={() => { togglePin(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-vea-text hover:bg-vea-border/30">
                                <FaThumbtack size={10} className="text-vea-muted" />
                                {v.pinned ? 'Unpin' : 'Pin to top'}
                              </button>
                              <button onClick={() => { toggleLock(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-vea-text hover:bg-vea-border/30">
                                {v.locked
                                  ? <><FaLockOpen size={10} className="text-amber-400" /> Unlock</>
                                  : <><FaLock size={10} className="text-vea-muted" /> Lock</>}
                              </button>
                              <button onClick={() => { archiveView(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-vea-text hover:bg-vea-border/30">
                                <FaBoxArchive size={10} className="text-vea-muted" /> Archive
                              </button>
                              <div className="mx-2 border-t border-vea-border" />
                              <button onClick={() => { softDeleteView(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-red-400 hover:bg-red-500/10">
                                <FaTrash size={10} /> Move to trash
                              </button>
                            </>
                          )}
                          {section === 'archived' && (
                            <>
                              <button onClick={() => { unarchiveView(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-vea-text hover:bg-vea-border/30">
                                <FaTrashArrowUp size={10} className="text-vea-muted" /> Restore
                              </button>
                              <button onClick={() => { softDeleteView(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-red-400 hover:bg-red-500/10">
                                <FaTrash size={10} /> Move to trash
                              </button>
                            </>
                          )}
                          {section === 'trash' && (
                            <>
                              <button onClick={() => { restoreView(v.id); setOpenMenuId(null); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-vea-text hover:bg-vea-border/30">
                                <FaTrashArrowUp size={10} className="text-vea-muted" /> Restore
                              </button>
                              {deleteConfirmId === v.id ? (
                                <div className="flex gap-1 px-2 pb-2">
                                  <button onClick={() => { permanentDeleteView(v.id); setOpenMenuId(null); setDeleteConfirmId(null); }}
                                    className="flex-1 rounded bg-red-500 py-1 text-[10px] text-white hover:bg-red-600">
                                    Delete forever
                                  </button>
                                  <button onClick={() => setDeleteConfirmId(null)}
                                    className="rounded border border-vea-border px-2 py-1 text-[10px] text-vea-muted">
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button onClick={() => setDeleteConfirmId(v.id)}
                                  className="flex w-full items-center gap-2 px-3 py-2 text-xs text-red-400 hover:bg-red-500/10">
                                  <FaXmark size={10} /> Delete forever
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
        )}
      </div>{/* /service selector header */}

      {/* ── Items (full width) ── */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">

        {/* Drop zone overlay */}
        <div
          className={`relative flex min-h-0 flex-1 flex-col transition-colors ${externalDragOver ? 'bg-vea-accent/5' : ''}`}
          onDragOver={handleExternalDragOver}
          onDrop={handleExternalDrop}
          onDragLeave={() => setExternalDragOver(false)}
        >
          {externalDragOver && (
            <div className="pointer-events-none absolute inset-0 z-10 m-2 flex items-center justify-center rounded-xl border-2 border-dashed border-vea-accent/50">
              <p className="text-xs font-semibold text-vea-accent">{activeViewId ? 'Soltar para agregar' : 'Soltar para crear un programa'}</p>
            </div>
          )}

          {/* No service */}
          {!view && (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <FaLayerGroup className="text-3xl text-vea-muted/20" />
              <div>
                <p className="mb-1 text-sm font-medium text-vea-text">No schedule selected</p>
                <p className="text-xs text-vea-muted/60">Pick or create one above — or drag content here to start one.</p>
              </div>
            </div>
          )}

          {/* Empty service */}
          {view && visibleItems.length === 0 && !externalDragOver && (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              <p className="text-sm font-medium text-vea-text">{view.name}</p>
              <p className="text-xs text-vea-muted/60">
                Drag items here or click <span className="font-medium text-vea-accent">+ Schedule</span> in the library.
              </p>
            </div>
          )}

          {/* Item list */}
          {view && visibleItems.length > 0 && (
            <div className="flex-1 overflow-y-auto p-2">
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
                      title={isLive ? 'Click to jump' : 'Double-click to go live from here'}
                      className={`group flex items-center gap-2 rounded-lg border px-2 py-2 transition-all ${
                        isCurrent
                          ? 'border-vea-accent/40 bg-vea-accent/10'
                          : isCompleted
                          ? 'border-transparent opacity-35'
                          : 'border-transparent hover:bg-vea-border/20'
                      } ${isLive || !isLive ? 'cursor-pointer' : ''}`}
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

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium leading-tight text-vea-text">{label}</p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span className="text-[10px] uppercase tracking-wide text-vea-muted/40">{item.type}</span>
                          {count > 1 && <span className="text-[10px] text-vea-muted/35">{count} slides</span>}
                          {isCurrent && !isPaused && (
                            <span className="text-[10px] font-bold text-red-400">
                              LIVE{count > 1 ? ` · ${subIndex + 1}/${count}` : ''}
                            </span>
                          )}
                          {isCurrent && isPaused && <span className="text-[10px] font-bold text-amber-400">PAUSED</span>}
                        </div>
                      </div>

                      {/* Remove button — always slightly visible */}
                      {!isLive && (
                        <button
                          onClick={(e) => { e.stopPropagation(); removeItem(view.id, item.id); }}
                          title="Remove"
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

      </div>{/* /items (full width) */}

      {/* ── Full-width control bar — spans service list + items ── */}
      <div className="border-t border-vea-border px-3 py-2.5">
          {/* ── On-demand: Hymn controls ── */}
          {!isLive && onDemandType === 'hymn' && hymnState && (
            <div className="space-y-2">
              {/* Title — number badge + name, matching the left pane banner */}
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-vea-accent/20 text-xs font-bold text-vea-accent">
                  {hymnState.hymnNumber}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-vea-accent">{hymnState.hymnTitle}</p>
                  <p className="text-[10px] text-vea-muted/60">{hymnState.slideName} · {hymnState.slideIndex + 1}/{hymnState.slideTotal}</p>
                </div>
                <span className="flex flex-shrink-0 items-center gap-1 text-[10px] font-bold text-red-400">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" /> LIVE
                </span>
              </div>

              {/* Audio progress */}
              {hymnState.hasAudio && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => window.dispatchEvent(new CustomEvent('vea:hymn-control', { detail: 'hymn:play-pause' }))}
                    className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-vea-accent/20 text-vea-accent hover:bg-vea-accent/30"
                  >
                    {hymnState.isPlaying ? <FaPause size={10} /> : <FaPlay size={10} />}
                  </button>
                  <div
                    className="group flex-1 cursor-pointer py-1.5"
                    title="Seek"
                    onClick={(e) => {
                      if (!(hymnState.duration > 0)) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      window.dispatchEvent(new CustomEvent('vea:hymn-control', { detail: `hymn:seek:${Math.round(frac * hymnState.duration * 1000)}` }));
                    }}
                  >
                    <div className="relative h-1.5 overflow-hidden rounded-full bg-vea-border">
                      <div className="absolute inset-y-0 left-0 rounded-full bg-vea-accent transition-[width] duration-100"
                        style={{ width: `${hymnState.duration > 0 ? Math.max(0, Math.min(100, (hymnState.currentTime / hymnState.duration) * 100)) : 0}%` }} />
                    </div>
                  </div>
                  <span className="flex-shrink-0 text-[10px] tabular-nums text-vea-muted/60">
                    {fmtTime(hymnState.currentTime)} / {fmtTime(hymnState.duration)}
                  </span>
                </div>
              )}

              {/* Section jump buttons — start of each stanza / chorus */}
              {hymnState.sectionMarkers && hymnState.sectionMarkers.length > 1 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="mr-0.5 text-[10px] uppercase tracking-wide text-vea-muted/50">Ir a</span>
                  {hymnState.sectionMarkers.map((m, mi) => {
                    const next = hymnState.sectionMarkers![mi + 1];
                    const active = hymnState.slideIndex >= m.slideIndex && (!next || hymnState.slideIndex < next.slideIndex);
                    return (
                      <button
                        key={`${m.type}-${m.slideIndex}`}
                        onClick={() => window.dispatchEvent(new CustomEvent('vea:hymn-control', { detail: `hymn:goto:${m.slideIndex}` }))}
                        title={m.type === 'chorus' ? 'Coro' : `Estrofa ${m.label}`}
                        className={`min-w-[1.6rem] rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-vea-accent bg-vea-accent text-white'
                            : m.type === 'chorus'
                            ? 'border-vea-accent/30 text-vea-accent hover:bg-vea-accent/10'
                            : 'border-vea-border text-vea-muted hover:border-vea-accent/40 hover:text-vea-text'
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Slide navigation + End button clearly placed at the right */}
              <div className="flex items-center gap-1">
                <button onClick={() => window.dispatchEvent(new CustomEvent('vea:hymn-control', { detail: 'hymn:start-over' }))}
                  className="rounded-lg border border-vea-border p-2 text-vea-muted hover:bg-vea-border/30" title="Start over">
                  <FaRotateLeft size={10} />
                </button>
                <button onClick={() => window.dispatchEvent(new CustomEvent('vea:hymn-control', { detail: 'hymn:prev' }))}
                  disabled={hymnState.slideIndex === 0}
                  className="rounded-lg border border-vea-border p-2 text-vea-muted hover:bg-vea-border/30 disabled:opacity-30">
                  <FaChevronLeft size={10} />
                </button>
                <span className="min-w-[44px] text-center text-[10px] text-vea-muted/60">
                  {hymnState.slideIndex + 1}/{hymnState.slideTotal}
                </span>
                <button onClick={() => window.dispatchEvent(new CustomEvent('vea:hymn-control', { detail: 'hymn:next' }))}
                  disabled={hymnState.slideIndex >= hymnState.slideTotal - 1}
                  className="rounded-lg border border-vea-border p-2 text-vea-muted hover:bg-vea-border/30 disabled:opacity-30">
                  <FaChevronRight size={10} />
                </button>
                <div className="flex-1" />
                {/* End — prominent but not alarming */}
                <button
                  onClick={() => { sendToScreen({ type: 'clear', data: null }); window.dispatchEvent(new CustomEvent('vea:hymn-control', { detail: 'hymn:end' })); }}
                  className="flex items-center gap-1.5 rounded-lg bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-400 transition-colors hover:bg-red-500/25"
                >
                  <FaStop size={9} /> End
                </button>
              </div>
            </div>
          )}

          {/* ── On-demand: Bible controls ── */}
          {!isLive && onDemandType === 'bible' && onDemandActive && (
            <div className="flex items-center gap-1.5">
              {/* Chapter nav */}
              <button onClick={() => window.dispatchEvent(new CustomEvent('vea:bible-control', { detail: 'bible:prev-chapter' }))}
                className="flex items-center gap-1 rounded-lg border border-vea-border px-2 py-1.5 text-[10px] text-vea-muted hover:text-vea-text">
                <FaChevronLeft size={9} /> Ch
              </button>
              {/* Verse nav */}
              <button onClick={() => window.dispatchEvent(new CustomEvent('vea:bible-control', { detail: 'bible:prev' }))}
                className="rounded-lg border border-vea-border px-2.5 py-1.5 text-[10px] text-vea-muted hover:text-vea-text">
                ← Vs
              </button>
              <span className="flex items-center gap-1 text-[10px] font-semibold text-vea-accent">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-vea-accent" />
              </span>
              <button onClick={() => window.dispatchEvent(new CustomEvent('vea:bible-control', { detail: 'bible:next' }))}
                className="rounded-lg border border-vea-border px-2.5 py-1.5 text-[10px] text-vea-muted hover:text-vea-text">
                Vs →
              </button>
              <button onClick={() => window.dispatchEvent(new CustomEvent('vea:bible-control', { detail: 'bible:next-chapter' }))}
                className="flex items-center gap-1 rounded-lg border border-vea-border px-2 py-1.5 text-[10px] text-vea-muted hover:text-vea-text">
                Ch <FaChevronRight size={9} />
              </button>
              <div className="flex-1" />
              <button
                onClick={() => { sendToScreen({ type: 'clear', data: null }); setOnDemandActive(false); setOnDemandType(null); }}
                className="flex items-center gap-1.5 rounded-lg bg-red-500/15 px-2.5 py-1.5 text-[10px] font-semibold text-red-400 hover:bg-red-500/25"
              >
                <FaStop size={8} /> End
              </button>
            </div>
          )}

          {/* ── On-demand: other content ── */}
          {!isLive && onDemandActive && onDemandType !== 'hymn' && onDemandType !== 'bible' && (
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold text-vea-accent">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-vea-accent" />
                {onDemandType ?? 'On screen'}
              </span>
              <div className="flex-1" />
              <button
                onClick={() => { sendToScreen({ type: 'clear', data: null }); setOnDemandActive(false); setOnDemandType(null); }}
                className="flex items-center gap-1 rounded-lg border border-red-500/40 px-2 py-1 text-[10px] text-red-400 hover:bg-red-500/10"
              >
                <FaStop size={8} /> Clear
              </button>
            </div>
          )}
          {isLive ? (
            <div className="flex items-center gap-1.5">
              <button
                onClick={goPrevious}
                disabled={isFirstSlide || isPaused}
                className="rounded-lg border border-vea-border p-2 text-vea-text hover:bg-vea-accent/10 disabled:opacity-30"
                title="Previous"
              >
                <FaChevronLeft size={11} />
              </button>

              <span className="min-w-[72px] text-center text-xs text-vea-muted">
                {currentItemIndex + 1}/{visibleItems.length}
                {totalSub > 1 && <span className="ml-1 text-vea-accent">· {subIndex + 1}/{totalSub}</span>}
              </span>

              <button
                onClick={goNext}
                disabled={isLastSlide || isPaused}
                className="rounded-lg border border-vea-border p-2 text-vea-text hover:bg-vea-accent/10 disabled:opacity-30"
                title="Next"
              >
                <FaChevronRight size={11} />
              </button>

              <div className="flex-1" />

              {isPaused ? (
                <button
                  onClick={resumeLive}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"
                >
                  <FaPlay size={9} /> Resume
                </button>
              ) : (
                <button
                  onClick={pauseLive}
                  className="flex items-center gap-1.5 rounded-lg border border-amber-500/50 px-3 py-1.5 text-xs font-semibold text-amber-400 hover:bg-amber-500/10"
                >
                  <FaPause size={9} /> Pause
                </button>
              )}

              <button
                onClick={stopLive}
                className="flex items-center gap-1.5 rounded-lg border border-red-500/50 px-3 py-1.5 text-xs font-semibold text-red-400 hover:bg-red-500/10"
              >
                <FaStop size={9} /> Stop
              </button>
            </div>
          ) : (
            !onDemandActive && view && visibleItems.length > 0 ? (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-medium text-vea-muted/60">{view.name}</p>
                  <p className="text-[10px] text-vea-muted/40">{visibleItems.length} items ready</p>
                </div>
                <button
                  onClick={handleGoLive}
                  className="flex flex-shrink-0 items-center gap-2 rounded-lg bg-vea-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-vea-accent-hover"
                >
                  <FaPlay size={10} /> Go Live
                </button>
              </div>
            ) : null
          )}
        </div>

      {showImport && view && (
        <ImportModal viewId={view.id} onClose={() => setShowImport(false)} />
      )}
    </div>
  );
}
