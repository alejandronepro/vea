import { useUi } from '../../state/uiStore';
import { t } from '../../lib/i18n';
import { ObsAudio, ObsPreview, ObsScenes, ObsStatusStrip } from './ObsControl';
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
 */
export function StreamPanel() {
  const openSettings = useUi((s) => s.openSettings);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-4">
      <ObsStatusStrip />
      <div className="flex min-h-0 gap-5">
        <div className="w-[calc(600px*var(--ui-scale))] min-w-0 shrink">
          <LowerThirds />
        </div>
        <div className="flex min-w-[calc(280px*var(--ui-scale))] flex-1 flex-col gap-4">
          <ObsPreview />
          <ObsAudio />
          <ObsScenes />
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
        </div>
      </div>
    </div>
  );
}
