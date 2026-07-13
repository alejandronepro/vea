import { useState } from 'react';
import {
  FaBullhorn,
  FaFont,
  FaBold,
  FaItalic,
  FaArrowUp,
  FaFloppyDisk,
  FaTrash,
  FaFolderOpen,
  FaXmark,
} from 'react-icons/fa6';
import { useSettings } from '../context/SettingsContext';
import { useViews } from '../context/ViewsContext';
import { sendToScreen } from '../utils/presentationBus';
import { tr } from '../utils/i18n';
import PanelHeader from '../components/PanelHeader';

type OverlayMode = 'full' | 'ticker' | 'lower-third';
type FontSize = 'small' | 'medium' | 'large';

export default function MessagesPanel() {
  const { logAction, messagePresets, saveMessagePreset, deleteMessagePreset, settings } = useSettings();
  const { activeViewId, addItem } = useViews();
  const lang = settings.appLanguage;

  const [message, setMessage] = useState('');
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('full');
  const [fontSize, setFontSize] = useState<FontSize>('medium');
  const [bold, setBold] = useState(false);
  const [italic, setItalic] = useState(false);
  const [uppercase, setUppercase] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [showPresetsModal, setShowPresetsModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const handleSendMessage = () => {
    if (!message.trim()) return;
    sendToScreen({
      type: 'message',
      data: { text: message, mode: overlayMode, fontSize, bold, italic, uppercase, _hideClock: overlayMode === 'ticker' },
    });
    logAction('message:sent', `Sent message: "${message.slice(0, 40)}"`);
  };

  const handleSavePreset = () => {
    if (!message.trim()) return;
    saveMessagePreset({
      name: presetName.trim() || `Preset ${new Date().toLocaleTimeString()}`,
      text: message,
      mode: overlayMode,
      fontSize,
      bold,
      italic,
      uppercase,
    });
    setPresetName('');
  };

  const applyPreset = (presetId: string) => {
    const preset = messagePresets.find((p) => p.id === presetId);
    if (!preset) return;
    setMessage(preset.text);
    setOverlayMode(preset.mode);
    setFontSize(preset.fontSize);
    setBold(preset.bold);
    setItalic(preset.italic);
    setUppercase(preset.uppercase);
    setShowPresetsModal(false);
  };

  const handleDeletePreset = (id: string) => {
    if (deleteConfirm === id) {
      deleteMessagePreset(id);
      setDeleteConfirm(null);
    } else {
      setDeleteConfirm(id);
    }
  };

  const templates = lang === 'es'
    ? ['El servicio comenzará en breve', 'Por favor silencien sus celulares', '¡Bienvenidos!']
    : ['The service will begin shortly', 'Please silence your phones', 'Welcome!'];

  const previewTextClass = `${overlayMode === 'ticker' ? 'truncate' : 'text-center'} ${
    fontSize === 'small' ? 'text-xs' : fontSize === 'medium' ? 'text-base' : 'text-2xl'
  } ${bold ? 'font-bold' : ''} ${italic ? 'italic' : ''} ${uppercase ? 'uppercase' : ''} text-white`;
  const previewText = message || tr('messages.yourMessage', lang);

  return (
    <div className="mx-auto flex h-full w-full max-w-5xl flex-col animate-fade-in">
      <PanelHeader
        icon={FaBullhorn}
        title={tr('messages.title', lang)}
        subtitle={lang === 'es' ? 'Anuncios en pantalla' : 'On-screen announcements'}
        accent="text-emerald-400"
        iconBg="bg-emerald-500/15"
      />

      <div className="flex min-h-0 flex-1 gap-4">
        {/* ── LEFT: compose ── */}
        <div className="flex w-1/2 min-w-0 flex-col gap-4 overflow-y-auto pr-1">
          {/* Quick templates */}
          <div className="flex flex-wrap gap-1.5">
            {templates.map((t) => (
              <button
                key={t}
                onClick={() => setMessage(t)}
                className="rounded-full border border-vea-border px-2.5 py-1 text-[11px] text-vea-muted transition-colors hover:border-vea-accent/40 hover:text-vea-accent"
              >
                {t}
              </button>
            ))}
          </div>

          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={tr('messages.placeholder', lang)}
            rows={4}
            className="w-full rounded-xl border border-vea-border bg-vea-surface px-4 py-3 text-vea-text placeholder-vea-muted outline-none focus:border-vea-accent"
          />

          <div>
            <label className="mb-1.5 block text-xs font-medium text-vea-muted">{tr('messages.displayMode', lang)}</label>
            <div className="flex gap-2">
              {([
                { id: 'full' as OverlayMode, label: tr('messages.fullOverlay', lang) },
                { id: 'ticker' as OverlayMode, label: tr('messages.bottomTicker', lang) },
                { id: 'lower-third' as OverlayMode, label: tr('messages.lowerThird', lang) },
              ]).map((m) => (
                <button
                  key={m.id}
                  onClick={() => setOverlayMode(m.id)}
                  className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                    overlayMode === m.id ? 'border-vea-accent bg-vea-accent/20 text-vea-accent' : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-vea-muted">{tr('messages.fontSize', lang)}</label>
            <div className="flex gap-2">
              {(['small', 'medium', 'large'] as FontSize[]).map((s) => (
                <button
                  key={s}
                  onClick={() => setFontSize(s)}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium capitalize transition-colors ${
                    fontSize === s ? 'border-vea-accent bg-vea-accent/20 text-vea-accent' : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
                  }`}
                >
                  <FaFont size={s === 'small' ? 8 : s === 'medium' ? 11 : 14} /> {s}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-vea-muted">{tr('messages.style', lang)}</label>
            <div className="flex gap-2">
              {([
                { on: bold, set: () => setBold(!bold), Icon: FaBold, label: tr('messages.bold', lang) },
                { on: italic, set: () => setItalic(!italic), Icon: FaItalic, label: tr('messages.italic', lang) },
                { on: uppercase, set: () => setUppercase(!uppercase), Icon: FaArrowUp, label: tr('messages.uppercase', lang) },
              ]).map(({ on, set, Icon, label }) => (
                <button
                  key={label}
                  onClick={set}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
                    on ? 'border-vea-accent bg-vea-accent/20 text-vea-accent' : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
                  }`}
                >
                  <Icon size={10} /> {label}
                </button>
              ))}
            </div>
          </div>

          {/* Save as preset */}
          <div className="mt-auto flex items-center gap-2 border-t border-vea-border pt-3">
            <input
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder={tr('messages.presetName', lang)}
              className="flex-1 rounded-lg border border-vea-border bg-vea-surface px-3 py-1.5 text-xs text-vea-text placeholder-vea-muted outline-none focus:border-vea-accent"
            />
            <button
              onClick={handleSavePreset}
              disabled={!message.trim()}
              className="flex items-center gap-1.5 rounded-lg border border-vea-border px-3 py-1.5 text-xs text-vea-muted hover:border-vea-accent/40 hover:text-vea-text disabled:opacity-30"
            >
              <FaFloppyDisk size={10} /> {tr('messages.save', lang)}
            </button>
          </div>
        </div>

        {/* ── RIGHT: live preview + actions + presets ── */}
        <div className="flex w-1/2 min-w-0 flex-col gap-3">
          {/* Realistic 16:9 overlay preview */}
          <div className="relative aspect-video w-full flex-shrink-0 overflow-hidden rounded-xl border border-vea-border bg-black">
            <span className="absolute left-2 top-2 z-10 rounded bg-black/40 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-white/50">{tr('messages.preview', lang)}</span>
            {overlayMode === 'full' && (
              <div className="absolute inset-0 flex items-center justify-center p-6">
                <p className={previewTextClass}>{previewText}</p>
              </div>
            )}
            {overlayMode === 'ticker' && (
              <div className="absolute inset-x-0 bottom-0 bg-black/80 px-3 py-1.5">
                <p className={previewTextClass}>{previewText}</p>
              </div>
            )}
            {overlayMode === 'lower-third' && (
              <div className="absolute inset-x-0 bottom-[12%] bg-vea-accent/80 px-4 py-2">
                <p className={previewTextClass}>{previewText}</p>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-shrink-0 gap-2">
            <button
              onClick={handleSendMessage}
              disabled={!message.trim()}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-vea-accent py-2.5 font-semibold text-white transition-colors hover:bg-vea-accent-hover disabled:opacity-50"
            >
              <FaBullhorn size={12} /> {tr('messages.sendMessage', lang)}
            </button>
            <div
              draggable={!!message.trim()}
              onDragStart={(e) => {
                if (!message.trim()) return;
                e.dataTransfer.effectAllowed = 'copy';
                e.dataTransfer.setData('application/vea-item', JSON.stringify({
                  type: 'message', label: message.substring(0, 50), ref: message, displayName: message.substring(0, 50),
                }));
              }}
              className={`flex items-center gap-1.5 rounded-lg border border-vea-border px-3 py-2.5 text-sm transition-colors ${message.trim() ? 'cursor-grab text-vea-muted hover:border-vea-accent/40 hover:text-vea-text active:cursor-grabbing' : 'cursor-not-allowed text-vea-muted/30'}`}
              title={message.trim() ? 'Arrastra a la lista o clic para agregar' : 'Escribe un mensaje primero'}
              onClick={() => {
                if (!message.trim() || !activeViewId) return;
                addItem(activeViewId, { type: 'message', label: message.substring(0, 50), ref: message, displayName: message.substring(0, 50) });
              }}
            >
              <FaFloppyDisk size={11} /> Lista
            </div>
          </div>

          {/* Saved presets (inline) */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-vea-border bg-vea-surface/30">
            <div className="flex items-center gap-2 border-b border-vea-border/60 px-3 py-2">
              <FaFolderOpen size={11} className="text-vea-muted/60" />
              <span className="text-xs font-semibold text-vea-text">{tr('messages.presets', lang)}</span>
              {messagePresets.length > 0 && (
                <span className="rounded-full bg-vea-accent/20 px-1.5 py-0.5 text-[9px] font-bold text-vea-accent">{messagePresets.length}</span>
              )}
            </div>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
              {messagePresets.length === 0 ? (
                <p className="py-6 text-center text-xs text-vea-muted/60">{tr('messages.noPresets', lang)}</p>
              ) : (
                messagePresets.map((preset) => (
                  <div key={preset.id} className="group flex items-start gap-2 rounded-lg border border-vea-border bg-vea-bg p-2.5 transition-colors hover:border-vea-accent/30">
                    <button onClick={() => applyPreset(preset.id)} className="min-w-0 flex-1 text-left">
                      <p className="truncate text-sm font-medium text-vea-text">{preset.name}</p>
                      <p className="mt-0.5 truncate text-xs text-vea-muted">{preset.text}</p>
                    </button>
                    {deleteConfirm === preset.id ? (
                      <div className="flex flex-shrink-0 items-center gap-1">
                        <button onClick={() => handleDeletePreset(preset.id)} className="rounded bg-red-500 px-2 py-1 text-[10px] font-medium text-white hover:bg-red-600">{tr('messages.confirm', lang)}</button>
                        <button onClick={() => setDeleteConfirm(null)} className="rounded border border-vea-border px-2 py-1 text-[10px] text-vea-muted hover:text-vea-text">{tr('common.cancel', lang)}</button>
                      </div>
                    ) : (
                      <button onClick={() => handleDeletePreset(preset.id)} title="Eliminar" className="flex-shrink-0 rounded p-1.5 text-vea-muted/40 opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100">
                        <FaTrash size={10} />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
