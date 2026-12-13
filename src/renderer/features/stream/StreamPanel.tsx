import { ExternalLink, PanelLeftClose, Radio } from 'lucide-react';
import { useUi } from '../../state/uiStore';
import { Button } from '../../ui';
import { t } from '../../lib/i18n';
import { ObsAudio, ObsConnection, ObsHere, ObsPreview, ObsScenes, ObsStatusStrip } from './ObsControl';
import { SetupSteps } from './SetupSteps';
import { useSettings } from '../../state/settingsStore';
import { obsWhere } from '../../../shared/types';
import { DEFAULT_SETTINGS } from '../../../shared/schema';
import { useObs } from '../../state/obs';
import { StreamVideoStrip } from './StreamVideo';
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
  // Setup is done once OBS has answered. Until then the tab is the setup and
  // nothing else: lower thirds and scenes for an OBS that was never reached
  // looked ready and did nothing.
  const ready = useSettings((s) => !!s.settings.obs?.ready);
  const connected = useObs((s) => s.status.state === 'connected');
  if (!ready && !connected) return <StreamSetup />;
  return poppedOut ? <StreamAway /> : <StreamControls />;
}

/**
 * Transmisión before OBS has answered: the three setup steps, right here.
 *
 * The tab used to ask where OBS is and then send the operator to Ajustes for
 * the rest. Closing Ajustes there skipped every step and landed on the full
 * page of stream controls, so the setup was easy to bypass by accident. Now
 * the steps stay in the tab until Vea can see OBS, and a church that does not
 * stream can still put the tab away.
 */
function StreamSetup() {
  const setTab = useUi((s) => s.setTab);
  const update = useSettings((s) => s.update);
  const toast = useUi((s) => s.toast);

  return (
    <div className="flex h-full min-h-0 justify-center overflow-y-auto p-6" data-stream-setup>
      <section className="flex h-fit w-full max-w-[calc(620px*var(--ui-scale))] flex-col gap-5 rounded-panel border border-ink-600 bg-ink-800 p-5">
        <div className="flex items-start gap-3">
          <Radio size={20} className="mt-0.5 shrink-0 text-bone-dim" />
          <div className="flex flex-col gap-1">
            <h2 className="text-lead font-semibold text-bone">{t('stream.welcome')}</h2>
            <p className="text-small leading-relaxed text-bone-dim">{t('stream.welcomeHint')}</p>
          </div>
        </div>
        <SetupSteps more={false} />
        <p className="text-small leading-snug text-bone-faint">{t('stream.setupUntil')}</p>
        <button
          type="button"
          onClick={() => {
            update({ showStream: false });
            setTab('hymnal');
            toast(t('stream.hidden'));
          }}
          className="self-start text-small text-bone-dim underline-offset-2 hover:text-bone hover:underline"
        >
          {t('stream.noStream')}
        </button>
      </section>
    </div>
  );
}

/** The page itself, in the tab or in its own window. */
export function StreamControls({ inWindow = false }: { inWindow?: boolean }) {
  const openSettings = useUi((s) => s.openSettings);
  const setStreamWindow = useUi((s) => s.setStreamWindowOpen);
  const connected = useObs((s) => s.status.state === 'connected');
  const where = useSettings((s) => obsWhere(s.settings.obs ?? DEFAULT_SETTINGS.obs!));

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
      <StreamVideoStrip />
      <div className="flex min-h-0 gap-5">
        <div className="w-[calc(600px*var(--ui-scale))] min-w-0 shrink">
          <LowerThirds />
        </div>
        <div className="flex min-w-[calc(280px*var(--ui-scale))] flex-1 flex-col gap-4">
          {/* Until OBS answers, the preview, meters and scenes have nothing to
              show, so the column is the connection itself: one place to
              connect, right where the stream is run, rather than four links
              to Ajustes. */}
          {/* Until OBS answers, the column is the one card that gets it
              answering: open it, here, or connect to it, there. */}
          {connected ? (
            <>
              <ObsPreview />
              <ObsAudio />
              <ObsScenes />
            </>
          ) : where === 'here' ? (
            <ObsHere />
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
