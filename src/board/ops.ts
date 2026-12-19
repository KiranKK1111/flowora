/**
 * Pure board operations. Every function takes a board and returns a new one
 * (sharing untouched elements), which is what makes undo snapshots cheap and
 * the logic testable without a canvas.
 */
import { elementId, groupId } from './factory';
import { boxBounds, boxesIntersect, centerOf, hitsBoxElement, normBox, rotatePoint, unionBoxes } from './geometry';
import { fitElement, minSize } from './layout';
import { hitsLine, lineBounds, midpoint, resolveLine } from './lines';
import type { BoardData, BoardElement, Box, LineElement, Point } from './types';

export type Elements = Record<string, BoardElement>;

export function elementBounds(el: BoardElement, elements: Elements): Box {
  return el.type === 'line' ? lineBounds(resolveLine(el, elements)) : boxBounds(el);
}

export function boundsOf(board: BoardData, ids: Iterable<string>): Box | null {
  const boxes: Box[] = [];
  for (const id of ids) {
    const el = board.elements[id];
    if (el) boxes.push(elementBounds(el, board.elements));
  }
  return unionBoxes(boxes);
}

export function hitsElement(el: BoardElement, p: Point, tolerance: number, elements: Elements): boolean {
  if (el.type !== 'line') return hitsBoxElement(el, p, tolerance);
  const resolved = resolveLine(el, elements);
  if (hitsLine(resolved, p, tolerance + el.style.strokeWidth / 2)) return true;
  if (!el.text) return false;
  const mid = midpoint(resolved);
  return Math.abs(p.x - mid.x) < 30 && Math.abs(p.y - mid.y) < el.style.fontSize;
}

/** Id of the top-most element under a point, or null. */
export function hitTest(board: BoardData, p: Point, tolerance: number): string | null {
  for (let i = board.order.length - 1; i >= 0; i--) {
    const el = board.elements[board.order[i]];
    if (el && hitsElement(el, p, tolerance, board.elements)) return el.id;
  }
  return null;
}

export function elementsInBox(board: BoardData, box: Box): string[] {
  const area = normBox(box.x, box.y, box.w, box.h);
  return board.order.filter((id) => {
    const el = board.elements[id];
    return el && boxesIntersect(area, elementBounds(el, board.elements));
  });
}

/** Expands a selection so that grouped elements always come along together. */
export function withGroups(board: BoardData, ids: string[]): string[] {
  const groups = new Set<string>();
  for (const id of ids) {
    const g = board.elements[id]?.groupId;
    if (g) groups.add(g);
  }
  if (!groups.size) return ids;
  const picked = new Set(ids);
  return board.order.filter((id) => picked.has(id) || groups.has(board.elements[id]?.groupId ?? ''));
}

export function addElements(board: BoardData, added: BoardElement[]): BoardData {
  if (!added.length) return board;
  const elements = { ...board.elements };
  const order = [...board.order];
  for (const el of added) {
    if (!elements[el.id]) order.push(el.id);
    elements[el.id] = el;
  }
  return { ...board, elements, order };
}

/** Gives a line concrete end points where it currently sits, so it can be detached or copied. */
export function bakeLine(line: LineElement, elements: Elements): LineElement {
  if (!line.start && !line.end) return line;
  const { start, end } = resolveLine(line, elements);
  return { ...line, x: start.x, y: start.y, w: end.x - start.x, h: end.y - start.y };
}

export function removeElements(board: BoardData, ids: Iterable<string>): BoardData {
  const gone = new Set(ids);
  if (!gone.size) return board;
  const elements: Elements = {};
  for (const id of board.order) {
    const el = board.elements[id];
    if (!el || gone.has(id)) continue;
    if (el.type === 'line' && ((el.start && gone.has(el.start.id)) || (el.end && gone.has(el.end.id)))) {
      // The line survives where it was; only the attachment goes.
      const baked = bakeLine(el, board.elements);
      elements[id] = {
        ...baked,
        start: el.start && gone.has(el.start.id) ? null : el.start,
        end: el.end && gone.has(el.end.id) ? null : el.end,
      };
    } else {
      elements[id] = el;
    }
  }
  return { ...board, elements, order: board.order.filter((id) => !gone.has(id)) };
}

export function patchElements(
  board: BoardData,
  ids: Iterable<string>,
  patch: (el: BoardElement) => BoardElement,
): BoardData {
  let elements: Elements | null = null;
  for (const id of ids) {
    const el = board.elements[id];
    if (!el) continue;
    const next = patch(el);
    if (next !== el) {
      elements ??= { ...board.elements };
      elements[id] = next;
    }
  }
  return elements ? { ...board, elements } : board;
}

export function translate(board: BoardData, ids: Iterable<string>, dx: number, dy: number): BoardData {
  if (!dx && !dy) return board;
  return patchElements(board, ids, (el) => ({ ...el, x: el.x + dx, y: el.y + dy }));
}

/** Moves an element into a new box, scaling whatever lives inside it. */
export function applyBox(el: BoardElement, box: Box): BoardElement {
  if (el.type === 'line') return { ...el, ...box };
  const min = minSize(el);
  const w = Math.max(min.w, box.w);
  const h = Math.max(min.h, box.h);
  if (el.type === 'draw') {
    const sx = el.w ? w / el.w : 1;
    const sy = el.h ? h / el.h : 1;
    const points = el.points.map((v, i) => (i % 2 === 0 ? v * sx : v * sy));
    return { ...el, x: box.x, y: box.y, w, h, points };
  }
  if (el.type === 'text') {
    const resized = Math.abs(w - el.w) > 0.01;
    return fitElement({ ...el, x: box.x, y: box.y, w, autoWidth: resized ? false : el.autoWidth });
  }
  return fitElement({ ...el, x: box.x, y: box.y, w, h });
}

/** Scales a set of elements from one bounding box into another (multi-select resize). */
export function scaleElements(before: BoardData, ids: string[], from: Box, to: Box): BoardData {
  const sx = from.w ? to.w / from.w : 1;
  const sy = from.h ? to.h / from.h : 1;
  return patchElements(before, ids, (el) =>
    applyBox(el, {
      x: to.x + (el.x - from.x) * sx,
      y: to.y + (el.y - from.y) * sy,
      w: el.w * sx,
      h: el.h * sy,
    }),
  );
}

export function rotateElements(before: BoardData, ids: string[], pivot: Point, delta: number): BoardData {
  return patchElements(before, ids, (el) => {
    if (el.type === 'line') {
      const a = rotatePoint({ x: el.x, y: el.y }, pivot, delta);
      const b = rotatePoint({ x: el.x + el.w, y: el.y + el.h }, pivot, delta);
      return { ...el, x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    }
    const c = rotatePoint(centerOf(el), pivot, delta);
    const angle = (((el.angle + delta) % 360) + 360) % 360;
    return { ...el, x: c.x - el.w / 2, y: c.y - el.h / 2, angle };
  });
}

export type OrderMove = 'front' | 'back' | 'forward' | 'backward';

export function reorder(board: BoardData, ids: string[], move: OrderMove): BoardData {
  const picked = new Set(ids);
  if (!picked.size) return board;
  let order = [...board.order];
  if (move === 'front' || move === 'back') {
    const moving = order.filter((id) => picked.has(id));
    const rest = order.filter((id) => !picked.has(id));
    order = move === 'front' ? [...rest, ...moving] : [...moving, ...rest];
  } else if (move === 'forward') {
    for (let i = order.length - 2; i >= 0; i--) {
      if (picked.has(order[i]) && !picked.has(order[i + 1])) [order[i], order[i + 1]] = [order[i + 1], order[i]];
    }
  } else {
    for (let i = 1; i < order.length; i++) {
      if (picked.has(order[i]) && !picked.has(order[i - 1])) [order[i], order[i - 1]] = [order[i - 1], order[i]];
    }
  }
  return order.every((id, i) => id === board.order[i]) ? board : { ...board, order };
}

export function group(board: BoardData, ids: string[]): BoardData {
  if (ids.length < 2) return board;
  const g = groupId();
  return patchElements(board, ids, (el) => ({ ...el, groupId: g }));
}

export function ungroup(board: BoardData, ids: string[]): BoardData {
  return patchElements(board, ids, (el) => (el.groupId ? { ...el, groupId: null } : el));
}

export const isGrouped = (board: BoardData, ids: string[]): boolean =>
  ids.some((id) => !!board.elements[id]?.groupId);

/**
 * A self-contained copy of some elements, ready for the clipboard: lines get
 * concrete end points and attachments to elements outside the copy are cut.
 */
export function copyElements(board: BoardData, ids: string[]): BoardElement[] {
  const picked = new Set(ids);
  return board.order
    .filter((id) => picked.has(id))
    .map((id) => {
      const el = board.elements[id];
      if (el.type !== 'line') return el;
      const baked = bakeLine(el, board.elements);
      return {
        ...baked,
        start: el.start && picked.has(el.start.id) ? el.start : null,
        end: el.end && picked.has(el.end.id) ? el.end : null,
      };
    });
}

/** Clones elements with fresh ids, keeping their internal groups and attachments. */
export function cloneElements(source: BoardElement[], dx = 0, dy = 0): BoardElement[] {
  const ids = new Map<string, string>();
  const groups = new Map<string, string>();
  for (const el of source) {
    ids.set(el.id, elementId());
    if (el.groupId && !groups.has(el.groupId)) groups.set(el.groupId, groupId());
  }
  return source.map((el) => {
    const copy: BoardElement = {
      ...el,
      id: ids.get(el.id)!,
      x: el.x + dx,
      y: el.y + dy,
      groupId: el.groupId ? groups.get(el.groupId)! : null,
      style: { ...el.style },
    };
    if (copy.type === 'line') {
      copy.start = copy.start && ids.has(copy.start.id) ? { ...copy.start, id: ids.get(copy.start.id)! } : null;
      copy.end = copy.end && ids.has(copy.end.id) ? { ...copy.end, id: ids.get(copy.end.id)! } : null;
    }
    if (copy.type === 'draw') copy.points = [...copy.points];
    return copy;
  });
}

export function duplicate(board: BoardData, ids: string[], dx = 20, dy = 20): { board: BoardData; ids: string[] } {
  const clones = cloneElements(copyElements(board, ids), dx, dy);
  return { board: addElements(board, clones), ids: clones.map((c) => c.id) };
}

/** Inserts elements so that their collective centre lands on `at`. */
export function insertCentered(board: BoardData, source: BoardElement[], at: Point): { board: BoardData; ids: string[] } {
  if (!source.length) return { board, ids: [] };
  const lookup: Elements = Object.fromEntries(source.map((el) => [el.id, el]));
  const box = unionBoxes(source.map((el) => elementBounds(el, lookup)))!;
  const dx = Math.round(at.x - (box.x + box.w / 2));
  const dy = Math.round(at.y - (box.y + box.h / 2));
  const clones = cloneElements(source, dx, dy);
  return { board: addElements(board, clones), ids: clones.map((c) => c.id) };
}

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** Aligns elements to the selection's bounds. Groups move as one unit. */
export function align(board: BoardData, ids: string[], mode: AlignMode): BoardData {
  const total = boundsOf(board, ids);
  if (!total || ids.length < 2) return board;
  const units = new Map<string, string[]>();
  for (const id of ids) {
    const key = board.elements[id]?.groupId ?? id;
    units.set(key, [...(units.get(key) ?? []), id]);
  }
  if (units.size < 2) return board;
  let next = board;
  for (const members of units.values()) {
    const box = boundsOf(board, members);
    if (!box) continue;
    let dx = 0;
    let dy = 0;
    if (mode === 'left') dx = total.x - box.x;
    else if (mode === 'right') dx = total.x + total.w - (box.x + box.w);
    else if (mode === 'center') dx = total.x + total.w / 2 - (box.x + box.w / 2);
    else if (mode === 'top') dy = total.y - box.y;
    else if (mode === 'bottom') dy = total.y + total.h - (box.y + box.h);
    else dy = total.y + total.h / 2 - (box.y + box.h / 2);
    // Attached lines follow their elements on their own; moving them too would do nothing useful.
    next = translate(next, members, dx, dy);
  }
  return next;
}

export const hasText = (el: BoardElement): boolean => el.type !== 'draw';
