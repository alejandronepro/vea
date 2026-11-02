import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Laptop } from 'lucide-react';
import type { RemoteInfo, RemotePairing } from '../../../shared/ipc';
import { useSettings } from '../../state/settingsStore';
import { Button, Dialog } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * The code a presenter scans to send files from their phone.
 *
 * It rides on the phone remote's server, so opening it turns the remote on if
 * it was off: the operator asked for a phone to reach Vea, and that is what
 * the switch in Settings is for. The code joins a guest, not a remote: it can
 * send files today, and, if the box is ticked, page through its own file while
 * that file is on screen.
 */
export function ShareDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const enabled = useSettings((s) => s.settings.phoneRemote);
  const update = useSettings((s) => s.update);
  const [info, setInfo] = useState<RemoteInfo | null>(null);
  const [canPage, setCanPage] = useState(true);
  const [pairing, setPairing] = useState<RemotePairing | null>(null);
  const [qr, setQr] = useState('');

  useEffect(() => {
    if (!open) return;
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
    // Only on open: `enabled` flips because of this effect, which must not restart it.
  }, [open]);

  const serving = !!info?.enabled;

  // Main hands back the same code while it has time left, so asking often
  // keeps the one on screen valid.
  useEffect(() => {
    if (!open || !serving) return;
    let alive = true;
    const read = () => void window.vea.remoteShare(canPage).then((next) => alive && setPairing(next));
    read();
    // Often, because wrong PINs typed on a laptop withdraw the code early.
    const timer = setInterval(read, 5_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [open, serving, canPage]);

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
    <Dialog open={open} onClose={onClose} title={t('share.title')} width={540}>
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
    </Dialog>
  );
}
