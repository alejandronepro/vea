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
export function MediaSlideView({
  data,
  control,
}: {
  data: MediaSlideData;
  /**
   * Set by the preview monitor, which drives this element itself rather than
   * through output state: a preview is scrubbed and paused by hand, and it is
   * loaded cross-origin so its audio can be metered without being heard.
   */
  control?: { onElement(element: HTMLMediaElement | null): void };
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const appliedRef = useRef(-1);

  const src = assetUrl(data.src);
  const audioOnly = kindOf(data.src) === 'audio';

  useEffect(() => {
    if (!control) return;
    const element: HTMLMediaElement | null = audioOnly ? audioRef.current : videoRef.current;
    control.onElement(element);
    return () => control.onElement(null);
    // `control` is rebuilt on every render of the monitor; only the element and
    // which tag holds it matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioOnly, src]);

  useEffect(() => {
    const media: HTMLMediaElement | null = audioOnly ? audioRef.current : videoRef.current;
    if (!media) return;
    media.volume = Math.max(0, Math.min(1, data.volume));
    media.muted = data.muted || silentSurface();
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
        <audio
          ref={audioRef}
          src={src}
          crossOrigin={control ? 'anonymous' : undefined}
          muted={silentSurface()}
          autoPlay
        />
        {data.name}
      </div>
    );
  }

  return (
    <video
      ref={videoRef}
      src={src}
      crossOrigin={control ? 'anonymous' : undefined}
      muted={silentSurface()}
      autoPlay
      playsInline
      style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000' }}
    />
  );
}

/**
 * True on the projector window, which never makes a sound.
 *
 * Both windows render the same slide, so a clip with audio was decoded twice
 * and played twice — two copies a few milliseconds apart, through the same
 * output device, which is heard as a flanged echo rather than as two sources.
 * The control window is the one that keeps the audio, because that is already
 * where hymn recordings play from: whatever device the operator has chosen for
 * Vea's sound gets everything Vea makes, and the projector window is picture
 * only.
 */
function silentSurface(): boolean {
  return typeof document !== 'undefined' && document.body.dataset.surface === 'output';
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
