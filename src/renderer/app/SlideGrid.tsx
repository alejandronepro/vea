import { useEffect, useRef } from 'react';
import { clsx } from 'clsx';
import { Video } from 'lucide-react';
import type { SlidePayload } from '../../shared/types';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../output/OutputCanvas';
import { StillMedia } from '../output/slides/deckMedia';
import { useOutput } from '../state/outputStore';
import { usePlayback } from '../state/playbackStore';
import { cueTitle } from '../domain/deck';
import { assetUrl } from '../lib/assetUrl';
import { t } from '../lib/i18n';
import { Dialog, refusePointerFocus } from '../ui';
import { useCanvasScale } from './Monitors';

/**
 * Every slide of what is running, to jump to any of them with one click.
 *
 * The numbered chips under the monitor stop at a dozen, and the presenter view
 * takes over the whole window. This sits over the control window for a moment:
 * the slide on screen is framed in red, a click puts another one up and
 * closes the grid. It works for anything with slides: a PowerPoint, a hymn, a
 * passage.
 */
export function SlideGrid({ onClose }: { onClose(): void }) {
  const current = usePlayback((s) => s.current);
  const slideIndex = usePlayback((s) => s.slideIndex);
  const goToSlide = usePlayback((s) => s.goToSlide);
  const live = useOutput((s) => s.live);
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'center' });
  }, []);

  useEffect(() => {
    if (!current) onClose();
  }, [current, onClose]);
  if (!current) return null;

  const onScreen = live.slide === current.slides[slideIndex];

  return (
    <Dialog open onClose={onClose} title={`${t('grid.title')} · ${cueTitle(current.cue)}`} width={1040}>
      <div data-slide-grid className="grid grid-cols-4 gap-3">
        {current.slides.map((slide, index) => {
          const active = index === slideIndex && onScreen;
          return (
            <button
              key={index}
              ref={index === slideIndex ? activeRef : undefined}
              type="button"
              title={`${t('presenter.goTo')} ${index + 1}`}
              aria-current={active ? 'true' : undefined}
              onMouseDown={refusePointerFocus}
              onClick={() => {
                void goToSlide(index);
                onClose();
              }}
              className={clsx(
                'group relative aspect-video w-full overflow-hidden bg-black transition-shadow',
                active
                  ? 'shadow-[0_0_0_3px_var(--onair)]'
                  : 'shadow-[0_0_0_1px_var(--ink-600)] hover:shadow-[0_0_0_2px_var(--signal)]',
              )}
            >
              <Thumb slide={slide} />
              {slide.kind === 'deck' && slide.data.media?.length ? (
                <span
                  title={t('slides.hasVideo')}
                  className="absolute right-1 top-1 flex items-center rounded bg-black/70 p-0.5 text-white"
                >
                  <Video size={12} />
                </span>
              ) : null}
              <span
                className={clsx(
                  'num absolute bottom-1 left-1 rounded px-1.5 text-small font-semibold',
                  active ? 'bg-onair text-white' : 'bg-black/75 text-white',
                )}
              >
                {index + 1}
              </span>
            </button>
          );
        })}
      </div>
    </Dialog>
  );
}

/** A slide, small: the picture of a PowerPoint page, or the real canvas scaled down. */
function Thumb({ slide }: { slide: SlidePayload }) {
  const live = useOutput((s) => s.live);
  const { ref, scale } = useCanvasScale();
  if (slide.kind === 'deck') {
    return <img src={assetUrl(slide.data.src)} alt="" loading="lazy" className="h-full w-full object-contain" />;
  }
  return (
    <div ref={ref} className="absolute inset-0">
      <div
        style={{
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          pointerEvents: 'none',
        }}
      >
        <StillMedia.Provider value>
          <OutputCanvas state={{ ...live, slide, black: false, freeze: false }} />
        </StillMedia.Provider>
      </div>
    </div>
  );
}
