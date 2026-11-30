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
        <linearGradient id="vea-mark-flame" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ff4a35" />
          <stop offset=".55" stopColor="#f5a623" />
          <stop offset="1" stopColor="#ffe3a3" />
        </linearGradient>
      </defs>
      <rect x="16" y="16" width="992" height="992" rx="200" fill="url(#vea-mark-tile)" />
      <g transform="translate(512 500) scale(1.24) translate(-512 -493)">
        <path d={VEA_PAGE_LEFT} fill="#efe9e1" />
        <path d={VEA_PAGE_RIGHT} fill="#efe9e1" />
        <path d={VEA_FLAME} fill="url(#vea-mark-flame)" />
      </g>
    </svg>
  );
}

// The logo's three shapes, in a 1024 box: two pages that form the V, and the
// flame above the spine. build/icon.svg and Splash.tsx draw the same paths.
export const VEA_PAGE_LEFT = 'M492 790 L492 500 C430 440 330 400 210 392 L292 700 C380 708 450 740 492 790 Z';
export const VEA_PAGE_RIGHT = 'M532 790 L532 500 C594 440 694 400 814 392 L732 700 C644 708 574 740 532 790 Z';
export const VEA_FLAME =
  'M512 196 C566 262 590 330 556 392 C540 420 526 436 512 448 C498 436 484 420 468 392 C434 330 458 262 512 196 Z';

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
