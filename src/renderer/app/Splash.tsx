import { useEffect, useState } from 'react';
import { VEA_FLAME } from './WindowControls';

/**
 * The opening animation: the Bible's pages open from the spine, the flame
 * rises, "Vea" appears, and the whole thing fades away. About 1.9 s in all.
 *
 * It never holds the app up. The control surface mounts underneath it at the
 * same moment, the overlay ignores the pointer (a click lands on the app), and
 * it is skipped when the system asks for less motion. The projector never
 * shows it: only the control window mounts this.
 */
const DONE_MS = 1950;

// The pages as in build/icon.svg (the Mac icon), a little wider apart than in
// the small mark, because here they are drawn large.
const PAGE_LEFT = 'M496 790 L496 500 C430 440 330 400 210 392 L292 700 C380 708 450 740 496 790 Z';
const PAGE_RIGHT = 'M528 790 L528 500 C594 440 694 400 814 392 L732 700 C644 708 574 740 528 790 Z';

export function Splash() {
  const [shown, setShown] = useState(
    () => !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false),
  );

  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setShown(false), DONE_MS);
    return () => window.clearTimeout(timer);
  }, [shown]);

  if (!shown) return null;

  return (
    <div className="splash" data-splash aria-hidden="true">
      <div className="splash-stack">
        <svg className="splash-logo" viewBox="100 100 824 824">
          <defs>
            <linearGradient id="splash-tile" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#26211e" />
              <stop offset="1" stopColor="#14110f" />
            </linearGradient>
            <linearGradient id="splash-page" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#f6f3ee" />
              <stop offset="1" stopColor="#cfc5bb" />
            </linearGradient>
            <linearGradient id="splash-flame" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0" stopColor="#ff4a35" />
              <stop offset=".55" stopColor="#f5a623" />
              <stop offset="1" stopColor="#ffe3a3" />
            </linearGradient>
            <radialGradient id="splash-glow">
              <stop offset="0" stopColor="#f5a623" stopOpacity=".45" />
              <stop offset="1" stopColor="#f5a623" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#splash-tile)" />
          <rect
            x="101.5" y="101.5" width="821" height="821" rx="183.5"
            fill="none" stroke="#3d3632" strokeWidth="3"
          />
          <circle className="splash-glow" cx="512" cy="330" r="230" fill="url(#splash-glow)" />
          <path className="splash-page-left" d={PAGE_LEFT} fill="url(#splash-page)" />
          <path className="splash-page-right" d={PAGE_RIGHT} fill="url(#splash-page)" />
          <path className="splash-flame" d={VEA_FLAME} fill="url(#splash-flame)" />
        </svg>
        <div className="splash-word">Vea</div>
      </div>
    </div>
  );
}
