import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useViews } from '../context/ViewsContext';
import { useSettings } from '../context/SettingsContext';
import { hymnal } from '../data/hymnal';
import { BIBLE_VERSIONS, BIBLE_BOOKS_EN, CHAPTER_COUNTS, getBookNames } from '../data/bible';
import { getChapter } from '../data/bible-loader';
import { parseVerseRange, indicesToRangeString, toSuperscript } from '../utils/bibleUtils';
import {
  FaXmark,
  FaMusic,
  FaBookBible,
  FaFilm,
  FaFolderOpen,
  FaDownload,
  FaImage,
  FaCheck,
  FaFileVideo,
  FaFileAudio,
  FaFileImage,
  FaFile,
  FaMagnifyingGlass,
  FaChevronLeft,
} from 'react-icons/fa6';

type ImportTab = 'files' | 'hymnal' | 'bible' | 'downloads' | 'assets';

const TABS: { id: ImportTab; label: string; icon: typeof FaMusic }[] = [
  { id: 'files', label: 'Files', icon: FaFolderOpen },
  { id: 'hymnal', label: 'Hymnal', icon: FaMusic },
  { id: 'bible', label: 'Bible', icon: FaBookBible },
  { id: 'downloads', label: 'Downloads', icon: FaDownload },
  { id: 'assets', label: 'Assets', icon: FaImage },
];

const FILE_ICONS: Record<string, typeof FaFile> = {
  video: FaFileVideo,
  audio: FaFileAudio,
  image: FaFileImage,
  file: FaFile,
};

interface ImportModalProps {
  viewId: string;
  onClose: () => void;
}

export default function ImportModal({ viewId, onClose }: ImportModalProps) {
  const { addItems } = useViews();
  const { downloads, backgrounds, settings } = useSettings();
  const lang = settings.appLanguage;
  const bookNames = useMemo(() => getBookNames(lang), [lang]);
  const [activeTab, setActiveTab] = useState<ImportTab>('files');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [hymnQuery, setHymnQuery] = useState('');
  const [bibleQuery, setBibleQuery] = useState('');

  // Bible browser state
  const [bibleBookIdx, setBibleBookIdx] = useState<number | null>(null);
  const [bibleChapter, setBibleChapter] = useState<number | null>(null);
  const [bibleVerses, setBibleVerses] = useState<{ reference: string; verse: number; texts: Record<string, string> }[]>([]);
  const [bibleSelectedVerses, setBibleSelectedVerses] = useState<Set<number>>(new Set());
  const [bibleLoading, setBibleLoading] = useState(false);
  const [bibleBookQuery, setBibleBookQuery] = useState('');
  const [bibleVersions, setBibleVersions] = useState<string[]>(() => {
    const v = settings.defaultBibleVersion || 'rvr1960';
    return [v];
  });
  const bibleSearchRef = useRef<HTMLInputElement>(null);
  const bibleVerseInputRef = useRef<HTMLInputElement>(null);
  const bibleVerseListRef = useRef<HTMLDivElement>(null);
  const [bibleVerseInput, setBibleVerseInput] = useState('');

  // Load bible chapter
  const loadBibleChapter = useCallback(async (bookIdx: number, chapter: number) => {
    setBibleLoading(true);
    try {
      const results = await Promise.all(
        bibleVersions.map(async (vid) => {
          try {
            const verses = await getChapter(vid, bookIdx, chapter - 1);
            return { vid, verses };
          } catch {
            return { vid, verses: [] as string[] };
          }
        })
      );
      const maxV = Math.max(...results.map(r => r.verses.length), 0);
      const loaded = [];
      for (let v = 0; v < maxV; v++) {
        const texts: Record<string, string> = {};
        for (const { vid, verses } of results) {
          if (verses[v]) texts[vid] = verses[v];
        }
        loaded.push({
          reference: `${BIBLE_BOOKS_EN[bookIdx]} ${chapter}:${v + 1}`,
          verse: v + 1,
          texts,
        });
      }
      setBibleVerses(loaded);
    } catch {
      setBibleVerses([]);
    } finally {
      setBibleLoading(false);
    }
  }, [bibleVersions]);

  useEffect(() => {
    if (bibleBookIdx !== null && bibleChapter !== null) {
      loadBibleChapter(bibleBookIdx, bibleChapter);
    }
  }, [bibleBookIdx, bibleChapter, loadBibleChapter]);

  // Filter books
  const filteredBibleBooks = useMemo(() => {
    const indices = bookNames.map((_: string, i: number) => i);
    if (!bibleBookQuery) return indices;
    const q = bibleBookQuery.toLowerCase();
    return indices.filter((i: number) =>
      bookNames[i].toLowerCase().includes(q) || BIBLE_BOOKS_EN[i].toLowerCase().includes(q)
    );
  }, [bibleBookQuery, bookNames]);

  const bibleOT = useMemo(() => filteredBibleBooks.filter((i: number) => i < 39), [filteredBibleBooks]);
  const bibleNT = useMemo(() => filteredBibleBooks.filter((i: number) => i >= 39), [filteredBibleBooks]);

  const bibleAvailableChapters = useMemo(() => {
    if (bibleBookIdx === null) return [];
    return Array.from({ length: CHAPTER_COUNTS[bibleBookIdx] ?? 0 }, (_, i) => i + 1);
  }, [bibleBookIdx]);

  const addBibleToSelected = () => {
    // No longer used — kept for reference, may remove
  };

  // Direct Bible import functions
  const importBibleVerses = () => {
    if (bibleBookIdx === null || bibleChapter === null) return;
    const indices = [...bibleSelectedVerses].sort((a, b) => a - b);
    if (indices.length === 0) return;
    const versions = bibleVersions.map(id => id.toUpperCase()).join('/');
    if (indices.length === 1) {
      const v = bibleVerses[indices[0]];
      if (v) {
        addItems(viewId, [{ type: 'bible', label: `${v.reference} (${versions})`, ref: v.reference }]);
      }
    } else {
      const rangeStr = indicesToRangeString(indices);
      const bookName = BIBLE_BOOKS_EN[bibleBookIdx];
      const ref = `${bookName} ${bibleChapter}:${rangeStr}`;
      addItems(viewId, [{ type: 'bible', label: `${ref} (${versions})`, ref }]);
    }
    onClose();
  };

  const importBibleChapter = () => {
    if (bibleBookIdx === null || bibleChapter === null) return;
    const versions = bibleVersions.map(id => id.toUpperCase()).join('/');
    const bookName = BIBLE_BOOKS_EN[bibleBookIdx];
    const totalVerses = bibleVerses.length;
    const ref = `${bookName} ${bibleChapter}:1-${totalVerses}`;
    const localName = bookNames[bibleBookIdx];
    addItems(viewId, [{
      type: 'bible' as const,
      label: `${localName} ${bibleChapter} (${versions})`,
      ref,
    }]);
    onClose();
  };

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleImport = () => {
    const items: { type: 'hymn' | 'bible' | 'media' | 'background'; label: string; ref: string }[] = [];

    selected.forEach((key) => {
      const [source, ...rest] = key.split('::');
      const id = rest.join('::');
      if (source === 'hymn') {
        const h = hymnal.find((h) => h.number.toString() === id);
        if (h) items.push({ type: 'hymn', label: `Hymn #${h.number} — ${h.title}`, ref: id });
      } else if (source === 'bible') {
        const parts = id.split('||');
        const ref = parts[0];
        const versions = parts[1] || 'RVR';
        items.push({ type: 'bible', label: `${ref} (${versions})`, ref });
      } else if (source === 'file') {
        items.push({ type: 'media', label: id, ref: `~/Downloads/${id}` });
      } else if (source === 'download') {
        items.push({ type: 'media', label: id, ref: `~/VeaMedia/${id}` });
      } else if (source === 'asset') {
        items.push({ type: 'background', label: id, ref: id });
      }
    });

    if (items.length > 0) {
      addItems(viewId, items);
    }
    onClose();
  };

  // Filtered hymns
  const filteredHymns = hymnal.filter(
    (h) =>
      h.number.toString().includes(hymnQuery) ||
      h.title.toLowerCase().includes(hymnQuery.toLowerCase())
  );

  // Filtered bible verses — Bible browsing is done in the dedicated Bible panel
  const filteredBible: { reference: string; texts: Record<string, string> }[] = [];

  // Auto-focus bible search
  useEffect(() => {
    if (activeTab === 'bible' && bibleBookIdx === null) {
      setTimeout(() => bibleSearchRef.current?.focus(), 50);
    }
  }, [activeTab, bibleBookIdx]);

  // Handle verse input change for bible tab
  const handleBibleVerseInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/[^\d,\-]/g, '');
    setBibleVerseInput(val);
    if (!val) {
      setBibleSelectedVerses(new Set());
      return;
    }
    const indices = parseVerseRange(val, bibleVerses.length);
    setBibleSelectedVerses(new Set(indices));
    // Scroll to the first selected verse
    if (indices.length > 0 && bibleVerseListRef.current) {
      const firstIdx = Math.min(...indices);
      const buttons = bibleVerseListRef.current.querySelectorAll('[data-verse-idx]');
      const target = Array.from(buttons).find(el => el.getAttribute('data-verse-idx') === String(firstIdx));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="flex h-[80vh] w-[760px] max-w-[92vw] flex-col rounded-2xl border border-vea-border bg-vea-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-vea-border px-6 py-4">
          <h3 className="text-xl font-semibold">Import Items</h3>
          <button onClick={onClose} className="rounded-lg p-2 text-vea-muted hover:bg-vea-border/30 hover:text-vea-text">
            <FaXmark />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-vea-border px-6 py-2.5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => { setActiveTab(tab.id); setSelected(new Set()); }}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm transition-colors ${
                  activeTab === tab.id
                    ? 'bg-vea-accent/20 text-vea-accent'
                    : 'text-vea-muted hover:bg-vea-border/30 hover:text-vea-text'
                }`}
              >
                <Icon size={13} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'files' && (
            <div>
              <p className="mb-3 text-sm text-vea-muted">Select files from your computer</p>
              <div className="flex flex-col items-center justify-center gap-3 py-8">
                <FaFolderOpen className="text-4xl text-vea-muted/50" />
                <button
                  onClick={async () => {
                    try {
                      const result = await window.veaAPI?.openFileDialog('media');
                      if (result && Array.isArray(result)) {
                        const newSelected = new Set(selected);
                        result.forEach((file) => {
                          const name = file.name || file.src.split('/').pop() || file.src;
                          newSelected.add(`file::${name}`);
                        });
                        setSelected(newSelected);
                      }
                    } catch {
                      // dialog cancelled or unavailable
                    }
                  }}
                  className="rounded-lg border border-vea-border px-4.5 py-2.5 text-sm text-vea-text hover:border-vea-accent/40 hover:bg-vea-accent/10"
                >
                  Browse Files…
                </button>
                {Array.from(selected).filter(k => k.startsWith('file::')).length > 0 && (
                  <div className="mt-3 w-full space-y-1.5">
                    {Array.from(selected).filter(k => k.startsWith('file::')).map((key) => {
                      const name = key.replace('file::', '');
                      return (
                        <div key={key} className="flex items-center gap-3 rounded-lg border border-vea-accent bg-vea-accent/10 px-3 py-3">
                          <FaFile className="text-vea-muted" size={15} />
                          <span className="flex-1 text-sm">{name}</span>
                          <button onClick={() => toggle(key)} className="text-sm text-vea-muted hover:text-red-400">Remove</button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'hymnal' && (
            <div>
              <input
                value={hymnQuery}
                onChange={(e) => setHymnQuery(e.target.value)}
                placeholder="Search by number or title…"
                className="mb-3 w-full rounded-lg border border-vea-border bg-vea-bg px-3.5 py-2.5 text-sm text-vea-text placeholder-vea-muted outline-none focus:border-vea-accent"
              />
              <div className="space-y-1.5">
                {filteredHymns.map((h) => {
                  const key = `hymn::${h.number}`;
                  const isSelected = selected.has(key);
                  return (
                    <button
                      key={h.number}
                      onClick={() => toggle(key)}
                    className={`flex w-full items-center gap-3 rounded-lg border px-3.5 py-3 text-left transition-all ${
                        isSelected
                          ? 'border-vea-accent bg-vea-accent/10'
                          : 'border-vea-border bg-vea-bg hover:border-vea-accent/30'
                      }`}
                    >
                      <FaMusic className="text-purple-400" size={13} />
                      <span className="flex-1 text-sm">
                        <span className="text-vea-accent">#{h.number}</span> {h.title}
                      </span>
                      <span className="text-sm text-vea-muted">
                        {h.stanzas.length} stanza{h.stanzas.length > 1 ? 's' : ''}
                      </span>
                      {isSelected && <FaCheck className="text-vea-accent" size={13} />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'bible' && (
            <div>
              {/* Back button when drilling in */}
              {bibleBookIdx !== null && (
                <button
                  onClick={() => {
                    if (bibleChapter !== null) {
                      setBibleChapter(null);
                      setBibleVerses([]);
                      setBibleSelectedVerses(new Set());
                      setBibleVerseInput('');
                    } else {
                      setBibleBookIdx(null);
                    }
                  }}
                  className="mb-3 flex items-center gap-1.5 text-sm text-vea-accent hover:underline"
                >
                  <FaChevronLeft size={11} />
                  {bibleChapter !== null ? `${bookNames[bibleBookIdx]} — Chapters` : 'All Books'}
                </button>
              )}

              {/* Book browser */}
              {bibleBookIdx === null && (
                <>
                  <div className="relative mb-3">
                    <FaMagnifyingGlass size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-vea-muted/50" />
                    <input
                      ref={bibleSearchRef}
                      value={bibleBookQuery}
                      onChange={(e) => setBibleBookQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const first = filteredBibleBooks[0];
                          if (first !== undefined) {
                            setBibleBookIdx(first);
                            setBibleBookQuery('');
                          }
                        }
                      }}
                      placeholder="Search books…"
                      className="w-full rounded-lg border border-vea-border bg-vea-bg py-2.5 pl-8 pr-3.5 text-sm text-vea-text placeholder-vea-muted/50 outline-none focus:border-vea-accent"
                      autoFocus
                    />
                  </div>
                  {bibleOT.length > 0 && (
                    <div className="mb-3">
                      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-vea-muted/60">Old Testament</p>
                      <div className="flex flex-wrap gap-1">
                        {bibleOT.map((i) => (
                          <button key={i} onClick={() => { setBibleBookIdx(i); setBibleBookQuery(''); }}
                            className="rounded-md border border-vea-border/50 px-2.5 py-1.5 text-sm text-vea-muted hover:border-vea-accent/40 hover:bg-vea-accent/5"
                          >{bookNames[i]}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  {bibleNT.length > 0 && (
                    <div className="mb-3">
                      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-vea-muted/60">New Testament</p>
                      <div className="flex flex-wrap gap-1">
                        {bibleNT.map((i) => (
                          <button key={i} onClick={() => { setBibleBookIdx(i); setBibleBookQuery(''); }}
                            className="rounded-md border border-vea-border/50 px-2.5 py-1.5 text-sm text-vea-muted hover:border-vea-accent/40 hover:bg-vea-accent/5"
                          >{bookNames[i]}</button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Chapter grid */}
              {bibleBookIdx !== null && bibleChapter === null && (
                <div>
                  <p className="mb-2 text-sm font-semibold text-vea-text">{bookNames[bibleBookIdx]}</p>
                  <div className="flex flex-wrap gap-1">
                    {bibleAvailableChapters.map((ch) => (
                      <button key={ch} onClick={() => { setBibleChapter(ch); setBibleSelectedVerses(new Set()); setBibleVerseInput(''); }}
                        className="min-w-[2.4rem] rounded-md border border-vea-border/50 px-2 py-1.5 text-sm font-medium text-vea-muted hover:border-vea-accent/40 hover:bg-vea-accent/5"
                      >{ch}</button>
                    ))}
                  </div>
                </div>
              )}

              {/* Verse list */}
              {bibleBookIdx !== null && bibleChapter !== null && (
                <div>
                  <div className="mb-3 flex items-center gap-2">
                    <p className="text-sm font-semibold text-vea-text">
                      {bookNames[bibleBookIdx]} {bibleChapter}
                    </p>
                    <span className="text-sm text-vea-muted">{bibleVerses.length} verses</span>
                    <div className="ml-auto flex items-center gap-2">
                      <input
                        ref={bibleVerseInputRef}
                        value={bibleVerseInput}
                        onChange={handleBibleVerseInput}
                        placeholder="e.g. 1-4"
                        className="w-24 rounded-lg border border-vea-border bg-vea-bg px-2.5 py-1.5 text-center text-sm text-vea-text placeholder-vea-muted/40 outline-none focus:border-vea-accent"
                      />
                    </div>
                  </div>
                  {bibleLoading ? (
                    <div className="flex items-center justify-center py-6">
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-vea-accent border-t-transparent" />
                    </div>
                  ) : (
                    <div ref={bibleVerseListRef} className="max-h-[40vh] space-y-0.5 overflow-y-auto">
                      {bibleVerses.map((verse, idx) => {
                        const isVSel = bibleSelectedVerses.has(idx);
                        return (
                          <button
                            key={verse.reference}
                            data-verse-idx={idx}
                            onClick={(e) => {
                              if (e.metaKey || e.ctrlKey) {
                                setBibleSelectedVerses((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(idx)) next.delete(idx); else next.add(idx);
                                  return next;
                                });
                              } else if (e.shiftKey) {
                                const sorted = [...bibleSelectedVerses].sort((a, b) => a - b);
                                const anchor = sorted.length > 0 ? sorted[0] : 0;
                                const start = Math.min(anchor, idx);
                                const end = Math.max(anchor, idx);
                                const next = new Set<number>();
                                for (let i = start; i <= end; i++) next.add(i);
                                setBibleSelectedVerses(next);
                              } else {
                                setBibleSelectedVerses(new Set([idx]));
                              }
                              setBibleVerseInput(indicesToRangeString([...bibleSelectedVerses, idx].filter((v, i, a) => a.indexOf(v) === i)));
                            }}
                            className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm transition-all ${
                              isVSel
                                ? 'border-vea-accent bg-vea-accent/15'
                                : 'border-transparent hover:bg-vea-accent/5'
                            }`}
                          >
                            <span className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                              isVSel ? 'bg-vea-accent text-white' : 'bg-vea-accent/10 text-vea-accent/70'
                            }`}>
                              {verse.verse}
                            </span>
                            <span className="flex-1 truncate text-vea-text">
                              {verse.texts[bibleVersions[0]] || Object.values(verse.texts)[0]}
                            </span>
                            {isVSel && <FaCheck className="text-vea-accent" size={10} />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'downloads' && (
            <div>
              <p className="mb-3 text-xs text-vea-muted">~/VeaMedia (Downloaded Media)</p>
              <div className="space-y-1.5">
                {downloads.filter(d => !d.deleted).map((f) => {
                  const key = `download::${f.name}`;
                  const isSelected = selected.has(key);
                  const Icon = f.format === 'audio' ? FaFileAudio : FaFileVideo;
                  return (
                    <button
                      key={f.id}
                      onClick={() => toggle(key)}
                    className={`flex w-full items-center gap-3 rounded-lg border px-3.5 py-3 text-left transition-all ${
                        isSelected
                          ? 'border-vea-accent bg-vea-accent/10'
                          : 'border-vea-border bg-vea-bg hover:border-vea-accent/30'
                      }`}
                    >
                      <Icon className="text-blue-400" size={15} />
                      <span className="flex-1 text-sm">{f.name}</span>
                      {f.size && <span className="text-xs text-vea-muted">{f.size}</span>}
                      {isSelected && <FaCheck className="text-vea-accent" size={13} />}
                    </button>
                  );
                })}
                {downloads.filter(d => !d.deleted).length === 0 && (
                  <p className="py-4 text-center text-sm text-vea-muted">No downloads available</p>
                )}
              </div>
            </div>
          )}

          {activeTab === 'assets' && (
            <div className="space-y-1.5">
              {backgrounds.filter(b => !b.deleted).map((a) => {
                const key = `asset::${a.name}`;
                const isSelected = selected.has(key);
                return (
                  <button
                    key={a.id}
                    onClick={() => toggle(key)}
                    className={`flex w-full items-center gap-3 rounded-lg border px-3.5 py-3 text-left transition-all ${
                      isSelected
                        ? 'border-vea-accent bg-vea-accent/10'
                        : 'border-vea-border bg-vea-bg hover:border-vea-accent/30'
                    }`}
                  >
                    <FaImage className="text-pink-400" size={12} />
                    <span className="flex-1 text-sm">{a.name}</span>
                    <span className="text-xs text-vea-muted capitalize">{a.type === 'video-loop' ? 'Video Loop' : 'Image'}</span>
                    {isSelected && <FaCheck className="text-vea-accent" size={12} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-vea-border px-5 py-3">
          <span className="text-xs text-vea-muted">
            {activeTab === 'bible' && bibleChapter !== null
              ? bibleSelectedVerses.size > 0
                ? `${bibleSelectedVerses.size} verse${bibleSelectedVerses.size !== 1 ? 's' : ''} selected`
                : `${bibleVerses.length} verses in chapter`
              : `${selected.size} item${selected.size !== 1 ? 's' : ''} selected`}
          </span>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-vea-muted hover:text-vea-text">
              Cancel
            </button>
            {activeTab === 'bible' && bibleChapter !== null ? (
              <>
                <button
                  onClick={importBibleChapter}
                  disabled={bibleVerses.length === 0}
                  className="rounded-lg border border-vea-accent/40 px-4 py-2 text-sm font-medium text-vea-accent transition-colors hover:bg-vea-accent/10 disabled:opacity-40"
                >
                  Import Chapter
                </button>
                <button
                  onClick={importBibleVerses}
                  disabled={bibleSelectedVerses.size === 0}
                  className="rounded-lg bg-vea-accent px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-vea-accent-hover disabled:opacity-40"
                >
                  Import {bibleSelectedVerses.size > 0 ? `${bibleSelectedVerses.size} Verse${bibleSelectedVerses.size !== 1 ? 's' : ''}` : 'Verses'}
                </button>
              </>
            ) : (
              <button
                onClick={handleImport}
                disabled={selected.size === 0}
                className="rounded-lg bg-vea-accent px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-vea-accent-hover disabled:opacity-40"
              >
                Import {selected.size > 0 ? `(${selected.size})` : ''}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
