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

  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <div className="mb-4 flex items-center gap-3">
        <FaBullhorn className="text-xl text-vea-accent" />
        <h2 className="text-2xl font-semibold">{tr('messages.title', lang)}</h2>
      </div>

      <div className="space-y-4 rounded-xl border border-vea-border bg-vea-surface p-6">
        {/* Top bar: Load presets + Save preset */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowPresetsModal(true)}
            className="flex items-center gap-1.5 rounded-lg border border-vea-border px-3 py-2 text-xs text-vea-muted hover:border-vea-accent/40 hover:text-vea-text"
            title="Load a saved preset"
          >
            <FaFolderOpen size={12} /> {tr('messages.loadPreset', lang)}
            {messagePresets.length > 0 && (
              <span className="ml-1 rounded-full bg-vea-accent/20 px-1.5 py-0.5 text-[9px] font-bold text-vea-accent">{messagePresets.length}</span>
            )}
          </button>
          <div className="flex-1" />
          <input
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder={tr('messages.presetName', lang)}
            className="w-36 rounded-lg border border-vea-border bg-vea-bg px-2 py-1.5 text-xs text-vea-text placeholder-vea-muted outline-none focus:border-vea-accent"
          />
          <button
            onClick={handleSavePreset}
            disabled={!message.trim()}
            className="flex items-center gap-1 rounded-lg border border-vea-border px-2.5 py-1.5 text-xs text-vea-muted hover:border-vea-accent/40 hover:text-vea-text disabled:opacity-30"
            title="Save current message as preset"
          >
            <FaFloppyDisk size={10} /> {tr('messages.save', lang)}
          </button>
        </div>

        {/* Presets Modal */}
        {showPresetsModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => { setShowPresetsModal(false); setDeleteConfirm(null); }}>
            <div className="w-full max-w-md rounded-xl border border-vea-border bg-vea-surface p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-lg font-semibold">{tr('messages.presets', lang)}</h3>
                <button onClick={() => { setShowPresetsModal(false); setDeleteConfirm(null); }} className="rounded p-1 text-vea-muted hover:text-vea-text">
                  <FaXmark size={14} />
                </button>
              </div>
              {messagePresets.length === 0 ? (
                <p className="py-8 text-center text-sm text-vea-muted">{tr('messages.noPresets', lang)}</p>
              ) : (
                <div className="max-h-[50vh] space-y-2 overflow-y-auto">
                  {messagePresets.map((preset) => (
                    <div key={preset.id} className="group flex items-start gap-3 rounded-lg border border-vea-border bg-vea-bg p-3 transition-all hover:border-vea-accent/30">
                      <button
                        onClick={() => applyPreset(preset.id)}
                        className="flex-1 text-left"
                      >
                        <p className="text-sm font-medium text-vea-text">{preset.name}</p>
                        <p className="mt-0.5 truncate text-xs text-vea-muted">{preset.text}</p>
                        <div className="mt-1 flex gap-1.5">
                          <span className="rounded bg-vea-surface px-1.5 py-0.5 text-[9px] text-vea-muted">{preset.mode}</span>
                          <span className="rounded bg-vea-surface px-1.5 py-0.5 text-[9px] text-vea-muted">{preset.fontSize}</span>
                          {preset.bold && <span className="rounded bg-vea-surface px-1.5 py-0.5 text-[9px] font-bold text-vea-muted">B</span>}
                          {preset.italic && <span className="rounded bg-vea-surface px-1.5 py-0.5 text-[9px] italic text-vea-muted">I</span>}
                        </div>
                      </button>
                      <div className="flex-shrink-0">
                        {deleteConfirm === preset.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleDeletePreset(preset.id)}
                              className="rounded bg-red-500 px-2 py-1 text-[10px] font-medium text-white hover:bg-red-600"
                            >
                              {tr('messages.confirm', lang)}
                            </button>
                            <button
                              onClick={() => setDeleteConfirm(null)}
                              className="rounded border border-vea-border px-2 py-1 text-[10px] text-vea-muted hover:text-vea-text"
                            >
                              {tr('common.cancel', lang)}
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => handleDeletePreset(preset.id)}
                            className="rounded p-1.5 text-vea-muted/40 opacity-0 transition-opacity group-hover:opacity-100 hover:text-red-400"
                            title="Delete preset"
                          >
                            <FaTrash size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={tr('messages.placeholder', lang)}
          rows={3}
          className="w-full rounded-lg border border-vea-border bg-vea-bg px-4 py-3 text-vea-text placeholder-vea-muted outline-none focus:border-vea-accent"
        />

        <div>
          <label className="mb-1.5 block text-xs text-vea-muted">{tr('messages.displayMode', lang)}</label>
          <div className="flex gap-2">
            {([
              { id: 'full' as OverlayMode, label: tr('messages.fullOverlay', lang) },
              { id: 'ticker' as OverlayMode, label: tr('messages.bottomTicker', lang) },
              { id: 'lower-third' as OverlayMode, label: tr('messages.lowerThird', lang) },
            ]).map((m) => (
              <button
                key={m.id}
                onClick={() => setOverlayMode(m.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  overlayMode === m.id
                    ? 'border-vea-accent bg-vea-accent/20 text-vea-accent'
                    : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs text-vea-muted">{tr('messages.fontSize', lang)}</label>
          <div className="flex gap-2">
            {(['small', 'medium', 'large'] as FontSize[]).map((s) => (
              <button
                key={s}
                onClick={() => setFontSize(s)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  fontSize === s
                    ? 'border-vea-accent bg-vea-accent/20 text-vea-accent'
                    : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
                }`}
              >
                <FaFont size={s === 'small' ? 8 : s === 'medium' ? 11 : 14} className="mr-1 inline" />
                {s}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs text-vea-muted">{tr('messages.style', lang)}</label>
          <div className="flex gap-2">
            <button
              onClick={() => setBold(!bold)}
              className={`flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                bold ? 'border-vea-accent bg-vea-accent/20 text-vea-accent' : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
              }`}
            >
              <FaBold size={10} /> {tr('messages.bold', lang)}
            </button>
            <button
              onClick={() => setItalic(!italic)}
              className={`flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                italic ? 'border-vea-accent bg-vea-accent/20 text-vea-accent' : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
              }`}
            >
              <FaItalic size={10} /> {tr('messages.italic', lang)}
            </button>
            <button
              onClick={() => setUppercase(!uppercase)}
              className={`flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                uppercase ? 'border-vea-accent bg-vea-accent/20 text-vea-accent' : 'border-vea-border text-vea-muted hover:border-vea-accent/40'
              }`}
            >
              <FaArrowUp size={10} /> {tr('messages.uppercase', lang)}
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-vea-border bg-vea-bg p-4">
          <p className="mb-1 text-[10px] text-vea-muted uppercase tracking-wider">{tr('messages.preview', lang)}</p>
          <p
            className={`${
              fontSize === 'small' ? 'text-sm' : fontSize === 'medium' ? 'text-lg' : 'text-2xl'
            } ${bold ? 'font-bold' : ''} ${italic ? 'italic' : ''} ${uppercase ? 'uppercase' : ''}`}
          >
            {message || tr('messages.yourMessage', lang)}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={handleSendMessage}
            disabled={!message.trim()}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-vea-accent py-2.5 font-medium text-white transition-colors hover:bg-vea-accent-hover disabled:opacity-50"
          >
            <FaBullhorn size={12} /> {tr('messages.sendMessage', lang)}
          </button>
          {/* Draggable + add-to-schedule button */}
          <div
            draggable={!!message.trim()}
            onDragStart={(e) => {
              if (!message.trim()) return;
              e.dataTransfer.effectAllowed = 'copy';
              e.dataTransfer.setData('application/vea-item', JSON.stringify({
                type: 'message',
                label: message.substring(0, 50),
                ref: message,
                displayName: message.substring(0, 50),
              }));
            }}
            className={`flex items-center gap-1.5 rounded-lg border border-vea-border px-3 py-2.5 text-sm transition-colors ${message.trim() ? 'cursor-grab text-vea-muted hover:border-vea-accent/40 hover:text-vea-text active:cursor-grabbing' : 'cursor-not-allowed text-vea-muted/30'}`}
            title={message.trim() ? 'Drag to schedule or click to add' : 'Type a message first'}
            onClick={() => {
              if (!message.trim() || !activeViewId) return;
              addItem(activeViewId, {
                type: 'message',
                label: message.substring(0, 50),
                ref: message,
                displayName: message.substring(0, 50),
              });
            }}
          >
            <FaFloppyDisk size={11} /> Schedule
          </div>
        </div>
      </div>
    </div>
  );
}
