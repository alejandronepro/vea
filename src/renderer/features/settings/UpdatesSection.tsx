import { clsx } from 'clsx';
import { Download, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { UpdateStatus } from '../../../shared/ipc';
import { Button } from '../../ui';
import { t } from '../../lib/i18n';
import { toast } from '../../state/uiStore';
import { VEA_FLAME, VEA_PAGE_LEFT, VEA_PAGE_RIGHT } from '../../app/WindowControls';

/**
 * Ajustes › Actualizaciones: only the updates.
 *
 * One card that answers "is Vea up to date?" in a glance: the logo shows the
 * state (still when up to date, the flame flickering and embers rising while a
 * version downloads, sparkling when one is ready), with one sentence and one
 * button beside it. Nothing here ever restarts Vea by itself: a version waits
 * for Vea to close, or for the operator to ask.
 */
export function UpdatesSection() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    void window.vea.updateStatus().then(setStatus);
    return window.vea.onUpdateStatus(setStatus);
  }, []);

  // A confirm left armed is a trap for the next click.
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 5000);
    return () => clearTimeout(timer);
  }, [confirming]);

  // The install closes Vea at once, so the goodbye plays first.
  useEffect(() => {
    if (!installing) return;
    const timer = setTimeout(() => {
      void window.vea.installUpdate().then((ok) => {
        if (ok) return;
        setInstalling(false);
        toast(t('update.installFailed'), { tone: 'warn' });
      });
    }, INSTALL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [installing]);

  const state = status?.state ?? 'idle';
  const busy = state === 'checking' || state === 'downloading';
  const progress = Math.round((status?.progress ?? 0) * 100);

  return (
    <section
      className="flex flex-col overflow-hidden rounded-panel border border-ink-600 bg-ink-850"
      data-settings-card
      data-update-state={state}
    >
      <div className="flex items-center gap-6 px-6 py-6">
        <UpdateArt state={state} progress={status?.progress ?? 0} />

        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="text-micro font-semibold uppercase tracking-[0.08em] text-bone-faint">
            {t('settings.updates')}
          </p>
          <h2 className="text-head font-semibold leading-tight text-bone" role="status">
            {status ? headline(status) : '…'}
          </h2>
          <p className="text-base leading-snug text-bone-dim">{status && detail(status)}</p>

          {state === 'downloading' && (
            <div className="mt-2 flex flex-col gap-2">
              <div className="update-bar h-2 overflow-hidden rounded-full bg-ink-700" aria-hidden>
                <div
                  className="update-bar-fill h-full rounded-full transition-[width] duration-700"
                  style={{ width: `${Math.max(progress, 3)}%` }}
                />
              </div>
              <div className="flex items-center gap-3 text-small">
                <FunLine className="min-w-0 flex-1 text-bone-soft" />
                <span className="font-num tabular-nums text-bone">{progress} %</span>
              </div>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            {state === 'ready' ? (
              <Button
                tone={confirming ? 'live' : 'solid'}
                icon={<Download size={14} />}
                onClick={() => (confirming ? setInstalling(true) : setConfirming(true))}
              >
                {confirming ? t('settings.updateConfirm') : t('settings.updateInstall')}
              </Button>
            ) : (
              state !== 'unsupported' &&
              state !== 'downloading' && (
                <Button
                  tone="outline"
                  icon={<RefreshCw size={13} className={clsx(state === 'checking' && 'animate-spin')} />}
                  disabled={busy}
                  onClick={() => void window.vea.checkForUpdates().then(setStatus)}
                >
                  {state === 'error' ? t('settings.hymnRetry') : t('settings.updateCheck')}
                </Button>
              )
            )}
            {confirming && <span className="text-small text-bone-dim">{t('update.confirmHint')}</span>}
          </div>
        </div>
      </div>

      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-ink-600 bg-ink-800 px-6 py-3 text-small text-bone-faint">
        <span>
          {t('update.installed')} <span className="font-num text-bone-dim">{status?.current ?? ''}</span>
        </span>
        {status?.checkedAt && (
          <span>
            {t('update.checked')} {sinceText(status.checkedAt)}
          </span>
        )}
        <span className="min-w-0 flex-1 basis-full">{t('settings.updatesHint')}</span>
      </footer>

      {installing && <Installing version={status?.version ?? ''} />}
    </section>
  );
}

const INSTALL_DELAY_MS = 2600;

function headline(status: UpdateStatus): string {
  switch (status.state) {
    case 'checking':
      return t('settings.updateChecking');
    case 'downloading':
      return `${t('update.gettingReady')} ${status.version ?? ''}`;
    case 'ready':
      return `${t('update.readyTitle')} ${status.version ?? ''}`;
    case 'error':
      return t('settings.updateError');
    case 'unsupported':
      return t('update.manualTitle');
    default:
      return t('settings.updateUpToDate');
  }
}

function detail(status: UpdateStatus): string {
  switch (status.state) {
    case 'checking':
      return t('update.checkingDetail');
    case 'downloading':
      return t('update.downloadingDetail');
    case 'ready':
      return t('update.readyDetail');
    case 'error':
      return `${status.message ? `${status.message} ` : ''}${t('update.errorDetail')}`;
    case 'unsupported':
      return t(
        status.message === 'portable'
          ? 'settings.updatePortable'
          : status.message === 'move'
            ? 'settings.updateMove'
            : 'settings.updateUnsupported',
      );
    default:
      return t('update.upToDateDetail');
  }
}

function sinceText(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60000);
  if (minutes < 1) return t('update.justNow');
  const amount = minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 60)} h`;
  return `${t('update.agoBefore')}${amount}${t('update.agoAfter')}`;
}

const FUN = [
  'update.fun1',
  'update.fun2',
  'update.fun3',
  'update.fun4',
  'update.fun5',
  'update.fun6',
  'update.fun7',
  'update.fun8',
] as const;

/** A short, changing line to keep the wait light. */
function FunLine({ className }: { className?: string }) {
  const [index, setIndex] = useState(() => Math.floor(Math.random() * FUN.length));
  useEffect(() => {
    const timer = setInterval(() => setIndex((i) => (i + 1) % FUN.length), 2800);
    return () => clearInterval(timer);
  }, []);
  return (
    <span key={index} className={clsx('update-fun truncate', className)}>
      {t(FUN[index])}
    </span>
  );
}

/**
 * The logo, acting out the state. The ring around the tile fills with the
 * download; embers rise from the flame while it works; sparks twinkle when the
 * new version is ready. Still when there is nothing to tell.
 */
export function UpdateArt({
  state,
  progress = 0,
  size = 112,
}: {
  state: UpdateStatus['state'] | 'installing';
  progress?: number;
  size?: number;
}) {
  const ring = 2 * Math.PI * 470;
  const showRing = state === 'downloading';
  return (
    <svg
      className="update-art shrink-0"
      data-state={state}
      viewBox="20 20 984 984"
      width={size}
      height={size}
      aria-hidden
    >
      <defs>
        <linearGradient id="upd-tile" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#26211e" />
          <stop offset="1" stopColor="#14110f" />
        </linearGradient>
        <linearGradient id="upd-page" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f6f3ee" />
          <stop offset="1" stopColor="#cfc5bb" />
        </linearGradient>
        <linearGradient id="upd-flame" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ff4a35" />
          <stop offset=".55" stopColor="#f5a623" />
          <stop offset="1" stopColor="#ffe3a3" />
        </linearGradient>
        <radialGradient id="upd-glow">
          <stop offset="0" stopColor="#f5a623" stopOpacity=".55" />
          <stop offset="1" stopColor="#f5a623" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#upd-tile)" />
      <rect x="101.5" y="101.5" width="821" height="821" rx="183.5" fill="none" stroke="#3d3632" strokeWidth="3" />

      {showRing && (
        <>
          <circle cx="512" cy="512" r="470" fill="none" stroke="var(--ink-700)" strokeWidth="22" />
          <circle
            className="update-ring"
            cx="512"
            cy="512"
            r="470"
            fill="none"
            stroke="var(--signal)"
            strokeWidth="22"
            strokeLinecap="round"
            strokeDasharray={ring}
            strokeDashoffset={ring * (1 - Math.min(1, Math.max(0.02, progress)))}
            transform="rotate(-90 512 512)"
          />
        </>
      )}

      <circle className="update-glow" cx="512" cy="340" r="250" fill="url(#upd-glow)" />
      <g className="update-pages">
        <path className="update-page-left" d={VEA_PAGE_LEFT} fill="url(#upd-page)" />
        <path className="update-page-right" d={VEA_PAGE_RIGHT} fill="url(#upd-page)" />
      </g>
      <path className="update-flame" d={VEA_FLAME} fill="url(#upd-flame)" />

      {/* Embers while working. */}
      <g className="update-embers">
        <circle cx="490" cy="300" r="10" fill="#ffd27a" />
        <circle cx="540" cy="320" r="8" fill="#f5a623" />
        <circle cx="515" cy="290" r="7" fill="#ffe3a3" />
        <circle cx="470" cy="330" r="6" fill="#ff7a4a" />
      </g>

      {/* Sparks when ready. */}
      <g className="update-sparks" fill="#ffe3a3">
        <path d="M250 230 l14 36 36 14 -36 14 -14 36 -14 -36 -36 -14 36 -14 Z" />
        <path d="M770 270 l10 26 26 10 -26 10 -10 26 -10 -26 -26 -10 26 -10 Z" />
        <path d="M790 560 l8 20 20 8 -20 8 -8 20 -8 -20 -20 -8 20 -8 Z" />
        <path d="M220 540 l8 20 20 8 -20 8 -8 20 -8 -20 -20 -8 20 -8 Z" />
      </g>
    </svg>
  );
}

/**
 * The goodbye before Vea closes to install: the Bible's pages turn and the
 * flame burns, so the few seconds until Vea opens again read as "on its way",
 * not "it crashed".
 */
function Installing({ version }: { version: string }) {
  return createPortal(
    <div className="update-installing" data-update-installing role="alert">
      <div className="flex flex-col items-center gap-5">
        <UpdateArt state="installing" size={176} />
        <div className="flex flex-col items-center gap-1.5 text-center">
          <p className="text-head font-semibold text-bone">
            {t('update.installingTitle')} {version}
          </p>
          <p className="text-base text-bone-dim">{t('update.installingDetail')}</p>
          <FunLine className="mt-2 text-small text-bone-soft" />
        </div>
      </div>
    </div>,
    document.body,
  );
}

const LAST_VERSION_KEY = 'vea.lastRunVersion';

/**
 * After an update, say so once: "Vea se actualizó a 0.1.70". The first run of
 * a fresh install says nothing.
 */
export function useUpdatedNotice(current: string | undefined): void {
  useEffect(() => {
    if (!current) return;
    let last: string | null = null;
    try {
      last = localStorage.getItem(LAST_VERSION_KEY);
      localStorage.setItem(LAST_VERSION_KEY, current);
    } catch {
      return;
    }
    if (last && last !== current) toast(`${t('update.updatedTo')} ${current} ✨`, { tone: 'good' });
  }, [current]);
}
