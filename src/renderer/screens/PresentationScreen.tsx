import { useEffect, useRef, useState } from 'react';
import type { PresentationPayload, ClockSettings } from '../../shared/types';
import { PresentationRenderer } from '../components/PresentationRenderer';
import { PRESENTATION_WIDTH, PRESENTATION_HEIGHT } from '../utils/presentationLayout';

const DEFAULT_CLOCK: ClockSettings = { show: false, position: 'bottom-left' };

export default function PresentationScreen() {
  const [payload, setPayload] = useState<PresentationPayload | null>(null);
  const [clockSettings, setClockSettings] = useState<ClockSettings>(DEFAULT_CLOCK);
  const [hymnFontSize, setHymnFontSize] = useState<number>(2.75);
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  // CSS-transform scale — identical rendering to LivePreviewPanel
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const scaleW = el.clientWidth  / PRESENTATION_WIDTH;
      const scaleH = el.clientHeight / PRESENTATION_HEIGHT;
      setScale(Math.min(scaleW, scaleH));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cleanup = window.veaAPI?.onPresentationUpdate((p) => {
      if (p.type === 'settings') {
        setClockSettings(p.data._clockSettings);
        if (typeof p.data._hymnFontSize === 'number') setHymnFontSize(p.data._hymnFontSize);
        return;
      }
      if (p.type === 'hymn' && typeof p.data._hymnFontSize === 'number') {
        setHymnFontSize(p.data._hymnFontSize);
      }
      if (p.type !== 'clear' && p.data._clockSettings) {
        setClockSettings(p.data._clockSettings);
        const { _clockSettings: _, ...rest } = p.data;
        setPayload({ ...p, data: rest } as PresentationPayload);
      } else {
        setPayload(p);
      }
    });
    return () => cleanup?.();
  }, []);

  return (
    <div
      ref={containerRef}
      className="flex h-screen w-screen items-center justify-center bg-black"
      style={{ WebkitFontSmoothing: 'antialiased', textRendering: 'geometricPrecision' }}
    >
      {/* Fixed PRESENTATION_WIDTH × PRESENTATION_HEIGHT — scaled via CSS transform,
          identical to how LivePreviewPanel renders. p-12 is always 48px of 1280×720. */}
      <div
        style={{
          width: PRESENTATION_WIDTH,
          height: PRESENTATION_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          flexShrink: 0,
          WebkitFontSmoothing: 'antialiased',
          textRendering: 'geometricPrecision',
        }}
      >
        <PresentationRenderer
          payload={payload}
          clockSettings={clockSettings}
          hymnFontSize={hymnFontSize}
          className="h-full w-full p-12"
        />
      </div>
    </div>
  );
}
