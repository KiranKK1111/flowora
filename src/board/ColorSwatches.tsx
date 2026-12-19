import { useEffect, useRef, useState } from 'react';
import { Pipette } from 'lucide-react';
import { Popover } from '@/ui/Popover';
import { isHexColor } from './style';

interface Props {
  value: string;
  options: string[];
  onPick: (color: string) => void;
  /** Offer a custom colour in addition to the presets. */
  custom?: boolean;
}

const NAMES: Record<string, string> = {
  ink: 'Ink (follows the canvas)',
  surface: 'Card surface',
  none: 'None',
  default: 'Theme default',
};

function swatchStyle(color: string) {
  if (color === 'ink') return { background: 'var(--sw-ink)' };
  if (color === 'surface') return { background: 'var(--sw-surface)' };
  if (color === 'default') return { background: 'var(--sw-canvas)' };
  if (color === 'none') return undefined;
  // Washes are far too faint to tell apart at swatch size, so show them stronger with a ring.
  if (color.length === 9) {
    const base = color.slice(0, 7);
    return { background: `color-mix(in srgb, ${base} 42%, var(--raised))`, boxShadow: `inset 0 0 0 1.5px ${base}` };
  }
  return { background: color };
}

/** A row of preset colours with an optional custom picker. */
export function ColorSwatches({ value, options, onPick, custom }: Props) {
  const customRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const isCustom = !!custom && !options.includes(value) && isHexColor(value);
  const [hex, setHex] = useState(isCustom ? value.slice(0, 7) : '#5b8def');

  useEffect(() => {
    if (isHexColor(value)) setHex(value.slice(0, 7));
  }, [value]);

  const commitHex = (raw: string) => {
    const next = raw.startsWith('#') ? raw : `#${raw}`;
    if (/^#[0-9a-f]{6}$/i.test(next)) onPick(next.toLowerCase());
  };

  return (
    <div className="swatches">
      {options.map((color) => (
        <button
          key={color}
          type="button"
          className={`swatch${color === value ? ' is-on' : ''}${color === 'none' ? ' is-none' : ''}`}
          style={swatchStyle(color)}
          aria-label={NAMES[color] ?? color}
          data-tip={NAMES[color]}
          data-tip-side="top"
          aria-pressed={color === value}
          onClick={() => onPick(color)}
        />
      ))}
      {custom && (
        <>
          <button
            ref={customRef}
            type="button"
            className={`swatch is-custom${isCustom ? ' is-on' : ''}`}
            style={isCustom ? { background: value } : undefined}
            aria-label="Custom colour"
            data-tip="Custom colour"
            data-tip-side="top"
            onClick={() => setOpen((v) => !v)}
          >
            {!isCustom && <Pipette size={11} />}
          </button>
          <Popover anchor={customRef.current} open={open} onClose={() => setOpen(false)} placement="bottom-end" label="Custom colour">
            <div className="color-pop">
              <input
                type="color"
                aria-label="Pick a colour"
                value={hex}
                onInput={(e) => setHex((e.target as HTMLInputElement).value)}
                onChange={(e) => commitHex(e.target.value)}
              />
              <input
                className="fo-input"
                aria-label="Hex colour"
                data-autofocus
                spellCheck={false}
                maxLength={7}
                value={hex}
                onChange={(e) => setHex(e.target.value)}
                onBlur={(e) => commitHex(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitHex(e.currentTarget.value);
                    setOpen(false);
                  }
                }}
              />
            </div>
          </Popover>
        </>
      )}
    </div>
  );
}
