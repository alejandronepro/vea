import { useState } from 'react';
import {
  FaPalette,
  FaImage,
  FaFilm,
  FaPen,
  FaTrash,
  FaTrashArrowUp,
  FaUpload,
  FaTv,
} from 'react-icons/fa6';
import { useSettings } from '../context/SettingsContext';
import { useViews } from '../context/ViewsContext';
import { sendToScreen } from '../utils/presentationBus';
import { tr } from '../utils/i18n';

type AssetTab = 'static' | 'video-loops' | 'deleted';

export default function AssetsPanel() {
  const {
    backgrounds,
    addBackground,
    renameBackground,
    deleteBackground,
    restoreBackground,
    logAction,
    settings,
  } = useSettings();
  const lang = settings.appLanguage;
  const { activeViewId, addItem } = useViews();

  const [tab, setTab] = useState<AssetTab>('static');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const activeBgs = backgrounds.filter((b) => !b.deleted);
  const staticBgs = activeBgs.filter((b) => b.type === 'image');
  const videoBgs = activeBgs.filter((b) => b.type === 'video-loop');
  const deletedBgs = backgrounds.filter((b) => b.deleted);

  const commitRename = (id: string) => {
    if (editName.trim()) renameBackground(id, editName.trim());
    setEditingId(null);
  };

  // Import files dragged from the OS file system (Electron exposes the absolute path on File).
  const [fileDragOver, setFileDragOver] = useState(false);
  const VIDEO_EXTS = ['mp4', 'webm', 'mov', 'avi', 'mkv'];
  const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg'];
  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setFileDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    for (const file of files) {
      const p = (file as unknown as { path?: string }).path;
      if (!p) continue;
      const ext = p.split('.').pop()?.toLowerCase() ?? '';
      const type: 'image' | 'video-loop' | null = VIDEO_EXTS.includes(ext) ? 'video-loop' : IMAGE_EXTS.includes(ext) ? 'image' : null;
      if (!type) continue;
      const name = file.name.replace(/\.[^.]+$/, '');
      addBackground({ name, type, src: p });
      logAction('asset:import', `Imported ${type} "${name}" (drag-drop)`);
    }
  };
  const handleFileDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setFileDragOver(true);
  };

  const handleImportBg = async (type: 'image' | 'video-loop') => {
    try {
      const files = await window.veaAPI?.openFileDialog(type);
      if (!files || files.length === 0) return;
      for (const file of files) {
        addBackground({ name: file.name, type, src: file.src });
        logAction('asset:import', `Imported ${type} "${file.name}"`);
      }
    } catch {
      // Fallback if IPC not available (dev mode without Electron)
      const name = `Imported_${Date.now().toString(36)}`;
      const ext = type === 'image' ? '.jpg' : '.mp4';
      addBackground({ name, type, src: `~/VeaMedia/backgrounds/${name}${ext}` });
      logAction('asset:import', `Imported ${type} "${name}"`);
    }
  };

  const tabs: { id: AssetTab; label: string; Icon: typeof FaImage }[] = [
    { id: 'static', label: `${tr('assets.static', lang)} (${staticBgs.length})`, Icon: FaImage },
    { id: 'video-loops', label: `${tr('assets.videoLoops', lang)} (${videoBgs.length})`, Icon: FaFilm },
    { id: 'deleted', label: `${tr('assets.deleted', lang)} (${deletedBgs.length})`, Icon: FaTrash },
  ];

  const BgGrid = ({ items }: { items: typeof activeBgs }) => (
    <div className="grid grid-cols-3 gap-3">
      {items.map((bg) => (
        <div
          key={bg.id}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = 'copy';
            e.dataTransfer.setData('application/vea-item', JSON.stringify({
              type: 'background', label: bg.name, ref: bg.name, displayName: bg.name,
            }));
          }}
          className="group relative cursor-grab overflow-hidden rounded-xl border border-vea-border bg-vea-bg active:cursor-grabbing"
        >
          <div className="flex h-24 items-center justify-center bg-vea-surface">
            {bg.type === 'video-loop' ? (
              <FaFilm className="text-2xl text-vea-muted/30" />
            ) : (
              <FaImage className="text-2xl text-vea-muted/30" />
            )}
          </div>
          <div className="p-2">
            {editingId === bg.id ? (
              <input
                autoFocus
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename(bg.id);
                  if (e.key === 'Escape') setEditingId(null);
                }}
                onBlur={() => commitRename(bg.id)}
                className="w-full rounded border border-vea-accent bg-vea-bg px-1.5 py-0.5 text-xs text-vea-text outline-none"
              />
            ) : (
              <p className="truncate text-xs font-medium">{bg.name}</p>
            )}
            <p className="text-[10px] text-vea-muted capitalize">{bg.type === 'video-loop' ? tr('assets.videoLoop', lang) : tr('assets.image', lang)}</p>
          </div>
          <div className="absolute right-1 top-1 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
            <button
              onClick={() => sendToScreen({ type: 'background', data: { name: bg.name, src: bg.src, bgType: bg.type } })}
              title="Send live"
              className="rounded bg-vea-accent/80 p-1 text-white hover:bg-vea-accent"
            >
              <FaTv size={8} />
            </button>
            {activeViewId && (
              <button
                onClick={() => addItem(activeViewId, { type: 'background', label: bg.name, ref: bg.name, displayName: bg.name })}
                title="Add to schedule"
                className="rounded bg-vea-surface/80 p-1 text-vea-muted hover:text-vea-accent"
              >
                <FaUpload size={8} />
              </button>
            )}
            <button
              onClick={() => { setEditingId(bg.id); setEditName(bg.name); }}
              title="Rename"
              className="rounded bg-vea-surface/80 p-1 text-vea-muted hover:text-vea-text"
            >
              <FaPen size={8} />
            </button>
            <button
              onClick={() => deleteBackground(bg.id)}
              title="Delete"
              className="rounded bg-red-500/20 p-1 text-red-400 hover:bg-red-500/40"
            >
              <FaTrash size={8} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div
      className="relative mx-auto max-w-3xl animate-fade-in"
      onDragOver={handleFileDragOver}
      onDrop={handleFileDrop}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setFileDragOver(false); }}
    >
      {fileDragOver && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-xl border-2 border-dashed border-vea-accent/60 bg-vea-bg/80">
          <p className="flex items-center gap-2 text-sm font-semibold text-vea-accent">
            <FaUpload size={14} /> {lang === 'es' ? 'Suelta imágenes o videos para importar' : 'Drop images or videos to import'}
          </p>
        </div>
      )}
      <div className="mb-4 flex items-center gap-3">
        <FaPalette className="text-xl text-vea-accent" />
        <h2 className="text-2xl font-semibold">{tr('assets.backgrounds', lang)}</h2>
      </div>

      {/* Tabs */}
      <div className="mb-4 flex gap-1 rounded-lg border border-vea-border bg-vea-surface p-1">
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
              tab === id ? 'bg-vea-accent/20 text-vea-accent' : 'text-vea-muted hover:text-vea-text'
            }`}
          >
            <Icon size={11} /> {label}
          </button>
        ))}
      </div>

      {/* Static backgrounds */}
      {tab === 'static' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-vea-muted">{tr('assets.staticDesc', lang)}</p>
            <button
              onClick={() => handleImportBg('image')}
              className="flex items-center gap-1.5 rounded-lg bg-vea-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-vea-accent-hover"
            >
              <FaUpload size={10} /> {tr('assets.importImage', lang)}
            </button>
          </div>
          {staticBgs.length === 0 ? (
            <p className="py-8 text-center text-vea-muted">{tr('assets.noStatic', lang)}</p>
          ) : (
            <BgGrid items={staticBgs} />
          )}
        </div>
      )}

      {/* Video loops */}
      {tab === 'video-loops' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-vea-muted">{tr('assets.videoDesc', lang)}</p>
            <button
              onClick={() => handleImportBg('video-loop')}
              className="flex items-center gap-1.5 rounded-lg bg-vea-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-vea-accent-hover"
            >
              <FaUpload size={10} /> {tr('assets.importVideo', lang)}
            </button>
          </div>
          {videoBgs.length === 0 ? (
            <p className="py-8 text-center text-vea-muted">{tr('assets.noVideo', lang)}</p>
          ) : (
            <BgGrid items={videoBgs} />
          )}
        </div>
      )}

      {/* Deleted backgrounds */}
      {tab === 'deleted' && (
        <div className="space-y-1.5">
          {deletedBgs.length === 0 ? (
            <p className="py-8 text-center text-vea-muted">{tr('assets.noDeleted', lang)}</p>
          ) : (
            deletedBgs.map((bg) => (
              <div
                key={bg.id}
                className="flex items-center gap-3 rounded-lg border border-vea-border bg-vea-bg px-3 py-2.5"
              >
                {bg.type === 'video-loop' ? (
                  <FaFilm className="flex-shrink-0 text-sm text-vea-muted" />
                ) : (
                  <FaImage className="flex-shrink-0 text-sm text-vea-muted" />
                )}
                <span className="flex-1 truncate text-sm text-vea-muted">{bg.name}</span>
                <button
                  onClick={() => restoreBackground(bg.id)}
                  className="flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs text-emerald-400 hover:bg-emerald-500/30"
                >
                  <FaTrashArrowUp size={10} /> {tr('assets.restore', lang)}
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
