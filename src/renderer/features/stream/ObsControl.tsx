import { useEffect, useState, type ReactNode } from 'react';
import { clsx } from 'clsx';
import { AlertTriangle, AudioWaveform, HeadphoneOff, Headphones, Camera, CheckCircle2, Clapperboard, Eye, EyeOff, Loader, Pin, PinOff, Presentation, SquareSplitHorizontal, MonitorPlay, Play, Plug, Square, Unplug, Volume2, VolumeX } from 'lucide-react';
import type { ObsAudioInput, ObsLocalInfo, ObsServiceInfo, ObsStatus } from '../../../shared/ipc';
import { obsWhere, type ObsSettings } from '../../../shared/types';
import { DEFAULT_SETTINGS } from '../../../shared/schema';
import { OBS_MOMENTS, favoriteScenes, guessScenes, obsMoment, sceneKind, useObs } from '../../state/obs';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { Button, Dialog, Field, Input, Select, Toggle } from '../../ui';
import { getLanguage, t } from '../../lib/i18n';
import { ObsFind } from './ObsSetup';

/** The OBS settings, and a setter that merges a patch into them. */
function useObsSettings(): [ObsSettings, (patch: Partial<ObsSettings>) => void] {
  const obs = useSettings((s) => s.settings.obs ?? DEFAULT_SETTINGS.obs!);
  const update = useSettings((s) => s.update);
  return [obs, (patch) => update({ obs: { ...obs, ...patch } })];
}

/**
 * Transmisión, top of the page: is the church on the stream, for how long, and
 * the one button that starts or stops it. Before OBS is connected it says so;
 * the connection itself sits in the column beside it.
 */
export function ObsStatusStrip({ trailing }: { trailing?: ReactNode }) {
  const status = useObs((s) => s.status);
  const live = isLive(status);
  const connected = status.state === 'connected';
  // With OBS on this computer, closed OBS is the normal state between
  // services, and the card beside the strip already says what to do.
  const here = useSettings((s) => obsWhere(s.settings.obs ?? DEFAULT_SETTINGS.obs!) === 'here');

  return (
    <section
      className={clsx(
        'flex min-h-[calc(56px*var(--ui-scale))] shrink-0 flex-wrap items-center gap-x-4 gap-y-1 rounded-panel border px-4 py-2 transition-colors duration-150',
        live ? 'border-onair-edge bg-onair-soft' : 'border-ink-600 bg-ink-800',
      )}
    >
      <StreamState status={status} large />
      {live && <StreamHealth status={status} />}
      <ObsCpu status={status} />
      {connected && status.scene && (
        <span className="min-w-0 truncate text-small text-bone-dim">
          {t('obs.sceneNow')} <span className="font-medium text-bone">{status.scene}</span>
        </span>
      )}
      {!connected && !here && <ObsError status={status} className="min-w-0 flex-1" />}
      <div className="ml-auto flex items-center gap-1.5">
        {trailing}
        {connected && <StreamButton status={status} />}
      </div>
    </section>
  );
}

/**
 * Transmisión, under the stream: the scenes, and the switch that changes them
 * by what is on the projector. Which scene goes with what is chosen in a small
 * window, since it is set once; the page keeps only the buttons used live.
 */
export function ObsScenes() {
  const [obs, setObs] = useObsSettings();
  const status = useObs((s) => s.status);
  const [choosing, setChoosing] = useState(false);

  const autoSwitch = (
    <div className="flex shrink-0 items-center gap-1" data-auto-switch>
      <Toggle
        checked={obs.auto}
        onChange={(auto) => {
          // Turned on with nothing chosen yet: start from a guess made
          // from the scene names, so it works straight away.
          const empty = OBS_MOMENTS.every((m) => !obs.scenes[m]);
          setObs(auto && empty && status.scenes.length > 0 ? { auto, scenes: guessScenes(status.scenes) } : { auto });
        }}
        label={t('obs.autoShort')}
      />
      {obs.auto && (
        <Button tone="quiet" size="sm" onClick={() => setChoosing(true)} data-auto-choose>
          {t('obs.autoChoose')}
        </Button>
      )}
    </div>
  );

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-2 rounded-panel border border-ink-600 bg-ink-800 p-2.5" data-scenes>
      {status.scenes.length > 0 ? (
        <SceneBoard status={status} pinned={obs.pinned} onPin={(pinned) => setObs({ pinned })} actions={autoSwitch} />
      ) : (
        <>
          <h2 className="text-mid font-semibold text-bone">{t('obs.scenes')}</h2>
          <p className="text-small text-bone-faint">{t('obs.scenesEmpty')}</p>
        </>
      )}
      <AutoScenesDialog open={choosing} onClose={() => setChoosing(false)} />
    </section>
  );
}

/** Which scene goes with what is on the projector: five menus, set once. */
function AutoScenesDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const [obs, setObs] = useObsSettings();
  const status = useObs((s) => s.status);
  const moment = useOutput((s) => obsMoment(s.live));
  const connected = status.state === 'connected';
  return (
    <Dialog open={open} onClose={onClose} title={t('obs.auto')} width={460}>
      <div className="flex flex-col gap-3">
        <p className="text-small leading-snug text-bone-dim">{t('obs.autoHint')}</p>
        <div className="flex flex-col gap-1" data-auto-scenes>
          {OBS_MOMENTS.map((m) => {
            const picked = obs.scenes[m];
            const missing = connected && picked && !status.scenes.includes(picked);
            return (
              <label key={m} className="flex h-row items-center gap-2">
                <span className="flex w-[45%] min-w-0 items-center gap-1.5 text-base text-bone-soft">
                  {/* The moment the projector is in now, so the rule that applies is readable. */}
                  <span className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', m === moment ? 'bg-signal' : 'bg-transparent')} />
                  <span className="truncate">{t(`obs.moment.${m}` as const)}</span>
                </span>
                <Select
                  className="min-w-0 flex-1"
                  value={picked}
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
        <div className="flex justify-end">
          <Button tone="solid" onClick={onClose}>
            {t('stream.designDone')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Ajustes › Transmisión: the six steps that make OBS answer Vea. */
export function ObsGuide({ here = false }: { here?: boolean }) {
  return (
    <ol className="flex list-decimal flex-col gap-1.5 pl-4 text-small leading-snug text-bone-soft">
      <li>{t(here ? 'obs.guide1Here' : 'obs.guide1')}</li>
      <li>{t('obs.guide2')}</li>
      <li>{t(here ? 'obs.guide3Here' : 'obs.guide3')}</li>
      <li>{t(here ? 'obs.guide4Here' : 'obs.guide4')}</li>
      <li>{t('obs.guide5')}</li>
      <li>{t('obs.guide6')}</li>
    </ol>
  );
}

/** Ajustes › Transmisión: where OBS is, and the button that connects to it. */
export function ObsConnection() {
  const [obs, setObs] = useObsSettings();
  const status = useObs((s) => s.status);
  return <ConnectionBox obs={obs} status={status} onChange={setObs} />;
}

/** OBS on this computer: is it installed and open, polled while the card is showing. */
export function useObsLocal(): ObsLocalInfo | null {
  const [info, setInfo] = useState<ObsLocalInfo | null>(null);
  useEffect(() => {
    let alive = true;
    const look = () => void window.vea.obsLocal().then((next) => alive && setInfo(next)).catch(() => {});
    look();
    const id = setInterval(look, 3000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return info;
}

/**
 * Ajustes › Transmisión with OBS on this computer: no address to type. Vea
 * keeps trying localhost, so it connects by itself whenever OBS is open.
 */
export function ObsHere() {
  const [obs, setObs] = useObsSettings();
  const status = useObs((s) => s.status);
  const local = useObsLocal();
  const [opening, setOpening] = useState<'missing' | 'failed' | null>(null);
  const [more, setMore] = useState(false);
  const [reveal, setReveal] = useState(false);
  const connected = status.state === 'connected';
  const running = connected || !!local?.running;

  const open = async () => {
    const r = await window.vea.obsLaunch();
    setOpening(r === 'missing' || r === 'failed' ? r : null);
  };
  const reconnect = (patch: Partial<ObsSettings>) => {
    const next = { ...obs, ...patch, host: 'localhost', enabled: true };
    setObs({ ...patch, host: 'localhost', enabled: true });
    void window.vea.obsConnect({ host: 'localhost', port: next.port, password: next.password });
  };

  return (
    <section className="flex flex-col gap-2.5 rounded-panel border border-ink-600 bg-ink-800 p-2.5">
      <header className="flex h-5 items-center gap-2">
        <h2 className="label truncate">{t('obs.hereTitle')}</h2>
        <ConnectionChip status={status} className="ml-auto" />
      </header>
      <Button
        tone="outline"
        block
        icon={<MonitorPlay size={12} />}
        disabled={running || local?.installed === false}
        onClick={() => void open()}
      >
        {running ? t('obs.isOpen') : t('obs.open')}
      </Button>
      {(local?.installed === false || opening === 'missing') && !running && (
        <p className="text-small leading-snug text-stage">{t('obs.notInstalled')}</p>
      )}
      {opening === 'failed' && <p className="text-small leading-snug text-onair">{t('obs.openFailed')}</p>}
      <Toggle
        checked={!!obs.launchWithVea}
        onChange={(launchWithVea) => setObs({ launchWithVea })}
        label={t('obs.launchWithVea')}
      />
      <p className="text-small leading-snug text-bone-faint">
        {t('obs.hereAuto')}{' '}
        <span className="tabular-nums">
          {t('obs.port')} {obs.port} · {obs.password ? t('obs.passwordSaved') : t('obs.passwordNone')}
        </span>{' '}
        ·{' '}
        <button type="button" className="text-bone-soft underline underline-offset-2 hover:text-bone" onClick={() => setMore(!more)}>
          {more ? t('obs.hide') : t('obs.change')}
        </button>
      </p>
      {more && (
        <div className="flex gap-2">
          <Field label={t('obs.port')} className="w-[84px]">
            <Input
              value={String(obs.port)}
              inputMode="numeric"
              onChange={(event) => {
                const port = Number(event.target.value.replace(/\D/g, '').slice(0, 5));
                reconnect({ port: port || 4455 });
              }}
              className="num"
            />
          </Field>
          <Field label={t('obs.password')} className="min-w-0 flex-1">
            <div className="flex gap-1">
              <Input
                type={reveal ? 'text' : 'password'}
                value={obs.password}
                onChange={(event) => reconnect({ password: event.target.value })}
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
      )}
      {/* Closed OBS is the normal state between services, not an error. */}
      {local && !local.running && !connected ? (
        local.installed && <p className="text-small leading-snug text-bone-dim">{t('obs.closedHere')}</p>
      ) : (
        <ObsError status={status} />
      )}
    </section>
  );
}

/**
 * OBS's processor use, with OBS on this computer: Vea's videos and OBS's
 * encoder share it, and a struggling encoder drops frames on the stream.
 */
export function ObsCpu({ status, short = false, className }: { status: ObsStatus; short?: boolean; className?: string }) {
  const here = useSettings((s) => obsWhere(s.settings.obs ?? DEFAULT_SETTINGS.obs!) === 'here');
  if (!here || status.state !== 'connected' || status.cpu === null) return null;
  const high = status.cpu > 80;
  return (
    <span
      className={clsx('shrink-0 whitespace-nowrap text-small tabular-nums', high ? 'font-medium text-stage' : 'text-bone-dim', className)}
      title={high ? t('obs.cpuHighHint') : t('obs.cpuHint')}
    >
      {t(short ? 'obs.cpuShort' : 'obs.cpu').replace('{n}', String(status.cpu))}
    </span>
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

  const connect = (host = obs.host.trim()) => {
    onChange({ enabled: true, host });
    void window.vea.obsConnect({ host, port: obs.port, password: obs.password });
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
          <Button tone="outline" className="flex-1" icon={<Plug size={12} />} disabled={!obs.host.trim()} onClick={() => connect()}>
            {t('obs.connect')}
          </Button>
          <Button tone="outline" icon={<Unplug size={12} />} onClick={disconnect}>
            {t('obs.disconnect')}
          </Button>
        </div>
      ) : (
        <Button tone="solid" block icon={<Plug size={12} />} disabled={!obs.host.trim()} onClick={() => connect()}>
          {t('obs.connect')}
        </Button>
      )}
      {status.state !== 'connected' && <ObsFind onPick={(host) => connect(host)} />}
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

export function ConnectionChip({ status, className }: { status: ObsStatus; className?: string }) {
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
  const [checking, setChecking] = useState(false);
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
      <>
        <Button
          tone="live"
          size={size}
          className={className}
          disabled={!connected}
          icon={<Play size={11} />}
          onClick={() => setChecking(true)}
        >
          {t('obs.start')}
        </Button>
        {checking && (
          <Preflight
            onClose={() => setChecking(false)}
            onGo={() => {
              setChecking(false);
              void window.vea.obsSetStreaming(true);
            }}
          />
        )}
      </>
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

/** Sound heard at all: about −50 dB, so room noise on a live microphone counts. */
const HEARD = 0.15;

/**
 * "Antes de transmitir": the four things that go wrong most on a Saturday,
 * checked in the second before the stream starts. None of them blocks: a
 * warning is amber and the red button still starts the stream.
 */
function Preflight({ onClose, onGo }: { onClose(): void; onGo(): void }) {
  const status = useObs((s) => s.status);
  const audio = useObs((s) => s.audio);
  const [service, setService] = useState<ObsServiceInfo | null | 'looking'>('looking');
  const [band, setBand] = useState<boolean | null>(null);
  const [heard, setHeard] = useState(false);

  useEffect(() => {
    let alive = true;
    void window.vea
      .obsService()
      .then((next) => alive && setService(next))
      .catch(() => alive && setService(null));
    void window.vea
      .streamInfo()
      .then((info) => alive && setBand(info.enabled && info.viewers > 0))
      .catch(() => alive && setBand(false));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!heard && audio.some((input) => !input.muted && input.level > HEARD)) setHeard(true);
  }, [audio, heard]);

  const allMuted = audio.length > 0 && audio.every((input) => input.muted);
  const keyed = service !== 'looking' && service !== null && service.platform !== 'none';
  const where =
    service !== 'looking' && service !== null
      ? `${t(`obs.platform.${service.platform}` as const)}${service.keyTail ? ` · …${service.keyTail}` : ''}`
      : '';

  const rows: { ok: boolean | null; text: string; id: string }[] = [
    { id: 'obs', ok: status.state === 'connected', text: t('preflight.obs') },
    {
      id: 'dest',
      ok: service === 'looking' ? null : keyed,
      text: service === 'looking' ? t('preflight.destLook') : keyed ? t('preflight.dest').replace('{where}', where) : t('preflight.destNone'),
    },
    {
      id: 'sound',
      ok: heard && !allMuted,
      text: allMuted ? t('preflight.soundMuted') : heard ? t('preflight.sound') : t('preflight.soundNone'),
    },
    { id: 'band', ok: band, text: band ? t('preflight.band') : t('preflight.bandNone') },
  ];
  const warned = rows.some((row) => row.ok === false);

  return (
    <Dialog open onClose={onClose} title={t('preflight.title')} width={420}>
      <div className="flex flex-col gap-3" data-preflight>
        <ul className="flex flex-col gap-1.5">
          {rows.map((row) => (
            <li key={row.id} className="flex items-start gap-2" data-check={row.id} data-ok={row.ok === null ? 'wait' : String(row.ok)}>
              <span className="mt-px shrink-0">
                {row.ok === null ? (
                  <Loader size={14} className="animate-spin text-bone-faint" />
                ) : row.ok ? (
                  <CheckCircle2 size={14} className="text-signal" />
                ) : (
                  <AlertTriangle size={14} className="text-stage" />
                )}
              </span>
              <span className={clsx('text-base leading-snug', row.ok === false ? 'text-stage' : 'text-bone')}>{row.text}</span>
            </li>
          ))}
        </ul>
        {audio.length > 0 && (
          <div className="flex flex-col rounded-control border border-ink-600 bg-ink-850 px-2 py-1">
            {audio.map((input) => (
              <AudioRow key={input.name} input={input} compact />
            ))}
          </div>
        )}
        {warned && <p className="text-small leading-snug text-bone-faint">{t('preflight.warnHint')}</p>}
        <div className="flex justify-end gap-1.5">
          <Button tone="outline" onClick={onClose}>
            {t('preflight.cancel')}
          </Button>
          <Button tone="live" icon={<Play size={11} />} onClick={onGo} data-autofocus>
            {t('preflight.go')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

const KIND_ICON = { camera: Camera, projector: Presentation, both: SquareSplitHorizontal, other: Clapperboard };

/**
 * Transmisión's scenes. The few a service switches between all morning are
 * big tiles on top; the rest are smaller below. Which ones go on top is
 * guessed from the names until the operator picks them in "Elegir principales",
 * where a press pins or unpins instead of switching, so arranging them never
 * changes the stream.
 */
function SceneBoard({
  status,
  pinned,
  onPin,
  actions,
}: {
  status: ObsStatus;
  pinned: string[] | undefined;
  onPin(pinned: string[]): void;
  actions?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const top = favoriteScenes(status.scenes, pinned);
  const rest = status.scenes.filter((scene) => !top.includes(scene));
  const toggle = (scene: string) =>
    onPin(top.includes(scene) ? top.filter((s) => s !== scene) : [...top, scene]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2" data-scene-board>
      <header className="flex h-6 items-center gap-2">
        <h2 className="text-mid font-semibold text-bone">{t('obs.scenes')}</h2>
        <span className="ml-auto" />
        {!editing && actions}
        <button
          type="button"
          onClick={() => setEditing(!editing)}
          aria-pressed={editing}
          data-pin-edit
          className={clsx(
            'flex shrink-0 items-center gap-1 self-center text-small',
            editing ? 'font-medium text-signal' : 'text-bone-dim hover:text-bone',
          )}
        >
          {editing ? <CheckCircle2 size={12} /> : <Pin size={12} />}
          {t(editing ? 'obs.pinDone' : 'obs.pinEdit')}
        </button>
      </header>

      {editing && <p className="-mt-1 text-small leading-snug text-bone-faint">{t('obs.pinHint')}</p>}
      {editing ? (
        <ul className="flex max-h-[calc(220px*var(--ui-scale))] flex-col gap-1 overflow-y-auto">
          {status.scenes.map((scene) => {
            const on = top.includes(scene);
            const Icon = KIND_ICON[sceneKind(scene)];
            return (
              <li key={scene}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(scene)}
                  className={clsx(
                    'flex h-row w-full items-center gap-2 rounded-control border px-2.5 text-left text-base transition-colors',
                    on ? 'border-signal-edge bg-signal-soft text-signal' : 'border-ink-600 text-bone-soft hover:border-ink-500',
                  )}
                >
                  <Icon size={14} className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{scene}</span>
                  {on ? (
                    <span className="num shrink-0 text-small">{top.indexOf(scene) + 1}</span>
                  ) : (
                    <PinOff size={12} className="shrink-0 text-bone-faint" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <>
          {top.length > 0 && (
            <div
              className={clsx(
                'grid max-h-[calc(160px*var(--ui-scale))] min-h-[calc(64px*var(--ui-scale))] flex-1 auto-rows-fr gap-2',
                top.length === 1 ? 'grid-cols-1' : top.length === 2 || top.length === 4 ? 'grid-cols-2' : 'grid-cols-3',
              )}
              data-scene-top
            >
              {top.map((scene) => (
                <SceneTile key={scene} scene={scene} current={status.scene === scene} big />
              ))}
            </div>
          )}
          {rest.length > 0 && (
            <div className="flex flex-wrap gap-1.5" data-scene-rest aria-label={t('obs.otherScenes')}>
              {rest.map((scene) => (
                <SceneTile key={scene} scene={scene} current={status.scene === scene} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SceneTile({ scene, current, big }: { scene: string; current: boolean; big?: boolean }) {
  const Icon = KIND_ICON[sceneKind(scene)];
  return (
    <button
      type="button"
      aria-pressed={current}
      title={scene}
      onClick={() => void window.vea.obsSetScene(scene)}
      className={clsx(
        'flex min-w-0 items-center rounded-control border transition-colors duration-100',
        big
          ? 'h-full min-h-[calc(64px*var(--ui-scale))] flex-col justify-center gap-1 px-2 text-base'
          : 'h-row max-w-full justify-center gap-1.5 px-2.5 text-small',
        current
          ? 'border-onair-edge bg-onair-soft font-semibold text-onair'
          : 'border-ink-600 bg-ink-750 text-bone-soft hover:border-ink-500 hover:bg-ink-700 hover:text-bone',
      )}
    >
      {big ? (
        <span className="relative">
          <Icon size={20} strokeWidth={1.7} className={current ? 'text-onair' : 'text-bone-dim'} />
          {current && <span className="lamp absolute -right-2 -top-0.5 h-2 w-2 rounded-full bg-onair" />}
        </span>
      ) : (
        current && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-onair" />
      )}
      <span className={clsx('max-w-full', big ? 'line-clamp-2 break-words text-center leading-tight' : 'truncate')}>{scene}</span>
    </button>
  );
}

/**
 * The scenes in the strip under the monitors: the main ones (the same as the
 * big tiles in Transmisión) as a row of larger buttons with their icon, the
 * rest as small chips. The one on the stream is red, because it is on air.
 */
export function SceneButtons({ status }: { status: ObsStatus }) {
  const pinned = useSettings((s) => s.settings.obs?.pinned);
  const top = favoriteScenes(status.scenes, pinned);
  const rest = status.scenes.filter((scene) => !top.includes(scene));
  return (
    <div className="flex flex-col gap-1.5" data-strip-scenes>
      {top.length > 0 && (
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(top.length, 4)}, minmax(0, 1fr))` }}>
          {top.map((scene) => {
            const current = status.scene === scene;
            const Icon = KIND_ICON[sceneKind(scene)];
            return (
              <button
                key={scene}
                type="button"
                title={scene}
                aria-pressed={current}
                onClick={() => void window.vea.obsSetScene(scene)}
                className={clsx(
                  'flex h-[calc(48px*var(--ui-scale))] min-w-0 flex-col items-center justify-center gap-0.5 rounded-control border px-1.5 text-base transition-colors duration-100',
                  current
                    ? 'border-onair-edge bg-onair-soft font-semibold text-onair'
                    : 'border-ink-600 bg-ink-800 text-bone-soft hover:border-ink-500 hover:bg-ink-700 hover:text-bone',
                )}
              >
                <Icon size={16} strokeWidth={1.7} className={current ? 'text-onair' : 'text-bone-dim'} />
                <span className="max-w-full truncate leading-tight">{scene}</span>
              </button>
            );
          })}
        </div>
      )}
      {rest.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {rest.map((scene) => {
            const current = status.scene === scene;
            return (
              <button
                key={scene}
                type="button"
                aria-pressed={current}
                onClick={() => void window.vea.obsSetScene(scene)}
                className={clsx(
                  'flex h-6 max-w-full items-center gap-1.5 rounded-control border px-2 text-small transition-colors duration-100',
                  current
                    ? 'border-onair-edge bg-onair-soft font-semibold text-onair'
                    : 'border-ink-600 text-bone-dim hover:border-ink-500 hover:bg-ink-800 hover:text-bone',
                )}
              >
                {current && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-onair" />}
                <span className="truncate">{scene}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Upload rate and dropped frames, so a weak connection is noticed before the people at home do. */
export function StreamHealth({ status }: { status: ObsStatus }) {
  const lang = getLanguage();
  const kbps = status.bitrateKbps;
  const dropped = status.dropped ?? 0;
  const weak = dropped > 0.02 || (kbps !== null && kbps < 500);
  const parts: string[] = [];
  if (kbps !== null) parts.push(t('obs.kbps').replace('{n}', kbps.toLocaleString(lang)));
  if (dropped >= 0.001) {
    const pct = (dropped * 100).toLocaleString(lang, { maximumFractionDigits: 1 });
    parts.push(t('obs.dropped').replace('{n}', pct));
  }
  if (parts.length === 0) return null;
  return (
    <span className={clsx('num shrink-0 text-small', weak ? 'text-stage' : 'text-bone-dim')}>
      {weak && <span className="font-medium">{t('obs.weak')} · </span>}
      {parts.join(' · ')}
    </span>
  );
}

/**
 * The stream's sound, across the foot of Transmisión: each source with its
 * meter, a headphone button for hearing it on OBS's monitor, and mute. Beside
 * them, one switch for leveling, read from OBS itself so it says what OBS
 * really does. A silent stream is the easiest failure to miss, so this is
 * always in view.
 */
export function SoundBar() {
  const status = useObs((s) => s.status);
  const audio = useObs((s) => s.audio);
  const [obs, setObs] = useObsSettings();
  const connected = status.state === 'connected';
  const names = audio.map((a) => a.name).join('\n');
  const [levelled, setLevelled] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!connected || !names) return;
    let alive = true;
    void window.vea.obsLeveling().then((list) => alive && setLevelled(list));
    return () => {
      alive = false;
    };
  }, [connected, names]);

  if (!connected) return null;
  const sources = audio.filter((a) => a.name !== 'Vea · Rótulos');
  const on = !!levelled && sources.length > 0 && sources.every((a) => levelled.includes(a.name));
  const partly = !!levelled && !on && levelled.length > 0;

  const toggle = async (next: boolean) => {
    setBusy(true);
    const r = await window.vea.obsSetLeveling(next);
    setLevelled(r.sources);
    setBusy(false);
  };
  const listen = (input: ObsAudioInput, next: boolean) =>
    setObs({ listenPick: { ...(obs.listenPick ?? {}), [input.name]: next } });

  return (
    <section
      className="flex shrink-0 items-stretch gap-3 rounded-panel border border-ink-600 bg-ink-800 px-2.5 py-2"
      data-obs-audio
      aria-label={t('obs.audio')}
    >
      {sources.length === 0 ? (
        <p className="flex flex-1 items-center text-small text-stage">{t('obs.audioEmpty')}</p>
      ) : (
        <div className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fill,minmax(calc(170px*var(--ui-scale)),1fr))] gap-x-4 gap-y-1.5">
          {sources.map((input) => (
            <SoundSource
              key={input.name}
              input={input}
              levelled={!!levelled?.includes(input.name)}
              onListen={(next) => listen(input, next)}
            />
          ))}
        </div>
      )}
      <span className="w-px shrink-0 bg-ink-600" />
      <div className="flex w-[calc(190px*var(--ui-scale))] shrink-0 flex-col justify-center" data-leveling={on ? 'on' : 'off'}>
        <Toggle
          checked={on}
          disabled={busy || levelled === null}
          onChange={(next) => void toggle(next)}
          label={t('obs.levelingShort')}
          hint={t(partly ? 'obs.levelingPartlyShort' : 'obs.levelingHintShort')}
        />
      </div>
    </section>
  );
}

/** One source in the sound bar: name, meter, the monitor (headphones) and mute. */
function SoundSource({
  input,
  levelled,
  onListen,
}: {
  input: ObsAudioInput;
  levelled: boolean;
  onListen(next: boolean): void;
}) {
  const muteLabel = `${input.muted ? t('obs.unmute') : t('obs.mute')} ${input.name}`;
  // This computer's own sound would feed itself on the monitor.
  const loop = input.kind === 'loop';
  const listenLabel = loop
    ? t('obs.listenLoop')
    : `${input.monitored ? t('obs.listenOff') : t('obs.listenOn')} ${input.name}`;
  return (
    <div className="flex min-w-0 flex-col gap-1" data-sound-source={input.name}>
      <div className="flex h-6 min-w-0 items-center gap-1">
        <span
          className={clsx('min-w-0 truncate text-small', input.muted ? 'font-medium text-onair' : 'text-bone-soft')}
          title={input.muted ? `${input.name} · ${t('obs.muted')}` : input.name}
        >
          {input.name}
        </span>
        {levelled && <AudioWaveform size={11} className="shrink-0 text-signal" aria-label={t('obs.levelled')} />}
        {!!input.autoDb && (
          <span className="num shrink-0 text-micro text-bone-faint" title={t('obs.autoVolumeNow')} data-auto-db>
            {input.autoDb > 0 ? '+' : ''}
            {input.autoDb} dB
          </span>
        )}
        <span className="ml-auto flex shrink-0 items-center">
          <Button
            tone="quiet"
            size="sm"
            title={listenLabel}
            aria-label={listenLabel}
            aria-pressed={!!input.monitored}
            disabled={loop || input.monitored === undefined}
            className={clsx('px-1.5', input.monitored ? 'text-signal' : 'text-bone-faint')}
            icon={input.monitored ? <Headphones size={12} /> : <HeadphoneOff size={12} />}
            onClick={() => onListen(!input.monitored)}
            data-listen
          />
          <Button
            tone="quiet"
            size="sm"
            title={muteLabel}
            aria-label={muteLabel}
            aria-pressed={input.muted}
            className={clsx('px-1.5', input.muted && 'text-onair')}
            icon={input.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
            onClick={() => void window.vea.obsSetMute(input.name, !input.muted)}
          />
        </span>
      </div>
      <div className="relative h-1.5 bg-ink-700">
        <div
          className={clsx(
            'absolute inset-y-0 left-0 transition-[width] duration-75',
            input.muted ? 'bg-ink-500' : input.level > 0.9 ? 'bg-stage' : 'bg-bone-dim',
          )}
          style={{ width: `${Math.round((input.muted ? 0 : input.level) * 100)}%` }}
        />
      </div>
    </div>
  );
}

/**
 * One source with sound. Compact is the strip under the monitors: a thinner
 * row, the name in small type, and "Silenciado" said by the red name alone.
 */
export function AudioRow({ input, compact, levelled }: { input: ObsAudioInput; compact?: boolean; levelled?: boolean }) {
  const label = `${input.muted ? t('obs.unmute') : t('obs.mute')} ${input.name}`;
  return (
    <div className={clsx('flex items-center gap-2', compact ? 'h-[22px]' : 'h-[26px]')}>
      <span
        className={clsx(
          'flex min-w-0 items-center gap-1 truncate',
          compact ? 'w-[42%] text-small' : 'w-[40%] text-base',
          input.muted ? 'font-medium text-onair' : 'text-bone-soft',
        )}
        title={input.muted ? `${input.name} · ${t('obs.muted')}` : input.name}
      >
        <span className="truncate">{input.name}</span>
        {levelled && <AudioWaveform size={11} className="shrink-0 text-signal" aria-label={t('obs.levelled')} />}
      </span>
      <div className={clsx('relative min-w-0 flex-1 bg-ink-700', compact ? 'h-1' : 'h-1.5')}>
        <div
          className={clsx(
            'absolute inset-y-0 left-0 transition-[width] duration-75',
            input.muted ? 'bg-ink-500' : input.level > 0.9 ? 'bg-stage' : 'bg-bone-dim',
          )}
          style={{ width: `${Math.round((input.muted ? 0 : input.level) * 100)}%` }}
        />
      </div>
      <Button
        tone="quiet"
        size="sm"
        title={label}
        aria-label={label}
        aria-pressed={input.muted}
        className={clsx(input.muted && 'text-onair')}
        icon={input.muted ? <VolumeX size={compact ? 11 : 12} /> : <Volume2 size={compact ? 11 : 12} />}
        onClick={() => void window.vea.obsSetMute(input.name, !input.muted)}
      />
    </div>
  );
}

/**
 * Ajustes › Transmisión › Sonido: how Vea handles the stream's sound in OBS.
 * Set once; the sound bar on the tab changes single sources.
 */
export function StreamSoundSettings() {
  const [obs, setObs] = useObsSettings();
  const picks = Object.keys(obs.listenPick ?? {}).length;
  return (
    <section className="flex flex-col gap-1 rounded-panel border border-ink-600 bg-ink-800 p-2.5" data-sound-settings>
      <h3 className="label">{t('obs.soundSettings')}</h3>
      <Toggle
        checked={obs.listen !== false}
        onChange={(listen) => setObs({ listen })}
        label={t('obs.listen')}
        hint={t('obs.listenHint')}
      />
      {obs.listen !== false && (
        <Toggle
          checked={obs.listenMics === true}
          onChange={(listenMics) => setObs({ listenMics })}
          label={t('obs.listenMics')}
          hint={t('obs.listenMicsHint')}
        />
      )}
      <Toggle
        checked={obs.autoVolume !== false}
        onChange={(autoVolume) => setObs({ autoVolume })}
        label={t('obs.autoVolume')}
        hint={t('obs.autoVolumeHint')}
      />
      {picks > 0 && (
        <button
          type="button"
          onClick={() => setObs({ listenPick: undefined })}
          className="self-start text-small text-bone-dim underline-offset-2 hover:text-bone hover:underline"
        >
          {t('obs.listenReset').replace('{n}', String(picks))}
        </button>
      )}
    </section>
  );
}
