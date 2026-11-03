import { useEffect, useState } from 'react';
import { clsx } from 'clsx';
import { Laptop, Pencil, Smartphone, Tablet } from 'lucide-react';
import type { RemoteDevice, RemoteInfo } from '../../../shared/ipc';
import { useSettings } from '../../state/settingsStore';
import { useUi } from '../../state/uiStore';
import { Button, Toggle } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * The phone server's switch and every device allowed in.
 *
 * This was Ajustes › Control remoto, a settings page that was one switch until
 * a phone had joined, next to the Teléfono button that already turns the same
 * server on. It is the third view of the Teléfono dialog now, so everything
 * about phones is behind one button.
 */
export function PhoneDevices() {
  const openPhone = useUi((s) => s.openPhone);
  const enabled = useSettings((s) => s.settings.phoneRemote);
  const update = useSettings((s) => s.update);
  const [info, setInfo] = useState<RemoteInfo | null>(null);

  // Devices come and go while this page is open, so it is read again.
  useEffect(() => {
    let alive = true;
    const read = () => void window.vea.remoteInfo().then((next) => alive && setInfo(next));
    read();
    const timer = setInterval(read, 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const toggle = async (on: boolean) => {
    update({ phoneRemote: on });
    setInfo(await window.vea.setRemoteEnabled(on));
  };

  return (
    <div className="flex flex-col gap-3.5">
      <p className="text-small leading-relaxed text-bone-dim">{t('settings.remoteHint')}</p>
      <Toggle
        label={t('settings.remoteEnable')}
        hint={enabled ? t('settings.remoteEnableHelp') : t('settings.remoteOff')}
        checked={enabled}
        onChange={(on) => void toggle(on)}
      />

      {enabled && info?.error && (
        <p className="text-small text-bone-dim" role="alert">
          {t('settings.remoteError')} {info.error}
        </p>
      )}

      {/* The code itself is in the phone dialog, the one place every phone
          starts from; this page keeps the switch and who is allowed. */}
      {enabled && info?.enabled && (
        <div>
          <Button tone="outline" icon={<Smartphone size={12} />} onClick={() => openPhone('remote')}>
            {t('settings.remoteAdd')}
          </Button>
        </div>
      )}

      {info && (enabled || info.devices.length > 0) && <DeviceList info={info} onChange={setInfo} />}
    </div>
  );
}

const DEVICE_ICON = { phone: Smartphone, tablet: Tablet, computer: Laptop } as const;

/** Every device allowed to control Vea, and a way to stop each one. */
function DeviceList({ info, onChange }: { info: RemoteInfo; onChange(info: RemoteInfo): void }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const until = (device: RemoteDevice) =>
    device.scope === 'always'
      ? t('settings.remoteForever')
      : device.scope === 'day'
        ? t('settings.remoteUntilMidnight')
        : t('settings.remoteUntilClose');

  const commitRename = async (id: string) => {
    setRenaming(null);
    if (draft.trim()) onChange(await window.vea.remoteRename(id, draft));
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline gap-2.5">
        <h3 className="text-base font-semibold text-bone">{t('settings.remoteDevices')}</h3>
        <div className="flex-1" />
        {info.devices.length > 1 && (
          <Button tone="quiet" size="sm" onClick={() => void window.vea.remoteForget('all').then(onChange)}>
            {t('settings.remoteRemoveAll')}
          </Button>
        )}
      </div>

      {info.devices.length === 0 ? (
        <p className="text-small text-bone-faint">{t('settings.remoteNoDevices')}</p>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-panel border border-ink-600">
          {info.devices.map((device) => {
            const Icon = DEVICE_ICON[device.kind];
            return (
              <li
                key={device.id}
                className="flex h-[calc(44px*var(--ui-scale))] items-center gap-3 border-b border-ink-600 bg-ink-850 px-3 last:border-b-0"
              >
                <Icon size={16} className={device.online ? 'shrink-0 text-signal' : 'shrink-0 text-bone-dim'} />
                <div className="min-w-0 flex-1">
                  {renaming === device.id ? (
                    <input
                      autoFocus
                      value={draft}
                      maxLength={60}
                      aria-label={t('settings.remoteRename')}
                      onChange={(event) => setDraft(event.target.value)}
                      onBlur={() => void commitRename(device.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void commitRename(device.id);
                        if (event.key === 'Escape') setRenaming(null);
                      }}
                      className="h-6 w-full rounded-control border border-signal-edge bg-ink-750 px-1.5 text-base text-bone outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      title={t('settings.remoteRename')}
                      onClick={() => {
                        setDraft(device.name);
                        setRenaming(device.id);
                      }}
                      className="group flex max-w-full items-center gap-1.5 text-left text-base text-bone"
                    >
                      <span className="truncate">{device.sender ? `${device.sender} (${device.name})` : device.name}</span>
                      {device.role === 'guest' && (
                        <span className="shrink-0 text-small text-bone-dim">· {t('settings.remoteGuest')}</span>
                      )}
                      <Pencil size={11} className="shrink-0 text-bone-faint opacity-0 group-hover:opacity-100" />
                    </button>
                  )}
                </div>
                <span className="flex w-[130px] shrink-0 items-center gap-1.5 text-small">
                  <span className={clsx('h-1.5 w-1.5 rounded-full', device.online ? 'bg-signal' : 'bg-ink-500')} />
                  <span className={device.online ? 'text-signal' : 'text-bone-faint'}>
                    {device.online ? t('settings.remoteOnline') : t('settings.remoteOffline')}
                  </span>
                </span>
                <span className="w-[130px] shrink-0 text-small text-bone-dim">{until(device)}</span>
                <Button tone="outline" size="sm" onClick={() => void window.vea.remoteForget(device.id).then(onChange)}>
                  {t('settings.remoteRemove')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
