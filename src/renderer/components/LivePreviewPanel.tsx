import { useEffect, useRef, useState } from 'react';
import type { PresentationPayload } from '../../shared/types';
import { onPresentationEvent, sendToScreen } from '../utils/presentationBus';
import { PresentationRenderer } from './PresentationRenderer';
import { useViews } from '../context/ViewsContext';
import { useSettings } from '../context/SettingsContext';
import { FaImage, FaXmark } from 'react-icons/fa6';

const INNER_W = 1280;
const INNER_H = 720;

export default function LivePreviewPanel() {
  const { isLive, isPaused } = useViews();
  const { settings } = useSettings();
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerW, setContainerW] = useState(570);
  const [payload, setPayload] = useState<PresentationPayload | null>(null);
  const [hasContent, setHasContent] = useState(false);

  // Presentation content is always 16:9 (PRESENTATION_WIDTH × PRESENTATION_HEIGHT)
  const displayRatio = INNER_W / INNER_H;

  // Measure container for dynamic scale
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      setContainerW(entries[0].contentRect.width);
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

  const PAD = 12;
  const previewW = Math.max(1, containerW - PAD * 2);
  const previewH = Math.round(previewW / displayRatio);
  // Scale the inner renderer (always renders at INNER_W × INNER_H, scaled down)
  const innerH = Math.round(INNER_W / displayRatio);
  const scale = previewW / INNER_W;

  const handleClearScreen = () => sendToScreen({ type: 'clear', data: null });
  const handleShowBackground = () => {
    if (settings.defaultBackground) {
      sendToScreen({ type: 'background', data: { name: settings.defaultBackground } });
    }
  };

  return (
    <div className="flex flex-shrink-0 flex-col border-b border-vea-border">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-widest text-vea-muted/40">Output</span>
          {isLive && (
            <span className="flex items-center gap-1.5 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
              {isPaused ? 'PAUSED' : 'LIVE'}
            </span>
          )}
          {!isLive && hasContent && (
            <span className="rounded-full bg-vea-accent/15 px-2 py-0.5 text-[10px] font-semibold text-vea-accent">ON SCREEN</span>
          )}
        </div>
        <div className="flex items-center gap-0.5">
          <button
            onClick={handleShowBackground}
            title="Show default background"
            className="rounded-lg p-1.5 text-vea-muted/40 transition-colors hover:bg-vea-border/30 hover:text-vea-muted"
          >
            <FaImage size={11} />
          </button>
          {hasContent && (
            <button
              onClick={handleClearScreen}
              title="Clear screen"
              className="rounded-lg p-1.5 text-vea-muted/40 transition-colors hover:bg-red-500/15 hover:text-red-400"
            >
              <FaXmark size={11} />
            </button>
          )}
        </div>
      </div>

      {/* Scaled preview — aspect ratio matches the actual output display */}
      <div ref={containerRef} className="px-3 pb-3">
        <div
          className="relative overflow-hidden rounded-lg bg-black"
          style={{ width: previewW, height: previewH }}
        >
          {hasContent ? (
            <div
              style={{
                width: INNER_W,
                height: innerH,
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
              <p className="text-[11px] text-white/20">Nothing on screen</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
