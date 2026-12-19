import { GRID_SIZE, type Box, type Point } from './types';

export const snapToGrid = (value: number, size = GRID_SIZE): number => Math.round(value / size) * size;

export interface Guide {
  /** `v` is a vertical line at x = position; `h` a horizontal line at y = position. */
  axis: 'v' | 'h';
  position: number;
  from: number;
  to: number;
}

interface Stops {
  values: number[];
}

const stopsX = (b: Box): Stops => ({ values: [b.x, b.x + b.w / 2, b.x + b.w] });
const stopsY = (b: Box): Stops => ({ values: [b.y, b.y + b.h / 2, b.y + b.h] });

/**
 * Smart guides: nudges a moving box so its edges or centre line up with other
 * boxes, and reports the guide lines to draw.
 */
export function alignToOthers(
  moving: Box,
  others: Box[],
  threshold: number,
): { dx: number; dy: number; guides: Guide[] } {
  let bestX = threshold + 1;
  let bestY = threshold + 1;
  let dx = 0;
  let dy = 0;

  for (const other of others) {
    for (const a of stopsX(moving).values) {
      for (const b of stopsX(other).values) {
        const d = b - a;
        if (Math.abs(d) < Math.abs(bestX) && Math.abs(d) <= threshold) {
          bestX = d;
          dx = d;
        }
      }
    }
    for (const a of stopsY(moving).values) {
      for (const b of stopsY(other).values) {
        const d = b - a;
        if (Math.abs(d) < Math.abs(bestY) && Math.abs(d) <= threshold) {
          bestY = d;
          dy = d;
        }
      }
    }
  }

  const snapped: Box = { ...moving, x: moving.x + dx, y: moving.y + dy };
  const guides: Guide[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) < 0.5;

  if (Math.abs(bestX) <= threshold) {
    for (const x of stopsX(snapped).values) {
      const matches = others.filter((o) => stopsX(o).values.some((v) => near(v, x)));
      if (!matches.length) continue;
      const ys = [snapped.y, snapped.y + snapped.h, ...matches.flatMap((o) => [o.y, o.y + o.h])];
      guides.push({ axis: 'v', position: x, from: Math.min(...ys), to: Math.max(...ys) });
    }
  }
  if (Math.abs(bestY) <= threshold) {
    for (const y of stopsY(snapped).values) {
      const matches = others.filter((o) => stopsY(o).values.some((v) => near(v, y)));
      if (!matches.length) continue;
      const xs = [snapped.x, snapped.x + snapped.w, ...matches.flatMap((o) => [o.x, o.x + o.w])];
      guides.push({ axis: 'h', position: y, from: Math.min(...xs), to: Math.max(...xs) });
    }
  }
  return { dx, dy, guides };
}

export const snapPoint = (p: Point, enabled: boolean): Point =>
  enabled ? { x: snapToGrid(p.x), y: snapToGrid(p.y) } : p;
