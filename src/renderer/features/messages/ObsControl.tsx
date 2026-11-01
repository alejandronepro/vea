import { useEffect, useState } from 'react';
import { clsx } from 'clsx';
import { Eye, EyeOff, Play, Plug, Square, Unplug } from 'lucide-react';
import type { ObsStatus } from '../../../shared/ipc';
import type { ObsSettings } from '../../../shared/types';
import { DEFAULT_SETTINGS } from '../../../shared/schema';
import { OBS_MOMENTS, obsMoment, useObs } from '../../state/obs';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { Button, Field, Input, Select, Toggle } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * Mensajes › OBS: the streaming computer, run from here.
 *
 * The left side is what is used during the service (the stream button, the
 * scenes, which scene goes with what). The right side is set up once: where
 * OBS is, and how to prepare it.
 */
export function ObsControl() {
  const obs = useSettings((s) => s.settings.obs ?? DEFAULT_SETTINGS.obs!);
  const update = useSettings((s) => s.update);
  const setObs = (patch: Partial<ObsSettings>) => update({ obs: { ...obs, ...patch } });
  const status = useObs((s) => s.status);
  const moment = useOutput((s) => obsMoment(s.live));
  const connected = status.state === 'connected';

  return (
    <div className="flex min-h-0 flex-1 gap-4 overflow-y-auto p-4">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <p className="text-small text-bone-faint">{t('obs.intro')}</p>

        <section
          className={clsx(
            'flex items-center gap-3 rounded-panel border p-3 transition-colors duration-150',
            isLive(status) ? 'border-onair-edge bg-onair-soft' : 'border-ink-600 bg-ink-800',
          )}
        >
          <StreamState status={status} large />
          <StreamButton status={status} className="ml-auto" />
        </section>

        <section className="flex flex-col gap-2">
          <div className="flex items-baseline gap-2">
            <h2 className="label">{t('obs.scenes')}</h2>
            {connected && status.scenes.length > 0 && (
              <span className="text-small text-bone-faint">{t('obs.scenesHint')}</span>
            )}
          </div>
          {connected ? (
            status.scenes.length > 0 ? (
              <SceneButtons status={status} />
            ) : (
              <p className="text-small text-bone-faint">{t('obs.scenesEmpty')}</p>
            )
          ) : (
            <p className="text-small text-bone-faint">{t('obs.scenesOffline')}</p>
          )}
        </section>

        <section className="flex flex-col gap-2 rounded-panel border border-ink-600 bg-ink-800 p-2.5">
          <Toggle
            checked={obs.auto}
            onChange={(auto) => setObs({ auto })}
            label={t('obs.auto')}
            hint={t('obs.autoHint')}
          />
          <div className={clsx('flex flex-col gap-1', !obs.auto && 'opacity-50')}>
            {OBS_MOMENTS.map((m) => {
              const picked = obs.scenes[m];
              const missing = connected && picked && !status.scenes.includes(picked);
              return (
                <label key={m} className="flex h-row items-center gap-2">
                  <span className="flex w-[45%] min-w-0 items-center gap-1.5 text-base text-bone-soft">
                    {/* The moment the projector is in now, so the rule that applies is readable. */}
                    <span
                      className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', m === moment ? 'bg-signal' : 'bg-transparent')}
                    />
                    <span className="truncate">{t(`obs.moment.${m}` as const)}</span>
                  </span>
                  <Select
                    className="min-w-0 flex-1"
                    value={picked}
                    disabled={!obs.auto}
                    onChange={(event) => setObs({ scenes: { ...obs.scenes, [m]: event.target.value } })}
                  >
                    <option value="">{t('obs.keep')}</option>
                    {status.scenes.map((scene) => (
                      <option key={scene} value={scene}>
                        {scene}
                      </option>
                    ))}
                    {picked && !status.scenes.includes(picked) && (
                      <option value={picked}>
                        {picked} {missing ? t('obs.missing') : ''}
                      </option>
                    )}
                  </Select>
                </label>
              );
            })}
          </div>
        </section>
      </div>

      <div className="flex w-[calc(340px*var(--ui-scale))] shrink-0 flex-col gap-3">
        <ConnectionBox obs={obs} status={status} onChange={setObs} />
        <section className="flex flex-col gap-2 rounded-panel border border-ink-600 bg-ink-800 p-2.5">
          <h2 className="label">{t('obs.guide')}</h2>
          <ol className="flex list-decimal flex-col gap-1.5 pl-4 text-small leading-snug text-bone-soft">
            <li>{t('obs.guide1')}</li>
            <li>{t('obs.guide2')}</li>
            <li>{t('obs.guide3')}</li>
            <li>{t('obs.guide4')}</li>
            <li>{t('obs.guide5')}</li>
            <li>{t('obs.guide6')}</li>
          </ol>
        </section>
      </div>
    </div>
  );
}

function ConnectionBox({
  obs,
  status,
  onChange,
}: {
  obs: ObsSettings;
  status: ObsStatus;
  onChange(patch: Partial<ObsSettings>): void;
}) {
  const [reveal, setReveal] = useState(false);
  const on = obs.enabled && status.state !== 'off';

  const connect = () => {
    onChange({ enabled: true });
    void window.vea.obsConnect({ host: obs.host.trim(), port: obs.port, password: obs.password });
  };
  const disconnect = () => {
    onChange({ enabled: false });
    void window.vea.obsDisconnect();
  };

  return (
    <section className="flex flex-col gap-2.5 rounded-panel border border-ink-600 bg-ink-800 p-2.5">
      <header className="flex h-5 items-center gap-2">
        <h2 className="label truncate">{t('obs.connection')}</h2>
        <ConnectionChip status={status} className="ml-auto" />
      </header>
      <Field label={t('obs.host')} hint={t('obs.hostHint')}>
        <Input
          value={obs.host}
          onChange={(event) => onChange({ host: event.target.value })}
          placeholder="192.168.1.20"
          spellCheck={false}
          maxLength={253}
          className="num"
        />
      </Field>
      <div className="flex gap-2">
        <Field label={t('obs.port')} className="w-[84px]">
          <Input
            value={String(obs.port)}
            inputMode="numeric"
            onChange={(event) => {
              const port = Number(event.target.value.replace(/\D/g, '').slice(0, 5));
              onChange({ port: port || 4455 });
            }}
            className="num"
          />
        </Field>
        <Field label={t('obs.password')} className="min-w-0 flex-1">
          <div className="flex gap-1">
            <Input
              type={reveal ? 'text' : 'password'}
              value={obs.password}
              onChange={(event) => onChange({ password: event.target.value })}
              spellCheck={false}
              maxLength={256}
              className="min-w-0 flex-1"
            />
            <Button
              tone="outline"
              title={t('obs.showPassword')}
              aria-label={t('obs.showPassword')}
              onClick={() => setReveal(!reveal)}
              icon={reveal ? <EyeOff size={12} /> : <Eye size={12} />}
            />
          </div>
        </Field>
      </div>
      {on ? (
        <div className="flex gap-1.5">
          <Button tone="outline" className="flex-1" icon={<Plug size={12} />} disabled={!obs.host.trim()} onClick={connect}>
            {t('obs.connect')}
          </Button>
          <Button tone="outline" icon={<Unplug size={12} />} onClick={disconnect}>
            {t('obs.disconnect')}
          </Button>
        </div>
      ) : (
        <Button tone="solid" block icon={<Plug size={12} />} disabled={!obs.host.trim()} onClick={connect}>
          {t('obs.connect')}
        </Button>
      )}
      <ObsError status={status} />
    </section>
  );
}

export function ObsError({ status, className }: { status: ObsStatus; className?: string }) {
  if (!status.error || status.state === 'off') return null;
  const message = t(`obs.err.${status.error}` as const).replace('{address}', status.address ?? '');
  // Trying again is not a failure the operator caused, so amber; a refusal is.
  const tone = status.state === 'error' || status.error === 'stream' ? 'text-onair' : 'text-stage';
  return <p className={clsx('text-small leading-snug', tone, className)}>{message}</p>;
}

function ConnectionChip({ status, className }: { status: ObsStatus; className?: string }) {
  const tone = {
    off: 'border-ink-600 text-bone-dim',
    connecting: 'border-stage-edge text-stage',
    connected: 'border-signal-edge text-signal',
    error: 'border-onair-edge text-onair',
  }[status.state];
  return (
    <span
      className={clsx(
        'inline-flex h-[17px] shrink-0 items-center rounded-full border px-1.5 text-micro font-medium',
        tone,
        className,
      )}
    >
      {t(`obs.state.${status.state}` as const)}
    </span>
  );
}

export function isLive(status: ObsStatus): boolean {
  return status.state === 'connected' && (status.stream === 'live' || status.stream === 'reconnecting');
}

/** Ticks once a second while the stream is up. */
function useElapsed(since: number | null): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [since]);
  if (since === null) return '0:00:00';
  const total = Math.max(0, Math.floor((now - since) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Lamp, words and timer: is the church on YouTube right now, and for how long. */
export function StreamState({ status, large }: { status: ObsStatus; large?: boolean }) {
  const live = isLive(status);
  const elapsed = useElapsed(live ? status.streamStartedAt : null);
  const word =
    status.state !== 'connected'
      ? t('obs.offline')
      : t(`obs.stream.${status.stream}` as const);
  const busy = status.state === 'connected' && status.stream !== 'live' && status.stream !== 'stopped';
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        className={clsx(
          'shrink-0 rounded-full',
          large ? 'h-2.5 w-2.5' : 'h-1.5 w-1.5',
          live ? 'lamp bg-onair' : busy ? 'bg-stage' : 'bg-ink-500',
        )}
      />
      <span
        className={clsx(
          'truncate font-semibold',
          large ? 'text-lead' : 'text-small',
          live ? 'uppercase tracking-[0.06em] text-onair' : busy ? 'text-stage' : 'text-bone-dim',
        )}
      >
        {word}
      </span>
      {live && <span className={clsx('num shrink-0 text-bone', large ? 'text-lead' : 'text-small')}>{elapsed}</span>}
    </span>
  );
}

/**
 * Start, or stop. Stopping asks twice: ending the stream mid-sermon by a stray
 * click cannot be undone for the people watching at home.
 */
export function StreamButton({
  status,
  size = 'md',
  className,
}: {
  status: ObsStatus;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const id = setTimeout(() => setConfirm(false), 3000);
    return () => clearTimeout(id);
  }, [confirm]);

  const connected = status.state === 'connected';
  const up = status.stream !== 'stopped';
  const busy = status.stream === 'starting' || status.stream === 'stopping';

  if (!up) {
    return (
      <Button
        tone="live"
        size={size}
        className={className}
        disabled={!connected}
        icon={<Play size={11} />}
        onClick={() => void window.vea.obsSetStreaming(true)}
      >
        {t('obs.start')}
      </Button>
    );
  }
  return (
    <Button
      tone={confirm ? 'live' : 'outline'}
      size={size}
      className={className}
      disabled={!connected || busy}
      icon={<Square size={10} />}
      onClick={() => {
        if (!confirm) return setConfirm(true);
        setConfirm(false);
        void window.vea.obsSetStreaming(false);
      }}
    >
      {confirm ? t('obs.stopConfirm') : t('obs.stop')}
    </Button>
  );
}

/** One button per OBS scene. The one on the stream is red, because it is on air. */
export function SceneButtons({ status, size = 'md' }: { status: ObsStatus; size?: 'sm' | 'md' }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {status.scenes.map((scene) => {
        const current = status.scene === scene;
        return (
          <button
            key={scene}
            type="button"
            aria-pressed={current}
            onClick={() => void window.vea.obsSetScene(scene)}
            className={clsx(
              'flex max-w-full items-center gap-1.5 rounded-control border transition-colors duration-100',
              size === 'sm' ? 'h-6 px-2 text-small' : 'h-row px-3 text-base',
              current
                ? 'border-onair-edge bg-onair-soft font-semibold text-onair'
                : 'border-ink-600 text-bone-soft hover:border-ink-500 hover:bg-ink-800 hover:text-bone',
            )}
          >
            {current && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-onair" />}
            <span className="truncate">{scene}</span>
          </button>
        );
      })}
    </div>
  );
}
