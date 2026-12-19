import type { Point, Side } from './types';

/**
 * Shape registry. A shape is an outline generator for a w × h box, plus a few
 * optional hints. New shapes are added with `registerShape` — the canvas,
 * hit-testing, connectors and export all work from this definition.
 */
export interface ShapeDef {
  id: string;
  name: string;
  /** Closed outline, in local coordinates (0,0)–(w,h). */
  path: (w: number, h: number) => string;
  /** Extra strokes drawn on top (a cylinder's rim, a folded corner). */
  detail?: (w: number, h: number) => string;
  /** When set, the detail is filled with this colour instead of stroked. */
  detailFill?: string;
  /** Padding that keeps the label inside the outline: [left, top, right, bottom]. */
  inset?: (w: number, h: number) => [number, number, number, number];
  /** Exact hit test in local coordinates. Defaults to the bounding box. */
  contains?: (p: Point, w: number, h: number) => boolean;
  /** Where connectors attach on each side. Defaults to the side's midpoint. */
  sidePoint?: (side: Side, w: number, h: number) => Point;
}

const shapes = new Map<string, ShapeDef>();

export function registerShape(def: ShapeDef): void {
  shapes.set(def.id, def);
}

export function shapeDef(id: string): ShapeDef {
  return shapes.get(id) ?? shapes.get('rect')!;
}

export function allShapes(): ShapeDef[] {
  return [...shapes.values()];
}

const n = (v: number) => Math.round(v * 100) / 100;

export function roundedRectPath(w: number, h: number, radius: number): string {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  if (r === 0) return `M0 0H${n(w)}V${n(h)}H0Z`;
  return `M${n(r)} 0H${n(w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(w)} ${n(r)}V${n(h - r)}A${n(r)} ${n(r)} 0 0 1 ${n(w - r)} ${n(h)}H${n(r)}A${n(r)} ${n(r)} 0 0 1 0 ${n(h - r)}V${n(r)}A${n(r)} ${n(r)} 0 0 1 ${n(r)} 0Z`;
}

const skew = (w: number, h: number) => Math.min(w * 0.22, h * 0.45);
const rim = (w: number, h: number) => Math.min(h * 0.18, w * 0.22, 22);

registerShape({ id: 'rect', name: 'Rectangle', path: (w, h) => roundedRectPath(w, h, 2) });

registerShape({ id: 'rounded', name: 'Rounded rectangle', path: (w, h) => roundedRectPath(w, h, 12) });

registerShape({
  id: 'pill',
  name: 'Terminator',
  path: (w, h) => roundedRectPath(w, h, Math.min(w, h) / 2),
  inset: (w, h) => [Math.min(w, h) * 0.3, 4, Math.min(w, h) * 0.3, 4],
});

registerShape({
  id: 'ellipse',
  name: 'Ellipse',
  path: (w, h) => {
    const rx = n(w / 2);
    const ry = n(h / 2);
    return `M0 ${ry}A${rx} ${ry} 0 1 1 ${n(w)} ${ry}A${rx} ${ry} 0 1 1 0 ${ry}Z`;
  },
  inset: (w, h) => [w * 0.15, h * 0.15, w * 0.15, h * 0.15],
  contains: (p, w, h) => {
    if (w === 0 || h === 0) return false;
    const dx = (p.x - w / 2) / (w / 2);
    const dy = (p.y - h / 2) / (h / 2);
    return dx * dx + dy * dy <= 1;
  },
});

registerShape({
  id: 'diamond',
  name: 'Decision',
  path: (w, h) => `M${n(w / 2)} 0L${n(w)} ${n(h / 2)}L${n(w / 2)} ${n(h)}L0 ${n(h / 2)}Z`,
  inset: (w, h) => [w * 0.22, h * 0.22, w * 0.22, h * 0.22],
  contains: (p, w, h) => {
    if (w === 0 || h === 0) return false;
    return Math.abs(p.x - w / 2) / (w / 2) + Math.abs(p.y - h / 2) / (h / 2) <= 1;
  },
});

registerShape({
  id: 'parallelogram',
  name: 'Input / output',
  path: (w, h) => {
    const s = skew(w, h);
    return `M${n(s)} 0H${n(w)}L${n(w - s)} ${n(h)}H0Z`;
  },
  inset: (w, h) => [skew(w, h) + 4, 4, skew(w, h) + 4, 4],
  sidePoint: (side, w, h) => {
    const s = skew(w, h) / 2;
    if (side === 'left') return { x: s, y: h / 2 };
    if (side === 'right') return { x: w - s, y: h / 2 };
    // Top and bottom stay on the centre line so stacked flowchart steps join with straight lines.
    return { x: w / 2, y: side === 'top' ? 0 : h };
  },
});

registerShape({
  id: 'hexagon',
  name: 'Preparation',
  path: (w, h) => {
    const s = Math.min(w * 0.2, h * 0.5);
    return `M${n(s)} 0H${n(w - s)}L${n(w)} ${n(h / 2)}L${n(w - s)} ${n(h)}H${n(s)}L0 ${n(h / 2)}Z`;
  },
  inset: (w, h) => [Math.min(w * 0.2, h * 0.5), 4, Math.min(w * 0.2, h * 0.5), 4],
});

registerShape({
  id: 'triangle',
  name: 'Triangle',
  path: (w, h) => `M${n(w / 2)} 0L${n(w)} ${n(h)}H0Z`,
  inset: (w, h) => [w * 0.25, h * 0.42, w * 0.25, 6],
  sidePoint: (side, w, h) => {
    if (side === 'top') return { x: w / 2, y: 0 };
    if (side === 'bottom') return { x: w / 2, y: h };
    return side === 'left' ? { x: w / 4, y: h / 2 } : { x: (w * 3) / 4, y: h / 2 };
  },
});

registerShape({
  id: 'cylinder',
  name: 'Database',
  path: (w, h) => {
    const r = rim(w, h);
    return `M0 ${n(r)}A${n(w / 2)} ${n(r)} 0 0 1 ${n(w)} ${n(r)}V${n(h - r)}A${n(w / 2)} ${n(r)} 0 0 1 0 ${n(h - r)}Z`;
  },
  detail: (w, h) => {
    const r = rim(w, h);
    return `M0 ${n(r)}A${n(w / 2)} ${n(r)} 0 0 0 ${n(w)} ${n(r)}`;
  },
  inset: (w, h) => [8, rim(w, h) * 2 + 2, 8, rim(w, h) * 0.6],
});

registerShape({
  id: 'document',
  name: 'Document',
  path: (w, h) => {
    const wave = Math.min(h * 0.16, 16);
    return `M0 0H${n(w)}V${n(h - wave)}C${n(w * 0.75)} ${n(h - wave * 2.4)} ${n(w * 0.6)} ${n(h + wave * 0.9)} ${n(w * 0.32)} ${n(h - wave * 0.2)}C${n(w * 0.18)} ${n(h - wave * 0.9)} ${n(w * 0.08)} ${n(h - wave)} 0 ${n(h - wave * 0.5)}Z`;
  },
  inset: (_w, h) => [8, 6, 8, Math.min(h * 0.16, 16) * 1.6],
  sidePoint: (side, w, h) => {
    if (side === 'bottom') return { x: w / 2, y: h - Math.min(h * 0.16, 16) * 0.55 };
    if (side === 'top') return { x: w / 2, y: 0 };
    return { x: side === 'left' ? 0 : w, y: h / 2 };
  },
});

registerShape({
  id: 'subprocess',
  name: 'Subprocess',
  path: (w, h) => roundedRectPath(w, h, 2),
  detail: (w, h) => {
    const bar = Math.min(12, w * 0.12);
    return `M${n(bar)} 0V${n(h)}M${n(w - bar)} 0V${n(h)}`;
  },
  inset: (w) => [Math.min(12, w * 0.12) + 6, 4, Math.min(12, w * 0.12) + 6, 4],
});

registerShape({
  id: 'cloud',
  name: 'Cloud',
  path: (w, h) => {
    // Six lobes that touch the four side midpoints, so connectors meet the outline.
    const x = (f: number) => n(w * f);
    const y = (f: number) => n(h * f);
    return (
      `M${x(0.25)} ${y(0.86)}` +
      `C${x(0.06)} ${y(0.9)} ${x(-0.04)} ${y(0.6)} ${x(0.09)} ${y(0.47)}` +
      `C${x(0.02)} ${y(0.24)} ${x(0.24)} ${y(0.1)} ${x(0.36)} ${y(0.2)}` +
      `C${x(0.42)} ${y(-0.04)} ${x(0.68)} ${y(-0.02)} ${x(0.7)} ${y(0.18)}` +
      `C${x(0.86)} ${y(0.08)} ${x(1.02)} ${y(0.3)} ${x(0.92)} ${y(0.46)}` +
      `C${x(1.06)} ${y(0.62)} ${x(0.94)} ${y(0.9)} ${x(0.76)} ${y(0.86)}` +
      `C${x(0.68)} ${y(1.03)} ${x(0.36)} ${y(1.03)} ${x(0.25)} ${y(0.86)}Z`
    );
  },
  inset: (w, h) => [w * 0.16, h * 0.24, w * 0.16, h * 0.2],
  sidePoint: (side, w, h) => {
    if (side === 'top') return { x: w * 0.55, y: h * 0.04 };
    if (side === 'bottom') return { x: w / 2, y: h * 0.98 };
    return side === 'left' ? { x: w * 0.04, y: h * 0.55 } : { x: w * 0.97, y: h * 0.55 };
  },
});

registerShape({
  id: 'sticky',
  name: 'Sticky note',
  path: (w, h) => {
    const fold = Math.min(22, w * 0.2, h * 0.2);
    return `M4 0H${n(w - 4)}A4 4 0 0 1 ${n(w)} 4V${n(h - fold)}L${n(w - fold)} ${n(h)}H4A4 4 0 0 1 0 ${n(h - 4)}V4A4 4 0 0 1 4 0Z`;
  },
  detail: (w, h) => {
    const fold = Math.min(22, w * 0.2, h * 0.2);
    return `M${n(w)} ${n(h - fold)}H${n(w - fold + 4)}A4 4 0 0 0 ${n(w - fold)} ${n(h - fold + 4)}V${n(h)}Z`;
  },
  detailFill: 'rgba(0,0,0,0.14)',
  inset: () => [14, 12, 14, 16],
});
