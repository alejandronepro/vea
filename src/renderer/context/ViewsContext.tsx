import { createContext, useContext, useState, useCallback, useEffect, useRef, useMemo, type ReactNode } from 'react';
import { v4 as uuid } from 'uuid';
import {
  initialViews,
  initialGroups,
  type View,
  type ViewItem,
  type ViewGroup,
  type ViewStatus,
} from '../data/views';
import { useSettings } from './SettingsContext';
import { hymnal, buildSlideSequence } from '../data/hymnal';
import { notifyPresentation } from '../utils/presentationBus';
import { fadeOutAudio } from '../utils/audio';
import { resolvePresentationPayload } from '../utils/presentationResolver';
import type { PresentationPayload } from '../../shared/types';
import { DB_KEYS } from '../../shared/constants';

// ── State shape ──────────────────────────────────────

interface ViewsState {
  views: View[];
  groups: ViewGroup[];
  activeViewId: string | null;
  isLive: boolean;
  isPaused: boolean;
  currentItemIndex: number;
  /** Sub-slide index within current item (-1 = title for hymns, 0+ = stanza/verse) */
  subIndex: number;
  completedItemIds: Set<string>;
}

interface ViewsContextValue extends ViewsState {
  // Navigation
  openView: (id: string) => void;
  closeView: () => void;
  // CRUD
  createView: (name: string, groupId?: string, schedule?: import('../data/views').ViewSchedule) => string;
  softDeleteView: (id: string) => void;
  restoreView: (id: string) => void;
  permanentDeleteView: (id: string) => void;
  archiveView: (id: string) => void;
  unarchiveView: (id: string) => void;
  renameView: (id: string, name: string) => void;
  updateViewSchedule: (id: string, schedule: Partial<import('../data/views').ViewSchedule>) => void;
  duplicateView: (id: string) => void;
  togglePin: (id: string) => void;
  toggleLock: (id: string) => void;
  setViewGroup: (viewId: string, groupId: string | undefined) => void;
  // Group CRUD
  createGroup: (name: string) => void;
  renameGroup: (id: string, name: string) => void;
  deleteGroup: (id: string) => void;
  toggleGroupLock: (id: string) => void;
  // Item management
  addItem: (viewId: string, item: Omit<ViewItem, 'id'>) => void;
  addItems: (viewId: string, items: Omit<ViewItem, 'id'>[]) => void;
  removeItem: (viewId: string, itemId: string) => void;
  restoreItem: (viewId: string, itemId: string) => void;
  permanentDeleteItem: (viewId: string, itemId: string) => void;
  renameItem: (viewId: string, itemId: string, displayName: string) => void;
  toggleHideItem: (viewId: string, itemId: string) => void;
  moveItem: (viewId: string, fromIndex: number, toIndex: number) => void;
  // Live presentation
  goLive: (startIndex?: number) => void;
  stopLive: () => void;
  pauseLive: () => void;
  resumeLive: () => void;
  goNext: () => void;
  goPrevious: () => void;
  goToItem: (index: number) => void;
  /** Jump to a sub-slide (stanza/chorus) of the current live item */
  goToSubSlide: (slideIdx: number) => void;
  /** Live hymn track playback state (for the transport bar) */
  hymnAudio: { playing: boolean; currentTime: number; duration: number; hasAudio: boolean };
  /** Play/pause the live hymn's track */
  toggleHymnAudio: () => void;
  /** Seek the live hymn's track to an absolute time in ms */
  seekHymnAudioMs: (ms: number) => void;
  /** Resolve & send an item to the presentation screen without going live */
  previewItem: (item: ViewItem) => void;
  /** Get the total sub-slide count for an item (e.g. stanzas for a hymn) */
  getSubSlideCount: (item: ViewItem) => number;
  reorderActiveViews: (fromId: string, toId: string) => void;
  // Helpers
  activeViews: View[];
  archivedViews: View[];
  deletedViews: View[];
}

const ViewsContext = createContext<ViewsContextValue | null>(null);

export function useViews() {
  const ctx = useContext(ViewsContext);
  if (!ctx) throw new Error('useViews must be used within ViewsProvider');
  return ctx;
}

export function ViewsProvider({ children }: { children: ReactNode }) {
  const { logAction, settings } = useSettings();

  const [views, setViews] = useState<View[]>(initialViews);
  const [groups, setGroups] = useState<ViewGroup[]>(initialGroups);
  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [currentItemIndex, setCurrentItemIndex] = useState(-1);
  const [subIndex, setSubIndex] = useState(-1);
  const [completedItemIds, setCompletedItemIds] = useState<Set<string>>(new Set());
  const loadedRef = useRef(false);

  // ── Auto-play audio for hymns in views ──
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const autoAdvanceRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const currentHymnRef = useRef<{ number: number; hymnIndex: number } | null>(null);
  /** Playback state of the live hymn's track — surfaced to the transport bar. */
  const [hymnAudio, setHymnAudio] = useState({ playing: false, currentTime: 0, duration: 0, hasAudio: false });
  /** Always-fresh mirror of live nav state, for audio callbacks that outlive their closure. */
  const navRef = useRef<{ isLive: boolean; activeViewId: string | null; views: View[]; currentItemIndex: number }>(
    { isLive: false, activeViewId: null, views: [], currentItemIndex: -1 }
  );
  /** Ref to the latest startHymnAutoPlay so the audio "ended" handler can chain hymns. */
  const startHymnAutoPlayRef = useRef<(item: ViewItem, hymnIdx: number) => void>();

  // ── Load persisted data on mount ──
  useEffect(() => {
    (async () => {
      try {
        const savedViews = await window.veaAPI?.dbLoad(DB_KEYS.VIEWS);
        const savedGroups = await window.veaAPI?.dbLoad(DB_KEYS.GROUPS);
        if (Array.isArray(savedViews) && savedViews.length > 0) {
          // Auto-cleanup deleted items older than 3 months
          const threeMonthsAgo = Date.now() - 90 * 24 * 60 * 60 * 1000;
          const cleanedViews = (savedViews as View[]).map((view) => ({
            ...view,
            items: view.items.filter(
              (item) => !item.deleted || !item.deletedAt || item.deletedAt > threeMonthsAgo
            ),
          }));
          setViews(cleanedViews);
        }
        if (Array.isArray(savedGroups) && savedGroups.length > 0) {
          setGroups(savedGroups as ViewGroup[]);
        }
      } catch {
        // First run or no API — use initial empty data
      }
      loadedRef.current = true;
    })();
  }, []);

  // ── Auto-save views whenever they change ──
  useEffect(() => {
    if (!loadedRef.current) return;
    window.veaAPI?.dbSave(DB_KEYS.VIEWS, views);
  }, [views]);

  useEffect(() => {
    if (!loadedRef.current) return;
    window.veaAPI?.dbSave(DB_KEYS.GROUPS, groups);
  }, [groups]);

  // ── Derived ──
  const activeViews = useMemo(() => views.filter((v) => v.status === 'active'), [views]);
  const archivedViews = useMemo(() => views.filter((v) => v.status === 'archived'), [views]);
  const deletedViews = useMemo(() => views.filter((v) => v.status === 'deleted'), [views]);

  const activeView = views.find((v) => v.id === activeViewId) ?? null;

  // Keep the nav mirror current so deferred audio callbacks see live values.
  navRef.current = { isLive, activeViewId, views, currentItemIndex };

  const getVisibleItems = useCallback(
    (view: View | null) => (view ? view.items.filter((i) => !i.hidden && !i.deleted) : []),
    []
  );

  /** Send to presentation AND notify ControlBar, injects clock settings */
  const sendPresentation = useCallback((payload: PresentationPayload) => {
    const withClock: PresentationPayload =
      payload.type === 'clear' || payload.type === 'settings'
        ? payload
        : ({
            ...payload,
            data: {
              ...payload.data,
              _clockSettings: {
                show: settings.showClockWhenLive,
                position: settings.clockPosition,
              },
              ...(payload.type === 'hymn' ? { _hymnFontSize: settings.hymnFontSize } : {}),
            },
          } as PresentationPayload);
    window.veaAPI?.sendToPresentation(withClock);
    notifyPresentation(payload);
  }, [settings.showClockWhenLive, settings.clockPosition, settings.hymnFontSize]);

  // ── Navigation ──
  const openView = useCallback((id: string) => {
    setActiveViewId(id);
  }, []);

  const closeView = useCallback(() => {
    if (!isPaused) {
      setIsLive(false);
      setCurrentItemIndex(-1);
      setCompletedItemIds(new Set());
      sendPresentation({ type: 'clear', data: null });
    }
    setActiveViewId(null);
  }, [isPaused, sendPresentation]);

  // ── CRUD ──
  const createView = useCallback(
    (name: string, groupId?: string, schedule?: import('../data/views').ViewSchedule) => {
      const newView: View = {
        id: uuid(),
        name,
        pinned: false,
        locked: false,
        status: 'active',
        groupId,
        items: [],
        createdAt: new Date().toISOString(),
        schedule,
      };
      setViews((prev) => [...prev, newView]);
      setActiveViewId(newView.id);
      logAction('view:create', `Created view "${name}"`);
      return newView.id;
    },
    [logAction]
  );

  const softDeleteView = useCallback(
    (id: string) => {
      const view = views.find((v) => v.id === id);
      setViews((prev) =>
        prev.map((v) =>
          v.id === id ? { ...v, status: 'deleted' as ViewStatus, deletedAt: new Date().toISOString() } : v
        )
      );
      if (activeViewId === id) {
        setActiveViewId(null);
        setIsLive(false);
        setIsPaused(false);
        setCurrentItemIndex(-1);
      }
      logAction('view:delete', `Moved "${view?.name}" to trash`);
    },
    [activeViewId, views, logAction]
  );

  const restoreView = useCallback(
    (id: string) => {
      const view = views.find((v) => v.id === id);
      setViews((prev) =>
        prev.map((v) => (v.id === id ? { ...v, status: 'active' as ViewStatus, deletedAt: undefined } : v))
      );
      logAction('view:restore', `Restored "${view?.name}" from trash`);
    },
    [views, logAction]
  );

  const permanentDeleteView = useCallback(
    (id: string) => {
      const view = views.find((v) => v.id === id);
      setViews((prev) => prev.filter((v) => v.id !== id));
      logAction('view:permanent-delete', `Permanently deleted "${view?.name}"`);
    },
    [views, logAction]
  );

  const archiveView = useCallback(
    (id: string) => {
      const view = views.find((v) => v.id === id);
      setViews((prev) => prev.map((v) => (v.id === id ? { ...v, status: 'archived' as ViewStatus } : v)));
      logAction('view:archive', `Archived "${view?.name}"`);
    },
    [views, logAction]
  );

  const unarchiveView = useCallback(
    (id: string) => {
      const view = views.find((v) => v.id === id);
      setViews((prev) => prev.map((v) => (v.id === id ? { ...v, status: 'active' as ViewStatus } : v)));
      logAction('view:unarchive', `Unarchived "${view?.name}"`);
    },
    [views, logAction]
  );

  const renameView = useCallback((id: string, name: string) => {
    setViews((prev) => prev.map((v) => (v.id === id ? { ...v, name } : v)));
  }, []);

  const updateViewSchedule = useCallback(
    (id: string, schedule: Partial<import('../data/views').ViewSchedule>) => {
      setViews((prev) =>
        prev.map((v) =>
          v.id === id
            ? { ...v, schedule: { ...(v.schedule || {}), ...schedule } as import('../data/views').ViewSchedule }
            : v
        )
      );
    },
    []
  );

  const duplicateView = useCallback(
    (id: string) => {
      setViews((prev) => {
        const source = prev.find((v) => v.id === id);
        if (!source) return prev;
        const copy: View = {
          ...source,
          id: uuid(),
          name: `${source.name} (Copy)`,
          pinned: false,
          locked: false,
          status: 'active',
          createdAt: new Date().toISOString(),
          items: source.items.map((i) => ({ ...i, id: uuid() })),
        };
        logAction('view:duplicate', `Duplicated "${source.name}"`);
        return [...prev, copy];
      });
    },
    [logAction]
  );

  const togglePin = useCallback((id: string) => {
    setViews((prev) => prev.map((v) => (v.id === id ? { ...v, pinned: !v.pinned } : v)));
  }, []);

  const toggleLock = useCallback((id: string) => {
    setViews((prev) => prev.map((v) => (v.id === id ? { ...v, locked: !v.locked } : v)));
  }, []);

  const setViewGroup = useCallback((viewId: string, groupId: string | undefined) => {
    setViews((prev) => prev.map((v) => (v.id === viewId ? { ...v, groupId } : v)));
  }, []);

  // ── Group mgmt ──
  const createGroup = useCallback(
    (name: string) => {
      setGroups((prev) => [
        ...prev,
        { id: uuid(), name, locked: false, createdAt: new Date().toISOString() },
      ]);
      logAction('group:create', `Created group "${name}"`);
    },
    [logAction]
  );

  const renameGroup = useCallback((id: string, name: string) => {
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, name } : g)));
  }, []);

  const deleteGroup = useCallback(
    (id: string) => {
      const group = groups.find((g) => g.id === id);
      setViews((prev) => prev.map((v) => (v.groupId === id ? { ...v, groupId: undefined } : v)));
      setGroups((prev) => prev.filter((g) => g.id !== id));
      logAction('group:delete', `Deleted group "${group?.name}"`);
    },
    [groups, logAction]
  );

  const toggleGroupLock = useCallback((id: string) => {
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, locked: !g.locked } : g)));
  }, []);

  const reorderActiveViews = useCallback((fromId: string, toId: string) => {
    setViews((prev) => {
      const fromIdx = prev.findIndex((v) => v.id === fromId);
      const toIdx   = prev.findIndex((v) => v.id === toId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  // ── Item management ──
  const addItem = useCallback(
    (viewId: string, item: Omit<ViewItem, 'id'>) => {
      setViews((prev) =>
        prev.map((v) =>
          v.id === viewId ? { ...v, items: [...v.items, { ...item, id: uuid() }] } : v
        )
      );
      logAction('item:add', `Added "${item.label}" to view`);
    },
    [logAction]
  );

  const addItems = useCallback(
    (viewId: string, items: Omit<ViewItem, 'id'>[]) => {
      setViews((prev) =>
        prev.map((v) =>
          v.id === viewId
            ? { ...v, items: [...v.items, ...items.map((i) => ({ ...i, id: uuid() }))] }
            : v
        )
      );
      logAction('item:add-batch', `Added ${items.length} items to view`);
    },
    [logAction]
  );

  const removeItem = useCallback(
    (viewId: string, itemId: string) => {
      setViews((prev) =>
        prev.map((v) =>
          v.id === viewId
            ? { ...v, items: v.items.map((i) => (i.id === itemId ? { ...i, deleted: true, deletedAt: Date.now() } : i)) }
            : v
        )
      );
      logAction('item:soft-delete', `Soft deleted item from view`);
    },
    [logAction]
  );

  const restoreItem = useCallback(
    (viewId: string, itemId: string) => {
      setViews((prev) =>
        prev.map((v) =>
          v.id === viewId
            ? {
                ...v,
                items: v.items.map((i) => {
                  if (i.id === itemId) {
                    const restored = { ...i };
                    delete restored.deleted;
                    delete restored.deletedAt;
                    return restored;
                  }
                  return i;
                }),
              }
            : v
        )
      );
      logAction('item:restore', `Restored item in view`);
    },
    [logAction]
  );

  const permanentDeleteItem = useCallback(
    (viewId: string, itemId: string) => {
      setViews((prev) =>
        prev.map((v) =>
          v.id === viewId ? { ...v, items: v.items.filter((i) => i.id !== itemId) } : v
        )
      );
      logAction('item:permanent-delete', `Permanently deleted item from view`);
    },
    [logAction]
  );

  const renameItem = useCallback((viewId: string, itemId: string, displayName: string) => {
    setViews((prev) =>
      prev.map((v) =>
        v.id === viewId
          ? { ...v, items: v.items.map((i) => (i.id === itemId ? { ...i, displayName } : i)) }
          : v
      )
    );
  }, []);

  const toggleHideItem = useCallback((viewId: string, itemId: string) => {
    setViews((prev) =>
      prev.map((v) =>
        v.id === viewId
          ? { ...v, items: v.items.map((i) => (i.id === itemId ? { ...i, hidden: !i.hidden } : i)) }
          : v
      )
    );
  }, []);

  const moveItem = useCallback((viewId: string, fromIndex: number, toIndex: number) => {
    setViews((prev) =>
      prev.map((v) => {
        if (v.id !== viewId) return v;
        const items = [...v.items];
        const [moved] = items.splice(fromIndex, 1);
        items.splice(toIndex, 0, moved);
        return { ...v, items };
      })
    );
  }, []);

  // ── Content resolver for presentation ──
  /** How many sub-slides does the item have? (1 for most; stanzaCount+1 for hymns with title slide) */
  const getSubSlideCount = useCallback((item: ViewItem): number => {
    if (item.type === 'hymn') {
      const hymnNum = parseInt(item.ref);
      const hymn = hymnal.find((h) => h.number === hymnNum);
      if (hymn) {
        return buildSlideSequence(hymn).length;
      }
    }
    return 1;
  }, []);

  /**
   * Resolves a ViewItem to full presentation data and sends it.
   * @param sub — sub-slide index: -1 = title (hymn), 0+ = stanza/verse
   */
  const resolveAndSend = useCallback(async (item: ViewItem, sub: number) => {
    const payload = await resolvePresentationPayload(item, sub);
    if (payload) {
      sendPresentation(payload);
    }
  }, [sendPresentation]);

  // ── Hymn auto-play management ──
  const stopHymnAutoPlay = useCallback(() => {
    // Ease the track out instead of a cold cut. Detach the ref immediately so a
    // hymn starting right after (next item) gets a clean element while the old
    // one fades independently.
    const audio = audioRef.current;
    audioRef.current = null;
    if (audio) fadeOutAudio(audio, 600);
    if (autoAdvanceRef.current) {
      clearInterval(autoAdvanceRef.current);
      autoAdvanceRef.current = null;
    }
    currentHymnRef.current = null;
    setHymnAudio({ playing: false, currentTime: 0, duration: 0, hasAudio: false });
  }, []);

  /**
   * Seek the playing hymn's audio so it lines up with a manually-chosen slide.
   * Lets the operator skip stanzas while music plays — the 100ms auto-advance
   * loop reads `currentTime`, so once we move the playhead it agrees and won't
   * snap back. Slide `s` starts at `timing[s-1]` (title slide = 0).
   */
  const seekHymnAudioToSlide = useCallback((item: ViewItem, slideIdx: number) => {
    const audio = audioRef.current;
    if (!audio || item.type !== 'hymn') return;
    const hymn = hymnal.find((h) => h.number === parseInt(item.ref, 10));
    if (!hymn?.timing?.length) return;
    const ms = slideIdx <= 0 ? 0 : (hymn.timing[slideIdx - 1] ?? 0);
    audio.currentTime = ms / 1000;
  }, []);

  /**
   * Timed slide auto-advance, driven straight from the playing item so it never
   * depends on a (possibly stale) currentItemIndex — that bug stopped live program
   * hymns from updating the Output slide.
   */
  const startAutoAdvance = useCallback((item: ViewItem) => {
    const hymn = hymnal.find((h) => h.number === parseInt(item.ref, 10));
    if (!hymn?.timing?.length) return;
    if (autoAdvanceRef.current) clearInterval(autoAdvanceRef.current);

    const timing = hymn.timing;
    const seq = buildSlideSequence(hymn);

    autoAdvanceRef.current = setInterval(() => {
      const audio = audioRef.current;
      if (!audio || audio.paused) return;
      const currentMs = audio.currentTime * 1000;

      let targetSlide = 0;
      for (let i = 0; i < timing.length; i++) {
        if (currentMs >= timing[i]) targetSlide = i + 1;
      }
      if (targetSlide >= seq.length) targetSlide = seq.length - 1;

      setSubIndex((prev) => {
        if (prev !== targetSlide) {
          resolveAndSend(item, targetSlide);
          return targetSlide;
        }
        return prev;
      });
    }, 100);
  }, [resolveAndSend]);

  const startHymnAutoPlay = useCallback(
    (item: ViewItem, hymnIdx: number) => {
      stopHymnAutoPlay();
      const hymnNum = parseInt(item.ref, 10);

      const audioMode = settings.hymnalAudioMode === 'sung' ? 'cantado' : 'instrumental';
      const padded = String(hymnNum).padStart(3, '0');
      const src = `hymnal-audio://${audioMode}/${padded}.mp3`;

      const audio = new Audio(src);
      audioRef.current = audio;
      currentHymnRef.current = { number: hymnNum, hymnIndex: hymnIdx };
      setHymnAudio({ playing: false, currentTime: 0, duration: 0, hasAudio: true });

      audio.addEventListener('loadedmetadata', () => {
        setHymnAudio((s) => ({ ...s, duration: audio.duration }));
        startAutoAdvance(item);
      });
      audio.addEventListener('timeupdate', () => {
        setHymnAudio((s) => ({ ...s, currentTime: audio.currentTime, playing: !audio.paused }));
      });
      audio.addEventListener('play',  () => setHymnAudio((s) => ({ ...s, playing: true })));
      audio.addEventListener('pause', () => setHymnAudio((s) => ({ ...s, playing: false })));

      audio.addEventListener('ended', () => {
        stopHymnAutoPlay();
        // Read *fresh* nav state — this fires long after the closure was created.
        const { isLive: live, activeViewId: avid, views: vs, currentItemIndex: cur } = navRef.current;
        if (!live || !avid) return;
        const view = vs.find((v) => v.id === avid);
        if (!view) return;
        const visible = view.items.filter((i) => !i.hidden && !i.deleted);

        if (cur < visible.length - 1) {
          setCompletedItemIds((prev) => new Set(prev).add(visible[cur].id));
          const nextIdx = cur + 1;
          setCurrentItemIndex(nextIdx);
          setSubIndex(0);
          setTimeout(() => {
            const nextItem = visible[nextIdx];
            if (!nextItem) return;
            resolveAndSend(nextItem, 0);
            if (nextItem.type === 'hymn') startHymnAutoPlayRef.current?.(nextItem, nextIdx);
          }, 300);
        } else {
          setIsLive(false);
          setIsPaused(false);
          setCurrentItemIndex(-1);
          setSubIndex(-1);
          sendPresentation({ type: 'clear', data: null });
        }
      });

      audio.addEventListener('error', (e) => {
        console.error('Hymn audio load error:', e);
        stopHymnAutoPlay();
      });

      audio.play().catch((err) => {
        console.error('Hymn audio play error:', err);
      });
    },
    [stopHymnAutoPlay, startAutoAdvance, settings, resolveAndSend, sendPresentation]
  );
  // Keep the chaining ref pointed at the latest implementation.
  startHymnAutoPlayRef.current = startHymnAutoPlay;

  /** Play/pause the live hymn's track from the transport bar. */
  const toggleHymnAudio = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) a.play().catch(() => {}); else a.pause();
  }, []);

  /** Seek the live hymn's track to an absolute time (ms); auto-advance maps it to a slide. */
  const seekHymnAudioMs = useCallback((ms: number) => {
    const a = audioRef.current;
    if (!a) return;
    const dur = a.duration || 0;
    a.currentTime = Math.max(0, Math.min(ms / 1000, dur > 0 ? dur : ms / 1000));
    setHymnAudio((s) => ({ ...s, currentTime: a.currentTime }));
  }, []);

  // ── Live presentation ──
  const goLive = useCallback((startIndex?: number) => {
    if (!activeView) return;
    const visible = getVisibleItems(activeView);
    if (visible.length === 0) return;

    const idx = startIndex !== undefined && startIndex >= 0 && startIndex < visible.length ? startIndex : 0;

    if (settings.defaultBackground) {
      sendPresentation({
        type: 'background',
        data: { name: settings.defaultBackground },
      });
    }

    setIsLive(true);
    setIsPaused(false);
    setCurrentItemIndex(idx);
    setSubIndex(0);
    const completed = new Set<string>();
    for (let i = 0; i < idx; i++) completed.add(visible[i].id);
    setCompletedItemIds(completed);

    setTimeout(() => {
      const item = visible[idx];
      resolveAndSend(item, 0);

      // Start hymn auto-play if this is a hymn item
      if (item.type === 'hymn') {
        startHymnAutoPlay(item, idx);
      }
    }, 300);
  }, [activeView, getVisibleItems, settings.defaultBackground, resolveAndSend, startHymnAutoPlay]);

  const stopLive = useCallback(() => {
    stopHymnAutoPlay();
    setIsLive(false);
    setIsPaused(false);
    setCurrentItemIndex(-1);
    setSubIndex(0);
    setCompletedItemIds(new Set());
    sendPresentation({ type: 'clear', data: null });
  }, [stopHymnAutoPlay, sendPresentation]);

  const pauseLive = useCallback(() => {
    setIsPaused(true);
    // Hold the music while paused — the auto-advance loop already idles when the
    // element is paused, so this also freezes timed slide changes.
    audioRef.current?.pause();
    if (settings.defaultBackground) {
      sendPresentation({
        type: 'background',
        data: { name: settings.defaultBackground },
      });
    }
  }, [settings.defaultBackground, sendPresentation]);

  const resumeLive = useCallback(() => {
    setIsPaused(false);
    if (!activeView) return;
    const visible = getVisibleItems(activeView);
    if (currentItemIndex >= 0 && currentItemIndex < visible.length) {
      const item = visible[currentItemIndex];
      resolveAndSend(item, subIndex);
      // Resume the held track if this item is the playing hymn.
      audioRef.current?.play().catch(() => {});
    }
  }, [activeView, getVisibleItems, currentItemIndex, subIndex, resolveAndSend]);

  const goNext = useCallback(() => {
    if (!activeView || !isLive || isPaused) return;
    const visible = getVisibleItems(activeView);
    const currentItem = visible[currentItemIndex];
    if (!currentItem) return;

    const totalSub = getSubSlideCount(currentItem);
    const nextSub = subIndex + 1;

    if (nextSub < totalSub) {
      // Advance within the same item (next stanza) — keep the music in sync.
      setSubIndex(nextSub);
      resolveAndSend(currentItem, nextSub);
      seekHymnAudioToSlide(currentItem, nextSub);
    } else if (currentItemIndex < visible.length - 1) {
      // Move to next item
      stopHymnAutoPlay(); // Stop current hymn if playing
      setCompletedItemIds((prev) => new Set(prev).add(currentItem.id));
      const nextIndex = currentItemIndex + 1;
      setCurrentItemIndex(nextIndex);
      setSubIndex(0);
      const nextItem = visible[nextIndex];
      resolveAndSend(nextItem, 0);

      // Start hymn auto-play if next item is a hymn
      if (nextItem.type === 'hymn') {
        startHymnAutoPlay(nextItem, nextIndex);
      }
    } else {
      // Last sub-slide of last item — mark complete
      setCompletedItemIds((prev) => new Set(prev).add(currentItem.id));
    }
  }, [activeView, isLive, isPaused, currentItemIndex, subIndex, getVisibleItems, getSubSlideCount, resolveAndSend, seekHymnAudioToSlide, stopHymnAutoPlay, startHymnAutoPlay]);

  const goPrevious = useCallback(() => {
    if (!activeView || !isLive || isPaused) return;
    const visible = getVisibleItems(activeView);

    if (subIndex > 0) {
      // Go back within the same item (previous stanza) — keep the music in sync.
      const prevSub = subIndex - 1;
      setSubIndex(prevSub);
      resolveAndSend(visible[currentItemIndex], prevSub);
      seekHymnAudioToSlide(visible[currentItemIndex], prevSub);
    } else if (currentItemIndex > 0) {
      // Leaving this item — stop its music before stepping back.
      stopHymnAutoPlay();
      // Move to previous item's last sub-slide
      const prevIndex = currentItemIndex - 1;
      const prevItem = visible[prevIndex];
      setCompletedItemIds((prev) => {
        const next = new Set(prev);
        next.delete(prevItem.id);
        return next;
      });
      setCurrentItemIndex(prevIndex);
      // Restart the previous item from its first slide (hymns replay from the top
      // with their track) rather than dropping in on the last stanza.
      setSubIndex(0);
      resolveAndSend(prevItem, 0);
      if (prevItem.type === 'hymn') {
        startHymnAutoPlay(prevItem, prevIndex);
      }
    }
  }, [activeView, isLive, isPaused, currentItemIndex, subIndex, getVisibleItems, getSubSlideCount, resolveAndSend, seekHymnAudioToSlide, stopHymnAutoPlay, startHymnAutoPlay]);

  const goToItem = useCallback(
    (index: number) => {
      if (!activeView || !isLive) return;
      const visible = getVisibleItems(activeView);
      if (index < 0 || index >= visible.length) return;
      // Jumping to a different item — stop whatever hymn is currently playing.
      stopHymnAutoPlay();
      const newCompleted = new Set<string>();
      for (let i = 0; i < index; i++) {
        newCompleted.add(visible[i].id);
      }
      setCompletedItemIds(newCompleted);
      setCurrentItemIndex(index);
      setSubIndex(0);
      setIsPaused(false);
      const item = visible[index];
      resolveAndSend(item, 0);
      // Start audio + timed auto-advance if we landed on a hymn.
      if (item.type === 'hymn') {
        startHymnAutoPlay(item, index);
      }
    },
    [activeView, isLive, getVisibleItems, resolveAndSend, stopHymnAutoPlay, startHymnAutoPlay]
  );

  /** Jump straight to a sub-slide of the live item (section markers in the transport). */
  const goToSubSlide = useCallback((slideIdx: number) => {
    if (!activeView || !isLive) return;
    const visible = getVisibleItems(activeView);
    const item = visible[currentItemIndex];
    if (!item) return;
    const total = getSubSlideCount(item);
    const clamped = Math.max(0, Math.min(slideIdx, total - 1));
    setSubIndex(clamped);
    resolveAndSend(item, clamped);
    seekHymnAudioToSlide(item, clamped);
  }, [activeView, isLive, getVisibleItems, currentItemIndex, getSubSlideCount, resolveAndSend, seekHymnAudioToSlide]);

  const previewItem = useCallback(
    (item: ViewItem) => {
      resolveAndSend(item, 0);
    },
    [resolveAndSend]
  );

  // ── Cleanup on unmount ──
  useEffect(() => {
    return () => {
      stopHymnAutoPlay();
    };
  }, [stopHymnAutoPlay]);

  const contextValue = useMemo<ViewsContextValue>(() => ({
    views,
    groups,
    activeViewId,
    isLive,
    isPaused,
    currentItemIndex,
    subIndex,
    completedItemIds,
    openView,
    closeView,
    createView,
    softDeleteView,
    restoreView,
    permanentDeleteView,
    archiveView,
    unarchiveView,
    renameView,
    updateViewSchedule,
    duplicateView,
    togglePin,
    toggleLock,
    setViewGroup,
    createGroup,
    renameGroup,
    deleteGroup,
    toggleGroupLock,
    addItem,
    addItems,
    removeItem,
    restoreItem,
    permanentDeleteItem,
    renameItem,
    toggleHideItem,
    moveItem,
    goLive,
    stopLive,
    pauseLive,
    resumeLive,
    goNext,
    goPrevious,
    goToItem,
    goToSubSlide,
    hymnAudio,
    toggleHymnAudio,
    seekHymnAudioMs,
    previewItem,
    getSubSlideCount,
    reorderActiveViews,
    activeViews,
    archivedViews,
    deletedViews,
  }), [
    views, groups, activeViewId, isLive, isPaused, currentItemIndex, subIndex, completedItemIds,
    openView, closeView, createView, softDeleteView, restoreView, permanentDeleteView,
    archiveView, unarchiveView, renameView, updateViewSchedule, duplicateView,
    togglePin, toggleLock, setViewGroup, createGroup, renameGroup, deleteGroup, toggleGroupLock,
    addItem, addItems, removeItem, restoreItem, permanentDeleteItem, renameItem,
    toggleHideItem, moveItem, goLive, stopLive, pauseLive, resumeLive, goNext,
    goPrevious, goToItem, goToSubSlide, hymnAudio, toggleHymnAudio, seekHymnAudioMs,
    previewItem, getSubSlideCount, reorderActiveViews,
    activeViews, archivedViews, deletedViews,
  ]);

  return (
    <ViewsContext.Provider value={contextValue}>
      {children}
    </ViewsContext.Provider>
  );
}
