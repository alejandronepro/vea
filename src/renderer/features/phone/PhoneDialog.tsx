import { useEffect, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { Check, ChevronLeft, Copy, Laptop, MonitorSmartphone, Smartphone, Tablet } from 'lucide-react';
import type { RemoteInfo, RemotePairing, RemoteScope } from '../../../shared/ipc';
import { useSettings } from '../../state/settingsStore';
import { useUi } from '../../state/uiStore';
import { Button, Dialog, Segmented, Select } from '../../ui';
import { t, type MessageKey } from '../../lib/i18n';
import { PhoneDevices } from './PhoneDevices';

/**
 * Every way a phone reaches Vea, behind one button in the title bar.
 *
 * There used to be two codes in two places: the remote's in Ajustes › Control
 * remoto, behind a switch, and the presenter's under Recursos › Añadir. Both
 * ride on the same server, and a volunteer should not have to know which code
 * is which. The dialog asks what the phone is for, then shows the one code
 * that does it. Either choice turns the server on: asking for a code is
 * asking for a phone to reach Vea.
 */
export function PhoneDialog() {
  const view = useUi((s) => s.phone);
  const openPhone = useUi((s) => s.openPhone);
  const close = useUi((s) => s.closePhone);

  const title =
    view === 'remote'
      ? t('phone.remoteTitle')
      : view === 'stage'
        ? t('stage.title')
      : view === 'share'
        ? t('share.title')
        : view === 'devices'
          ? t('phone.devicesTitle')
          : t('phone.title');

  return (
    <Dialog open={view !== null} onClose={close} title={title} width={view === 'pick' ? 480 : 560}>
      {view === 'pick' && (
        <div className="flex flex-col gap-2">
          <Choice
            icon={<Smartphone size={18} />}
            title={t('phone.remote')}
            hint={t('phone.remoteHint')}
            onClick={() => openPhone('remote')}
          />
          <Choice
            icon={<Tablet size={18} />}
            title={t('stage.choice')}
            hint={t('stage.choiceHint')}
            onClick={() => openPhone('stage')}
          />
          <Choice
            icon={<MonitorSmartphone size={18} />}
            title={t('phone.share')}
            hint={t('phone.shareHint')}
            onClick={() => openPhone('share')}
          />
          <p className="pt-1 text-small text-bone-faint">
            {t('phone.devices')}{' '}
            <button
              type="button"
              className="text-signal underline-offset-2 hover:underline"
              onClick={() => openPhone('devices')}
            >
              {t('phone.devicesLink')}
            </button>
          </p>
        </div>
      )}
      {view === 'remote' && (
        <div className="flex flex-col gap-4">
          <Back onClick={() => openPhone('pick')} />
          <RemoteBody />
          <div className="flex justify-end">
            <Button tone="outline" onClick={close}>
              {t('share.done')}
            </Button>
          </div>
        </div>
      )}
      {view === 'stage' && (
        <div className="flex flex-col gap-4">
          <Back onClick={() => openPhone('pick')} />
          <p className="text-small leading-snug text-bone-soft">{t('stage.intro')}</p>
          <RemoteBody stage />
          <div className="flex justify-end">
            <Button tone="outline" onClick={close}>
              {t('share.done')}
            </Button>
          </div>
        </div>
      )}
      {view === 'devices' && (
        <div className="flex flex-col gap-4">
          <Back onClick={() => openPhone('pick')} />
          <PhoneDevices />
          <div className="flex justify-end">
            <Button tone="outline" onClick={close}>
              {t('share.done')}
            </Button>
          </div>
        </div>
      )}
      {view === 'share' && (
        <div className="flex flex-col gap-4">
          <Back onClick={() => openPhone('pick')} />
          <ShareBody onClose={close} />
        </div>
      )}
    </Dialog>
  );
}

function Choice({ icon, title, hint, onClick }: { icon: ReactNode; title: string; hint: string; onClick(): void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3.5 rounded-panel border border-ink-600 bg-ink-850 px-3.5 py-3 text-left transition-colors hover:border-ink-500 hover:bg-ink-750"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-ink-700 text-bone-soft">
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-base font-semibold text-bone">{title}</span>
        <span className="text-small leading-snug text-bone-dim">{hint}</span>
      </span>
    </button>
  );
}

function Back({ onClick }: { onClick(): void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mt-1 flex items-center gap-1 self-start text-small text-bone-dim hover:text-bone"
    >
      <ChevronLeft size={13} />
      {t('phone.back')}
    </button>
  );
}

/** Turn the phone server on if it is off, and report what it says. */
function useServing(): RemoteInfo | null {
  const enabled = useSettings((s) => s.settings.phoneRemote);
  const update = useSettings((s) => s.update);
  const [info, setInfo] = useState<RemoteInfo | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      let next = await window.vea.remoteInfo();
      if (!next.enabled) {
        if (!enabled) update({ phoneRemote: true });
        next = await window.vea.setRemoteEnabled(true);
      }
      if (alive) setInfo(next);
    })();
    // Who has joined comes and goes while the code is up.
    const timer = setInterval(() => void window.vea.remoteInfo().then((next) => alive && setInfo(next)), 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
    // Only on mount: `enabled` flips because of this effect, which must not restart it.
  }, []);

  return info;
}

/** The remote's code, once the server is up. */
function RemoteBody({ stage = false }: { stage?: boolean }) {
  const info = useServing();
  if (info?.error) {
    return (
      <p className="text-small text-bone-soft" role="alert">
        {t('settings.remoteError')} {info.error}
      </p>
    );
  }
  if (!info?.enabled) return <p className="text-small text-bone-dim">{t('share.starting')}</p>;
  return (
    <>
      <PairPanel stage={stage} />
      <p className="text-small text-bone-dim">{t('share.firewall')}</p>
    </>
  );
}

const SCOPE_HELP: Record<RemoteScope, MessageKey> = {
  service: 'settings.remoteScopeServiceHelp',
  day: 'settings.remoteScopeDayHelp',
  always: 'settings.remoteScopeAlwaysHelp',
};

/** The code a new device scans, for the length of time the operator picks. */
export function PairPanel({ stage = false }: { stage?: boolean }) {
  // A stage screen stays on the pulpit week after week.
  const [scope, setScope] = useState<RemoteScope>(stage ? 'always' : 'service');
  const [pairing, setPairing] = useState<RemotePairing | null>(null);
  const [choice, setChoice] = useState(0);
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);

  // Main hands back the same code while it has time left and a new one after,
  // so asking often keeps the code on screen valid.
  useEffect(() => {
    let alive = true;
    const read = () => void window.vea.remotePair(scope).then((next) => alive && setPairing(next));
    read();
    const timer = setInterval(read, 20_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [scope]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const base = pairing?.urls[Math.min(choice, pairing.urls.length - 1)] ?? '';
  // The same code, but the device lands on the stage screen once it joins.
  const url = base && stage ? `${base}?to=escenario` : base;

  useEffect(() => {
    if (!url) {
      setQr('');
      return;
    }
    let alive = true;
    void QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }).then(
      (svg) => alive && setQr(svg),
    );
    return () => {
      alive = false;
    };
  }, [url]);

  if (pairing && pairing.urls.length === 0) {
    return (
      <p className="text-small text-bone-dim" role="status">
        {t('settings.remoteNoNetwork')}
      </p>
    );
  }

  const until = pairing
    ? new Date(pairing.expiresAt).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })
    : '';

  return (
    <div className="flex flex-col gap-4 rounded-panel border border-ink-600 bg-ink-800 p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h3 className="text-base font-semibold text-bone">{t('settings.remoteAdd')}</h3>
        <div className="flex-1" />
        <span className="text-small text-bone-dim">{t('settings.remoteFor')}</span>
        <Segmented<RemoteScope>
          value={scope}
          onChange={setScope}
          options={[
            { value: 'service', label: t('settings.remoteScopeService') },
            { value: 'day', label: t('settings.remoteScopeDay') },
            { value: 'always', label: t('settings.remoteScopeAlways') },
          ]}
        />
      </div>

      <div className="flex gap-5">
        {/* A code reads as dark on light; the white is the quiet zone a camera needs. */}
        <div
          className="h-[164px] w-[164px] shrink-0 overflow-hidden rounded-control bg-white p-1 [&>svg]:h-full [&>svg]:w-full"
          role="img"
          aria-label={url}
          dangerouslySetInnerHTML={{ __html: qr }}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <p className="text-small leading-snug text-signal">{t(SCOPE_HELP[scope])}</p>
          <ol className="flex flex-col gap-2">
            {[t('settings.remoteStep1'), t('settings.remoteStep2'), t('settings.remoteStep3')].map((step, index) => (
              <li key={index} className="flex items-start gap-2.5 text-small leading-snug text-bone-soft">
                <span className="num flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-ink-700 text-micro text-bone-dim">
                  {index + 1}
                </span>
                <span className="pt-px">{step}</span>
              </li>
            ))}
          </ol>
          <div className="mt-auto flex items-center gap-2">
            {pairing && pairing.urls.length > 1 ? (
              <Select
                aria-label={t('settings.remoteAddress')}
                value={String(choice)}
                onChange={(event) => setChoice(Number(event.target.value))}
              >
                {pairing.urls.map((address, index) => (
                  <option key={address} value={index}>
                    {address}
                  </option>
                ))}
              </Select>
            ) : (
              <code className="selectable num min-w-0 flex-1 truncate rounded-control border border-ink-600 bg-ink-850 px-2 py-1.5 text-small text-bone-dim">
                {url || '…'}
              </code>
            )}
            <Button
              tone="outline"
              disabled={!url}
              icon={copied ? <Check size={12} /> : <Copy size={12} />}
              onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}
            >
              {copied ? t('settings.remoteCopied') : t('settings.remoteCopy')}
            </Button>
          </div>
          {until && (
            <p className="text-micro text-bone-faint">
              {t('settings.remoteCodeUntil')} {until}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}


/**
 * The code a presenter scans to send files from their phone, or types on a
 * laptop to share its screen. It joins a guest, not a remote: it can send
 * files today and, if the box is ticked, page through its own file while that
 * file is on screen.
 */
function ShareBody({ onClose }: { onClose(): void }) {
  const enabled = useSettings((s) => s.settings.phoneRemote);
  const info = useServing();
  const [canPage, setCanPage] = useState(true);
  const [pairing, setPairing] = useState<RemotePairing | null>(null);
  const [qr, setQr] = useState('');

  const serving = !!info?.enabled;

  // Main hands back the same code while it has time left, so asking often
  // keeps the one on screen valid.
  useEffect(() => {
    if (!serving) return;
    let alive = true;
    const read = () => void window.vea.remoteShare(canPage).then((next) => alive && setPairing(next));
    read();
    // Often, because wrong PINs typed on a laptop withdraw the code early.
    const timer = setInterval(read, 5_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [serving, canPage]);

  const url = pairing?.urls[0] ?? '';
  const typed = pairing?.typed?.[0] ?? '';

  useEffect(() => {
    if (!url) {
      setQr('');
      return;
    }
    let alive = true;
    void QRCode.toString(url, {
      type: 'svg',
      margin: 2,
      errorCorrectionLevel: 'M',
    }).then((svg) => alive && setQr(svg));
    return () => {
      alive = false;
    };
  }, [url]);

  const until = pairing
    ? new Date(pairing.expiresAt).toLocaleTimeString('es', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';
  const senders = (info?.devices ?? [])
    .filter((device) => device.role === 'guest')
    .map((device) => device.sender || device.name);

  return (
    <div className="flex flex-col gap-4">
      {info?.error ? (
        <p className="text-small text-bone-soft" role="alert">
          {t('share.error')} {info.error}
        </p>
      ) : pairing && pairing.urls.length === 0 ? (
        <p className="text-small text-bone-soft" role="status">
          {t('share.noNetwork')}
        </p>
      ) : (
        <>
          <div className="flex gap-5">
            {/* A code reads as dark on light; the white is the quiet zone a camera needs. */}
            <div
              className="flex h-[188px] w-[188px] shrink-0 items-center justify-center overflow-hidden rounded-control bg-white p-1 text-small text-ink-500 [&>svg]:h-full [&>svg]:w-full"
              role="img"
              aria-label={url || t('share.starting')}
              dangerouslySetInnerHTML={{ __html: qr || t('share.starting') }}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-3 text-small leading-relaxed text-bone-soft">
              <p className="text-base leading-snug text-bone">{t('share.scan')}</p>
              <p>{t('share.what')}</p>
              <p className="text-bone-dim">
                {until && (
                  <>
                    {t('share.expires')} <span className="num text-bone-soft">{until}</span>.{' '}
                  </>
                )}
                {t('share.wifi')}
              </p>
              {!enabled && <p className="text-bone-dim">{t('share.firewall')}</p>}
            </div>
          </div>

          {/* A laptop has no camera: the same code as an address to type and four numbers. */}
          {pairing?.pin && typed && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-panel border border-ink-600 bg-ink-850 px-3 py-2.5">
              <Laptop size={16} className="shrink-0 text-bone-dim" />
              <span className="min-w-0 flex-1 text-small leading-snug text-bone-soft">
                {t('share.laptop')}{' '}
                <span className="selectable num whitespace-nowrap text-base text-bone">{typed}</span>
              </span>
              <span className="flex items-center gap-2">
                <span className="text-small text-bone-dim">{t('share.pin')}</span>
                <span className="selectable num rounded-control bg-ink-750 px-2 py-0.5 text-lead font-semibold tracking-[0.2em] text-bone">
                  {pairing.pin}
                </span>
              </span>
            </div>
          )}
        </>
      )}

      <label className="flex cursor-pointer items-center gap-3 rounded-panel border border-ink-600 bg-ink-850 p-3">
        <input
          type="checkbox"
          checked={canPage}
          onChange={(event) => setCanPage(event.target.checked)}
          className="h-4 w-4 shrink-0 accent-[var(--signal)]"
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-base text-bone">{t('share.page')}</span>
          <span className="text-small text-bone-dim">{t('share.pageHint')}</span>
        </span>
      </label>

      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1 truncate text-small text-bone-dim">
          {t('share.today')} {senders.length ? senders.join(', ') : t('share.none')}
        </span>
        <Button tone="outline" onClick={onClose} data-autofocus>
          {t('share.done')}
        </Button>
      </div>
    </div>
  );
}
