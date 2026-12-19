import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tip?: string;
  tipKey?: string;
  tipSide?: 'top' | 'bottom' | 'left' | 'right';
  active?: boolean;
};

/** Square icon-only button. Always give it a `tip` — it doubles as the accessible name. */
export const IconButton = forwardRef<HTMLButtonElement, ButtonProps>(function IconButton(
  { tip, tipKey, tipSide, active, className = '', children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={`fo-ib ${active ? 'is-active' : ''} ${className}`}
      aria-label={tip}
      aria-pressed={active}
      data-tip={tip}
      data-tip-key={tipKey}
      data-tip-side={tipSide}
      {...rest}
    >
      {children}
    </button>
  );
});

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonProps & { tone?: 'primary' | 'danger' | 'quiet' | 'default' }
>(function Button({ tone = 'default', tip, tipKey, tipSide, active, className = '', children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={`fo-btn fo-btn-${tone} ${active ? 'is-active' : ''} ${className}`}
      data-tip={tip}
      data-tip-key={tipKey}
      data-tip-side={tipSide}
      {...rest}
    >
      {children}
    </button>
  );
});

interface SegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label?: string; icon?: ReactNode; tip?: string }[];
  label: string;
  size?: 'sm' | 'md';
}

/** A small set of mutually exclusive choices. */
export function Segmented<T extends string>({ value, onChange, options, label, size = 'md' }: SegmentedProps<T>) {
  return (
    <div className={`fo-seg fo-seg-${size}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          aria-label={o.label ?? o.tip}
          data-tip={o.tip}
          className={`fo-seg-item ${o.value === value ? 'is-on' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`fo-switch ${checked ? 'is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}
