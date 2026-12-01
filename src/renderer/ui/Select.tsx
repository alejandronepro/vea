import { clsx } from 'clsx';
import { Check, ChevronDown } from 'lucide-react';
import {
  Children,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

/**
 * A dropdown drawn by Vea rather than by the system.
 *
 * A native <select> opens the operating system's own list, which on Windows is
 * a bright white panel in the middle of a dark app, in a dim room. This keeps
 * the <select> API the panels already use — `value`, `onChange(event)` and
 * <option> children — and draws the list in the app's own colours.
 */
export interface SelectProps {
  id?: string;
  value?: string | number;
  onChange?(event: ChangeEvent<HTMLSelectElement>): void;
  children?: ReactNode;
  className?: string;
  disabled?: boolean;
  title?: string;
  'aria-label'?: string;
}

interface Option {
  value: string;
  label: string;
  disabled: boolean;
}

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

function optionsOf(children: ReactNode): Option[] {
  const out: Option[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement<{ value?: string | number; children?: ReactNode; disabled?: boolean }>(child)) return;
    if (child.type !== 'option') {
      // A fragment of options.
      out.push(...optionsOf(child.props.children));
      return;
    }
    const label = textOf(child.props.children);
    out.push({
      value: child.props.value === undefined ? label : String(child.props.value),
      label,
      disabled: !!child.props.disabled,
    });
  });
  return out;
}

const FIELD =
  'flex h-row w-full items-center gap-1.5 rounded-control border border-ink-600 bg-ink-850 pl-2.5 pr-1.5 text-left text-base text-bone ' +
  'focus:border-signal focus:outline-none disabled:cursor-default disabled:opacity-50';

export function Select({ id, value, onChange, children, className, disabled, title, ...aria }: SelectProps) {
  const options = optionsOf(children);
  const current = String(value ?? '');
  const selected = options.findIndex((option) => option.value === current);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(selected);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [box, setBox] = useState<{ left: number; top: number; width: number; up: boolean; max: number } | null>(null);

  const choose = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    setOpen(false);
    button.current?.focus();
    if (option.value === current) return;
    // The handlers read `event.target.value`, as they did from the <select>.
    onChange?.({ target: { value: option.value }, currentTarget: { value: option.value } } as ChangeEvent<HTMLSelectElement>);
  };

  // Placed against the button in its own window: the Transmisión controls can
  // be popped out, and a list portalled into the main window would open there.
  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const place = () => {
      const node = button.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const view = node.ownerDocument.defaultView ?? window;
      const below = view.innerHeight - rect.bottom - 8;
      const above = rect.top - 8;
      const want = Math.min(320, options.length * 32 + 8);
      const up = below < want && above > below;
      setBox({ left: rect.left, top: up ? rect.top - 4 : rect.bottom + 4, width: rect.width, up, max: Math.max(120, up ? above : below) });
    };
    place();
    const view = button.current.ownerDocument.defaultView ?? window;
    view.addEventListener('resize', place);
    view.addEventListener('scroll', place, true);
    return () => {
      view.removeEventListener('resize', place);
      view.removeEventListener('scroll', place, true);
    };
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    setActive(selected >= 0 ? selected : 0);
    const doc = button.current?.ownerDocument ?? document;
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (button.current?.contains(target) || list.current?.contains(target)) return;
      setOpen(false);
    };
    doc.addEventListener('pointerdown', away, true);
    return () => doc.removeEventListener('pointerdown', away, true);
    // Only on opening: the highlighted row then follows the keys.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const step = (from: number, delta: number) => {
    let next = from;
    for (let i = 0; i < options.length; i++) {
      next = Math.max(0, Math.min(options.length - 1, next + delta));
      if (!options[next]?.disabled) return next;
    }
    return from;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    // Keys are handled here, and stopped, so the live shortcuts (space,
    // arrows) never fire while a dropdown has the keyboard.
    const key = event.key;
    if (key === 'Tab') {
      setOpen(false);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Enter', ' ', 'Escape', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!open) {
      if (key === 'Escape') return;
      // Like the native control: arrows change the choice without opening.
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        choose(step(selected < 0 ? -1 : selected, key === 'ArrowDown' ? 1 : -1));
        return;
      }
      setOpen(true);
      return;
    }
    if (key === 'Escape') setOpen(false);
    else if (key === 'ArrowDown') setActive((index) => step(index, 1));
    else if (key === 'ArrowUp') setActive((index) => step(index, -1));
    else if (key === 'Home') setActive(step(-1, 1));
    else if (key === 'End') setActive(step(options.length, -1));
    else choose(active);
  };

  const doc = button.current?.ownerDocument ?? document;

  return (
    <>
      <button
        ref={button}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={aria['aria-label']}
        title={title}
        disabled={disabled}
        data-select
        data-value={current}
        onClick={() => setOpen((was) => !was)}
        onKeyDown={onKeyDown}
        className={clsx(FIELD, 'cursor-pointer', open && 'border-signal', className)}
      >
        <span className="min-w-0 flex-1 truncate">{options[selected]?.label ?? ''}</span>
        <ChevronDown size={14} className={clsx('shrink-0 text-bone-dim transition-transform', open && 'rotate-180')} />
      </button>
      {open &&
        box &&
        createPortal(
          <ul
            ref={list}
            role="listbox"
            data-select-list
            className="fixed z-[60] overflow-y-auto rounded-float border border-ink-600 bg-ink-800 py-1 shadow-lift"
            style={{
              left: box.left,
              width: Math.max(box.width, 160),
              maxHeight: Math.min(320, box.max),
              ...(box.up ? { bottom: (doc.defaultView?.innerHeight ?? 0) - box.top } : { top: box.top }),
            }}
          >
            {options.map((option, index) => (
              <li
                key={`${option.value}-${index}`}
                role="option"
                data-index={index}
                aria-selected={index === selected}
                aria-disabled={option.disabled || undefined}
                onPointerEnter={() => !option.disabled && setActive(index)}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}
                className={clsx(
                  'flex h-row cursor-pointer items-center gap-2 px-2.5 text-base',
                  option.disabled
                    ? 'cursor-default text-bone-faint'
                    : index === active
                      ? 'bg-ink-700 text-bone'
                      : 'text-bone-soft',
                )}
              >
                <span className="flex w-3.5 shrink-0 justify-center">
                  {index === selected && <Check size={13} className="text-signal" />}
                </span>
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
              </li>
            ))}
          </ul>,
          doc.body,
        )}
    </>
  );
}
