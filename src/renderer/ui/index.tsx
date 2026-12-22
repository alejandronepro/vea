/**
 * Interface primitives.
 *
 * Everything snaps to one row height and one control radius, so a dense screen
 * still reads as a grid. Colour is reserved for state: chrome is grey, the
 * operator's selection is teal, staged is amber, live is red, and nothing else
 * is tinted. Every control answers a press (`.press`), and whatever marks the
 * chosen option slides to it (`Thumb`).
 */

import { clsx } from 'clsx';
import { X } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';

// ── Button ──────────────────────────────────────────────────────────────────

type ButtonTone =
  | 'quiet'
  | 'solid'
  | 'outline'
  | 'live'
  | 'stage'
  | 'danger'
  /** For controls that sit over a picture rather than over chrome. */
  | 'overlay';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: ButtonTone;
  size?: 'sm' | 'md';
  icon?: ReactNode;
  /** Fill the container width. */
  block?: boolean;
}

const TONE: Record<ButtonTone, string> = {
  quiet: 'text-bone-soft hover:bg-ink-700 hover:text-bone',
  solid: 'btn-solid font-semibold',
  outline:
    'border border-ink-600 bg-ink-800 text-bone-soft hover:border-ink-500 hover:bg-ink-750 hover:text-bone',
  live: 'btn-live font-semibold',
  stage: 'btn-stage font-semibold',
  danger: 'text-bone-dim hover:bg-onair-soft hover:text-onair',
  // A tile's controls sit on the thumbnail itself, so they are lit rather than
  // tinted: the quiet tone's hover colour is chrome-grey, which on a photo —
  // and on a light appearance, where it is nearly black — disappeared into the
  // picture at the exact moment the operator was reaching for it.
  overlay: 'text-white/85 hover:bg-white/20 hover:text-white',
};

/**
 * Clicking a control must not leave a focus ring behind.
 *
 * A mouse click focuses the button silently, and Chrome then promotes that
 * focus to `:focus-visible` the moment the *next* key is pressed — so staging a
 * hymn with the mouse and pressing Escape to drop it lit a ring around the
 * stage button that had nothing to do with where the operator was. Suppressing
 * the default on mousedown means the pointer never takes focus at all, while
 * Tab still focuses and still rings.
 *
 * Whatever *had* focus is dropped as well. Without that, clicking a button
 * while the caret sits in a search field leaves it there, and the global
 * shortcuts — which stand aside for anything being typed into — stop reaching
 * the app: press Escape after staging a hymn you found by typing its number
 * and nothing happens at all.
 */
export function refusePointerFocus(event: MouseEvent<HTMLElement>): void {
  event.preventDefault();
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body) active.blur();
}

export function Button({
  tone = 'quiet',
  size = 'md',
  icon,
  block,
  className,
  children,
  onMouseDown,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      onMouseDown={onMouseDown ?? refusePointerFocus}
      {...rest}
      className={clsx(
        'press inline-flex shrink-0 items-center justify-center gap-1.5 rounded-control',
        'disabled:pointer-events-none disabled:opacity-35',
        size === 'sm' ? 'h-6 rounded-[6px] px-2 text-small' : 'h-row px-3 text-base',
        block && 'w-full',
        TONE[tone],
        className,
      )}
    >
      {icon}
      {children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  tone?: ButtonTone;
  size?: 'sm' | 'md';
  active?: boolean;
}

/** A square button whose only content is an icon. `label` is required — it is
 *  both the tooltip and the accessible name. */
export function IconButton({
  label,
  tone = 'quiet',
  size = 'md',
  active,
  className,
  children,
  onMouseDown,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onMouseDown={onMouseDown ?? refusePointerFocus}
      {...rest}
      className={clsx(
        'press inline-flex shrink-0 items-center justify-center rounded-control',
        'disabled:pointer-events-none disabled:opacity-30',
        size === 'sm' ? 'h-6 w-6 rounded-[6px]' : 'h-row w-row',
        active ? 'bg-signal-soft text-signal' : TONE[tone],
        className,
      )}
    >
      {children}
    </button>
  );
}

// ── Inputs ──────────────────────────────────────────────────────────────────

/** Carries a Field's generated id down to whichever control it wraps. */
const FieldIdContext = createContext<string | undefined>(undefined);

export function useFieldId(): string | undefined {
  return useContext(FieldIdContext);
}

const FIELD =
  'h-row w-full rounded-control border border-ink-600 bg-ink-900 px-3 text-base text-bone ' +
  'transition-[border-color,box-shadow] duration-150 placeholder:text-bone-faint hover:border-ink-500 ' +
  'focus:border-signal focus:shadow-[var(--ring)] focus:outline-none';

export function Input({ className, id, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  const fieldId = useFieldId();
  return <input id={id ?? fieldId} {...rest} className={clsx(FIELD, className)} />;
}

export function Textarea({ className, id, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const fieldId = useFieldId();
  return (
    <textarea
      id={id ?? fieldId}
      {...rest}
      // Line spacing is set outright rather than inherited: a message is read
      // in paragraphs, and the field's single-row leading packed them together.
      className={clsx(
        FIELD,
        'h-auto min-h-[calc(var(--row)*2)] resize-none py-2.5 leading-[1.6]',
        className,
      )}
    />
  );
}

export { Select } from './Select';

/** A labelled control. The label is a real <label>, bound by id. */
export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={clsx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <FieldIdContext.Provider value={id}>{children}</FieldIdContext.Provider>
      {hint && <p className="text-small text-bone-faint">{hint}</p>}
    </div>
  );
}

/** A switch. The label is clickable, which is the whole hit target. */
export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange(value: boolean): void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <label
      className={clsx(
        'flex cursor-pointer select-none items-start gap-2.5 py-1',
        disabled && 'pointer-events-none opacity-40',
      )}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={clsx(
          'mt-px h-[20px] w-[36px] shrink-0 rounded-full border transition-[background-color,border-color,box-shadow] duration-200',
          checked ? 'border-signal bg-signal shadow-[var(--glow-signal)]' : 'border-ink-500 bg-ink-700',
        )}
      >
        {/* Off, the knob is grey on grey rather than floor-coloured: in the
            light theme the floor colour vanished into the track. */}
        <span
          className={clsx(
            'block h-[14px] w-[14px] rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.4)] transition-transform duration-300 ease-[var(--spring)]',
            checked ? 'translate-x-[18px] bg-white' : 'translate-x-[2px] bg-bone-dim',
          )}
        />
      </button>
      <span className="min-w-0">
        <span className="block text-base text-bone">{label}</span>
        {hint && <span className="mt-0.5 block text-small text-bone-faint">{hint}</span>}
      </span>
    </label>
  );
}

/** A small set of mutually exclusive options. Use for two to four choices. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = 'md',
  className,
}: {
  value: T;
  // NoInfer pins the generic to `value`. Without it an options literal, or a
  // setState handler, widens T to `string` and every caller has to annotate.
  options: { value: NoInfer<T>; label: string; title?: string }[];
  onChange(value: NoInfer<T>): void;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={clsx(
        'relative inline-flex shrink-0 gap-0.5 rounded-control border border-ink-600 bg-ink-900 p-[3px]',
        className,
      )}
    >
      <Thumb dep={value} className="rounded-[6px]" />
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            data-active={active}
            title={option.title ?? option.label}
            onClick={() => onChange(option.value)}
            className={clsx(
              'relative rounded-[6px] px-2.5 transition-colors duration-150',
              size === 'sm' ? 'h-5 text-small' : 'h-[24px] text-base',
              active ? 'font-medium text-signal' : 'text-bone-dim hover:text-bone',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The pill under the chosen option. Put it first inside a `relative` container
 * whose chosen child carries `data-active="true"` (and is itself `relative`, so
 * its words stay above the pill); it measures that child and slides to it.
 */
export function Thumb({ dep, className }: { dep: unknown; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const measure = () => {
      const el = host.querySelector<HTMLElement>(':scope > [data-active="true"]');
      setBox((old) => {
        if (!el) return null;
        const next = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
        return old && old.x === next.x && old.y === next.y && old.w === next.w && old.h === next.h
          ? old
          : next;
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    for (const child of Array.from(host.children)) observer.observe(child);
    return () => observer.disconnect();
  }, [dep]);

  // No slide on the first paint: the pill starts where it belongs.
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <span
      ref={ref}
      aria-hidden
      data-ready={ready}
      className={clsx('thumb', className)}
      style={
        box
          ? { width: box.w, height: box.h, transform: `translate(${box.x}px, ${box.y}px)` }
          : { opacity: 0 }
      }
    />
  );
}

// ── Structure ───────────────────────────────────────────────────────────────

/** A titled region. The title row is fixed; the body scrolls. */
export function Panel({
  title,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={clsx('flex min-h-0 min-w-0 flex-col', className)}>
      {(title || actions) && (
        <header className="rule-b flex h-10 shrink-0 items-center gap-2 px-3.5">
          {typeof title === 'string' ? <h2 className="label">{title}</h2> : title}
          {actions && <div className="ml-auto flex shrink-0 items-center gap-1">{actions}</div>}
        </header>
      )}
      <div className={clsx('min-h-0 flex-1 overflow-y-auto', bodyClassName)}>{children}</div>
    </section>
  );
}

/**
 * The bar every library panel ends in.
 *
 * One height, one place. Whatever the operator is preparing — a hymn, a
 * passage, a notice — the controls that act on it are along the bottom of the
 * panel and the two that commit it are hard right, so "add to the service" and
 * "send" never move between tabs. The live transport sits below this, across
 * the whole window, and acts on what is already on the screen.
 */
export function PanelBar({
  children,
  actions,
  className,
}: {
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        'rule-t flex h-panelbar shrink-0 items-center gap-2 bg-ink-850 px-3.5',
        className,
      )}
    >
      {children}
      {actions && <div className="ml-auto flex shrink-0 items-center gap-1.5">{actions}</div>}
    </div>
  );
}

/**
 * An empty state. It says what to do, not that there is nothing — the screen is
 * already visibly empty.
 */
export function Empty({
  icon,
  children,
  action,
  dropZone,
}: {
  icon?: ReactNode;
  children: ReactNode;
  /** The next step, as a button under the words. */
  action?: ReactNode;
  /** Drawn as a dashed well, for a place that takes dropped files. */
  dropZone?: boolean;
}) {
  // The icon sits in a soft disc so an empty pane reads as a deliberate
  // resting state rather than a pane that failed to load.
  const body = (
    <>
      {icon && (
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-ink-600 bg-ink-800 text-bone-dim shadow-[var(--card-shadow)]">
          {icon}
        </div>
      )}
      <p className="max-w-[36ch] text-base leading-relaxed text-bone-dim">{children}</p>
      {action && <div className="mt-1">{action}</div>}
    </>
  );
  return (
    <div className="view-in flex h-full flex-col items-center justify-center px-6 py-6 text-center">
      {dropZone ? (
        <div className="flex w-full max-w-[520px] flex-col items-center gap-3 rounded-float border border-dashed border-ink-500 px-8 py-10">
          {body}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">{body}</div>
      )}
    </div>
  );
}

/** A keyboard key, for shortcut hints. */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="num rounded-[5px] border border-ink-600 border-b-2 bg-ink-800 px-1.5 py-px text-micro font-medium leading-[1.5] text-bone-dim">
      {children}
    </kbd>
  );
}

/** A count or status chip. `tone` carries the meaning; there is no decorative variant. */
export function Chip({
  tone = 'quiet',
  solid = false,
  children,
  className,
}: {
  tone?: 'quiet' | 'signal' | 'stage' | 'live';
  /** Filled, for a chip that sits over a picture, where an outline vanishes. */
  solid?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const tones = solid
    ? ({
        quiet: 'border-ink-900 bg-ink-900 text-bone',
        signal: 'border-signal bg-signal text-ink-900',
        stage: 'border-stage bg-stage text-ink-900',
        live: 'border-onair bg-onair text-white',
      } as const)
    : ({
        quiet: 'border-ink-600 text-bone-dim',
        signal: 'border-signal-edge text-signal',
        stage: 'border-stage-edge text-stage',
        live: 'border-onair-edge text-onair',
      } as const);

  return (
    <span
      className={clsx(
        'inline-flex h-[18px] shrink-0 items-center rounded-full border px-[7px] text-micro font-medium',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

// ── Dialog ──────────────────────────────────────────────────────────────────

/**
 * A modal. Escape closes it, focus moves inside on open and the background is
 * inert — an operator must never be able to tab into the rundown behind a
 * dialog and send the wrong thing.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  width = 440,
}: {
  open: boolean;
  onClose(): void;
  title: string;
  children: ReactNode;
  width?: number;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const previous = document.activeElement as HTMLElement | null;
    const target =
      panelRef.current?.querySelector<HTMLElement>('[data-autofocus]') ??
      panelRef.current?.querySelector<HTMLElement>('button, input, textarea, select');
    target?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // An open dropdown closes first; the dialog on the next Escape.
        if ((event.target as HTMLElement | null)?.closest?.('[data-select][aria-expanded="true"]')) return;
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;

      // Keep Tab inside the dialog. Without this an operator can tab back into
      // the rundown behind it and send the wrong slide.
      const focusable = panelRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === first || !panelRef.current?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      previous?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="scrim fixed inset-0 z-50 flex items-center justify-center p-8"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ width }}
        className="pop max-h-full overflow-hidden rounded-float border border-ink-600 bg-ink-800 shadow-lift"
      >
        <header className="rule-b flex h-12 items-center px-4">
          <h2 className="text-lead font-semibold text-bone">{title}</h2>
          <IconButton label="Cerrar" size="sm" className="ml-auto" onClick={onClose}>
            <X size={14} />
          </IconButton>
        </header>
        <div className="max-h-[70vh] overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

/** A horizontal rule with a label, used to break long settings pages. */
export function Divider({ children }: { children?: ReactNode }) {
  if (!children) return <div className="rule-b my-3" />;
  return (
    <div className="my-4 flex items-center gap-2.5">
      <h3 className="text-mid font-semibold text-bone">{children}</h3>
      <div className="h-px flex-1 bg-ink-600" />
    </div>
  );
}
