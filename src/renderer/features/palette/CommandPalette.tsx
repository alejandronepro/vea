import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  BookOpen,
  CircleSlash,
  Image as ImageIcon,
  ListChecks,
  ListMusic,
  type LucideIcon,
  Play,
  Search,
  Settings2,
} from 'lucide-react';
import { formatRef, parseQuery } from '../../domain/bible';
import { bibleCue, fileCue, hymnCue } from '../../domain/deck';
import { searchHymns } from '../../domain/hymnal';
import { sendCue, startService } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { useUi } from '../../state/uiStore';
import { matches } from '../../lib/util';
import { Kbd } from '../../ui';
import { t } from '../../lib/i18n';

interface Entry {
  id: string;
  group: string;
  icon: LucideIcon;
  title: string;
  detail?: string;
  run(): void;
}

const MAX_PER_GROUP = 6;

/**
 * Search everything.
 *
 * One field that reaches a hymn by number, a passage by reference, a saved
 * asset by name, a service by name, or an app action by what it does. It exists
 * because during a service the fastest path to anything should be the same
 * path: press ⌘K and type.
 */
export function CommandPalette() {
  const open = useUi((s) => s.paletteOpen);
  const close = useUi((s) => s.closePalette);
  const seed = useUi((s) => s.paletteSeed);
  const setTab = useUi((s) => s.go);

  const assets = useLibrary((s) => s.assets);
  const services = useLibrary((s) => s.services);
  const recentHymns = useLibrary((s) => s.recents.hymns);
  const language = useSettings((s) => s.settings.language);
  const setBlack = useOutput((s) => s.setBlack);
  const clear = useOutput((s) => s.clear);

  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery(seed);
    setCursor(0);
    // A frame's delay lets the dialog mount before focus moves into it.
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const entries = useMemo<Entry[]>(() => {
    const text = query.trim();
    const out: Entry[] = [];

    // Hymns. With no query, the operator's recent picks stand in for results.
    const hymnSource = text
      ? searchHymns(text, MAX_PER_GROUP).map((hit) => hit.hymn)
      : recentHymns
          .map((number) => searchHymns(String(number), 1)[0]?.hymn)
          .filter((hymn): hymn is NonNullable<typeof hymn> => !!hymn)
          .slice(0, MAX_PER_GROUP);

    for (const hymn of hymnSource) {
      out.push({
        id: `hymn-${hymn.number}`,
        group: text ? t('palette.hymns') : t('palette.recent'),
        icon: ListMusic,
        title: `${hymn.number} · ${hymn.title}`,
        detail: hymn.category,
        run: () => void sendCue(hymnCue(hymn.number)),
      });
    }

    // A typed reference becomes a single, unambiguous result.
    const ref = text ? parseQuery(text) : null;
    if (ref) {
      out.push({
        id: 'bible-ref',
        group: t('palette.bible'),
        icon: BookOpen,
        title: formatRef(ref, language),
        detail: t('common.send'),
        run: () => void sendCue(bibleCue(ref, language)),
      });
    }

    if (text) {
      for (const asset of assets.filter((a) => matches(a.name, text)).slice(0, MAX_PER_GROUP)) {
        out.push({
          id: `asset-${asset.id}`,
          group: t('palette.assets'),
          icon: ImageIcon,
          title: asset.name,
          detail: asset.kind,
          run: () => void sendCue(fileCue(asset.path, asset.name)),
        });
      }

      for (const service of services
        .filter((s) => !s.archived && matches(s.name, text))
        .slice(0, MAX_PER_GROUP)) {
        out.push({
          id: `service-${service.id}`,
          group: t('palette.services'),
          icon: ListChecks,
          title: service.name,
          detail: `${service.cues.length} ${service.cues.length === 1 ? 'elemento' : 'elementos'}`,
          run: () => void startService(service.id),
        });
      }
    }

    const actions: Entry[] = [
      {
        id: 'action-black',
        group: t('palette.actions'),
        icon: CircleSlash,
        title: t('transport.black'),
        run: () => setBlack(true),
      },
      {
        id: 'action-clear',
        group: t('palette.actions'),
        icon: Play,
        title: t('monitor.clear'),
        run: clear,
      },
      {
        id: 'action-settings',
        group: t('palette.actions'),
        icon: Settings2,
        title: t('nav.settings'),
        run: () => setTab('settings'),
      },
    ];
    out.push(...actions.filter((action) => !text || matches(action.title, text)));

    return out;
  }, [query, recentHymns, assets, services, language, setBlack, clear, setTab]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${cursor}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  if (!open) return null;

  const choose = (entry: Entry | undefined) => {
    if (!entry) return;
    entry.run();
    close();
  };

  let lastGroup = '';

  return (
    <div
      className="scrim fixed inset-0 z-50 flex items-start justify-center pt-[10vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('nav.search')}
        className="pop w-[620px] max-w-[92vw] overflow-hidden rounded-float border border-ink-500 bg-ink-800 shadow-lift"
      >
        <div className="rule-b flex h-14 items-center gap-3 px-4">
          <Search size={18} className="shrink-0 text-signal" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') close();
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setCursor((c) => Math.min(c + 1, entries.length - 1));
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setCursor((c) => Math.max(c - 1, 0));
              }
              if (event.key === 'Enter') {
                event.preventDefault();
                choose(entries[cursor]);
              }
            }}
            placeholder={t('palette.placeholder')}
            className="h-full flex-1 bg-transparent text-lead text-bone placeholder:text-bone-faint focus:outline-none"
          />
          <Kbd>esc</Kbd>
        </div>

        {entries.length === 0 ? (
          <p className="px-4 py-8 text-center text-base text-bone-faint">{t('palette.noResults')}</p>
        ) : (
          <ul ref={listRef} className="max-h-[56vh] overflow-y-auto p-1.5">
            {entries.map((entry, index) => {
              const Icon = entry.icon;
              const newGroup = entry.group !== lastGroup;
              lastGroup = entry.group;

              return (
                <li key={entry.id}>
                  {newGroup && (
                    <p className="px-3 pb-1 pt-2.5 text-micro font-bold uppercase tracking-[0.06em] text-bone-faint">
                      {entry.group}
                    </p>
                  )}
                  <button
                    type="button"
                    data-index={index}
                    onMouseEnter={() => setCursor(index)}
                    onClick={() => choose(entry)}
                    className={clsx(
                      'flex w-full items-center gap-3 rounded-control px-3 py-2 text-left transition-colors duration-100',
                      index === cursor ? 'bg-signal-soft shadow-[inset_0_0_0_1px_var(--signal-edge)]' : 'hover:bg-ink-700',
                    )}
                  >
                    <Icon
                      size={15}
                      className={clsx(
                        'shrink-0',
                        index === cursor ? 'text-signal' : 'text-bone-faint',
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate text-base text-bone">{entry.title}</span>
                    {entry.detail && (
                      <span className="shrink-0 truncate text-small text-bone-faint">
                        {entry.detail}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
