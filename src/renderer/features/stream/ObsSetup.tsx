import { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, FolderDown, Layers, Search, Send } from 'lucide-react';
import type { ObsServiceInfo } from '../../../shared/ipc';
import type { ObsSettings } from '../../../shared/types';
import { DEFAULT_SETTINGS } from '../../../shared/schema';
import { useObs } from '../../state/obs';
import { useSettings } from '../../state/settingsStore';
import { Button, Chip, Field, Input, Toggle } from '../../ui';
import { t } from '../../lib/i18n';
import { freshKey } from './StreamControl';

/**
 * Ajustes › Transmisión, the parts that make "just open OBS" true: the stream
 * keys, the tool that prepares the streaming computer once, finding OBS on the
 * network, and putting the lower thirds into the operator's own scenes.
 *
 * Vea never replaces an OBS setup. It reads the scenes and the stream key OBS
 * already has, and only adds its own Browser source where it is asked to.
 */

function useObsSettings(): [ObsSettings, (patch: Partial<ObsSettings>) => void] {
  const obs = useSettings((s) => s.settings.obs ?? DEFAULT_SETTINGS.obs!);
  const update = useSettings((s) => s.update);
  // Read the latest settings at call time: two patches in one handler must not undo each other.
  return [
    obs,
    (patch) => update({ obs: { ...(useSettings.getState().settings.obs ?? DEFAULT_SETTINGS.obs!), ...patch } }),
  ];
}

/** Sixteen letters and digits, for OBS's WebSocket server. */
function freshPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(bytes, (b) => abc[b % abc.length]).join('');
}

function KeyInput({ value, onChange, label }: { value: string; onChange(value: string): void; label: string }) {
  const [reveal, setReveal] = useState(false);
  return (
    <Field label={label} className="min-w-0 flex-1">
      <div className="flex gap-1">
        <Input
          type={reveal ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value.trim())}
          spellCheck={false}
          maxLength={120}
          className="num min-w-0 flex-1"
        />
        <Button
          tone="outline"
          title={t('obs.showKey')}
          aria-label={t('obs.showKey')}
          onClick={() => setReveal(!reveal)}
          icon={reveal ? <EyeOff size={12} /> : <Eye size={12} />}
        />
      </div>
    </Field>
  );
}

/** The YouTube and Facebook keys, and what OBS is set to now. */
export function ObsStreamKeys() {
  const [obs, setObs] = useObsSettings();
  const status = useObs((s) => s.status);
  const connected = status.state === 'connected';
  const [service, setService] = useState<ObsServiceInfo | null>(null);
  const [result, setResult] = useState<'ok' | 'live' | 'key' | 'failed' | null>(null);

  useEffect(() => {
    if (!connected) return setService(null);
    let alive = true;
    void window.vea.obsService().then((next) => alive && setService(next));
    return () => {
      alive = false;
    };
  }, [connected]);

  const youtube = obs.youtubeKey ?? '';
  const sendYoutube = async () => {
    const r = await window.vea.obsSetYoutubeKey(youtube);
    setResult(r.ok ? 'ok' : (r.error ?? 'failed'));
    if (r.service !== undefined) setService(r.service);
  };
  const sameKey = service?.platform === 'youtube' && youtube.length >= 4 && service.keyTail === youtube.slice(-4);

  return (
    <section className="flex flex-col gap-2.5 rounded-panel border border-ink-600 bg-ink-800 p-2.5">
      <header className="flex h-5 items-center gap-2">
        <h2 className="label truncate">{t('obs.keys')}</h2>
      </header>
      <div className="flex flex-col gap-2">
        <KeyInput
          label={t('obs.youtube')}
          value={youtube}
          onChange={(youtubeKey) => {
            setResult(null);
            setObs({ youtubeKey });
          }}
        />
        <KeyInput label={t('obs.facebook')} value={obs.facebookKey ?? ''} onChange={(facebookKey) => setObs({ facebookKey })} />
      </div>
      <p className="text-small leading-snug text-bone-faint">{t('obs.keyHint')}</p>
      {connected && service && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-small text-bone-dim">
            {t('obs.inObs')}{' '}
            <span className="font-medium text-bone">{t(`obs.platform.${service.platform}` as const)}</span>
            {service.keyTail && <span className="num text-bone-dim"> · …{service.keyTail}</span>}
          </span>
          {youtube && !sameKey && (
            <Button tone="outline" size="sm" className="ml-auto" icon={<Send size={11} />} onClick={() => void sendYoutube()}>
              {t('obs.sendYoutube')}
            </Button>
          )}
          {sameKey && (
            <Chip tone="signal" className="ml-auto">
              {t('obs.sentYoutube')}
            </Chip>
          )}
        </div>
      )}
      {result && result !== 'ok' && (
        <p className="text-small leading-snug text-onair">{t(`obs.keyErr.${result}` as const)}</p>
      )}
      <p className="text-small leading-snug text-bone-faint">{t('obs.facebookWhere')}</p>
    </section>
  );
}

/** The folder that prepares the streaming computer, once. */
export function ObsSetupTool() {
  const [obs, setObs] = useObsSettings();
  const [saved, setSaved] = useState<string | null>(null);

  const save = async () => {
    let password = obs.password;
    if (password.length < 6) {
      password = freshPassword();
      setObs({ password });
    }
    const dir = await window.vea.obsSaveSetupTool({
      port: obs.port,
      password,
      youtubeKey: obs.youtubeKey ?? '',
      facebookKey: obs.facebookKey ?? '',
    });
    if (dir) setSaved(dir);
  };

  return (
    <section className="flex flex-col gap-2.5 rounded-panel border border-ink-600 bg-ink-800 p-2.5">
      <header className="flex h-5 items-center gap-2">
        <h2 className="label truncate">{t('obs.pc')}</h2>
      </header>
      <p className="text-small leading-snug text-bone-soft">{t('obs.pcHint')}</p>
      <p className="text-small leading-snug text-bone-faint">{t('obs.toolDoes')}</p>
      <Button tone="solid" block icon={<FolderDown size={12} />} onClick={() => void save()}>
        {t('obs.saveTool')}
      </Button>
      {saved && (
        <>
          <p className="selectable text-small leading-snug text-bone-soft">{t('obs.toolSaved').replace('{path}', saved)}</p>
          <p className="text-small leading-snug text-stage">{t('obs.toolKeysNote')}</p>
        </>
      )}
    </section>
  );
}

/**
 * "Buscar OBS en la red": every computer answering on OBS's port. One answer
 * connects straight away; several are listed to pick from.
 */
export function ObsFind({ onPick }: { onPick(host: string): void }) {
  const [obs] = useObsSettings();
  const [state, setState] = useState<'idle' | 'busy' | 'none' | 'many'>('idle');
  const [hosts, setHosts] = useState<string[]>([]);

  const find = async () => {
    setState('busy');
    const found = await window.vea.obsFind(obs.port);
    setHosts(found);
    if (found.length === 1) {
      setState('idle');
      onPick(found[0]);
    } else setState(found.length === 0 ? 'none' : 'many');
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Button tone="outline" block icon={<Search size={12} />} disabled={state === 'busy'} onClick={() => void find()}>
        {state === 'busy' ? t('obs.finding') : t('obs.find')}
      </Button>
      {state === 'none' && <p className="text-small leading-snug text-stage">{t('obs.foundNone')}</p>}
      {state === 'many' && (
        <>
          <p className="text-small text-bone-dim">{t('obs.foundMany')}</p>
          <div className="flex flex-wrap gap-1.5">
            {hosts.map((host) => (
              <Button
                key={host}
                tone="outline"
                size="sm"
                className="num"
                onClick={() => {
                  setState('idle');
                  onPick(host);
                }}
              >
                {host}
              </Button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Which of the operator's own scenes carry Vea's lower thirds. */
export function ObsOverlayScenes() {
  const status = useObs((s) => s.status);
  const [obs] = useObsSettings();
  const stream = useSettings((s) => s.settings.stream ?? DEFAULT_SETTINGS.stream!);
  const update = useSettings((s) => s.update);
  const connected = status.state === 'connected';
  const [carrying, setCarrying] = useState<string[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'ok' | 'serve' | 'failed' | null>(null);
  const sceneKey = status.scenes.join('\n');

  useEffect(() => {
    if (!connected) return setCarrying(null);
    let alive = true;
    void window.vea.obsOverlayScenes().then((next) => {
      if (!alive) return;
      setCarrying(next);
      // Nothing set up yet: suggest every scene, since the band is empty unless there is something to show.
      setPicked(next && next.length > 0 ? next : status.scenes);
    });
    return () => {
      alive = false;
    };
    // The scene list as a whole, not its identity: a status update with the same scenes changes nothing.
  }, [connected, sceneKey]);

  const apply = async () => {
    setBusy(true);
    setResult(null);
    // The band has to be served, and to the network when OBS is on another computer.
    const remote = !['localhost', '127.0.0.1', '::1'].includes(obs.host.trim());
    if (picked.length > 0 && (!stream.enabled || (remote && !stream.lan))) {
      const key = stream.key || freshKey();
      const lan = remote || !!stream.lan;
      update({ stream: { ...stream, enabled: true, lan, key } });
      await window.vea.setStreamEnabled(true, { lan, key });
    }
    const r = await window.vea.obsSetOverlayScenes(picked);
    setBusy(false);
    setResult(r.ok ? 'ok' : (r.error ?? 'failed'));
    if (r.scenes !== undefined) setCarrying(r.scenes);
  };

  const same =
    carrying !== null && carrying.length === picked.length && carrying.every((scene) => picked.includes(scene));

  return (
    <section className="flex flex-col gap-2 rounded-panel border border-ink-600 bg-ink-800 p-2.5">
      <header className="flex h-5 items-center gap-2">
        <h2 className="label truncate">{t('obs.overlay')}</h2>
      </header>
      {!connected ? (
        <p className="text-small text-bone-faint">{t('obs.overlayOffline')}</p>
      ) : (
        <>
          <p className="text-small leading-snug text-bone-faint">{t('obs.overlayHint')}</p>
          <div className="flex flex-col">
            {status.scenes.map((scene) => (
              <div key={scene} className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <Toggle
                    checked={picked.includes(scene)}
                    onChange={(on) => {
                      setResult(null);
                      setPicked(on ? [...picked, scene] : picked.filter((s) => s !== scene));
                    }}
                    label={scene}
                  />
                </div>
                {carrying?.includes(scene) && <span className="text-micro text-bone-faint">{t('obs.overlayHas')}</span>}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Button
              tone={same ? 'outline' : 'solid'}
              icon={same ? <Check size={12} /> : <Layers size={12} />}
              disabled={busy || carrying === null || same}
              onClick={() => void apply()}
            >
              {same && result === 'ok' ? t('obs.overlayDone') : t('obs.overlayApply')}
            </Button>
          </div>
          {result && result !== 'ok' && (
            <p className="text-small leading-snug text-onair">{t(`obs.overlayErr.${result}` as const)}</p>
          )}
        </>
      )}
    </section>
  );
}
