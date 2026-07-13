import { useEffect, useRef, useState } from 'react';
import type { PresentationPayload } from '../../shared/types';
import { PresentationRenderer } from './PresentationRenderer';
import { useViews } from '../context/ViewsContext';
import { useSettings } from '../context/SettingsContext';
import { resolvePresentationPayload } from '../utils/presentationResolver';
import { onPreviewEvent, getStagedPreview, takePreviewToLive, clearPreview } from '../utils/presentationBus';
import { tr } from '../utils/i18n';
import { FaArrowUp, FaXmark, FaPlay, FaPause, FaVolumeHigh, FaVolumeXmark } from 'react-icons/fa6';

const INNER_W = 1280;
const INNER_H = 720;
// Fixed compact thumbnail (16:9) — no ResizeObserver needed.
const THUMB_W = 124;
const THUMB_H = Math.round((THUMB_W * INNER_H) / INNER_W);
const THUMB_SCALE = THUMB_W / INNER_W;

/** Short human label for a staged payload. */
function payloadLabel(p: PresentationPayload | null): string {
  if (!p) return '';
  const d = p.data as Record<string, unknown> | null;
  switch (p.type) {
    case 'hymn':      return `#${d?.number} · ${d?.title ?? ''}`;
    case 'bible':     return String(d?.localizedReference ?? d?.reference ?? 'Versículo');
    case 'message':   return 'Mensaje';
    case 'countdown': return 'Cuenta regresiva';
    case 'background':return String(d?.name ?? 'Fondo');
    case 'media':     return 'Multimedia';
    default:          return p.type;
  }
}

/**
 * Compact, adaptive "Up Next" strip beneath the Output monitor.
 * - Preview-first mode → renders a small thumbnail (+ Take/Discard when staged).
 * - Direct mode        → collapses to a single "up next" label line.
 * Output is never hidden here; this only ever shows what's *next*.
 */
export default function PreviewOutputPanel() {
  const { views, activeViewId, isLive, currentItemIndex, subIndex, getSubSlideCount } = useViews();
  const { settings, updateSettings } = useSettings();
  const lang = settings.appLanguage;
  const previewMode = settings.presentMode === 'preview';

  // Manually-staged content (preview-first workflow) — takes priority when present.
  const [staged, setStaged] = useState<PresentationPayload | null>(() => getStagedPreview());

  // Auto "up next" from the active rundown (fallback when nothing staged).
  const [nextPayload, setNextPayload] = useState<PresentationPayload | null>(null);
  const [nextLabel, setNextLabel] = useState<string | null>(null);
  const [isEnd, setIsEnd] = useState(false);

  useEffect(() => onPreviewEvent(setStaged), []);

  useEffect(() => {
    let cancelled = false;

    const view = views.find((v) => v.id === activeViewId) ?? null;
    const items = view ? view.items.filter((i) => !i.hidden && !i.deleted) : [];

    // "Up next" only describes what follows *during* a live service. When nothing is
    // live there is no "next" to derive from the rundown — manually-staged content is
    // handled separately (the `staged` path) and still shows.
    if (items.length === 0 || !isLive || currentItemIndex < 0) {
      setNextPayload(null);
      setNextLabel(null);
      setIsEnd(false);
      return;
    }

    let nextItemIndex: number;
    let nextSub: number;
    let label: string;

    const currentItem = items[currentItemIndex];
    const totalSub = currentItem ? getSubSlideCount(currentItem) : 1;

    if (subIndex + 1 < totalSub) {
      nextItemIndex = currentItemIndex;
      nextSub = subIndex + 1;
      label = `${currentItem?.displayName || currentItem?.label || ''} · ${nextSub + 1}/${totalSub}`;
    } else if (currentItemIndex + 1 < items.length) {
      nextItemIndex = currentItemIndex + 1;
      nextSub = 0;
      const nItem = items[nextItemIndex];
      label = nItem?.displayName || nItem?.label || '';
    } else {
      setNextPayload(null);
      setNextLabel(null);
      setIsEnd(true);
      return;
    }

    setIsEnd(false);
    setNextLabel(label);

    const item = items[nextItemIndex];
    if (!item) return;

    resolvePresentationPayload(item, nextSub).then((payload) => {
      if (!cancelled) setNextPayload(payload);
    });

    return () => { cancelled = true; };
  }, [views, activeViewId, isLive, currentItemIndex, subIndex, getSubSlideCount]);

  // What the strip describes: staged content wins, otherwise the rundown's "up next".
  const shownPayload = staged ?? nextPayload;
  const shownLabel = staged ? payloadLabel(staged) : nextLabel;

  // Mini transport for staged video. The renderer already draws a muted, looping
  // <video>; we just drive that element so the operator can audition (play/pause)
  // and unmute it before going live. Default stays muted, per browser autoplay.
  const thumbRef = useRef<HTMLDivElement>(null);
  const [vid, setVid] = useState<{ playing: boolean; muted: boolean } | null>(null);

  const getVideo = () => thumbRef.current?.querySelector('video') as HTMLVideoElement | null;

  useEffect(() => {
    // After staged content paints, detect whether it produced a drivable <video>.
    const id = requestAnimationFrame(() => {
      const v = getVideo();
      if (v) { v.muted = true; setVid({ playing: !v.paused, muted: true }); }
      else setVid(null);
    });
    return () => cancelAnimationFrame(id);
  }, [shownPayload]);

  const toggleVidPlay = () => {
    const v = getVideo();
    if (!v) return;
    if (v.paused) { v.play().catch(() => {}); setVid((s) => s && { ...s, playing: true }); }
    else { v.pause(); setVid((s) => s && { ...s, playing: false }); }
  };
  const toggleVidMute = () => {
    const v = getVideo();
    if (!v) return;
    v.muted = !v.muted;
    setVid((s) => s && { ...s, muted: v.muted });
  };

  const kindLabel = staged ? (lang === 'es' ? 'En espera' : 'Staged')
    : isEnd ? (lang === 'es' ? 'Fin' : 'End')
    : (lang === 'es' ? 'Sigue' : 'Up next');

  // Thumbnail only earns its space in preview-first mode (or whenever something is staged).
  const showThumbnail = previewMode || !!staged;

  return (
    <div className="flex flex-col">
      {/* Header: label + present-mode toggle */}
      <div className="flex items-center gap-2 px-3 py-2">
        <span className={`text-[10px] font-bold uppercase tracking-widest ${staged ? 'text-amber-400' : 'text-vea-muted/50'}`}>
          {kindLabel}
        </span>
        <div className="flex-1" />
        <div className="flex items-center rounded-lg border border-vea-border bg-vea-bg p-0.5">
          {(['direct', 'preview'] as const).map((m) => (
            <button
              key={m}
              onClick={() => updateSettings({ presentMode: m })}
              title={m === 'preview'
                ? (lang === 'es' ? 'Enviar a Preview antes de salir a pantalla' : 'Stage to Preview before going to Output')
                : (lang === 'es' ? 'Enviar directo a pantalla' : 'Send straight to Output')}
              className={`rounded-md px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide transition-colors ${
                settings.presentMode === m ? 'bg-vea-accent text-white' : 'text-vea-muted/60 hover:text-vea-text'
              }`}
            >
              {m === 'direct' ? tr('preview.modeDirect', lang) : tr('preview.modePreview', lang)}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="px-3 pb-3">
        {showThumbnail ? (
          <div className={`flex items-center gap-2.5 rounded-lg border p-2 ${
            staged ? 'border-amber-400/40 bg-amber-400/5' : 'border-vea-border bg-vea-bg/40'
          }`}>
            {/* Compact thumbnail */}
            <div
              ref={thumbRef}
              data-fly-target="preview"
              className={`relative flex-shrink-0 overflow-hidden rounded-md bg-black ring-1 ${staged ? 'ring-amber-400/60' : 'ring-white/5'}`}
              style={{ width: THUMB_W, height: THUMB_H }}
            >
              {shownPayload ? (
                <div style={{ width: INNER_W, height: INNER_H, transform: `scale(${THUMB_SCALE})`, transformOrigin: 'top left', pointerEvents: 'none' }}>
                  <PresentationRenderer
                    payload={shownPayload}
                    clockSettings={{ show: false, position: 'bottom-right' }}
                    hymnFontSize={settings.hymnFontSize}
                    className="h-full w-full p-12"
                  />
                </div>
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <p className="px-1 text-center text-[8px] leading-tight text-white/20">
                    {isEnd ? (lang === 'es' ? 'Fin del servicio' : 'End of service')
                      : (lang === 'es' ? 'Nada en espera' : 'Nothing staged')}
                  </p>
                </div>
              )}

              {/* Mini transport — only for staged video */}
              {vid && (
                <div className="absolute bottom-0.5 left-0.5 flex items-center gap-0.5">
                  <button
                    onClick={toggleVidPlay}
                    title={vid.playing ? (lang === 'es' ? 'Pausar' : 'Pause') : (lang === 'es' ? 'Reproducir' : 'Play')}
                    className="flex h-4 w-4 items-center justify-center rounded bg-black/60 text-white/90 backdrop-blur-sm transition-colors hover:bg-black/80"
                  >
                    {vid.playing ? <FaPause size={7} /> : <FaPlay size={7} />}
                  </button>
                  <button
                    onClick={toggleVidMute}
                    title={vid.muted ? (lang === 'es' ? 'Activar sonido' : 'Unmute') : (lang === 'es' ? 'Silenciar' : 'Mute')}
                    className={`flex h-4 w-4 items-center justify-center rounded backdrop-blur-sm transition-colors hover:bg-black/80 ${
                      vid.muted ? 'bg-black/60 text-white/90' : 'bg-vea-accent text-white'
                    }`}
                  >
                    {vid.muted ? <FaVolumeXmark size={7} /> : <FaVolumeHigh size={7} />}
                  </button>
                </div>
              )}
            </div>

            {/* Label + actions */}
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <p className="truncate text-[11px] font-medium text-vea-text">
                {shownLabel || (isEnd ? (lang === 'es' ? 'Fin del servicio' : 'End of service') : (lang === 'es' ? 'Nada en espera' : 'Nothing staged'))}
              </p>
              {staged && (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => takePreviewToLive()}
                    title={tr('preview.pushToOutput', lang)}
                    className="flex items-center gap-1.5 rounded-md bg-vea-accent px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm shadow-vea-accent/30 transition-colors hover:bg-vea-accent-hover"
                  >
                    <FaArrowUp size={10} /> {tr('preview.goLive', lang)}
                  </button>
                  <button
                    onClick={() => clearPreview()}
                    title={lang === 'es' ? 'Descartar' : 'Discard'}
                    className="flex h-6 w-6 items-center justify-center rounded-md border border-vea-border text-vea-muted/70 transition-colors hover:bg-red-500/15 hover:text-red-400"
                  >
                    <FaXmark size={11} />
                  </button>
                  <span className="ml-auto flex-shrink-0 rounded border border-vea-border px-1.5 py-0.5 text-[9px] font-semibold text-vea-muted/50">
                    {lang === 'es' ? 'Espacio' : 'Space'}
                  </span>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Direct mode — single label line, no thumbnail */
          <div className="flex items-center gap-2 rounded-lg border border-vea-border bg-vea-bg/40 px-3 py-2">
            <span className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${shownLabel ? 'bg-vea-accent' : 'bg-vea-muted/30'}`} />
            <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-vea-text">
              {shownLabel || (isEnd
                ? (lang === 'es' ? 'Fin del servicio' : 'End of service')
                : (lang === 'es' ? 'Nada pendiente' : 'Nothing up next'))}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
