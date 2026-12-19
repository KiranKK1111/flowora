import { shapeDef } from './shapes';
import type { BoardElement, Box, Point, Side } from './types';

export const rad = (deg: number): number => (deg * Math.PI) / 180;

export function rotatePoint(p: Point, c: Point, deg: number): Point {
  if (!deg) return p;
  const a = rad(deg);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

/** Normalises a box that may have negative width/height. */
export function normBox(x: number, y: number, w: number, h: number): Box {
  return { x: Math.min(x, x + w), y: Math.min(y, y + h), w: Math.abs(w), h: Math.abs(h) };
}

export const boxCenter = (b: Box): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

export function centerOf(el: BoardElement): Point {
  return { x: el.x + el.w / 2, y: el.y + el.h / 2 };
}

export function unionBoxes(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const b of boxes) {
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.w);
    y2 = Math.max(y2, b.y + b.h);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export function boxFromPoints(points: Point[]): Box {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const p of points) {
    x1 = Math.min(x1, p.x);
    y1 = Math.min(y1, p.y);
    x2 = Math.max(x2, p.x);
    y2 = Math.max(y2, p.y);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export const boxesIntersect = (a: Box, b: Box): boolean =>
  a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;

export const boxContainsBox = (outer: Box, inner: Box): boolean =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

export const pointInBox = (p: Point, b: Box, pad = 0): boolean =>
  p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad;

/** The four corners of a box element after rotation, clockwise from top-left. */
export function corners(el: BoardElement): Point[] {
  const c = centerOf(el);
  return [
    { x: el.x, y: el.y },
    { x: el.x + el.w, y: el.y },
    { x: el.x + el.w, y: el.y + el.h },
    { x: el.x, y: el.y + el.h },
  ].map((p) => rotatePoint(p, c, el.angle));
}

/** Axis-aligned bounds of a non-line element, rotation included. */
export function boxBounds(el: BoardElement): Box {
  if (!el.angle) return normBox(el.x, el.y, el.w, el.h);
  return boxFromPoints(corners(el));
}

/** Converts a world point into an element's unrotated local space (origin at its top-left). */
export function toLocal(el: BoardElement, p: Point): Point {
  const q = rotatePoint(p, centerOf(el), -el.angle);
  return { x: q.x - el.x, y: q.y - el.y };
}

export function toWorld(el: BoardElement, local: Point): Point {
  return rotatePoint({ x: el.x + local.x, y: el.y + local.y }, centerOf(el), el.angle);
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function distanceToPolyline(p: Point, points: Point[]): number {
  if (points.length === 1) return Math.hypot(p.x - points[0].x, p.y - points[0].y);
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    best = Math.min(best, distanceToSegment(p, points[i - 1], points[i]));
  }
  return best;
}

/** Hit test for everything except lines (see `lines.ts` for those). */
export function hitsBoxElement(el: BoardElement, p: Point, tolerance: number): boolean {
  const local = toLocal(el, p);
  if (el.type === 'draw') {
    if (!pointInBox(local, { x: 0, y: 0, w: el.w, h: el.h }, tolerance + el.style.strokeWidth)) return false;
    const pts: Point[] = [];
    for (let i = 0; i < el.points.length; i += 2) pts.push({ x: el.points[i], y: el.points[i + 1] });
    return distanceToPolyline(local, pts) <= tolerance + el.style.strokeWidth / 2;
  }
  if (!pointInBox(local, { x: 0, y: 0, w: el.w, h: el.h }, tolerance)) return false;
  if (el.type === 'shape') {
    const def = shapeDef(el.shape);
    if (def.contains) {
      // Grow the exact test a little so thin outlines stay easy to grab.
      const sx = el.w ? (el.w + tolerance * 2) / el.w : 1;
      const sy = el.h ? (el.h + tolerance * 2) / el.h : 1;
      const grown = { x: (local.x - el.w / 2) / sx + el.w / 2, y: (local.y - el.h / 2) / sy + el.h / 2 };
      return def.contains(grown, el.w, el.h);
    }
  }
  return true;
}

/** World position of a side's connection point. */
export function sideAnchor(el: BoardElement, side: Side): Point {
  let local: Point;
  const custom = el.type === 'shape' ? shapeDef(el.shape).sidePoint : undefined;
  if (custom) local = custom(side, el.w, el.h);
  else if (side === 'top') local = { x: el.w / 2, y: 0 };
  else if (side === 'bottom') local = { x: el.w / 2, y: el.h };
  else if (side === 'left') local = { x: 0, y: el.h / 2 };
  else local = { x: el.w, y: el.h / 2 };
  return toWorld(el, local);
}

/** Outward direction of a side, rotation included. */
export function sideNormal(el: BoardElement, side: Side): Point {
  const base = side === 'top' ? { x: 0, y: -1 } : side === 'bottom' ? { x: 0, y: 1 } : side === 'left' ? { x: -1, y: 0 } : { x: 1, y: 0 };
  return rotatePoint(base, { x: 0, y: 0 }, el.angle);
}

/**
 * Where the ray from an element's centre towards `target` leaves its outline.
 * Used for straight connectors so the arrow always touches the shape.
 */
export function outlinePoint(el: BoardElement, target: Point): Point {
  const c = centerOf(el);
  const t = rotatePoint(target, c, -el.angle);
  const dx = t.x - c.x;
  const dy = t.y - c.y;
  if (!dx && !dy) return c;
  const hw = el.w / 2 || 0.5;
  const hh = el.h / 2 || 0.5;
  let k: number;
  const shape = el.type === 'shape' ? el.shape : 'rect';
  if (shape === 'ellipse') {
    k = 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh));
  } else if (shape === 'diamond') {
    k = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  } else {
    k = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  }
  return rotatePoint({ x: c.x + dx * k, y: c.y + dy * k }, c, el.angle);
}

export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export interface ResizeOptions {
  keepAspect?: boolean;
  minSize?: number;
}

/**
 * Resizes a (possibly rotated) box by dragging one handle to `pointer`, keeping
 * the opposite edge or corner pinned in world space.
 */
export function resizeBox(start: Box, angle: number, handle: Handle, pointer: Point, options: ResizeOptions = {}): Box {
  const min = options.minSize ?? 4;
  const c0 = boxCenter(start);
  const p = rotatePoint(pointer, c0, -angle);

  let left = start.x;
  let right = start.x + start.w;
  let top = start.y;
  let bottom = start.y + start.h;
  if (handle.includes('w')) left = Math.min(p.x, right - min);
  if (handle.includes('e')) right = Math.max(p.x, left + min);
  if (handle.includes('n')) top = Math.min(p.y, bottom - min);
  if (handle.includes('s')) bottom = Math.max(p.y, top + min);

  if (options.keepAspect && start.w > 0 && start.h > 0) {
    const ratio = start.w / start.h;
    let w = right - left;
    let h = bottom - top;
    if (handle.length === 2) {
      if (w / h > ratio) h = w / ratio;
      else w = h * ratio;
    } else if (handle === 'n' || handle === 's') {
      w = h * ratio;
    } else {
      h = w / ratio;
    }
    if (handle.includes('w')) left = right - w;
    else if (handle.includes('e')) right = left + w;
    else {
      const cx = (start.x + start.x + start.w) / 2;
      left = cx - w / 2;
      right = cx + w / 2;
    }
    if (handle.includes('n')) top = bottom - h;
    else if (handle.includes('s')) bottom = top + h;
    else {
      const cy = (start.y + start.y + start.h) / 2;
      top = cy - h / 2;
      bottom = cy + h / 2;
    }
  }

  const w = right - left;
  const h = bottom - top;
  if (!angle) return { x: left, y: top, w, h };
  // The new centre, expressed in the old unrotated frame, has to be rotated
  // back into the world so the pinned corner does not drift.
  const centre = rotatePoint({ x: left + w / 2, y: top + h / 2 }, c0, angle);
  return { x: centre.x - w / 2, y: centre.y - h / 2, w, h };
}

/** Ramer–Douglas–Peucker simplification on a flat [x0, y0, x1, y1, …] array. */
export function simplify(points: number[], epsilon: number): number[] {
  const count = points.length / 2;
  if (count < 3) return points.slice();
  const keep = new Uint8Array(count);
  keep[0] = 1;
  keep[count - 1] = 1;
  const stack: [number, number][] = [[0, count - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    const a = { x: points[first * 2], y: points[first * 2 + 1] };
    const b = { x: points[last * 2], y: points[last * 2 + 1] };
    let worst = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = distanceToSegment({ x: points[i * 2], y: points[i * 2 + 1] }, a, b);
      if (d > worst) {
        worst = d;
        index = i;
      }
    }
    if (worst > epsilon && index !== -1) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < count; i++) if (keep[i]) out.push(points[i * 2], points[i * 2 + 1]);
  return out;
}

/** A smooth path through freehand points (quadratic curves through midpoints). */
export function smoothPath(points: number[]): string {
  const count = points.length / 2;
  if (count === 0) return '';
  const r = (v: number) => Math.round(v * 10) / 10;
  if (count === 1) return `M${r(points[0])} ${r(points[1])}h0.01`;
  if (count === 2) return `M${r(points[0])} ${r(points[1])}L${r(points[2])} ${r(points[3])}`;
  let d = `M${r(points[0])} ${r(points[1])}`;
  for (let i = 1; i < count - 1; i++) {
    const mx = (points[i * 2] + points[i * 2 + 2]) / 2;
    const my = (points[i * 2 + 1] + points[i * 2 + 3]) / 2;
    d += `Q${r(points[i * 2])} ${r(points[i * 2 + 1])} ${r(mx)} ${r(my)}`;
  }
  d += `L${r(points[count * 2 - 2])} ${r(points[count * 2 - 1])}`;
  return d;
}
