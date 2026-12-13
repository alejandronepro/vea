import { useEffect, useState } from 'react';
import type { DeckSlideData } from '../../../shared/types';
import { assetUrl } from '../../lib/assetUrl';
import { DeckMediaClip, useStillMedia } from './deckMedia';
import { DeckLinkLayer } from './deckLinks';

/**
 * One slide of a PowerPoint or PDF, as PowerPoint would show it: the whole
 * slide, letterboxed on black when its shape is not the projector's.
 *
 * The picture on screen is only swapped once the next one has decoded, so
 * stepping through a deck never flashes black between slides. The slide after
 * this one is decoded in advance for the same reason.
 *
 * Videos embedded in the slide play over the picture, in a box the slide's own
 * shape, so their positions land where PowerPoint put them.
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

  const still = useStillMedia();
  // Media belong to the picture they sit on: they appear once it does.
  const media = !still && shown === target ? (data.media ?? []) : [];
  const aspect = data.aspect && data.aspect > 0 ? data.aspect : 16 / 9;
  const wide = aspect >= 16 / 9;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: '#000',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          position: 'relative',
          aspectRatio: String(aspect),
          width: wide ? '100%' : 'auto',
          height: wide ? 'auto' : '100%',
          maxWidth: '100%',
          maxHeight: '100%',
        }}
      >
        <img
          src={shown}
          alt=""
          draggable={false}
          style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
        />
        {media.map((item, index) =>
          item.fullScreen ? null : (
            <DeckMediaClip key={`${data.src}:${index}`} media={item} control={data.mediaControl} />
          ),
        )}
        {/* Like the media, the buttons belong to the picture they sit on. */}
        {shown === target && <DeckLinkLayer links={data.links} />}
      </div>
      {media.map((item, index) =>
        item.fullScreen ? (
          <DeckMediaClip key={`${data.src}:${index}`} media={item} control={data.mediaControl} />
        ) : null,
      )}
    </div>
  );
}
