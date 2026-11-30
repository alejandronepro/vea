import { useState } from 'react';
import { clsx } from 'clsx';
import { Check, ChevronRight } from 'lucide-react';
import { obsWhere } from '../../../shared/types';
import { DEFAULT_SETTINGS } from '../../../shared/schema';
import { useObs } from '../../state/obs';
import { useBandScenes } from '../../state/streamBand';
import { useSettings } from '../../state/settingsStore';
import { t } from '../../lib/i18n';
import { ObsConnection, ObsGuide, ObsHere } from './ObsControl';
import { ObsOverlayScenes, ObsSetupHere, ObsSetupTool, ObsStreamKeys, ObsWhere } from './ObsSetup';
import { LowerThirdsOutput } from './StreamControl';

/**
 * The stream setup, as three steps in the order they are done, each ticked
 * once Vea can see it is done.
 *
 * The same steps are the Transmisión tab until OBS has answered once, and
 * Ajustes › Transmisión after that. The tab used to send the operator to
 * Ajustes for them; closing Ajustes then dropped them onto lower thirds and
 * scenes for an OBS that was never connected, which looked finished and did
 * nothing.
 */
export function SetupSteps({ more: withMore = true }: { more?: boolean }) {
  const where = useSettings((s) => obsWhere(s.settings.obs ?? DEFAULT_SETTINGS.obs!));
  const connected = useObs((s) => s.status.state === 'connected');
  const carrying = useBandScenes((s) => s.scenes);
  const [more, setMore] = useState(false);
  const here = where === 'here';

  return (
    <>
      <SetupStep n={1} title={t('setup.where')} done={where !== null}>
        <ObsWhere bare />
      </SetupStep>
      {where !== null && (
        <>
          <SetupStep n={2} title={t('setup.prepare')} hint={t(here ? 'setup.prepareHere' : 'setup.prepareOther')} done={connected}>
            <ObsStreamKeys />
            {here ? <ObsSetupHere /> : <ObsSetupTool />}
          </SetupStep>
          <SetupStep
            n={3}
            title={t('setup.connect')}
            hint={t('setup.connectHint')}
            done={connected && !!carrying && carrying.length > 0}
          >
            {here ? <ObsHere /> : <ObsConnection />}
            <ObsOverlayScenes />
          </SetupStep>
          {withMore && (
            <>
              <button
                type="button"
                aria-expanded={more}
                onClick={() => setMore(!more)}
                className="flex h-row items-center gap-1.5 self-start text-small font-medium text-bone-dim hover:text-bone"
              >
                <ChevronRight size={13} className={clsx('transition-transform duration-100', more && 'rotate-90')} />
                {t('setup.more')}
              </button>
              {more && (
                <>
                  <LowerThirdsOutput here={here} />
                  <section className="flex flex-col gap-2 rounded-panel border border-ink-600 bg-ink-800 p-2.5">
                    <h3 className="label">{t('obs.manual')}</h3>
                    <ObsGuide here={here} />
                  </section>
                </>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}

/** One numbered step of the stream setup: a number that turns into a tick, a title, and its boxes. */
function SetupStep({
  n,
  title,
  hint,
  done,
  children,
}: {
  n: number;
  title: string;
  hint?: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2" data-setup-step={n} data-done={done}>
      <header className="flex items-center gap-2.5">
        <span
          className={clsx(
            'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-small font-semibold',
            done ? 'bg-signal-soft text-signal' : 'border border-ink-500 text-bone-dim',
          )}
          aria-label={done ? t('setup.done') : t('setup.step').replace('{n}', String(n))}
        >
          {done ? <Check size={13} strokeWidth={2.6} /> : n}
        </span>
        <div className="flex min-w-0 flex-col">
          <h3 className="text-mid font-semibold text-bone">{title}</h3>
          {hint && <p className="text-small leading-snug text-bone-faint">{hint}</p>}
        </div>
      </header>
      <div className="flex flex-col gap-2.5 pl-[34px]">{children}</div>
    </section>
  );
}
