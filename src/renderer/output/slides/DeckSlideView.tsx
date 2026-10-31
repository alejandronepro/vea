import { useEffect, useState } from 'react';
import type { DeckSlideData } from '../../../shared/types';
import { assetUrl } from '../../lib/assetUrl';

/**
 * One slide of a PowerPoint or PDF, as PowerPoint would show it: the whole
 * slide, letterboxed on black when its shape is not the projector's.
 *
 * The picture on screen is only swapped once the next one has decoded, so
 * stepping through a deck never flashes black between slides. The slide after
 * this one is decoded in advance for the same reason.
 */
export function DeckSlideView({ data }: { data: DeckSlideData }) {
  const target = assetUrl(data.src);
  const [shown, setShown] = useState(target);

  useEffect(() => {
    if (target === shown) return;
    let alive = true;
    const image = new Image();
    image.src = target;
    image
      .decode()
      .catch(() => undefined)
      .then(() => {
        if (alive) setShown(target);
      });
    return () => {
      alive = false;
    };
  }, [target, shown]);

  useEffect(() => {
    if (!data.next) return;
    const image = new Image();
    image.src = assetUrl(data.next);
    void image.decode().catch(() => undefined);
  }, [data.next]);

  return (
    <div style={{ position: 'absolute', inset: 0, background: '#000' }}>
      <img
        src={shown}
        alt=""
        draggable={false}
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
      />
    </div>
  );
}
