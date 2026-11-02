import { ExternalLink, PanelLeftClose } from 'lucide-react';
import { useUi } from '../../state/uiStore';
import { Button } from '../../ui';
import { t } from '../../lib/i18n';
import { ObsAudio, ObsConnection, ObsPreview, ObsScenes, ObsStatusStrip } from './ObsControl';
import { useObs } from '../../state/obs';
import { LowerThirds } from './StreamControl';

/**
 * Transmisión: the livestream, as its own output.
 *
 * The stream used to live in two pages under Mensajes, with the OBS setup
 * taking half of one of them. During a service the operator needs three
 * things for it: is it up, which scene is on, and whose name is on the band.
 * Those are this page — the state across the top, lower thirds on the left,
 * scenes on the right. Connecting OBS and serving the band are done once, so
 * they are in Ajustes › Transmisión.
 *
 * The page can also live in a window of its own, for a second person at the
 * stream or a laptop beside the projector screen. While it does, the tab says
 * where it went; closing the window brings it back here.
 */
export function StreamPanel() {
  const poppedOut = useUi((s) => s.streamWindowOpen);
  return poppedOut ? <StreamAway /> : <StreamControls />;
}

/** The page itself, in the tab or in its own window. */
export function StreamControls({ inWindow = false }: { inWindow?: boolean }) {
  const openSettings = useUi((s) => s.openSettings);
  const setStreamWindow = useUi((s) => s.setStreamWindowOpen);
  const connected = useObs((s) => s.status.state === 'connected');

  const windowButton = inWindow ? (
    <Button tone="outline" icon={<PanelLeftClose size={12} />} onClick={() => setStreamWindow(false)}>
      {t('obs.window.dock')}
    </Button>
  ) : (
    <Button tone="outline" icon={<ExternalLink size={12} />} onClick={() => setStreamWindow(true)}>
      {t('obs.window.open')}
    </Button>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-4">
      <ObsStatusStrip trailing={windowButton} />
      <div className="flex min-h-0 gap-5">
        <div className="w-[calc(600px*var(--ui-scale))] min-w-0 shrink">
          <LowerThirds />
        </div>
        <div className="flex min-w-[calc(280px*var(--ui-scale))] flex-1 flex-col gap-4">
          {/* Until OBS answers, the preview, meters and scenes have nothing to
              show, so the column is the connection itself: one place to
              connect, right where the stream is run, rather than four links
              to Ajustes. */}
          {connected ? (
            <>
              <ObsPreview />
              <ObsAudio />
              <ObsScenes />
            </>
          ) : (
            <ObsConnection />
          )}
          {!inWindow && (
            <p className="text-small text-bone-faint">
              {t('stream.setupWhere')}{' '}
              <button
                type="button"
                onClick={() => openSettings('stream')}
                className="text-signal underline-offset-2 hover:underline"
              >
                {t('stream.setupLink')}
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** The tab while the controls are in their own window: where they went, and how to get them back. */
function StreamAway() {
  const setStreamWindow = useUi((s) => s.setStreamWindowOpen);
  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-4">
      <ObsStatusStrip />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
        <ExternalLink size={20} className="text-bone-faint" />
        <p className="text-base text-bone-soft">{t('obs.window.away')}</p>
        <div className="flex gap-2">
          <Button tone="outline" icon={<ExternalLink size={12} />} onClick={() => setStreamWindow(true)}>
            {t('obs.window.show')}
          </Button>
          <Button tone="outline" icon={<PanelLeftClose size={12} />} onClick={() => setStreamWindow(false)}>
            {t('obs.window.dock')}
          </Button>
        </div>
      </div>
    </div>
  );
}
