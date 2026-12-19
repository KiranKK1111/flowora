import { beforeEach, describe, expect, it } from 'vitest';
import { createCard, createDraw, createLine, createShape, createText } from '@/board/factory';
import { hitsBoxElement, normBox, resizeBox, rotatePoint, simplify, smoothPath } from '@/board/geometry';
import * as history from '@/board/history';
import { cardLayout, fitElement, shapeLayout } from '@/board/layout';
import { bindingAt, elbowRoute, endAngle, facingSide, linePath, midpoint, resolveLine } from '@/board/lines';
import * as ops from '@/board/ops';
import { allShapes, registerShape, shapeDef } from '@/board/shapes';
import { alignToOthers, snapToGrid } from '@/board/snapping';
import { boardTheme, resolveColor } from '@/board/style';
import { setMeasure, wrapText } from '@/board/text';
import { emptyBoard, type BoardData, type LineElement, type ShapeElement } from '@/board/types';

// Deterministic text metrics: every character is 8px wide.
beforeEach(() => setMeasure((text) => text.length * 8));

function board(...elements: Parameters<typeof ops.addElements>[1]): BoardData {
  return ops.addElements(emptyBoard(), elements);
}

const rect = (x: number, y: number, w = 100, h = 60, text = '') => createShape('rect', x, y, w, h, { text });

describe('creating and removing objects', () => {
  it('adds objects on top in the order given', () => {
    const a = rect(0, 0);
    const b = rect(200, 0);
    const result = board(a, b);
    expect(result.order).toEqual([a.id, b.id]);
    expect(result.elements[a.id]).toBe(a);
  });

  it('does not mutate the board it was given', () => {
    const a = rect(0, 0);
    const before = board(a);
    const after = ops.translate(before, [a.id], 10, 5);
    expect(before.elements[a.id].x).toBe(0);
    expect(after.elements[a.id]).toMatchObject({ x: 10, y: 5 });
    expect(after).not.toBe(before);
  });

  it('returns the same board when nothing changes, so history stays clean', () => {
    const a = rect(0, 0);
    const b0 = board(a);
    expect(ops.translate(b0, [a.id], 0, 0)).toBe(b0);
    expect(ops.removeElements(b0, [])).toBe(b0);
    expect(ops.reorder(b0, [a.id], 'front')).toBe(b0);
    expect(ops.patchElements(b0, ['missing'], (el) => ({ ...el, x: 1 }))).toBe(b0);
  });

  it('removes objects and detaches connectors that pointed at them, in place', () => {
    const a = rect(0, 0);
    const b = rect(300, 0);
    const link = createLine(0, 0, 0, 0, { start: { id: a.id, side: 'right' }, end: { id: b.id, side: 'left' } });
    const b0 = board(a, b, link);
    const before = resolveLine(link, b0.elements);

    const after = ops.removeElements(b0, [b.id]);
    const survivor = after.elements[link.id] as LineElement;
    expect(after.order).toEqual([a.id, link.id]);
    expect(survivor.end).toBeNull();
    expect(survivor.start).toEqual({ id: a.id, side: 'right' });
    // The loose end stays exactly where it was drawn.
    const resolved = resolveLine(survivor, after.elements);
    expect(resolved.end.x).toBeCloseTo(before.end.x);
    expect(resolved.end.y).toBeCloseTo(before.end.y);
  });
});

describe('selection', () => {
  it('finds the top-most object under a point', () => {
    const below = rect(0, 0, 200, 200);
    const above = rect(50, 50, 50, 50);
    const b0 = board(below, above);
    expect(ops.hitTest(b0, { x: 60, y: 60 }, 4)).toBe(above.id);
    expect(ops.hitTest(b0, { x: 10, y: 10 }, 4)).toBe(below.id);
    expect(ops.hitTest(b0, { x: 500, y: 500 }, 4)).toBeNull();
  });

  it('hit-tests the real outline of ellipses and diamonds', () => {
    const ellipse = createShape('ellipse', 0, 0, 100, 100);
    const diamond = createShape('diamond', 0, 0, 100, 100);
    expect(hitsBoxElement(ellipse, { x: 50, y: 50 }, 0)).toBe(true);
    expect(hitsBoxElement(ellipse, { x: 4, y: 4 }, 0)).toBe(false);
    expect(hitsBoxElement(diamond, { x: 50, y: 4 }, 0)).toBe(true);
    expect(hitsBoxElement(diamond, { x: 8, y: 8 }, 0)).toBe(false);
  });

  it('hit-tests rotated objects in their own frame', () => {
    const tall = { ...rect(0, 0, 20, 200), angle: 90 };
    // Rotated a quarter turn it lies flat through the centre (10, 100).
    expect(hitsBoxElement(tall, { x: 90, y: 100 }, 0)).toBe(true);
    expect(hitsBoxElement(tall, { x: 10, y: 10 }, 0)).toBe(false);
  });

  it('hits thin lines within a tolerance, and freehand strokes along their path', () => {
    const line = createLine(0, 0, 100, 0);
    const b0 = board(line);
    expect(ops.hitTest(b0, { x: 50, y: 3 }, 5)).toBe(line.id);
    expect(ops.hitTest(b0, { x: 50, y: 20 }, 5)).toBeNull();
    const stroke = { ...createDraw(0, 0, [0, 0, 100, 100]), w: 100, h: 100 };
    expect(hitsBoxElement(stroke, { x: 50, y: 52 }, 4)).toBe(true);
    expect(hitsBoxElement(stroke, { x: 90, y: 10 }, 4)).toBe(false);
  });

  it('selects by marquee', () => {
    const a = rect(0, 0);
    const b = rect(300, 0);
    const c = rect(0, 300);
    const b0 = board(a, b, c);
    expect(ops.elementsInBox(b0, { x: -10, y: -10, w: 420, h: 100 })).toEqual([a.id, b.id]);
    // A marquee dragged up and to the left has negative size.
    expect(ops.elementsInBox(b0, { x: 120, y: 400, w: -130, h: -150 })).toEqual([c.id]);
  });

  it('treats a group as one unit', () => {
    const a = rect(0, 0);
    const b = rect(200, 0);
    const c = rect(400, 0);
    const grouped = ops.group(board(a, b, c), [a.id, b.id]);
    expect(ops.withGroups(grouped, [a.id])).toEqual([a.id, b.id]);
    expect(ops.withGroups(grouped, [c.id])).toEqual([c.id]);
    expect(ops.isGrouped(grouped, [a.id])).toBe(true);
    const loose = ops.ungroup(grouped, [a.id, b.id]);
    expect(ops.withGroups(loose, [a.id])).toEqual([a.id]);
  });
});

describe('moving, resizing and rotating', () => {
  it('resizes from a corner, keeping the opposite corner fixed', () => {
    const box = resizeBox({ x: 0, y: 0, w: 100, h: 60 }, 0, 'se', { x: 150, y: 90 });
    expect(box).toEqual({ x: 0, y: 0, w: 150, h: 90 });
    const fromTopLeft = resizeBox({ x: 0, y: 0, w: 100, h: 60 }, 0, 'nw', { x: -20, y: -10 });
    expect(fromTopLeft).toEqual({ x: -20, y: -10, w: 120, h: 70 });
  });

  it('never collapses below the minimum size', () => {
    const box = resizeBox({ x: 0, y: 0, w: 100, h: 60 }, 0, 'e', { x: -500, y: 0 }, { minSize: 12 });
    expect(box.w).toBe(12);
    expect(box.x).toBe(0);
  });

  it('keeps proportions when asked', () => {
    const box = resizeBox({ x: 0, y: 0, w: 100, h: 50 }, 0, 'se', { x: 300, y: 60 }, { keepAspect: true });
    expect(box.w / box.h).toBeCloseTo(2);
  });

  it('keeps the pinned corner still when the object is rotated', () => {
    const start = { x: 0, y: 0, w: 100, h: 60 };
    const angle = 30;
    const centre = { x: 50, y: 30 };
    const pinnedBefore = rotatePoint({ x: 0, y: 0 }, centre, angle);
    const box = resizeBox(start, angle, 'se', { x: 180, y: 140 });
    const pinnedAfter = rotatePoint({ x: box.x, y: box.y }, { x: box.x + box.w / 2, y: box.y + box.h / 2 }, angle);
    expect(pinnedAfter.x).toBeCloseTo(pinnedBefore.x, 5);
    expect(pinnedAfter.y).toBeCloseTo(pinnedBefore.y, 5);
  });

  it('scales a multi-selection, including freehand points', () => {
    const a = rect(0, 0, 100, 100);
    const stroke = { ...createDraw(100, 100, [0, 0, 100, 100]), w: 100, h: 100 };
    const b0 = board(a, stroke);
    const scaled = ops.scaleElements(b0, [a.id, stroke.id], { x: 0, y: 0, w: 200, h: 200 }, { x: 0, y: 0, w: 400, h: 100 });
    expect(scaled.elements[a.id]).toMatchObject({ x: 0, y: 0, w: 200, h: 50 });
    expect(scaled.elements[stroke.id]).toMatchObject({ x: 200, y: 50, w: 200, h: 50, points: [0, 0, 200, 50] });
  });

  it('rotates a selection around a pivot', () => {
    const a = rect(100, 0, 20, 20);
    const line = createLine(0, 0, 100, 0);
    const rotated = ops.rotateElements(board(a, line), [a.id, line.id], { x: 0, y: 0 }, 90);
    const el = rotated.elements[a.id];
    expect(el.angle).toBe(90);
    expect(el.x + el.w / 2).toBeCloseTo(-10);
    expect(el.y + el.h / 2).toBeCloseTo(110);
    const ln = rotated.elements[line.id];
    expect(ln.x + ln.w).toBeCloseTo(0);
    expect(ln.y + ln.h).toBeCloseTo(100);
  });

  it('snaps to the grid and to other objects', () => {
    expect(snapToGrid(27)).toBe(20);
    expect(snapToGrid(31)).toBe(40);
    const result = alignToOthers({ x: 103, y: 200, w: 50, h: 50 }, [{ x: 100, y: 0, w: 80, h: 40 }], 6);
    expect(result.dx).toBe(-3);
    expect(result.guides.some((g) => g.axis === 'v' && g.position === 100)).toBe(true);
    const far = alignToOthers({ x: 500, y: 500, w: 50, h: 50 }, [{ x: 100, y: 0, w: 80, h: 40 }], 6);
    expect(far).toMatchObject({ dx: 0, dy: 0, guides: [] });
  });
});

describe('ordering, alignment and copies', () => {
  it('reorders in all four directions', () => {
    const [a, b, c] = [rect(0, 0), rect(10, 0), rect(20, 0)];
    const b0 = board(a, b, c);
    expect(ops.reorder(b0, [a.id], 'front').order).toEqual([b.id, c.id, a.id]);
    expect(ops.reorder(b0, [c.id], 'back').order).toEqual([c.id, a.id, b.id]);
    expect(ops.reorder(b0, [a.id], 'forward').order).toEqual([b.id, a.id, c.id]);
    expect(ops.reorder(b0, [c.id], 'backward').order).toEqual([a.id, c.id, b.id]);
  });

  it('aligns objects to the selection bounds', () => {
    const a = rect(0, 0, 100, 40);
    const b = rect(300, 200, 50, 80);
    const b0 = board(a, b);
    expect(ops.align(b0, [a.id, b.id], 'left').elements[b.id].x).toBe(0);
    expect(ops.align(b0, [a.id, b.id], 'right').elements[a.id].x).toBe(250);
    expect(ops.align(b0, [a.id, b.id], 'top').elements[b.id].y).toBe(0);
    expect(ops.align(b0, [a.id, b.id], 'bottom').elements[a.id].y).toBe(240);
    const centred = ops.align(b0, [a.id, b.id], 'center');
    expect(centred.elements[a.id].x + 50).toBe(centred.elements[b.id].x + 25);
  });

  it('duplicates with fresh ids, keeping groups and connections inside the copy', () => {
    const a = rect(0, 0);
    const b = rect(300, 0);
    const link = createLine(0, 0, 0, 0, { start: { id: a.id, side: 'auto' }, end: { id: b.id, side: 'auto' } });
    const b0 = ops.group(board(a, b, link), [a.id, b.id]);
    const { board: after, ids } = ops.duplicate(b0, [a.id, b.id, link.id], 20, 20);

    expect(after.order).toHaveLength(6);
    expect(new Set([...ids, a.id, b.id, link.id]).size).toBe(6);
    const [a2, b2, link2] = ids.map((id) => after.elements[id]);
    expect(a2).toMatchObject({ x: 20, y: 20 });
    expect(a2.groupId).toBe(b2.groupId);
    expect(a2.groupId).not.toBe(after.elements[a.id].groupId);
    expect(link2).toMatchObject({ start: { id: a2.id }, end: { id: b2.id } });
  });

  it('cuts connections to objects that are not part of a copy', () => {
    const a = rect(0, 0);
    const b = rect(300, 0);
    const link = createLine(0, 0, 0, 0, { start: { id: a.id, side: 'right' }, end: { id: b.id, side: 'left' } });
    const b0 = board(a, b, link);
    const [copy] = ops.copyElements(b0, [link.id]) as LineElement[];
    expect(copy.start).toBeNull();
    expect(copy.end).toBeNull();
    // The copy keeps the geometry the connector had on screen.
    const live = resolveLine(link, b0.elements);
    expect(copy.x).toBeCloseTo(live.start.x);
    expect(copy.x + copy.w).toBeCloseTo(live.end.x);
  });

  it('inserts components centred on a point', () => {
    const a = rect(0, 0, 100, 60);
    const b = rect(200, 0, 100, 60);
    const { board: after, ids } = ops.insertCentered(emptyBoard(), [a, b], { x: 1000, y: 500 });
    const box = ops.boundsOf(after, ids)!;
    expect(box.x + box.w / 2).toBe(1000);
    expect(box.y + box.h / 2).toBe(500);
  });
});

describe('connectors', () => {
  const a = rect(0, 0, 100, 60);
  const b = rect(300, 0, 100, 60);

  it('stay attached: the end points follow the shapes', () => {
    const link = createLine(0, 0, 0, 0, { start: { id: a.id, side: 'auto' }, end: { id: b.id, side: 'auto' } });
    const b0 = board(a, b, link);
    const before = resolveLine(link, b0.elements);
    expect(before.start.x).toBeCloseTo(103);
    expect(before.end.x).toBeCloseTo(297);

    const moved = ops.translate(b0, [b.id], 0, 400);
    const after = resolveLine(moved.elements[link.id] as LineElement, moved.elements);
    // The connector itself was not touched, yet its end is on the moved shape.
    expect(moved.elements[link.id]).toBe(link);
    expect(after.end.y).toBeGreaterThan(390);
    expect(after.end.x).toBeGreaterThanOrEqual(300);
    expect(after.end.x).toBeLessThanOrEqual(400);
  });

  it('pick facing sides automatically', () => {
    expect(facingSide({ x: 0, y: 0, w: 100, h: 60 }, { x: 500, y: 30 })).toBe('right');
    expect(facingSide({ x: 0, y: 0, w: 100, h: 60 }, { x: 50, y: -300 })).toBe('top');
    const below = rect(0, 300, 100, 60);
    const link = createLine(0, 0, 0, 0, { routing: 'elbow', start: { id: a.id, side: 'auto' }, end: { id: below.id, side: 'auto' } });
    const resolved = resolveLine(link, board(a, below, link).elements);
    expect(resolved.start.y).toBeCloseTo(63);
    expect(resolved.end.y).toBeCloseTo(297);
  });

  it('route with right angles only', () => {
    const link = createLine(0, 0, 0, 0, { routing: 'elbow', start: { id: a.id, side: 'right' }, end: { id: b.id, side: 'top' } });
    const moved = { ...b, y: 200 };
    const { points } = resolveLine(link, board(a, moved, link).elements);
    expect(points.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < points.length; i++) {
      const horizontal = Math.abs(points[i].y - points[i - 1].y) < 0.5;
      const vertical = Math.abs(points[i].x - points[i - 1].x) < 0.5;
      expect(horizontal || vertical).toBe(true);
    }
  });

  it('builds elbow routes for every pairing of sides without diagonals', () => {
    const sides = ['top', 'right', 'bottom', 'left'] as const;
    for (const from of sides) {
      for (const to of sides) {
        const route = elbowRoute({ x: 0, y: 0 }, from, { x: 170, y: -90 }, to);
        for (let i = 1; i < route.length; i++) {
          const straight = Math.abs(route[i].y - route[i - 1].y) < 0.5 || Math.abs(route[i].x - route[i - 1].x) < 0.5;
          expect(straight, `${from} → ${to}`).toBe(true);
        }
        expect(route[0]).toEqual({ x: 0, y: 0 });
        expect(route[route.length - 1]).toEqual({ x: 170, y: -90 });
      }
    }
  });

  it('meet ellipses on their outline, not their bounding box', () => {
    const circle = createShape('ellipse', 0, 0, 100, 100);
    const far = rect(300, 300, 50, 50);
    const link = createLine(0, 0, 0, 0, { start: { id: circle.id, side: 'auto' }, end: { id: far.id, side: 'auto' } });
    const { start } = resolveLine(link, board(circle, far, link).elements);
    const distance = Math.hypot(start.x - 50, start.y - 50);
    expect(distance).toBeGreaterThan(50);
    expect(distance).toBeLessThan(56);
  });

  it('attach where they are dropped', () => {
    const elements = [a, b];
    expect(bindingAt({ x: 50, y: 30 }, elements, 6, hitsBoxElement)).toEqual({ id: a.id, side: 'auto' });
    expect(bindingAt({ x: 100, y: 30 }, elements, 6, hitsBoxElement)).toEqual({ id: a.id, side: 'right' });
    expect(bindingAt({ x: 200, y: 30 }, elements, 6, hitsBoxElement)).toBeNull();
  });

  it('expose a path, a midpoint for the label, and end directions for arrowheads', () => {
    const link = createLine(0, 0, 200, 0, { endHead: 'arrow' });
    const resolved = resolveLine(link, {});
    expect(linePath(resolved)).toBe('M0 0L200 0');
    expect(midpoint(resolved)).toEqual({ x: 100, y: 0 });
    expect(endAngle(resolved, 'end')).toBe(0);
    expect(Math.abs(endAngle(resolved, 'start'))).toBe(180);
    const curve = createLine(0, 0, 200, 100, { routing: 'curve' });
    expect(linePath(resolveLine(curve, {}))).toMatch(/^M0 0C/);
  });

  it('ignore attachments to missing objects instead of failing', () => {
    const link = createLine(10, 20, 110, 20, { start: { id: 'gone', side: 'auto' }, end: null });
    const resolved = resolveLine(link, {});
    expect(resolved.start).toEqual({ x: 10, y: 20 });
    expect(resolved.end).toEqual({ x: 110, y: 20 });
  });
});

describe('text layout', () => {
  it('wraps to a width, keeps explicit breaks and splits very long words', () => {
    const font = '500 14px sans';
    expect(wrapText('one two three', 64, font)).toEqual(['one two', 'three']);
    expect(wrapText('a\n\nb', 200, font)).toEqual(['a', '', 'b']);
    expect(wrapText('abcdefghijkl', 32, font)).toEqual(['abcd', 'efgh', 'ijkl']);
    expect(wrapText('', 100, font)).toEqual(['']);
  });

  it('centres a label inside its shape', () => {
    const shape = rect(0, 0, 200, 100, 'Hello') as ShapeElement;
    const { text } = shapeLayout(shape);
    expect(text.anchor).toBe('middle');
    expect(text.lines).toHaveLength(1);
    expect(text.lines[0].x).toBe(100);
    expect(text.lines[0].y).toBe(50);
  });

  it('sizes text objects to their content and grows cards to fit', () => {
    const text = createText(0, 0, 'Hello world');
    expect(text.w).toBe(11 * 8 + 10);
    const wrapped = fitElement({ ...text, autoWidth: false, w: 60 });
    expect(wrapped.h).toBeGreaterThan(text.h);
    const card = createCard('info', 0, 0, 'Title\n' + 'word '.repeat(60), { w: 200 });
    expect(card.h).toBeGreaterThanOrEqual(Math.ceil(cardLayout(card).contentHeight));
    const code = createCard('code', 0, 0, 'a\nb\nc\nd');
    expect(code.h).toBeGreaterThan(30 + 4 * 19);
  });
});

describe('shapes and colours', () => {
  it('draws a closed outline for every registered shape', () => {
    const ids = allShapes().map((s) => s.id);
    for (const id of ['rect', 'rounded', 'ellipse', 'diamond', 'pill', 'parallelogram', 'cylinder', 'document', 'hexagon', 'subprocess', 'cloud', 'sticky']) {
      expect(ids).toContain(id);
    }
    for (const shape of allShapes()) {
      const d = shape.path(160, 90);
      expect(d.startsWith('M'), shape.id).toBe(true);
      expect(d.endsWith('Z'), shape.id).toBe(true);
      expect(d).not.toMatch(/NaN|undefined|Infinity/);
      expect(shape.path(0, 0)).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  it('falls back to a rectangle for unknown shapes, and accepts new ones', () => {
    expect(shapeDef('does-not-exist').id).toBe('rect');
    registerShape({ id: 'star', name: 'Star', path: (w, h) => `M0 0H${w}V${h}Z` });
    expect(shapeDef('star').name).toBe('Star');
  });

  it('resolves theme-aware colours against the canvas, not the app theme', () => {
    const dark = boardTheme('dark', 'default');
    const light = boardTheme('light', 'default');
    expect(resolveColor('ink', dark)).not.toBe(resolveColor('ink', light));
    expect(resolveColor('none', dark)).toBe('none');
    expect(resolveColor('#123456', dark)).toBe('#123456');
    // A white canvas in the dark theme still gets dark ink.
    expect(boardTheme('dark', '#ffffff').ink).toBe(light.ink);
  });

  it('simplifies and smooths freehand strokes', () => {
    const noisy = [0, 0, 10, 0.2, 20, -0.1, 30, 0.1, 40, 0, 40, 40];
    expect(simplify(noisy, 1)).toEqual([0, 0, 40, 0, 40, 40]);
    expect(smoothPath([0, 0, 10, 10, 20, 0])).toMatch(/^M0 0Q10 10/);
    expect(smoothPath([])).toBe('');
    expect(normBox(10, 10, -5, -5)).toEqual({ x: 5, y: 5, w: 5, h: 5 });
  });
});

describe('undo history', () => {
  it('walks back and forward through states', () => {
    const id = 'history-test';
    history.clearHistory(id);
    const s0 = emptyBoard();
    const s1 = ops.addElements(s0, [rect(0, 0)]);
    const s2 = ops.addElements(s1, [rect(200, 0)]);
    history.record(id, s0);
    history.record(id, s1);
    expect(history.canUndo(id)).toBe(true);
    expect(history.canRedo(id)).toBe(false);

    expect(history.undo(id, s2)).toBe(s1);
    expect(history.undo(id, s1)).toBe(s0);
    expect(history.undo(id, s0)).toBeNull();
    expect(history.redo(id, s0)).toBe(s1);
    expect(history.redo(id, s1)).toBe(s2);
    expect(history.redo(id, s2)).toBeNull();
  });

  it('drops the redo branch after a new change', () => {
    const id = 'history-branch';
    history.clearHistory(id);
    const s0 = emptyBoard();
    const s1 = ops.addElements(s0, [rect(0, 0)]);
    history.record(id, s0);
    history.undo(id, s1);
    expect(history.canRedo(id)).toBe(true);
    history.record(id, s0);
    expect(history.canRedo(id)).toBe(false);
  });
});
