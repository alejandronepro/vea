import { useEffect, useRef } from 'react';
import { useOutput } from '../state/outputStore';
import { useScreenStream } from '../state/screenShare';

/**
 * The sound of a presenter's shared tab, heard once, from the control window,
 * like every other sound Vea makes, and only while their screen is on air.
 * Black silences it too: a cut to black should not leave a video talking.
 */
export function ScreenSoundHost() {
  const id = useOutput((s) => (s.live.slide.kind === 'screen' && !s.live.black ? s.live.slide.data.id : null));
  const { stream } = useScreenStream(id);
  const ref = useRef<HTMLAudioElement>(null);
  const audible = !!stream && stream.getAudioTracks().length > 0;

  useEffect(() => {
    const audio = ref.current;
    if (!audio) return;
    audio.srcObject = audible ? stream : null;
    if (audible) void audio.play().catch(() => undefined);
  }, [stream, audible]);

  if (!id) return null;
  return <audio ref={ref} data-screen-sound="" />;
}
