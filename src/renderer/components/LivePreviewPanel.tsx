import { useEffect, useRef, useState } from 'react';
import type { PresentationPayload } from '../../shared/types';
import { onPresentationEvent, sendToScreen } from '../utils/presentationBus';
import { PresentationRenderer } from './PresentationRenderer';
import { useViews } from '../context/ViewsContext';
import { useSettings } from '../context/SettingsContext';
import { tr } from '../utils/i18n';
import { FaImage, FaXmark } from 'react-icons/fa6';

const INNER_W = 1280;
const INNER_H = 720;
const RATIO = INNER_W / INNER_H;
const PAD = 12;

/** Short human label for whatever is currently on the Output screen. */
function liveLabel(p: PresentationPayload | null): string {
  if (!p) return '';
  const d = p.data as Record<string, unknown> | null;
  switch (p.type) {
    case 'hymn':      return `#${d?.number} · ${d?.title ?? ''}`;
    case 'bible':     return String(d?.localizedReference ?? d?.reference ?? 'Versículo');
    case 'message':   return 'Mensaje';
    case 'countdown': return 'Cuenta regresiva';
    case 'background':return String(d?.name ?? 'Fondo');
    case 'media':     return String(d?.name ?? 'Multimedia');
    default:          return p.type;
  }
}

export default function LivePreviewPanel() {
  const { isLive, isPaused } = useViews();
  const { settings } = useSettings();
  const lang = settings.appLanguage;
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerW, setContainerW] = useState(270);
  const [containerH, setContainerH] = useState(200);
  const [payload, setPayload] = useState<PresentationPayload | null>(null);
  const [hasContent, setHasContent] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setContainerW(width);
      setContainerH(height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Track current presentation payload
  useEffect(() => {
    return onPresentationEvent((event) => {
      if (event.type === 'bible-browse' || event.type === 'settings') return;
      if (event.type === 'clear') { setPayload(null); setHasContent(false); return; }
      setPayload(event);
      setHasContent(true);
    });
  }, []);

  const byWidth = Math.max(1, containerW - PAD * 2);
  const byHeight = Math.max(1, containerH - PAD);
  const previewW = Math.min(byWidth, Math.round(byHeight * RATIO));
  const previewH = Math.round(previewW / RATIO);
  const scale = previewW / INNER_W;

  const handleClearScreen = () => sendToScreen({ type: 'clear', data: null });
  const handleShowBackground = () => {
    if (settings.defaultBackground) {
      // Output-panel action — go straight to the live screen, bypassing staging.
      sendToScreen({ type: 'background', data: { name: settings.defaultBackground } }, { force: true });
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-widest text-vea-muted/40">{tr('output.title', lang)}</span>
          {isLive && (
            <span className="flex items-center gap-1.5 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
              {isPaused ? tr('common.paused', lang) : tr('common.live', lang)}
            </span>
          )}
          {!isLive && hasContent && (
            <span className="rounded-full bg-vea-accent/15 px-2 py-0.5 text-[10px] font-semibold text-vea-accent">{tr('output.onScreen', lang)}</span>
          )}
        </div>
        <div className="flex items-center gap-0.5">
          <button
            onClick={handleShowBackground}
            title={tr('output.showBackground', lang)}
            className="rounded-lg p-1.5 text-vea-muted/40 transition-colors hover:bg-vea-border/30 hover:text-vea-muted"
          >
            <FaImage size={11} />
          </button>
          {hasContent && (
            <button
              onClick={handleClearScreen}
              title={tr('output.clearScreen', lang)}
              className="rounded-lg p-1.5 text-vea-muted/40 transition-colors hover:bg-red-500/15 hover:text-red-400"
            >
              <FaXmark size={11} />
            </button>
          )}
        </div>
      </div>

      {/* Scaled preview + info — fits within available height × width */}
      <div ref={containerRef} className="flex flex-1 flex-col items-center justify-center gap-3 overflow-hidden px-3 pb-3">
        <div
          className={`relative overflow-hidden rounded-lg bg-black ring-1 transition-[--tw-ring-color] ${
            isLive ? 'ring-red-500/60' : hasContent ? 'ring-vea-accent/50' : 'ring-white/5'
          }`}
          style={{ width: previewW, height: previewH }}
        >
          {hasContent ? (
            <div
              style={{
                width: INNER_W,
                height: INNER_H,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                pointerEvents: 'none',
              }}
            >
              <PresentationRenderer
                payload={payload}
                clockSettings={{
                  show: settings.showClockWhenLive,
                  position: settings.clockPosition,
                }}
                hymnFontSize={settings.hymnFontSize}
                className="h-full w-full p-12"
              />
            </div>
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <p className="text-[11px] text-white/20">{lang === 'es' ? 'Nada en pantalla' : 'Nothing on screen'}</p>
            </div>
          )}
        </div>

        {/* Info strip: what's live + wall clock */}
        <div style={{ width: previewW }} className="flex items-center gap-2 rounded-lg border border-vea-border bg-vea-bg/60 px-3 py-2">
          <span className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${hasContent ? (isLive ? 'animate-pulse bg-red-400' : 'bg-vea-accent') : 'bg-vea-muted/30'}`} />
          <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-vea-text">
            {hasContent ? liveLabel(payload) : (lang === 'es' ? 'Sin contenido' : 'No content')}
          </span>
          <span className="flex-shrink-0 text-[11px] font-medium tabular-nums text-vea-muted/50">
            {now.toLocaleTimeString(lang === 'es' ? 'es-ES' : 'en-US', { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
      </div>
    </div>
  );
}
