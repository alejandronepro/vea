import { useEffect, useRef } from 'react';
import type { ImageSlideData, MediaSlideData } from '../../../shared/types';
import { assetUrl, kindOf } from '../../lib/assetUrl';

/**
 * Video or audio on the screen.
 *
 * Transport commands arrive as state, not as events, so a command carries a
 * `commandId` and is applied once per change. That keeps pause/play idempotent
 * when the same OutputState is replayed after the window reloads.
 */
export function MediaSlideView({ data }: { data: MediaSlideData }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const appliedRef = useRef(-1);

  const src = assetUrl(data.src);
  const audioOnly = kindOf(data.src) === 'audio';

  useEffect(() => {
    const media: HTMLMediaElement | null = audioOnly ? audioRef.current : videoRef.current;
    if (!media) return;
    media.volume = Math.max(0, Math.min(1, data.volume));
    media.muted = data.muted;
    media.loop = data.loop;
  }, [data.volume, data.muted, data.loop, audioOnly]);

  useEffect(() => {
    const media: HTMLMediaElement | null = audioOnly ? audioRef.current : videoRef.current;
    if (!media || !data.command) return;
    if (appliedRef.current === data.commandId) return;
    appliedRef.current = data.commandId;

    switch (data.command) {
      case 'play':
        if (data.seekTo !== null) media.currentTime = data.seekTo;
        void media.play().catch(() => undefined);
        break;
      case 'pause':
        media.pause();
        break;
      case 'restart':
        media.currentTime = 0;
        void media.play().catch(() => undefined);
        break;
      case 'stop':
        media.pause();
        media.currentTime = 0;
        break;
    }
  }, [data.command, data.commandId, data.seekTo, audioOnly]);

  if (audioOnly) {
    // Audio has nothing to show. Rather than an empty black frame, name what is
    // playing so an operator glancing at the projector knows the screen is fine.
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100%',
          opacity: 0.2,
          fontSize: '1.3rem',
        }}
      >
        <audio ref={audioRef} src={src} autoPlay />
        {data.name}
      </div>
    );
  }

  return (
    <video
      ref={videoRef}
      src={src}
      autoPlay
      playsInline
      style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000' }}
    />
  );
}

/** A still image or a PDF page. */
export function ImageSlideView({ data }: { data: ImageSlideData }) {
  const src = assetUrl(data.src);

  if (kindOf(data.src) === 'document') {
    return (
      <iframe
        src={`${src}#toolbar=0&navpanes=0&scrollbar=0&view=Fit`}
        title={data.name}
        style={{ width: '100%', height: '100%', border: 0, background: '#fff' }}
      />
    );
  }

  return (
    <img
      src={src}
      alt=""
      draggable={false}
      style={{ width: '100%', height: '100%', objectFit: data.fit }}
    />
  );
}
