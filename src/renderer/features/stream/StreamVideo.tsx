import { Pause, Play, Radio, X } from 'lucide-react';
import { useObs } from '../../state/obs';
import { Button } from '../../ui';
import { timecode } from '../../lib/util';
import { t } from '../../lib/i18n';

/**
 * The video playing on the livestream only: its name, how far along it is,
 * and Pausar / Quitar. Shown wherever the stream is watched from, so the
 * operator can follow it while the projector carries on with the hymn.
 */
export function StreamVideoStrip() {
  const video = useObs((s) => s.status.video);
  if (!video) return null;
  const progress = video.duration && video.cursor !== null ? Math.min(1, video.cursor / video.duration) : 0;

  return (
    <div
      data-stream-video
      className="flex flex-col gap-1.5 rounded-control border border-onair-edge bg-onair-soft px-2.5 py-2 rise"
    >
      <div className="flex min-w-0 items-center gap-2">
        <Radio size={13} className="lamp shrink-0 text-onair" />
        <span className="shrink-0 text-micro font-bold uppercase tracking-[0.06em] text-onair">{t('streamVideo.on')}</span>
        <span className="min-w-0 flex-1 truncate text-small font-medium text-bone" title={video.title}>
          {video.title}
        </span>
        <span className="num shrink-0 text-small text-bone-soft">
          {video.state === 'loading' || video.cursor === null
            ? t('streamVideo.loading')
            : `${timecode(video.cursor)}${video.duration ? ` / ${timecode(video.duration)}` : ''}`}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink-700" aria-hidden>
          <div
            className="h-full rounded-full bg-onair transition-[width] duration-1000 ease-linear"
            style={{ width: `${Math.round(progress * 1000) / 10}%` }}
          />
        </div>
        <Button
          size="sm"
          tone="quiet"
          icon={video.state === 'paused' ? <Play size={12} /> : <Pause size={12} />}
          onClick={() => void window.vea.obsVideoAction(video.state === 'paused' ? 'play' : 'pause')}
        >
          {video.state === 'paused' ? t('streamVideo.play') : t('streamVideo.pause')}
        </Button>
        <Button size="sm" tone="quiet" icon={<X size={12} />} onClick={() => void window.vea.obsVideoAction('stop')}>
          {t('streamVideo.stop')}
        </Button>
      </div>
      {video.returnTo && (
        <p className="text-micro text-bone-dim">{t('streamVideo.back').replace('{scene}', video.returnTo)}</p>
      )}
    </div>
  );
}
