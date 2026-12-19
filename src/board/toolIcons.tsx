import type { ReactNode } from 'react';

/** Drawing-tool icons that the general icon set does not cover, drawn on the same 24px grid. */
function Icon({ children, size = 17 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

export const RectIcon = () => (
  <Icon>
    <rect x="3.5" y="5.5" width="17" height="13" rx="0.5" />
  </Icon>
);
export const RoundedIcon = () => (
  <Icon>
    <rect x="3.5" y="5.5" width="17" height="13" rx="4.5" />
  </Icon>
);
export const EllipseIcon = () => (
  <Icon>
    <ellipse cx="12" cy="12" rx="8.5" ry="7" />
  </Icon>
);
export const DiamondIcon = () => (
  <Icon>
    <path d="M12 3.5l8.5 8.500-8.500 8.500-8.500-8.500z" />
  </Icon>
);
export const LineIcon = () => (
  <Icon>
    <path d="M5 19L19 5" />
  </Icon>
);
export const ArrowIcon = () => (
  <Icon>
    <path d="M5 19L19 5M10 5h9v9" />
  </Icon>
);
export const ConnectorIcon = () => (
  <Icon>
    <path d="M4 6h6a2 2 0 0 1 2 2v8a2 2 0 0 0 2 2h6" />
    <circle cx="4" cy="6" r="1.4" fill="currentColor" />
    <path d="M17.500 15.500L20 18l-2.500 2.500" />
  </Icon>
);
export const StraightIcon = () => (
  <Icon size={15}>
    <path d="M4 18L20 6" />
  </Icon>
);
export const ElbowIcon = () => (
  <Icon size={15}>
    <path d="M4 18h6a2 2 0 0 0 2-2V8a2 2 0 0 1 2-2h6" />
  </Icon>
);
export const CurveIcon = () => (
  <Icon size={15}>
    <path d="M4 18c8 0 8-12 16-12" />
  </Icon>
);

/** A short line showing an arrowhead style. */
export function HeadIcon({ kind, flip }: { kind: string; flip?: boolean }) {
  return (
    <svg width={22} height={14} viewBox="0 0 22 14" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" style={flip ? { transform: 'scaleX(-1)' } : undefined} aria-hidden>
      <path d={kind === 'none' ? 'M3 7h16' : 'M3 7h13'} />
      {kind === 'arrow' && <path d="M14 3l5 4-5 4" />}
      {kind === 'triangle' && <path d="M13.500 3l5.500 4-5.500 4z" fill="currentColor" />}
      {kind === 'dot' && <circle cx="16.500" cy="7" r="2.600" fill="currentColor" />}
      {kind === 'diamond' && <path d="M12 7l3.500-3 3.500 3-3.500 3z" />}
    </svg>
  );
}

export function StrokeStyleIcon({ kind }: { kind: string }) {
  return (
    <svg width={22} height={14} viewBox="0 0 22 14" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
      <path d="M2 7h18" strokeDasharray={kind === 'dashed' ? '5 3.500' : kind === 'dotted' ? '0.1 3.600' : undefined} />
    </svg>
  );
}

export function StrokeWidthIcon({ width }: { width: number }) {
  return (
    <svg width={22} height={14} viewBox="0 0 22 14" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden>
      <path d="M2 7h18" strokeWidth={Math.max(1, width * 1.1)} />
    </svg>
  );
}
