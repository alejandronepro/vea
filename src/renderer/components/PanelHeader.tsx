import type { ReactNode } from 'react';
import type { IconType } from 'react-icons';

interface Props {
  icon: IconType;
  title: string;
  subtitle?: string;
  /** Right-aligned slot — count pills, actions, etc. */
  right?: ReactNode;
  /** Tailwind text-color class for the icon (defaults to accent). */
  accent?: string;
  /** Tailwind bg-color class for the icon tile (defaults to accent/15). */
  iconBg?: string;
}

/**
 * Unified page header used at the top of every library panel.
 * Accent-tinted icon tile + title/subtitle + optional right-side slot, with a divider.
 */
export default function PanelHeader({
  icon: Icon,
  title,
  subtitle,
  right,
  accent = 'text-vea-accent',
  iconBg = 'bg-vea-accent/15',
}: Props) {
  return (
    <div className="mb-3 flex flex-shrink-0 items-center gap-2.5 border-b border-vea-border pb-2.5">
      <div className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg ${iconBg} ${accent}`}>
        <Icon size={13} />
      </div>
      <h2 className="truncate text-base font-semibold leading-tight text-vea-text">{title}</h2>
      {subtitle && <span className="hidden truncate text-xs text-vea-muted/45 lg:inline">· {subtitle}</span>}
      {right && <div className="ml-auto flex flex-shrink-0 items-center gap-2">{right}</div>}
    </div>
  );
}
