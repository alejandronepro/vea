import { useEffect, useState } from 'react';
import { clsx } from 'clsx';
import { t } from '../lib/i18n';

/**
 * Windows and Linux: the title rail is the title bar, so Vea draws the app
 * mark and the minimize / maximize / close buttons itself. macOS keeps its
 * traffic lights, which the OS draws inside the rail.
 */
export const DRAWS_OWN_CONTROLS = !!window.vea && window.vea.platform !== 'darwin';

/** The Vea mark: the app icon, small enough for the rail. */
export function VeaMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" aria-hidden="true">
      <defs>
        <linearGradient id="vea-mark-tile" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a2421" />
          <stop offset="1" stopColor="#14110f" />
        </linearGradient>
        <linearGradient id="vea-mark-beam" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#f6f3ee" />
          <stop offset="1" stopColor="#cfc6bd" />
        </linearGradient>
      </defs>
      <rect x="16" y="16" width="992" height="992" rx="200" fill="url(#vea-mark-tile)" />
      <rect x="150" y="170" width="724" height="70" rx="16" fill="#f6f3ee" />
      <path d="M170 300 L360 300 L512 650 L664 300 L854 300 L590 840 L434 840 Z" fill="url(#vea-mark-beam)" />
      <circle cx="512" cy="852" r="66" fill="#ff4a35" />
    </svg>
  );
}

function useMaximized(): boolean {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    const api = window.vea;
    if (!api) return;
    void api.isWindowMaximized().then(setMaximized);
    return api.onWindowMaximized(setMaximized);
  }, []);
  return maximized;
}

// Windows 11 caption glyphs, drawn at 10 px so they stay crisp at any scale.
const GLYPH = { width: 10, height: 10, viewBox: '0 0 10 10', fill: 'none', stroke: 'currentColor', strokeWidth: 1 };

const button =
  'no-drag flex h-full w-[46px] items-center justify-center text-bone-dim transition-colors duration-100';

export function WindowControls() {
  const maximized = useMaximized();
  const api = window.vea;

  return (
    <div className="no-drag ml-2 flex h-full shrink-0 items-stretch" data-window-controls>
      <button
        type="button"
        aria-label={t('window.minimize')}
        title={t('window.minimize')}
        onClick={() => api.minimizeWindow()}
        className={clsx(button, 'hover:bg-ink-700 hover:text-bone')}
      >
        <svg {...GLYPH} aria-hidden="true">
          <path d="M0 5.5h10" />
        </svg>
      </button>
      <button
        type="button"
        aria-label={maximized ? t('window.restore') : t('window.maximize')}
        title={maximized ? t('window.restore') : t('window.maximize')}
        onClick={() => api.toggleMaximizeWindow()}
        className={clsx(button, 'hover:bg-ink-700 hover:text-bone')}
        data-maximized={maximized || undefined}
      >
        {maximized ? (
          <svg {...GLYPH} aria-hidden="true">
            <rect x="0.5" y="2.5" width="7" height="7" rx="1" />
            <path d="M2.5 2.5V1.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1" />
          </svg>
        ) : (
          <svg {...GLYPH} aria-hidden="true">
            <rect x="0.5" y="0.5" width="9" height="9" rx="1" />
          </svg>
        )}
      </button>
      <button
        type="button"
        aria-label={t('common.close')}
        title={t('common.close')}
        onClick={() => api.closeWindow()}
        className={clsx(button, 'hover:bg-[#c42b1c] hover:text-white active:bg-[#c42b1c]/80')}
      >
        <svg {...GLYPH} aria-hidden="true">
          <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" />
        </svg>
      </button>
    </div>
  );
}
