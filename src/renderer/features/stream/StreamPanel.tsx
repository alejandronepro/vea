import { ExternalLink, PanelLeftClose, Radio, Settings2 } from 'lucide-react';
import { clsx } from 'clsx';
import { useUi } from '../../state/uiStore';
import { Button, IconButton } from '../../ui';
import { t } from '../../lib/i18n';
import { ObsConnection, ObsHere, ObsScenes, ObsStatusStrip, SoundBar, isLive } from './ObsControl';
import { SetupSteps } from './SetupSteps';
import { useSettings } from '../../state/settingsStore';
import { obsWhere } from '../../../shared/types';
import { DEFAULT_SETTINGS } from '../../../shared/schema';
import { useObs, useObsShot } from '../../state/obs';
import { useStreamFrame } from '../../state/streamOverlay';
import { LowerThirdPreview, LowerThirds, useBandDraft } from './StreamControl';
import { StreamVideoStrip } from './StreamVideo';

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

/**
 * The page itself, in the tab or in its own window.
 *
 * It fits one laptop screen (1366×768) with nothing below the fold: the stream
 * and its scenes on the left, the names on the right, the sound across the
 * foot. Only the list of saved names scrolls, inside its own box.
 */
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
  const settingsButton = !inWindow && (
    <IconButton label={t('stream.setupLink')} onClick={() => openSettings('stream')} data-stream-settings>
      <Settings2 size={14} />
    </IconButton>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3" data-stream-page>
      <ObsStatusStrip
        trailing={
          <>
            {settingsButton}
            {windowButton}
          </>
        }
      />
      <StreamVideoStrip />
      <div className="grid min-h-[calc(420px*var(--ui-scale))] flex-1 grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] min-[1700px]:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] gap-3">
        <div className="flex min-h-0 flex-col gap-3 [container-type:inline-size]">
          <StreamView />
          {/* Until OBS answers, the scenes have nothing to show, so the place
              under the picture is the one card that gets it answering. */}
          {connected ? <ObsScenes /> : where === 'here' ? <ObsHere /> : <ObsConnection />}
        </div>
        <div className="flex min-h-0 flex-col">
          <LowerThirds />
        </div>
      </div>
      <SoundBar />
    </div>
  );
}

/**
 * What the people at home see: OBS's own picture of the scene on air, one
 * frame a second, sized to whatever room the column has. A name being typed
 * and not yet up is drawn over it, so it can be checked before it goes out.
 * Before OBS answers, the band alone, over a checkerboard.
 */
function StreamView() {
  const status = useObs((s) => s.status);
  const connected = status.state === 'connected';
  const live = isLive(status);
  const src = useObsShot();
  const draft = useBandDraft((s) => s.frame);
  const onStream = useStreamFrame();

  return (
    <section
      className="flex min-h-[calc(160px*var(--ui-scale))] flex-col gap-1.5"
      // As tall as the picture at full column width, and no taller: the rest goes to the scenes.
      style={{ maxHeight: 'calc(100cqw * 9 / 16 + 26px)', flex: '100 1 0%' }}
      data-stream-view
    >
      <header className="flex h-5 shrink-0 items-baseline gap-2">
        <h2 className={clsx('text-mid font-semibold', live ? 'text-onair' : 'text-bone')}>{t('obs.preview')}</h2>
        {connected && status.scene && <span className="truncate text-small text-bone-faint">{status.scene}</span>}
      </header>
      {/* The picture keeps 16:9 inside whatever height is left. */}
      <div className="min-h-0 flex-1 [container-type:size]">
        <div
          className={clsx(
            'relative aspect-video overflow-hidden border bg-black',
            live ? 'border-onair-edge' : 'border-ink-600',
          )}
          style={{ width: 'min(100cqw, calc(100cqh * 16 / 9))' }}
        >
          {connected ? (
            <>
              {src ? (
                <img src={src} alt="" className="absolute inset-0 h-full w-full object-contain" />
              ) : null}
              {draft && <LowerThirdPreview frame={draft} overlay />}
            </>
          ) : (
            <>
              <LowerThirdPreview frame={draft ?? onStream} />
              <p className="absolute inset-x-0 top-0 p-2 text-center text-small text-bone-faint">{t('obs.previewOff')}</p>
            </>
          )}
        </div>
      </div>
    </section>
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
