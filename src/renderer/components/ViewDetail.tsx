import { useState, useRef, useCallback, useEffect } from 'react';
import { useViews } from '../context/ViewsContext';
import { type ViewItem } from '../data/views';
import { useSettings } from '../context/SettingsContext';
import type { PresentationPayload } from '../../shared/types';
import { resolvePresentationPayload } from '../utils/presentationResolver';
import { tr } from '../utils/i18n';
import ImportModal from './ImportModal';
import {
  FaArrowLeft,
  FaTrash,
  FaPen,
  FaCheck,
  FaEye,
  FaEyeSlash,
  FaPlus,
  FaGripVertical,
  FaChevronRight,
  FaMusic,
  FaBookBible,
  FaFilm,
  FaBullhorn,
  FaClock,
  FaImage,
  FaLock,
  FaPlay,
} from 'react-icons/fa6';

const TYPE_ICONS: Record<string, typeof FaMusic> = {
  hymn: FaMusic,
  bible: FaBookBible,
  media: FaFilm,
  message: FaBullhorn,
  countdown: FaClock,
  background: FaImage,
};

const TYPE_COLORS: Record<string, string> = {
  hymn: 'text-purple-400',
  bible: 'text-amber-400',
  media: 'text-blue-400',
  message: 'text-emerald-400',
  countdown: 'text-orange-400',
  background: 'text-pink-400',
};

export default function ViewDetail() {
  const {
    views,
    activeViewId,
    isLive,
    isPaused,
    currentItemIndex,
    subIndex,
    completedItemIds,
    closeView,
    renameView,
    removeItem,
    restoreItem,
    permanentDeleteItem,
    renameItem,
    toggleHideItem,
    moveItem,
    goLive,
    goNext,
    goPrevious,
    stopLive,
    goToItem,
    getSubSlideCount,
  } = useViews();
  const { settings } = useSettings();
  const lang = settings.appLanguage;

  const [showImport, setShowImport] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editItemName, setEditItemName] = useState('');
  const [isEditingViewName, setIsEditingViewName] = useState(false);
  const [viewNameEdit, setViewNameEdit] = useState('');
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const [previewPayload, setPreviewPayload] = useState<PresentationPayload | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const previewRequestId = useRef(0);
  const [deletedItemId, setDeletedItemId] = useState<string | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [isGoingLive, setIsGoingLive] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Keyboard navigation for live view
  useEffect(() => {
    if (!isLive) return;
    const handler = (e: KeyboardEvent) => {
      // Don't intercept if user is typing in an input
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrevious();
      } else if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        stopLive();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isLive, goNext, goPrevious, stopLive]);

  // Undo banner timeout (10 seconds)
  useEffect(() => {
    if (!deletedItemId) return;
    const timeout = setTimeout(() => {
      setDeletedItemId(null);
    }, 10000);
    return () => clearTimeout(timeout);
  }, [deletedItemId]);

  // Resolve preview: render payload in the offscreen presentation window and capture a screenshot
  const resolvePreview = useCallback(async (item: ViewItem | undefined) => {
    if (!item) {
      setPreviewPayload(null);
      setPreviewImageUrl(null);
      return;
    }
    const requestId = previewRequestId.current + 1;
    previewRequestId.current = requestId;
    const payload = await resolvePresentationPayload(item, 0);
    if (previewRequestId.current !== requestId || !payload) return;
    setPreviewPayload(payload);

    // Build the same IPC payload that sendToScreen would produce (with clock settings)
    const withClock: PresentationPayload =
      payload.type === 'clear'
        ? payload
        : ({
            ...payload,
            data: {
              ...payload.data,
              _clockSettings: {
                show: settings.showClockWhenLive,
                position: settings.clockPosition,
              },
            },
          } as PresentationPayload);

    try {
      const dataUrl = await window.veaAPI?.renderPreview(withClock);
      if (previewRequestId.current === requestId && dataUrl) {
        setPreviewImageUrl(dataUrl);
      }
    } catch {
      // Silently ignore capture errors
    }
  }, [settings.showClockWhenLive, settings.clockPosition]);

  // Drag-drop state
  const dragItemRef = useRef<number | null>(null);
  const dragOverItemRef = useRef<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const view = views.find((v) => v.id === activeViewId);

  const handleDragStart = useCallback((idx: number) => {
    dragItemRef.current = idx;
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, idx: number) => {
    e.preventDefault();
    dragOverItemRef.current = idx;
    setDragOverIdx(idx);
  }, []);

  const handleDragEnd = useCallback(() => {
    const from = dragItemRef.current;
    const to = dragOverItemRef.current;
    if (from !== null && to !== null && from !== to && view) {
      moveItem(view.id, from, to);
    }
    dragItemRef.current = null;
    dragOverItemRef.current = null;
    setDragOverIdx(null);
  }, [view, moveItem]);

  const handleDrop = useCallback((e: React.DragEvent, idx: number) => {
    e.preventDefault();
    if (!view) return;
    const from = dragItemRef.current;
    if (from !== null && from !== idx) {
      moveItem(view.id, from, idx);
    }
    dragItemRef.current = null;
    dragOverItemRef.current = null;
    setDragOverIdx(null);
  }, [moveItem, view]);

  if (!view) return null;

  const isLocked = view.locked;
  const visibleItems = view.items.filter((i) => !i.hidden && !i.deleted);

  const currentItem = isLive && currentItemIndex >= 0 ? visibleItems[currentItemIndex] : null;

  const handleGoLive = (idx?: number) => {
    setIsGoingLive(true);
    goLive(idx);
    setTimeout(() => setIsGoingLive(false), 400);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkDelete = () => {
    selectedIds.forEach((id) => removeItem(view.id, id));
    setSelectedIds(new Set());
    setSelectMode(false);
  };

  const handleBulkHide = () => {
    selectedIds.forEach((id) => toggleHideItem(view.id, id));
    setSelectedIds(new Set());
    setSelectMode(false);
  };

  const startEditItem = (itemId: string, name: string) => {
    if (isLocked) return;
    setEditingItemId(itemId);
    setEditItemName(name);
  };
  const commitEditItem = () => {
    if (editingItemId && editItemName.trim()) {
      renameItem(view.id, editingItemId, editItemName.trim());
    }
    setEditingItemId(null);
  };

  const startEditViewName = () => {
    if (isLocked) return;
    setIsEditingViewName(true);
    setViewNameEdit(view.name);
  };
  const commitViewName = () => {
    if (viewNameEdit.trim()) renameView(view.id, viewNameEdit.trim());
    setIsEditingViewName(false);
  };

  const getGlobalIndex = (itemId: string) => view.items.findIndex((i) => i.id === itemId);

  const handleItemClick = (item: ViewItem) => {
    if (selectMode && !isLive) {
      toggleSelect(item.id);
      return;
    }
    if (isLive || editingItemId === item.id || item.hidden) return;
    if (previewItemId === item.id) {
      setPreviewItemId(null);
      setPreviewPayload(null);
      setPreviewImageUrl(null);
    } else {
      setPreviewItemId(item.id);
      setPreviewImageUrl(null);
      resolvePreview(item);
    }
  };

  const ItemRow = ({ item, visibleIdx }: { item: ViewItem; visibleIdx?: number }) => {
    const isCurrent = currentItem?.id === item.id;
    const isCompleted = completedItemIds.has(item.id);
    const isHidden = item.hidden;
    const globalIdx = getGlobalIndex(item.id);
    const displayLabel = item.displayName || item.label;
    const Icon = TYPE_ICONS[item.type] || FaFilm;
    const colorClass = TYPE_COLORS[item.type] || 'text-vea-muted';
    const isDragOver = dragOverIdx === globalIdx;
    const isPreviewing = previewItemId === item.id;
    const isSelected = selectedIds.has(item.id);
    const slideCount = getSubSlideCount(item);

    return (
      <>
      <div
        draggable={!isLive && !isLocked && !selectMode}
        onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; handleDragStart(globalIdx); }}
        onDragOver={(e) => handleDragOver(e, globalIdx)}
        onDrop={(e) => handleDrop(e, globalIdx)}
        onDragEnd={handleDragEnd}
        onClick={() => handleItemClick(item)}
        className={`group flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-all ${
          isSelected
            ? 'border-vea-accent bg-vea-accent/10'
            : isDragOver
            ? 'border-vea-accent border-dashed bg-vea-accent/5'
            : isCurrent
            ? 'border-vea-accent bg-vea-accent/10 shadow-md shadow-vea-accent/10'
            : isPreviewing
            ? 'border-vea-accent/50 bg-vea-accent/5'
            : isCompleted
            ? 'border-vea-border/50 bg-vea-bg/50 opacity-50'
            : isHidden
            ? 'border-dashed border-vea-border/40 bg-vea-bg/30 opacity-60'
            : 'border-vea-border bg-vea-bg hover:border-vea-accent/30 cursor-pointer'
        }`}
      >
        {selectMode && !isLive ? (
          <div className={`h-4 w-4 flex-shrink-0 rounded border-2 transition-colors ${isSelected ? 'border-vea-accent bg-vea-accent' : 'border-vea-border'}`}>
            {isSelected && <FaCheck className="h-full w-full p-0.5 text-white" />}
          </div>
        ) : !isLive && !isLocked ? (
          <FaGripVertical className="cursor-grab text-xs text-vea-muted/40 transition-colors group-hover:text-vea-muted active:cursor-grabbing" />
        ) : null}

        <Icon className={`flex-shrink-0 text-sm ${colorClass}`} />

        <div className="flex-1 min-w-0">
          {editingItemId === item.id ? (
            <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
              <input
                autoFocus
                value={editItemName}
                onChange={(e) => setEditItemName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitEditItem();
                  if (e.key === 'Escape') setEditingItemId(null);
                }}
                className="w-full rounded border border-vea-accent bg-vea-bg px-2 py-0.5 text-sm text-vea-text outline-none"
              />
              <button onClick={commitEditItem} className="text-vea-accent"><FaCheck size={10} /></button>
            </div>
          ) : (
            <span className={`text-sm truncate ${isHidden ? 'line-through text-vea-muted' : ''}`}>{displayLabel}</span>
          )}
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className="text-[10px] uppercase tracking-wide text-vea-muted/60">{item.type}</span>
            {slideCount > 1 && (
              <span className="rounded bg-vea-border/60 px-1.5 py-0.5 text-[10px] font-medium text-vea-muted">
                {slideCount} slides
              </span>
            )}
          </div>
        </div>

        {/* Inline hidden badge */}
        {isHidden && (
          <span className="flex items-center gap-1.5">
            <span className="rounded-full bg-vea-muted/15 px-2 py-0.5 text-[10px] font-medium text-vea-muted">
              {tr('views.hidden', lang)}
            </span>
            <button
              onClick={(e) => { e.stopPropagation(); toggleHideItem(view.id, item.id); }}
              className="rounded px-1.5 py-0.5 text-[10px] text-vea-accent hover:bg-vea-accent/20"
              title={tr('views.unhide', lang)}
            >
              <FaEye size={10} />
            </button>
          </span>
        )}

        {isCurrent && (
          <span className="flex items-center gap-1 rounded-full bg-red-500/20 px-2 py-0.5 text-xs font-semibold text-red-400">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
            {isPaused ? tr('views.paused', lang) : tr('common.live', lang)}
          </span>
        )}

        {/* Go-live button per item (when not live, not hidden, not in select mode) */}
        {!isLive && !isHidden && !selectMode && visibleIdx !== undefined && (
          <button
            onClick={(e) => { e.stopPropagation(); setPreviewItemId(null); setPreviewPayload(null); setPreviewImageUrl(null); handleGoLive(visibleIdx); }}
            className="flex items-center gap-1 rounded-md bg-red-500/10 px-2 py-1 text-[10px] font-semibold text-red-400 opacity-0 transition-opacity hover:bg-red-500/20 group-hover:opacity-100"
            title={tr('views.showLive', lang)}
          >
            <FaPlay size={8} /> {tr('views.live', lang)}
          </button>
        )}

        {isPreviewing && !isLive && (
          <span className="rounded-full bg-vea-accent/20 px-2 py-0.5 text-[10px] font-medium text-vea-accent">
            {tr('views.preview', lang)}
          </span>
        )}

        {isLive && !isCurrent && visibleIdx !== undefined && (
          <button
            onClick={(e) => { e.stopPropagation(); goToItem(visibleIdx); }}
            className="rounded px-2 py-1 text-xs text-vea-accent opacity-0 transition-opacity hover:bg-vea-accent/20 group-hover:opacity-100"
          >
            {tr('views.jump', lang)}
          </button>
        )}

        {!isLive && !isLocked && !isHidden && (
          <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => startEditItem(item.id, displayLabel)} title={tr('views.rename', lang)} className="rounded p-1 text-vea-muted hover:bg-vea-accent/20 hover:text-vea-text">
              <FaPen size={10} />
            </button>
            <button onClick={() => toggleHideItem(view.id, item.id)} title={tr('views.hideSkip', lang)} className="rounded p-1 text-vea-muted hover:bg-vea-accent/20 hover:text-vea-text">
              <FaEyeSlash size={10} />
            </button>
            <button
              onClick={() => { removeItem(view.id, item.id); setDeletedItemId(item.id); }}
              title="Remove" className="rounded p-1 text-red-400/60 hover:bg-red-500/20 hover:text-red-400"
            >
              <FaTrash size={10} />
            </button>
          </div>
        )}

        {!isLive && !isLocked && isHidden && (
          <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => { removeItem(view.id, item.id); setDeletedItemId(item.id); }}
              title="Remove" className="rounded p-1 text-red-400/60 hover:bg-red-500/20 hover:text-red-400"
            >
              <FaTrash size={10} />
            </button>
          </div>
        )}
      </div>
      {/* Inline preview — pixel-perfect screenshot from the offscreen presentation window */}
      {isPreviewing && !isLive && (
        <div className="relative ml-6 mr-2 rounded-b-lg border border-t-0 border-vea-border bg-black overflow-hidden" style={{ aspectRatio: '16/9' }}>
          {previewImageUrl ? (
            <img
              src={previewImageUrl}
              alt="Preview"
              className="absolute inset-0 h-full w-full object-contain"
              draggable={false}
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-xs text-white/30">Loading preview…</span>
            </div>
          )}
        </div>
      )}
      </>
    );
  };

  return (
    <div className="mx-auto max-w-3xl">
      {/* Top bar */}
      <div className="mb-4 flex items-center gap-3">
        <button
          onClick={closeView}
          className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-vea-muted transition-colors hover:bg-vea-surface hover:text-vea-text"
        >
          <FaArrowLeft size={12} />
          Views
        </button>
        <FaChevronRight className="text-xs text-vea-muted/40" />
        {isEditingViewName ? (
          <div className="flex items-center gap-2">
            <input
              autoFocus
              value={viewNameEdit}
              onChange={(e) => setViewNameEdit(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitViewName();
                if (e.key === 'Escape') setIsEditingViewName(false);
              }}
              className="rounded border border-vea-accent bg-vea-bg px-2 py-1 text-lg font-semibold text-vea-text outline-none"
            />
            <button onClick={commitViewName} className="text-vea-accent"><FaCheck size={14} /></button>
          </div>
        ) : (
          <h2
            onClick={startEditViewName}
            className={`text-lg font-semibold text-vea-text ${isLocked ? '' : 'cursor-pointer hover:text-vea-accent'}`}
            title={isLocked ? 'View is locked' : 'Click to rename'}
          >
            {view.name}
          </h2>
        )}
        {isLocked && <FaLock className="text-xs text-amber-400" title="Locked" />}
      </div>

      {/* Controls bar — Import only; live controls are in the bottom ControlBar */}
      {!isLive && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-vea-border bg-vea-surface p-3">
          {!isLocked && (
            <button
              onClick={() => setShowImport(true)}
              className="flex items-center gap-1.5 rounded-lg border border-vea-border px-3 py-2 text-sm text-vea-muted transition-colors hover:border-vea-accent/40 hover:text-vea-text"
            >
              <FaPlus size={10} /> Add content
            </button>
          )}

          {!isLocked && visibleItems.length > 1 && (
            <button
              onClick={() => { setSelectMode((s) => !s); setSelectedIds(new Set()); }}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm transition-colors ${selectMode ? 'border-vea-accent text-vea-accent' : 'border-vea-border text-vea-muted hover:border-vea-accent/40 hover:text-vea-text'}`}
            >
              Select
            </button>
          )}

          <div className="flex-1" />

          {visibleItems.length > 0 && !selectMode && (
            <span className="text-xs text-vea-muted/60">
              {visibleItems.length} item{visibleItems.length !== 1 ? 's' : ''} · Use control bar to go live
            </span>
          )}

          {isGoingLive && (
            <span className="text-xs text-vea-accent">Starting…</span>
          )}
        </div>
      )}

      {/* Bulk action bar */}
      {selectMode && !isLive && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-vea-accent/30 bg-vea-accent/5 px-4 py-2.5">
          <span className="text-sm text-vea-muted">
            {selectedIds.size} selected
          </span>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={handleBulkHide}
              disabled={selectedIds.size === 0}
              className="flex items-center gap-1.5 rounded-lg border border-vea-border px-3 py-1.5 text-xs text-vea-muted hover:text-vea-text disabled:opacity-40"
            >
              <FaEyeSlash size={10} /> Hide
            </button>
            <button
              onClick={handleBulkDelete}
              disabled={selectedIds.size === 0}
              className="flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3 py-1.5 text-xs text-red-400 hover:bg-red-500/10 disabled:opacity-40"
            >
              <FaTrash size={10} /> Remove
            </button>
            <button
              onClick={() => { setSelectMode(false); setSelectedIds(new Set()); }}
              className="rounded-lg px-3 py-1.5 text-xs text-vea-muted hover:text-vea-text"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Keyboard shortcut hint when live */}
      {isLive && (
        <div className="mb-3 flex items-center justify-center gap-4 rounded-lg border border-vea-border/50 bg-vea-surface/50 px-4 py-2 text-xs text-vea-muted/70">
          <span><kbd className="rounded border border-vea-border bg-vea-bg px-1.5 py-0.5 font-mono text-[10px]">←</kbd> <kbd className="rounded border border-vea-border bg-vea-bg px-1.5 py-0.5 font-mono text-[10px]">→</kbd> navigate</span>
          <span className="text-vea-border">·</span>
          <span><kbd className="rounded border border-vea-border bg-vea-bg px-1.5 py-0.5 font-mono text-[10px]">Esc</kbd> stop</span>
        </div>
      )}

      {/* All items */}
      <div className="space-y-1.5">
        {isLive ? (
          // While live: show all items in order (visible + hidden) so user can unhide
          view.items.filter((item) => !item.deleted).map((item) => {
            const visIdx = visibleItems.findIndex((vi) => vi.id === item.id);
            return <ItemRow key={item.id} item={item} visibleIdx={visIdx >= 0 ? visIdx : undefined} />;
          })
        ) : (
          <>
            {view.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-vea-border py-10 text-center">
                <p className="text-vea-muted">No items yet.</p>
                {!isLocked && (
                  <button
                    onClick={() => setShowImport(true)}
                    className="mt-2 text-sm text-vea-accent hover:text-vea-accent-hover"
                  >
                    + Add content
                  </button>
                )}
              </div>
            ) : (
              view.items.filter(i => !i.deleted).map((item) => {
                const visIdx = visibleItems.findIndex((vi) => vi.id === item.id);
                return <ItemRow key={item.id} item={item} visibleIdx={visIdx >= 0 ? visIdx : undefined} />;
              })
            )}
          </>
        )}
      </div>

      {/* Undo banner */}
      {deletedItemId && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 animate-slide-up rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 shadow-lg backdrop-blur">
          <div className="flex items-center gap-3">
            <span className="text-sm text-amber-300">Item deleted</span>
            <button
              onClick={() => {
                if (view) {
                  restoreItem(view.id, deletedItemId);
                  setDeletedItemId(null);
                }
              }}
              className="rounded-md bg-amber-500 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-600"
            >
              Undo
            </button>
            <button
              onClick={() => setDeletedItemId(null)}
              className="text-xs text-amber-400/60 hover:text-amber-400"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Deleted items section */}
      {!isLive && view.items.filter(i => i.deleted).length > 0 && (
        <div className="mt-6 rounded-xl border border-vea-border bg-vea-surface">
          <button
            onClick={() => setShowDeleted(!showDeleted)}
            className="flex w-full items-center justify-between px-4 py-3 text-left"
          >
            <span className="text-sm font-semibold text-vea-muted">
              Deleted Items ({view.items.filter(i => i.deleted).length})
            </span>
            <span className="text-xs text-vea-muted">{showDeleted ? '▲' : '▼'}</span>
          </button>
          {showDeleted && (
            <div className="border-t border-vea-border px-4 py-2 space-y-1">
              {view.items.filter(i => i.deleted).map(item => {
                const Icon = TYPE_ICONS[item.type] || FaMusic;
                const color = TYPE_COLORS[item.type] || 'text-gray-400';
                const displayLabel = item.displayName || item.label;
                return (
                  <div key={item.id} className="flex items-center gap-3 rounded-lg border border-vea-border bg-vea-surface px-3 py-2">
                    <Icon className={`flex-shrink-0 ${color} opacity-40`} size={12} />
                    <span className="flex-1 text-xs text-vea-text/70 line-through">{displayLabel}</span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => restoreItem(view.id, item.id)}
                        className="rounded-md border border-vea-border bg-vea-bg px-2 py-1 text-[10px] font-medium text-vea-text hover:bg-vea-accent/10"
                      >
                        Restore
                      </button>
                      <button
                        onClick={() => {
                          if (confirm('Permanently delete this item? This cannot be undone.')) {
                            permanentDeleteItem(view.id, item.id);
                          }
                        }}
                        className="rounded-md bg-red-500/10 px-2 py-1 text-[10px] font-medium text-red-400 hover:bg-red-500/20"
                      >
                        Delete Forever
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Import modal */}
      {showImport && <ImportModal viewId={view.id} onClose={() => setShowImport(false)} />}
    </div>
  );
}
