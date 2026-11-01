import { useEffect, useState } from 'react';
import { clsx } from 'clsx';
import { t } from '../lib/i18n';

/**
 * Windows draws no frame around the control window (see `src/main/windows.ts`),
 * so the title rail carries the app mark and the three window buttons itself.
 * macOS keeps its traffic lights and Linux keeps its system frame.
 */
export const DRAWS_OWN_FRAME = window.vea?.platform === 'win32';

/** The app icon (build/icon.svg), small enough to sit in the rail. */
export function VeaMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="100 100 824 824" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id="vea-mark-tile" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#26211e" />
          <stop offset="1" stopColor="#14110f" />
        </linearGradient>
        <linearGradient id="vea-mark-beam" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#f6f3ee" />
          <stop offset="1" stopColor="#b9afa6" />
        </linearGradient>
      </defs>
      <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#vea-mark-tile)" />
      <rect x="101.5" y="101.5" width="821" height="821" rx="183.5" fill="none" stroke="#3d3632" strokeWidth="24" />
      <rect x="232" y="256" width="560" height="44" rx="10" fill="#f6f3ee" />
      <path d="M262 340 L392 340 L512 640 L632 340 L762 340 L560 760 L464 760 Z" fill="url(#vea-mark-beam)" />
      <circle cx="512" cy="776" r="42" fill="#ff4a35" />
    </svg>
  );
}

/*
 * The glyphs are the Windows 11 caption icons drawn at 10px with a 1px stroke,
 * so the buttons read as the system's own rather than as app controls.
 */
const Glyph = {
  minimize: <path d="M0 5.5h10" />,
  maximize: <rect x="0.5" y="0.5" width="9" height="9" rx="1" />,
  restore: (
    <>
      <rect x="0.5" y="2.5" width="7" height="7" rx="1" />
      <path d="M2.5 2.5V1.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1" />
    </>
  ),
  close: <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" />,
};

function CaptionButton({
  label,
  glyph,
  onClick,
  danger,
}: {
  label: string;
  glyph: keyof typeof Glyph;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={clsx(
        'no-drag flex h-full w-[46px] items-center justify-center text-bone-dim transition-colors duration-100',
        // The close button turns the Windows close red, which is the system's
        // signal and not Vea's on-air red.
        danger ? 'hover:bg-[#c42b1c] hover:text-white active:bg-[#b0281a]' : 'hover:bg-ink-700 hover:text-bone active:bg-ink-600',
      )}
    >
      <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1">
        {Glyph[glyph]}
      </svg>
    </button>
  );
}

export function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    void window.vea.isWindowMaximized().then(setMaximized);
    return window.vea.onWindowMaximized(setMaximized);
  }, []);

  return (
    <div className="ml-2 flex h-full shrink-0 self-stretch">
      <CaptionButton label={t('window.minimize')} glyph="minimize" onClick={() => window.vea.minimizeWindow()} />
      <CaptionButton
        label={maximized ? t('window.restore') : t('window.maximize')}
        glyph={maximized ? 'restore' : 'maximize'}
        onClick={() => window.vea.toggleMaximizeWindow()}
      />
      <CaptionButton label={t('window.close')} glyph="close" danger onClick={() => window.vea.closeWindow()} />
    </div>
  );
}
