import { useEffect, useRef } from 'react';
import type { DeckMedia, DeckMediaControl } from '../../shared/types';
import { useDeckMediaElement } from '../output/slides/deckMedia';
import { assetUrl } from '../lib/assetUrl';
import { useOutput } from '../state/outputStore';
import { IDLE, useSlideMedia } from '../state/slideMedia';

/**
 * The sound of the live PowerPoint slide's videos.
 *
 * The pictures play muted in every window; this is the one place the sound
 * comes from, so it is heard once, from the control window, like every other
 * sound Vea makes. An `<audio>` element plays a video file's sound without
 * decoding its picture a fourth time. The first clip on the slide reports its
 * progress for the transport bar and the presenter view.
 */
export function DeckMediaHost() {
  const slide = useOutput((s) => s.live.slide);
  const deck = slide.kind === 'deck' ? slide.data : null;
  const media = deck?.media ?? [];

  useEffect(() => {
    if (media.length === 0) useSlideMedia.setState(IDLE);
  }, [media.length]);

  if (!deck || media.length === 0) return null;
  return (
    <>
      {media.map((item, index) => (
        <Sound
          key={`${deck.src}:${index}`}
          media={item}
          control={deck.mediaControl}
          reports={index === 0}
        />
      ))}
    </>
  );
}

function Sound({
  media,
  control,
  reports,
}: {
  media: DeckMedia;
  control: DeckMediaControl | null | undefined;
  reports: boolean;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  useDeckMediaElement(ref, media, control);

  useEffect(() => {
    if (ref.current) ref.current.muted = media.muted;
  }, [media.muted]);

  useEffect(() => {
    const element = ref.current;
    if (!element || !reports) return;
    let started = false;
    const sync = () => {
      if (!element.paused) started = true;
      useSlideMedia.setState({
        src: media.src,
        started,
        playing: !element.paused,
        position: element.currentTime,
        duration: Number.isFinite(element.duration) ? element.duration - media.trimEnd : 0,
      });
    };
    sync();
    const events = ['timeupdate', 'durationchange', 'play', 'pause', 'ended', 'seeked'];
    for (const name of events) element.addEventListener(name, sync);
    return () => {
      for (const name of events) element.removeEventListener(name, sync);
      useSlideMedia.setState(IDLE);
    };
  }, [media.src, media.trimEnd, reports]);

  return <audio ref={ref} src={assetUrl(media.src)} preload="auto" data-deck-sound="" />;
}
