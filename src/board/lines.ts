import {
  boxBounds,
  boxFromPoints,
  centerOf,
  distanceToPolyline,
  outlinePoint,
  sideAnchor,
  sideNormal,
} from './geometry';
import type { Binding, BoardElement, Box, LineElement, Point, Side } from './types';

/** A line with its end points worked out against the elements it is attached to. */
export interface ResolvedLine {
  start: Point;
  end: Point;
  /** Polyline vertices (straight / elbow), or [p0, c1, c2, p3] for a curve. */
  points: Point[];
  curved: boolean;
}

const GAP = 3;
const STUB = 20;
const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];
const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const UNIT: Record<Side, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

type Lookup = Record<string, BoardElement> | ((id: string) => BoardElement | undefined);

function find(elements: Lookup, binding: Binding | null): BoardElement | null {
  if (!binding) return null;
  const el = typeof elements === 'function' ? elements(binding.id) : elements[binding.id];
  return el && el.type !== 'line' ? el : null;
}

/** The side of `from` that faces `towards`. */
export function facingSide(from: Box, towards: Point): Side {
  const cx = from.x + from.w / 2;
  const cy = from.y + from.h / 2;
  const dx = towards.x - cx;
  const dy = towards.y - cy;
  // Compare against the box's proportions so wide boxes still prefer left/right.
  const nx = dx / Math.max(from.w / 2, 1);
  const ny = dy / Math.max(from.h / 2, 1);
  if (Math.abs(nx) >= Math.abs(ny)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'bottom' : 'top';
}

/** Picks the pair of facing sides for two attached elements. */
function autoSides(a: Box, b: Box): [Side, Side] {
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  if (gapX > 0 && gapX >= gapY) return bc.x > ac.x ? ['right', 'left'] : ['left', 'right'];
  if (gapY > 0) return bc.y > ac.y ? ['bottom', 'top'] : ['top', 'bottom'];
  const s = facingSide(a, bc);
  return [s, OPPOSITE[s]];
}

const add = (p: Point, d: Point, k: number): Point => ({ x: p.x + d.x * k, y: p.y + d.y * k });
const same = (a: Point, b: Point) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;

/** Drops repeated points and the middle of any three in a row. */
function tidy(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    if (out.length && same(out[out.length - 1], p)) continue;
    if (out.length >= 2) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      const collinear =
        (Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - p.x) < 0.5) ||
        (Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - p.y) < 0.5);
      if (collinear) out.pop();
    }
    out.push(p);
  }
  return out;
}

/** Right-angled route between two points that leave in the given directions. */
export function elbowRoute(a: Point, sa: Side, b: Point, sb: Side, stubA = STUB, stubB = STUB): Point[] {
  const p1 = add(a, UNIT[sa], stubA);
  const p2 = add(b, UNIT[sb], stubB);
  const horizontalA = sa === 'left' || sa === 'right';
  const horizontalB = sb === 'left' || sb === 'right';
  let middle: Point[];

  if (horizontalA && horizontalB) {
    const facing = (sa === 'right' && sb === 'left' && p1.x <= p2.x) || (sa === 'left' && sb === 'right' && p1.x >= p2.x);
    if (facing) {
      const mx = (p1.x + p2.x) / 2;
      middle = [{ x: mx, y: p1.y }, { x: mx, y: p2.y }];
    } else if (sa === sb) {
      const ex = sa === 'right' ? Math.max(p1.x, p2.x) : Math.min(p1.x, p2.x);
      middle = [{ x: ex, y: p1.y }, { x: ex, y: p2.y }];
    } else {
      const my = (p1.y + p2.y) / 2;
      middle = [{ x: p1.x, y: my }, { x: p2.x, y: my }];
    }
  } else if (!horizontalA && !horizontalB) {
    const facing = (sa === 'bottom' && sb === 'top' && p1.y <= p2.y) || (sa === 'top' && sb === 'bottom' && p1.y >= p2.y);
    if (facing) {
      const my = (p1.y + p2.y) / 2;
      middle = [{ x: p1.x, y: my }, { x: p2.x, y: my }];
    } else if (sa === sb) {
      const ey = sa === 'bottom' ? Math.max(p1.y, p2.y) : Math.min(p1.y, p2.y);
      middle = [{ x: p1.x, y: ey }, { x: p2.x, y: ey }];
    } else {
      const mx = (p1.x + p2.x) / 2;
      middle = [{ x: mx, y: p1.y }, { x: mx, y: p2.y }];
    }
  } else if (horizontalA) {
    // Leaves sideways, arrives vertically: one corner when the geometry allows it.
    const forward = (p2.x - p1.x) * UNIT[sa].x >= 0;
    const arriving = (p1.y - p2.y) * UNIT[sb].y >= 0;
    middle = forward && arriving ? [{ x: p2.x, y: p1.y }] : [{ x: p1.x, y: p2.y }];
  } else {
    const forward = (p2.y - p1.y) * UNIT[sa].y >= 0;
    const arriving = (p1.x - p2.x) * UNIT[sb].x >= 0;
    middle = forward && arriving ? [{ x: p1.x, y: p2.y }] : [{ x: p2.x, y: p1.y }];
  }
  return tidy([a, p1, ...middle, p2, b]);
}

/** Works out where a line really starts, ends and bends. */
export function resolveLine(line: LineElement, elements: Lookup): ResolvedLine {
  const a = find(elements, line.start);
  const b = find(elements, line.end);
  const freeStart = { x: line.x, y: line.y };
  const freeEnd = { x: line.x + line.w, y: line.y + line.h };
  const aimA = b ? centerOf(b) : freeEnd;
  const aimB = a ? centerOf(a) : freeStart;

  let sideA: Side | null = null;
  let sideB: Side | null = null;
  if (line.routing !== 'straight' || line.start?.side !== 'auto' || line.end?.side !== 'auto') {
    if (a && b && line.start!.side === 'auto' && line.end!.side === 'auto') {
      [sideA, sideB] = autoSides(boxBounds(a), boxBounds(b));
    } else {
      if (a) sideA = line.start!.side === 'auto' ? facingSide(boxBounds(a), aimA) : line.start!.side;
      if (b) sideB = line.end!.side === 'auto' ? facingSide(boxBounds(b), aimB) : line.end!.side;
    }
  }

  const pinnedA = !!a && (line.routing !== 'straight' || line.start!.side !== 'auto');
  const pinnedB = !!b && (line.routing !== 'straight' || line.end!.side !== 'auto');

  let start = freeStart;
  let end = freeEnd;
  if (a) start = pinnedA && sideA ? add(sideAnchor(a, sideA), sideNormal(a, sideA), GAP) : freeStart;
  if (b) end = pinnedB && sideB ? add(sideAnchor(b, sideB), sideNormal(b, sideB), GAP) : freeEnd;
  // Straight lines with automatic sides slide along the outline instead.
  if (a && !pinnedA) start = towards(outlinePoint(a, b && !pinnedB ? centerOf(b) : end), centerOf(a), -GAP);
  if (b && !pinnedB) end = towards(outlinePoint(b, a && !pinnedA ? centerOf(a) : start), centerOf(b), -GAP);

  if (line.routing === 'straight') {
    return { start, end, points: [start, end], curved: false };
  }

  // Directions the path leaves / arrives in. Free ends take the dominant axis.
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const natural: Side = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top';
  const dirA: Side = a && sideA ? worldSide(a, sideA) : natural;
  const dirB: Side = b && sideB ? worldSide(b, sideB) : OPPOSITE[natural];

  if (line.routing === 'curve') {
    const reach = Math.max(30, Math.min(160, Math.hypot(dx, dy) * 0.45));
    const c1 = add(start, UNIT[dirA], reach);
    const c2 = add(end, UNIT[dirB], reach);
    return { start, end, points: [start, c1, c2, end], curved: true };
  }
  const points = elbowRoute(start, dirA, end, dirB, a ? STUB : 0, b ? STUB : 0);
  return { start, end, points, curved: false };
}

/** Snaps a rotated element's side to the closest of the four world directions. */
function worldSide(el: BoardElement, side: Side): Side {
  if (!el.angle) return side;
  const n = sideNormal(el, side);
  if (Math.abs(n.x) >= Math.abs(n.y)) return n.x >= 0 ? 'right' : 'left';
  return n.y >= 0 ? 'bottom' : 'top';
}

function towards(p: Point, target: Point, distance: number): Point {
  const dx = target.x - p.x;
  const dy = target.y - p.y;
  const len = Math.hypot(dx, dy);
  if (!len) return p;
  return { x: p.x + (dx / len) * distance, y: p.y + (dy / len) * distance };
}

const r = (v: number) => Math.round(v * 10) / 10;

/** SVG path for a resolved line. Elbow corners are rounded. */
export function linePath(line: ResolvedLine, cornerRadius = 9): string {
  const p = line.points;
  if (line.curved) {
    return `M${r(p[0].x)} ${r(p[0].y)}C${r(p[1].x)} ${r(p[1].y)} ${r(p[2].x)} ${r(p[2].y)} ${r(p[3].x)} ${r(p[3].y)}`;
  }
  let d = `M${r(p[0].x)} ${r(p[0].y)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const prev = p[i - 1];
    const cur = p[i];
    const next = p[i + 1];
    const inLen = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const outLen = Math.hypot(next.x - cur.x, next.y - cur.y);
    const radius = Math.min(cornerRadius, inLen / 2, outLen / 2);
    if (radius < 1) {
      d += `L${r(cur.x)} ${r(cur.y)}`;
      continue;
    }
    const before = towards(cur, prev, radius);
    const after = towards(cur, next, radius);
    d += `L${r(before.x)} ${r(before.y)}Q${r(cur.x)} ${r(cur.y)} ${r(after.x)} ${r(after.y)}`;
  }
  const last = p[p.length - 1];
  return `${d}L${r(last.x)} ${r(last.y)}`;
}

function bezierAt(p: Point[], t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * p[0].x + 3 * u * u * t * p[1].x + 3 * u * t * t * p[2].x + t * t * t * p[3].x,
    y: u * u * u * p[0].y + 3 * u * u * t * p[1].y + 3 * u * t * t * p[2].y + t * t * t * p[3].y,
  };
}

/** The line as a polyline — curves are sampled. */
export function flatten(line: ResolvedLine): Point[] {
  if (!line.curved) return line.points;
  const out: Point[] = [];
  for (let i = 0; i <= 20; i++) out.push(bezierAt(line.points, i / 20));
  return out;
}

export function lineBounds(line: ResolvedLine): Box {
  return boxFromPoints(flatten(line));
}

export function hitsLine(line: ResolvedLine, p: Point, tolerance: number): boolean {
  return distanceToPolyline(p, flatten(line)) <= tolerance;
}

/** The point halfway along the line, for its label. */
export function midpoint(line: ResolvedLine): Point {
  const pts = flatten(line);
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  let walked = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (walked + seg >= total / 2 && seg > 0) {
      const t = (total / 2 - walked) / seg;
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t };
    }
    walked += seg;
  }
  return pts[0];
}

/** Angle (degrees) the line is travelling at one of its ends, pointing outwards. */
export function endAngle(line: ResolvedLine, which: 'start' | 'end'): number {
  const p = line.points;
  let from: Point;
  let to: Point;
  if (which === 'end') {
    to = p[p.length - 1];
    from = p[p.length - 2];
    if (line.curved && same(from, to)) from = p[0];
  } else {
    to = p[0];
    from = p[1];
    if (line.curved && same(from, to)) from = p[3];
  }
  return (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
}

/**
 * Finds the element a line end should attach to at `p`, and which side.
 * Dropping near a side's midpoint pins that side; anywhere else is automatic.
 */
export function bindingAt(
  p: Point,
  candidates: BoardElement[],
  tolerance: number,
  hits: (el: BoardElement, p: Point, tolerance: number) => boolean,
): Binding | null {
  for (let i = candidates.length - 1; i >= 0; i--) {
    const el = candidates[i];
    if (el.type === 'line' || el.type === 'draw') continue;
    if (!hits(el, p, tolerance)) continue;
    for (const side of SIDES) {
      const anchor = sideAnchor(el, side);
      if (Math.hypot(anchor.x - p.x, anchor.y - p.y) <= tolerance * 1.6) return { id: el.id, side };
    }
    return { id: el.id, side: 'auto' };
  }
  return null;
}
