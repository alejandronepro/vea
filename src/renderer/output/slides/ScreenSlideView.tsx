import { useEffect, useRef } from 'react';
import type { ScreenSlideData } from '../../../shared/types';
import { useScreenStream } from '../../state/screenShare';
import { t } from '../../lib/i18n';

const isOutput = typeof window !== 'undefined' && window.location.hash.startsWith('#/output');

/**
 * A presenter's laptop screen, live.
 *
 * The picture fills the frame as the presenter sees it, letterboxed when their
 * screen is not 16:9. It is always muted here; the sound plays once, from the
 * control window (see `ScreenSoundHost`).
 *
 * Until the picture arrives, or after the presenter stops, the projector shows
 * black, never a message the room would read. The operator's monitors say
 * what is happening instead.
 */
export function ScreenSlideView({ data }: { data: ScreenSlideData }) {
  const { stream, state } = useScreenStream(data.id);
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video || video.srcObject === stream) return;
    video.srcObject = stream;
    if (stream) void video.play().catch(() => undefined);
  }, [stream]);

  return (
    <div style={{ position: 'absolute', inset: 0, background: '#000' }}>
      <video
        ref={ref}
        muted
        autoPlay
        playsInline
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: stream ? 'block' : 'none' }}
      />
      {!stream && !isOutput && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 80,
            textAlign: 'center',
            fontFamily: 'IBM Plex Sans, system-ui, sans-serif',
            fontSize: 44,
            lineHeight: 1.3,
            color: 'rgba(239,233,225,0.62)',
          }}
        >
          {state === 'ended' ? `${data.name} ${t('screen.stopped')}` : `${t('screen.connecting')} ${data.name}…`}
        </div>
      )}
    </div>
  );
}
