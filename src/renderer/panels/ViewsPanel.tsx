import { useState, useEffect } from 'react';
import { useViews } from '../context/ViewsContext';
import { useSettings } from '../context/SettingsContext';
import { tr } from '../utils/i18n';
import { DAY_LABELS } from '../data/views';
import type { ViewSchedule, DayOfWeek } from '../data/views';
import {
  FaPlus,
  FaThumbtack,
  FaTrash,
  FaCopy,
  FaListUl,
  FaPen,
  FaCheck,
  FaLock,
  FaLockOpen,
  FaBoxArchive,
  FaTrashArrowUp,
  FaFolderOpen,
  FaChevronRight,
  FaXmark,
  FaCalendarDays,
  FaClock,
  FaMagnifyingGlass,
  FaEllipsisVertical,
} from 'react-icons/fa6';

type Section = 'active' | 'archived' | 'trash';

export default function ViewsPanel() {
  const {
    groups,
    activeViewId,
    openView,
    createView,
    softDeleteView,
    restoreView,
    permanentDeleteView,
    archiveView,
    unarchiveView,
    duplicateView,
    togglePin,
    toggleLock,
    renameView,
    updateViewSchedule,
    createGroup,
    renameGroup,
    deleteGroup,
    activeViews,
    archivedViews,
    deletedViews,
  } = useViews();
  const { settings } = useSettings();
  const lang = settings.appLanguage;

  const [section, setSection] = useState<Section>('active');
  const [showNewInput, setShowNewInput] = useState(false);
  const [newName, setNewName] = useState('');
  const [newGroupId, setNewGroupId] = useState<string | undefined>(undefined);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editScheduleTime, setEditScheduleTime] = useState('');
  const [editScheduleDate, setEditScheduleDate] = useState('');
  const [editScheduleDays, setEditScheduleDays] = useState<DayOfWeek[]>([]);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [editGroupId, setEditGroupId] = useState<string | null>(null);
  const [editGroupName, setEditGroupName] = useState('');

  // New view schedule fields
  const [newScheduleDays, setNewScheduleDays] = useState<DayOfWeek[]>([]);
  const [newScheduleDate, setNewScheduleDate] = useState('');
  const [newScheduleTime, setNewScheduleTime] = useState('');
  const [unlockConfirm, setUnlockConfirm] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [deletedViewUndo, setDeletedViewUndo] = useState<{ id: string; name: string } | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Auto-dismiss undo banner after 10 seconds
  useEffect(() => {
    if (!deletedViewUndo) return;
    const t = setTimeout(() => setDeletedViewUndo(null), 10000);
    return () => clearTimeout(t);
  }, [deletedViewUndo]);

  // Close ⋯ menu when clicking outside
  useEffect(() => {
    if (!openMenuId) return;
    const handler = () => setOpenMenuId(null);
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, [openMenuId]);

  // Double-clicking the Services tab resets the search
  useEffect(() => {
    const handler = (e: Event) => {
      if ((e as CustomEvent).detail === 'services') setSearch('');
    };
    window.addEventListener('vea:panel-reset', handler);
    return () => window.removeEventListener('vea:panel-reset', handler);
  }, []);

  const handleCreate = () => {
    const name = newName.trim() || tr('views.untitledView', lang);
    const schedule: ViewSchedule = {};
    if (newScheduleDays.length > 0) schedule.days = newScheduleDays;
    if (newScheduleDate) schedule.date = newScheduleDate;
    if (newScheduleTime) schedule.time = newScheduleTime;
    const hasSchedule = Object.keys(schedule).length > 0;
    createView(name, newGroupId, hasSchedule ? schedule : undefined);
    setNewName('');
    setNewGroupId(undefined);
    setNewScheduleDays([]);
    setNewScheduleDate('');
    setNewScheduleTime('');
    setShowNewInput(false);
  };

  const toggleNewDay = (day: DayOfWeek) => {
    setNewScheduleDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const startRename = (id: string, currentName: string) => {
    const v = activeViews.find((v) => v.id === id) || archivedViews.find((v) => v.id === id);
    setEditingId(id);
    setEditName(currentName);
    setEditScheduleTime(v?.schedule?.time || '');
    setEditScheduleDate(v?.schedule?.date || '');
    setEditScheduleDays(v?.schedule?.days || []);
  };

  const commitRename = () => {
    if (editingId && editName.trim()) {
      renameView(editingId, editName.trim());
      // Save schedule changes
      const scheduleUpdate: Partial<import('../data/views').ViewSchedule> = {};
      scheduleUpdate.days = editScheduleDays;
      scheduleUpdate.time = editScheduleTime || undefined;
      scheduleUpdate.date = editScheduleDate || undefined;
      const hasSchedule = editScheduleDays.length > 0 || editScheduleTime || editScheduleDate;
      if (hasSchedule) {
        updateViewSchedule(editingId, scheduleUpdate);
      }
    }
    setEditingId(null);
    setEditName('');
    setEditScheduleTime('');
    setEditScheduleDate('');
    setEditScheduleDays([]);
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditName('');
    setEditScheduleTime('');
    setEditScheduleDate('');
    setEditScheduleDays([]);
  };

  const handleCreateGroup = () => {
    const name = newGroupName.trim() || tr('views.untitledGroup', lang);
    createGroup(name);
    setNewGroupName('');
    setShowNewGroup(false);
  };

  const handleLockToggle = (viewId: string, isLocked: boolean) => {
    if (isLocked) {
      // Locked → confirm to unlock
      setUnlockConfirm(viewId);
    } else {
      toggleLock(viewId);
    }
  };

  const confirmUnlock = (viewId: string) => {
    toggleLock(viewId);
    setUnlockConfirm(null);
  };

  const ViewCard = ({ view }: { view: typeof activeViews[0] }) => {
    const isEditing = editingId === view.id;
    const isSelected = activeViewId === view.id;
    return (
    <div className={`group relative flex cursor-pointer flex-col rounded-xl border p-5 transition-all hover:border-vea-accent/50 hover:shadow-lg hover:shadow-vea-accent/5 ${
      isSelected
        ? 'border-vea-accent bg-vea-accent/8 shadow-md shadow-vea-accent/10'
        : view.pinned
        ? 'border-vea-accent/25 bg-vea-accent/5'
        : 'border-vea-border bg-vea-surface'
    }`}>
      {/* Status indicators (top-right) */}
      <div className="absolute right-3 top-3 flex items-center gap-1.5">
        {isSelected && <FaCheck className="text-xs text-vea-accent" />}
        {view.locked && <FaLock className="text-xs text-amber-400" />}
      </div>

      {/* Clickable body */}
      <div onClick={() => !isEditing && openView(view.id)} className="mb-3 flex-1">
        {isEditing ? (
          <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
            {/* Title input */}
            <input
              autoFocus
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') { setEditingId(null); setEditName(''); }
              }}
              placeholder="View name…"
              className="w-full rounded border border-vea-accent bg-vea-bg px-2 py-1 text-sm text-vea-text outline-none"
            />
            {/* Schedule editing inline */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-vea-muted">{tr('views.days', lang)}</span>
              {(['sun','mon','tue','wed','thu','fri','sat'] as DayOfWeek[]).map((d) => (
                <button
                  key={d}
                  onClick={() => setEditScheduleDays((prev) => prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d])}
                  className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                    editScheduleDays.includes(d)
                      ? 'bg-indigo-500/20 text-indigo-300'
                      : 'bg-vea-bg text-vea-muted/50 hover:bg-vea-border/40'
                  }`}
                >
                  {DAY_LABELS[d]}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={editScheduleDate}
                onChange={(e) => setEditScheduleDate(e.target.value)}
                className="rounded border border-vea-border bg-vea-bg px-2 py-1 text-xs text-vea-text outline-none focus:border-vea-accent"
              />
              <input
                type="time"
                value={editScheduleTime}
                onChange={(e) => setEditScheduleTime(e.target.value)}
                className="rounded border border-vea-border bg-vea-bg px-2 py-1 text-xs text-vea-text outline-none focus:border-vea-accent"
              />
            </div>
          </div>
        ) : (
          <>
          <h3 className="font-semibold text-vea-text">{view.name}</h3>
          <p className="mt-1 text-sm text-vea-muted">
            {view.items.length} {view.items.length !== 1 ? tr('views.itemsCount', lang) : tr('views.itemCount', lang)}
          </p>
        {/* Schedule info — read-only display */}
        {view.schedule && (
          <div className="mt-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {view.schedule?.days && view.schedule.days.length > 0 && (
                  <span className="flex items-center gap-1 rounded bg-indigo-500/10 px-2 py-1 text-xs text-indigo-300">
                    <FaCalendarDays size={9} />
                    {view.schedule.days.map((d: DayOfWeek) => DAY_LABELS[d]).join(', ')}
                  </span>
                )}
                {view.schedule?.date && (
                  <span className="flex items-center gap-1 rounded bg-amber-500/10 px-2 py-1 text-xs text-amber-300">
                    <FaCalendarDays size={9} />
                    {new Date(view.schedule.date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </span>
                )}
                {view.schedule?.time && (
                  <span className="flex items-center gap-1 rounded bg-emerald-500/10 px-2 py-1 text-xs text-emerald-300">
                    <FaClock size={9} />
                    {view.schedule.time}
                  </span>
                )}
              </div>
          </div>
        )}
          </>
        )}
      </div>

      {/* Unlock confirmation overlay */}
      {unlockConfirm === view.id && (
        <div
          className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-black/70 backdrop-blur-sm"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="text-center">
            <p className="mb-2 text-sm text-white">{tr('views.unlockView', lang)}</p>
            <div className="flex gap-2">
              <button
                onClick={() => confirmUnlock(view.id)}
                className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-600"
              >
                {tr('views.unlock', lang)}
              </button>
              <button
                onClick={() => setUnlockConfirm(null)}
                className="rounded-lg bg-vea-surface px-3 py-1.5 text-xs text-vea-muted hover:text-vea-text"
              >
                {tr('common.cancel', lang)}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteConfirm === view.id && (
        <div
          className="absolute inset-0 z-20 flex items-center justify-center rounded-xl bg-black/70 backdrop-blur-sm"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="text-center">
            <p className="mb-2 text-sm text-white">{tr('views.deleteView', lang)}</p>
            <p className="mb-3 text-xs text-white/70">{tr('views.deleteViewDesc', lang)}</p>
            <div className="flex gap-2">
              <button
                onClick={() => { setDeletedViewUndo({ id: view.id, name: view.name }); softDeleteView(view.id); setDeleteConfirm(null); }}
                className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-600"
              >
                {tr('common.delete', lang)}
              </button>
              <button
                onClick={() => setDeleteConfirm(null)}
                className="rounded-lg bg-vea-surface px-3 py-1.5 text-xs text-vea-muted hover:text-vea-text"
              >
                {tr('common.cancel', lang)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Action footer: always visible pin + ⋯ menu */}
      <div className="flex items-center gap-1 border-t border-vea-border pt-2">
        {isEditing ? (
          <>
            <button
              onClick={(e) => { e.stopPropagation(); cancelRename(); }}
              className="rounded p-2 text-sm text-red-400 hover:bg-red-500/20"
            >
              <FaXmark />
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); commitRename(); }}
              className="rounded p-2 text-sm text-emerald-400 hover:bg-emerald-500/20"
            >
              <FaCheck />
            </button>
          </>
        ) : (
          <>
            {/* Pin — always visible quick-action */}
            <button
              onClick={(e) => { e.stopPropagation(); togglePin(view.id); }}
              title={view.pinned ? 'Unpin' : 'Pin to top'}
              className={`rounded p-1.5 text-xs transition-colors hover:bg-vea-accent/20 ${view.pinned ? 'text-vea-accent' : 'text-vea-muted/40 hover:text-vea-muted'}`}
            >
              <FaThumbtack />
            </button>
            {view.locked && (
              <FaLock className="text-[10px] text-amber-400/60" title="Locked" />
            )}

            {/* ⋯ context menu */}
            <div className="relative ml-auto" onClick={(e) => e.stopPropagation()}>
              <button
                onClick={() => setOpenMenuId(openMenuId === view.id ? null : view.id)}
                className="rounded p-1.5 text-xs text-vea-muted/50 transition-colors hover:bg-vea-border/40 hover:text-vea-muted"
                title="More actions"
              >
                <FaEllipsisVertical />
              </button>
              {openMenuId === view.id && (
                <div className="absolute bottom-full right-0 z-30 mb-1 min-w-[160px] overflow-hidden rounded-xl border border-vea-border bg-vea-surface shadow-xl">
                  {!view.locked && (
                    <>
                      <button
                        onClick={() => { startRename(view.id, view.name); setOpenMenuId(null); }}
                        className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-vea-text hover:bg-vea-border/40"
                      >
                        <FaPen size={11} className="text-vea-muted" /> Rename & schedule
                      </button>
                      <button
                        onClick={() => { duplicateView(view.id); setOpenMenuId(null); }}
                        className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-vea-text hover:bg-vea-border/40"
                      >
                        <FaCopy size={11} className="text-vea-muted" /> Duplicate
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => { handleLockToggle(view.id, view.locked); setOpenMenuId(null); }}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-vea-text hover:bg-vea-border/40"
                  >
                    {view.locked
                      ? <><FaLockOpen size={11} className="text-amber-400" /> Unlock</>
                      : <><FaLock size={11} className="text-vea-muted" /> Lock</>
                    }
                  </button>
                  {!view.locked && (
                    <button
                      onClick={() => { archiveView(view.id); setOpenMenuId(null); }}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-vea-text hover:bg-vea-border/40"
                    >
                      <FaBoxArchive size={11} className="text-vea-muted" /> Archive
                    </button>
                  )}
                  <div className="mx-3 border-t border-vea-border" />
                  {!view.locked && (
                    <button
                      onClick={() => { setDeleteConfirm(view.id); setOpenMenuId(null); }}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-red-400 hover:bg-red-500/10"
                    >
                      <FaTrash size={11} /> Delete
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
  };

  // Filter by search query
  const searchLower = search.toLowerCase();
  const filteredActive = search
    ? activeViews.filter((v) => v.name.toLowerCase().includes(searchLower))
    : activeViews;

  // Split active views into pinned, grouped, ungrouped
  const pinned = filteredActive.filter((v) => v.pinned);
  const groupedMap = new Map<string, typeof activeViews>();
  const ungrouped: typeof activeViews = [];
  filteredActive.filter((v) => !v.pinned).forEach((v) => {
    if (v.groupId) {
      if (!groupedMap.has(v.groupId)) groupedMap.set(v.groupId, []);
      groupedMap.get(v.groupId)!.push(v);
    } else {
      ungrouped.push(v);
    }
  });

  const sectionTabs: { id: Section; label: string; count: number }[] = [
    { id: 'active', label: tr('views.active', lang), count: activeViews.length },
    { id: 'archived', label: tr('views.archive', lang), count: archivedViews.length },
    { id: 'trash', label: tr('views.trash', lang), count: deletedViews.length },
  ];

  return (
    <div className="mx-auto max-w-4xl">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <FaListUl className="text-xl text-vea-accent" />
          <h2 className="text-2xl font-semibold">{tr('views.title', lang)}</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowNewGroup(true)}
            className="flex items-center gap-2 rounded-lg border border-vea-border px-3 py-2 text-sm text-vea-muted transition-colors hover:border-vea-accent/40 hover:text-vea-text"
          >
            <FaFolderOpen size={12} />
            {tr('views.newGroup', lang)}
          </button>
          <button
            onClick={() => setShowNewInput(true)}
            className="flex items-center gap-2 rounded-lg bg-vea-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-vea-accent-hover"
          >
            <FaPlus size={12} />
            {tr('views.newView', lang)}
          </button>
        </div>
      </div>

      {/* Search */}
      {activeViews.length > 4 && (
        <div className="relative mb-4">
          <FaMagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-vea-muted/50" size={12} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr('views.search', lang) || 'Search services…'}
            className="w-full rounded-lg border border-vea-border bg-vea-surface py-2 pl-8 pr-3 text-sm text-vea-text placeholder-vea-muted/50 outline-none focus:border-vea-accent"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-vea-muted hover:text-vea-text"
            >
              <FaXmark size={10} />
            </button>
          )}
        </div>
      )}

      {/* Section tabs — Active and Archive as primary tabs; Trash as a quiet link */}
      <div className="mb-4 flex items-center gap-1">
        <div className="flex gap-1 rounded-lg border border-vea-border bg-vea-surface p-1">
          {sectionTabs.filter((t) => t.id !== 'trash').map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSection(tab.id)}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
                section === tab.id
                  ? 'bg-vea-accent/20 text-vea-accent'
                  : 'text-vea-muted hover:text-vea-text'
              }`}
            >
              {tab.label}
              {tab.count > 0 && (
                <span className="ml-1.5 text-xs opacity-60">({tab.count})</span>
              )}
            </button>
          ))}
        </div>
        {/* Trash as a quiet link */}
        <button
          onClick={() => setSection('trash')}
          className={`ml-2 flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition-colors ${
            section === 'trash'
              ? 'text-red-400'
              : 'text-vea-muted/50 hover:text-vea-muted'
          }`}
        >
          <FaTrash size={10} />
          Trash
          {deletedViews.length > 0 && (
            <span className="ml-0.5 opacity-60">({deletedViews.length})</span>
          )}
        </button>
      </div>

      {/* Create new group input */}
      {showNewGroup && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-orange-500/40 bg-vea-surface p-4">
          <FaFolderOpen className="text-orange-400" size={14} />
          <input
            autoFocus
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateGroup();
              if (e.key === 'Escape') setShowNewGroup(false);
            }}
            placeholder={tr('views.groupName', lang)}
            className="flex-1 rounded-lg border border-vea-border bg-vea-bg px-3 py-2 text-sm text-vea-text placeholder-vea-muted outline-none focus:border-vea-accent"
          />
          <button onClick={handleCreateGroup} className="rounded-lg bg-vea-accent px-4 py-2 text-sm font-medium text-white hover:bg-vea-accent-hover">{tr('common.create', lang)}</button>
          <button onClick={() => setShowNewGroup(false)} className="rounded-lg px-3 py-2 text-sm text-vea-muted hover:text-vea-text">{tr('common.cancel', lang)}</button>
        </div>
      )}

      {/* Create new view input */}
      {showNewInput && (
        <div className="mb-4 rounded-xl border border-vea-accent/40 bg-vea-surface p-4">
          <div className="flex items-center gap-3">
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate();
              if (e.key === 'Escape') setShowNewInput(false);
            }}
            placeholder={tr('views.viewName', lang)}
            className="flex-1 rounded-lg border border-vea-border bg-vea-bg px-3 py-2 text-sm text-vea-text placeholder-vea-muted outline-none focus:border-vea-accent"
          />
          {groups.length > 0 && (
            <select
              value={newGroupId ?? ''}
              onChange={(e) => setNewGroupId(e.target.value || undefined)}
              className="rounded-lg border border-vea-border bg-vea-bg px-2 py-2 text-sm text-vea-text outline-none"
            >
              <option value="">{tr('views.noGroup', lang)}</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          )}
          <button onClick={handleCreate} className="rounded-lg bg-vea-accent px-4 py-2 text-sm font-medium text-white hover:bg-vea-accent-hover">{tr('common.create', lang)}</button>
          <button onClick={() => setShowNewInput(false)} className="rounded-lg px-3 py-2 text-sm text-vea-muted hover:text-vea-text">{tr('common.cancel', lang)}</button>
          </div>
          {/* Schedule fields */}
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-vea-border pt-3">
            <span className="text-xs text-vea-muted">{tr('views.days', lang)}</span>
            {(['sun','mon','tue','wed','thu','fri','sat'] as DayOfWeek[]).map((d) => (
              <button
                key={d}
                onClick={() => toggleNewDay(d)}
                className={`rounded-md px-2 py-0.5 text-xs font-medium transition-colors ${
                  newScheduleDays.includes(d)
                    ? 'bg-indigo-500/20 text-indigo-300'
                    : 'bg-vea-bg text-vea-muted hover:bg-vea-border/40'
                }`}
              >
                {DAY_LABELS[d]}
              </button>
            ))}
            <span className="text-xs text-vea-muted">{tr('views.date', lang)}</span>
            <input
              type="date"
              value={newScheduleDate}
              onChange={(e) => setNewScheduleDate(e.target.value)}
              className="rounded-lg border border-vea-border bg-vea-bg px-2 py-1 text-xs text-vea-text outline-none focus:border-vea-accent"
            />
            <span className="text-xs text-vea-muted">{tr('views.time', lang)}</span>
            <input
              type="time"
              value={newScheduleTime}
              onChange={(e) => setNewScheduleTime(e.target.value)}
              className="rounded-lg border border-vea-border bg-vea-bg px-2 py-1 text-xs text-vea-text outline-none focus:border-vea-accent"
            />
          </div>
        </div>
      )}

      {/* Active section */}
      {section === 'active' && (
        <>
          {/* Pinned */}
          {pinned.length > 0 && (
            <section className="mb-6">
              <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-vea-muted">
                <FaThumbtack size={10} />
                {tr('views.pinned', lang)}
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {pinned.map((v) => <ViewCard key={v.id} view={v} />)}
              </div>
            </section>
          )}

          {/* Groups */}
          {groups.map((group) => {
            const groupViews = groupedMap.get(group.id) || [];
            return (
              <section key={group.id} className="mb-6">
                <div className="mb-3 flex items-center gap-2">
                  <FaFolderOpen size={10} className="text-orange-400" />
                  {editGroupId === group.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        autoFocus
                        value={editGroupName}
                        onChange={(e) => setEditGroupName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') { renameGroup(group.id, editGroupName.trim()); setEditGroupId(null); }
                          if (e.key === 'Escape') setEditGroupId(null);
                        }}
                        className="rounded border border-vea-accent bg-vea-bg px-2 py-0.5 text-xs text-vea-text outline-none"
                      />
                      <button onClick={() => { renameGroup(group.id, editGroupName.trim()); setEditGroupId(null); }} className="text-vea-accent"><FaCheck size={10} /></button>
                    </div>
                  ) : (
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-vea-muted">{group.name}</h3>
                  )}
                  <span className="text-xs text-vea-muted/50">({groupViews.length})</span>
                  <button onClick={() => { setEditGroupId(group.id); setEditGroupName(group.name); }} className="rounded p-1 text-xs text-vea-muted hover:text-vea-text" title="Rename group"><FaPen size={8} /></button>
                  <button onClick={() => { if (confirm(`Delete group "${group.name}"? Views will be ungrouped.`)) deleteGroup(group.id); }} className="rounded p-1 text-xs text-red-400/60 hover:text-red-400" title="Delete group"><FaTrash size={8} /></button>
                </div>
                {groupViews.length === 0 ? (
                  <p className="text-xs text-vea-muted/50 pl-4">{tr('views.noGroupViews', lang)}</p>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {groupViews.map((v) => <ViewCard key={v.id} view={v} />)}
                  </div>
                )}
              </section>
            );
          })}

          {/* Search results empty */}
          {search && filteredActive.length === 0 && (
            <div className="rounded-xl border border-dashed border-vea-border py-10 text-center text-vea-muted">
              <FaMagnifyingGlass className="mx-auto mb-2 text-2xl opacity-30" />
              <p>No services match "{search}"</p>
            </div>
          )}

          {/* Ungrouped */}
          {!search && (
          <section>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-vea-muted">
              {pinned.length > 0 || groups.length > 0 ? tr('views.otherViews', lang) : tr('views.allViews', lang)}
            </h3>
            {ungrouped.length === 0 && pinned.length === 0 && groups.length === 0 ? (
              /* First-run empty state */
              <div className="rounded-xl border border-dashed border-vea-border bg-vea-surface/50 px-8 py-14 text-center">
                <FaListUl className="mx-auto mb-4 text-4xl text-vea-muted/30" />
                <h3 className="mb-2 text-lg font-semibold text-vea-text">No services yet</h3>
                <p className="mx-auto mb-6 max-w-xs text-sm text-vea-muted">
                  Create a service to build a rundown of hymns, Bible verses, countdowns, and media for your congregation.
                </p>
                <button
                  onClick={() => setShowNewInput(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-vea-accent px-5 py-2.5 text-sm font-medium text-white hover:bg-vea-accent-hover"
                >
                  <FaPlus size={12} /> Create your first service
                </button>
              </div>
            ) : ungrouped.length === 0 ? (
              <p className="text-sm text-vea-muted">{tr('views.noUngrouped', lang)}</p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {ungrouped.map((v) => <ViewCard key={v.id} view={v} />)}
              </div>
            )}
          </section>
          )}

          {/* Search results across all */}
          {search && filteredActive.length > 0 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredActive.map((v) => <ViewCard key={v.id} view={v} />)}
            </div>
          )}
        </>
      )}

      {/* Archive section */}
      {section === 'archived' && (
        <section>
          {archivedViews.length === 0 ? (
            <div className="rounded-xl border border-dashed border-vea-border py-12 text-center text-vea-muted">
              <FaBoxArchive className="mx-auto mb-2 text-2xl text-vea-muted/40" />
              {tr('views.noArchived', lang)}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {archivedViews.map((view) => (
                <div key={view.id} className="flex flex-col rounded-xl border border-vea-border bg-vea-surface p-4">
                  <h3 className="font-semibold text-vea-text">{view.name}</h3>
                  <p className="mt-1 text-xs text-vea-muted">{view.items.length} {tr('views.items', lang)}</p>
                  <div className="mt-3 flex items-center gap-2 border-t border-vea-border pt-2">
                    <button onClick={() => unarchiveView(view.id)} className="flex items-center gap-1 rounded-lg bg-vea-accent/20 px-3 py-1.5 text-xs text-vea-accent hover:bg-vea-accent/30">
                      <FaTrashArrowUp size={10} /> {tr('views.restore', lang)}
                    </button>
                    <button onClick={() => { setDeletedViewUndo({ id: view.id, name: view.name }); softDeleteView(view.id); }} className="ml-auto rounded p-1.5 text-xs text-red-400/70 hover:text-red-400">
                      <FaTrash />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Undo banner for view deletion */}
      {deletedViewUndo && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 animate-slide-up rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 shadow-lg backdrop-blur">
          <div className="flex items-center gap-3">
            <span className="text-sm text-amber-300">"{deletedViewUndo.name}" moved to trash</span>
            <button
              onClick={() => { restoreView(deletedViewUndo.id); setDeletedViewUndo(null); }}
              className="rounded-md bg-amber-500 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-600"
            >
              Undo
            </button>
            <button
              onClick={() => setDeletedViewUndo(null)}
              className="text-xs text-amber-400/60 hover:text-amber-400"
            >
              <FaXmark size={10} />
            </button>
          </div>
        </div>
      )}

      {/* Trash section */}
      {section === 'trash' && (
        <section>
          <p className="mb-4 text-xs text-vea-muted">{tr('views.trashDesc', lang)}</p>
          {deletedViews.length === 0 ? (
            <div className="rounded-xl border border-dashed border-vea-border py-12 text-center text-vea-muted">
              <FaTrash className="mx-auto mb-2 text-2xl text-vea-muted/40" />
              {tr('views.trashEmpty', lang)}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {deletedViews.map((view) => (
                <div key={view.id} className="flex flex-col rounded-xl border border-red-500/20 bg-vea-surface p-4">
                  <h3 className="font-semibold text-vea-text">{view.name}</h3>
                  <p className="mt-1 text-xs text-vea-muted">{view.items.length} {tr('views.items', lang)}</p>
                  {view.deletedAt && (
                    <p className="mt-0.5 text-xs text-red-400/50">
                      {new Date(view.deletedAt).toLocaleDateString()}
                    </p>
                  )}
                  <div className="mt-3 flex items-center gap-2 border-t border-vea-border pt-2">
                    <button onClick={() => restoreView(view.id)} className="flex items-center gap-1 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs text-emerald-400 hover:bg-emerald-500/30">
                      <FaTrashArrowUp size={10} /> {tr('views.restore', lang)}
                    </button>
                    <button
                      onClick={() => { if (confirm(`Permanently delete "${view.name}"?`)) permanentDeleteView(view.id); }}
                      className="ml-auto flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs text-red-400 hover:bg-red-500/20"
                    >
                      <FaXmark size={10} /> {tr('views.deleteForever', lang)}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
