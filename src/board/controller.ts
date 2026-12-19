/**
 * Pointer and keyboard interaction for one board. The controller turns raw
 * events into gestures (move, resize, draw, connect…) and applies them through
 * `actions`. It owns no rendering — transient visuals go through `useOverlay`.
 */
import { create } from 'zustand';
import { getState } from '@/state/store';
import * as actions from './actions';
import { createDraw, createLine, createShape, createSticky, createText } from './factory';
import { boxBounds, boxCenter, hitsBoxElement, normBox, resizeBox, simplify, type Handle } from './geometry';
import { bindingAt, resolveLine } from './lines';
import * as ops from './ops';
import { alignToOthers, snapPoint, snapToGrid, type Guide } from './snapping';
import { DEFAULT_STYLE } from './style';
import type { BoardData, BoardElement, Box, LineElement, Point, Style, Tool, Viewport } from './types';

export interface OverlayState {
  boardId: string | null;
  marquee: Box | null;
  guides: Guide[];
  /** Element a connector end would attach to if released now. */
  bindTarget: string | null;
  /** Elements the eraser has passed over. */
  erasing: string[];
  panning: boolean;
  spaceHeld: boolean;
}

const idleOverlay: OverlayState = {
  boardId: null,
  marquee: null,
  guides: [],
  bindTarget: null,
  erasing: [],
  panning: false,
  spaceHeld: false,
};

export const useOverlay = create<OverlayState>()(() => idleOverlay);

type Gesture =
  | { type: 'pan'; startLocal: Point; startView: Viewport }
  | { type: 'marquee'; start: Point; base: string[] }
  | {
      type: 'move';
      start: Point;
      before: BoardData;
      base: BoardData;
      ids: string[];
      box: Box;
      others: Box[];
      moved: boolean;
      clickedUnit: string[];
      wasSelected: boolean;
    }
  | { type: 'resizeOne'; before: BoardData; target: string; handle: Handle }
  | { type: 'resizeMany'; before: BoardData; ids: string[]; from: Box; handle: Handle }
  | { type: 'rotate'; before: BoardData; ids: string[]; pivot: Point; startAngle: number }
  | { type: 'lineEnd'; before: BoardData; target: string; which: 'start' | 'end'; bind: boolean; creating: boolean }
  | { type: 'create'; before: BoardData; target: string; start: Point; moved: boolean }
  | { type: 'draw'; before: BoardData; target: string; points: number[] }
  | { type: 'place'; tool: 'text' | 'sticky'; world: Point }
  | { type: 'erase'; before: BoardData; ids: Set<string> };

const SHAPE_TOOLS: Partial<Record<Tool, { shape: string; w: number; h: number }>> = {
  rect: { shape: 'rect', w: 160, h: 96 },
  rounded: { shape: 'rounded', w: 160, h: 96 },
  ellipse: { shape: 'ellipse', w: 130, h: 130 },
  diamond: { shape: 'diamond', w: 150, h: 120 },
};

const DRAG_THRESHOLD = 3;

export class BoardController {
  private gesture: Gesture | null = null;
  private spaceHeld = false;
  /** Space covered by floating panels, so "fit" and "centre" use what is actually visible. */
  insets = { left: 0, top: 0, right: 0, bottom: 0 };
  private downLocal: Point = { x: 0, y: 0 };

  constructor(
    private readonly id: string,
    private readonly host: () => HTMLElement | null,
  ) {}

  /* ── coordinates ──────────────────────────────────────────────────── */

  private local(e: { clientX: number; clientY: number }): Point {
    const rect = this.host()?.getBoundingClientRect();
    return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
  }

  toWorld(e: { clientX: number; clientY: number }): Point {
    const { view } = actions.getUi(this.id);
    const l = this.local(e);
    return { x: (l.x - view.x) / view.zoom, y: (l.y - view.y) / view.zoom };
  }

  viewportSize(): actions.Frame {
    const rect = this.host()?.getBoundingClientRect();
    return { w: rect?.width ?? 0, h: rect?.height ?? 0, ...this.insets };
  }

  private get board(): BoardData {
    return actions.getBoard(this.id);
  }

  private get zoom(): number {
    return actions.getUi(this.id).view.zoom;
  }

  private overlay(patch: Partial<OverlayState>): void {
    useOverlay.setState({ boardId: this.id, ...patch });
  }

  private toolStyle(extra?: Partial<Style>): Partial<Style> {
    return { ...getState().toolStyle, ...extra };
  }

  /* ── pointer down ─────────────────────────────────────────────────── */

  pointerDown(e: PointerEvent): void {
    const host = this.host();
    if (!host || this.gesture) return;
    // Focusing the canvas commits any open text editor before state is read.
    host.focus({ preventScroll: true });
    const tool = getState().tool;
    const local = this.local(e);
    this.downLocal = local;

    if (e.button === 1 || (e.button === 0 && (tool === 'hand' || this.spaceHeld))) {
      e.preventDefault();
      host.setPointerCapture(e.pointerId);
      this.gesture = { type: 'pan', startLocal: local, startView: actions.getUi(this.id).view };
      this.overlay({ panning: true });
      return;
    }
    if (e.button !== 0) return;
    host.setPointerCapture(e.pointerId);

    const world = this.toWorld(e);
    const board = this.board;
    const tolerance = 6 / this.zoom;
    const snap = board.snap && !e.ctrlKey;

    if (tool === 'select') {
      const handle = (e.target as Element).closest?.('[data-handle]')?.getAttribute('data-handle');
      if (handle) {
        this.startHandle(handle, world);
        return;
      }
      this.startSelect(e, world, tolerance);
      return;
    }

    const shapeTool = SHAPE_TOOLS[tool];
    if (shapeTool) {
      const p = snapPoint(world, snap);
      const el = createShape(shapeTool.shape, p.x, p.y, 1, 1, { style: this.toolStyle() });
      actions.transient(this.id, ops.addElements(board, [el]), { selected: [] });
      this.gesture = { type: 'create', before: board, target: el.id, start: p, moved: false };
      return;
    }

    if (tool === 'sticky' || tool === 'text') {
      // Placed on release: the inline editor must take focus after the click has settled.
      this.gesture = { type: 'place', tool, world };
      return;
    }

    if (tool === 'line' || tool === 'arrow' || tool === 'connector') {
      const bind = tool !== 'line';
      const start = bind ? this.bindingAt(world, board, tolerance, null) : null;
      const p = snapPoint(world, snap && !start);
      const { strokeWidth, stroke, strokeStyle, opacity } = { ...DEFAULT_STYLE, ...getState().toolStyle };
      const line = createLine(p.x, p.y, p.x, p.y, {
        routing: tool === 'connector' ? 'elbow' : 'straight',
        endHead: tool === 'line' ? 'none' : 'arrow',
        start,
        style: { strokeWidth, stroke, strokeStyle, opacity },
      });
      actions.transient(this.id, ops.addElements(board, [line]), { selected: [] });
      this.gesture = { type: 'lineEnd', before: board, target: line.id, which: 'end', bind, creating: true };
      return;
    }

    if (tool === 'draw') {
      const { stroke, opacity } = { ...DEFAULT_STYLE, ...getState().toolStyle };
      const strokeWidth = Math.max(2, getState().toolStyle.strokeWidth ?? 2.5);
      const el = createDraw(world.x, world.y, [0, 0], { stroke, opacity, strokeWidth, fill: 'none' });
      actions.transient(this.id, ops.addElements(board, [el]), { selected: [] });
      this.gesture = { type: 'draw', before: board, target: el.id, points: [world.x, world.y] };
      return;
    }

    if (tool === 'eraser') {
      this.gesture = { type: 'erase', before: board, ids: new Set() };
      this.eraseAt(world, tolerance);
    }
  }

  private startSelect(e: PointerEvent, world: Point, tolerance: number): void {
    const board = this.board;
    const ui = actions.getUi(this.id);
    const hit = ops.hitTest(board, world, tolerance);
    if (!hit) {
      if (!e.shiftKey) actions.select(this.id, []);
      this.gesture = { type: 'marquee', start: world, base: e.shiftKey ? ui.selected : [] };
      return;
    }
    const unit = ops.withGroups(board, [hit]);
    const wasSelected = ui.selected.includes(hit);
    let selection = ui.selected;
    if (e.shiftKey) {
      selection = wasSelected ? selection.filter((s) => !unit.includes(s)) : [...new Set([...selection, ...unit])];
      actions.select(this.id, selection);
      if (wasSelected) return;
    } else if (!wasSelected) {
      selection = unit;
      actions.select(this.id, selection);
    }
    const moving = new Set(selection);
    const others: Box[] = [];
    for (const id of board.order) {
      const el = board.elements[id];
      if (el && !moving.has(id) && el.type !== 'line' && others.length < 240) others.push(boxBounds(el));
    }
    this.gesture = {
      type: 'move',
      start: world,
      before: board,
      base: board,
      ids: selection,
      box: ops.boundsOf(board, selection.filter((s) => board.elements[s]?.type !== 'line')) ?? ops.boundsOf(board, selection)!,
      others,
      moved: false,
      clickedUnit: unit,
      wasSelected,
    };
  }

  private startHandle(handle: string, world: Point): void {
    const board = this.board;
    const ids = actions.getUi(this.id).selected.filter((s) => board.elements[s]);
    if (!ids.length) return;
    if (handle === 'line-start' || handle === 'line-end') {
      const line = board.elements[ids[0]];
      if (line?.type !== 'line') return;
      this.gesture = {
        type: 'lineEnd',
        before: board,
        target: line.id,
        which: handle === 'line-start' ? 'start' : 'end',
        bind: true,
        creating: false,
      };
      return;
    }
    const box = ops.boundsOf(board, ids);
    if (!box) return;
    if (handle === 'rotate') {
      const single = ids.length === 1 ? board.elements[ids[0]] : null;
      const pivot = single && single.type !== 'line' ? { x: single.x + single.w / 2, y: single.y + single.h / 2 } : boxCenter(box);
      this.gesture = {
        type: 'rotate',
        before: board,
        ids,
        pivot,
        startAngle: Math.atan2(world.y - pivot.y, world.x - pivot.x),
      };
      return;
    }
    if (ids.length === 1 && board.elements[ids[0]].type !== 'line') {
      this.gesture = { type: 'resizeOne', before: board, target: ids[0], handle: handle as Handle };
    } else {
      this.gesture = { type: 'resizeMany', before: board, ids, from: box, handle: handle as Handle };
    }
  }

  private createTextAt(world: Point, before: BoardData): void {
    const { fontSize, fontWeight, textColor } = { ...DEFAULT_STYLE, fontSize: 16, ...getState().toolStyle };
    const el = createText(world.x, world.y - (fontSize * 1.38) / 2 - 4, '', { fontSize, fontWeight, textColor });
    actions.transient(this.id, ops.addElements(before, [el]));
    actions.beginTextEdit(this.id, el.id, before);
  }

  private bindingAt(world: Point, board: BoardData, tolerance: number, exclude: string | null) {
    const candidates = board.order
      .map((id) => board.elements[id])
      .filter((el): el is BoardElement => !!el && el.id !== exclude);
    return bindingAt(world, candidates, tolerance, hitsBoxElement);
  }

  private eraseAt(world: Point, tolerance: number): void {
    const g = this.gesture;
    if (g?.type !== 'erase') return;
    const hit = ops.hitTest(g.before, world, tolerance);
    if (!hit || g.ids.has(hit)) return;
    for (const id of ops.withGroups(g.before, [hit])) g.ids.add(id);
    this.overlay({ erasing: [...g.ids] });
  }

  /* ── pointer move ─────────────────────────────────────────────────── */

  private pendingMove: PointerEvent | null = null;
  private frame = 0;

  /**
   * Pointer moves can arrive several times per frame. Everything except
   * freehand drawing only needs the latest one, so moves are applied once per
   * animation frame.
   */
  pointerMove(e: PointerEvent): void {
    if (!this.gesture) return;
    if (this.gesture.type === 'draw') {
      this.applyMove(e);
      return;
    }
    this.pendingMove = e;
    if (!this.frame) this.frame = requestAnimationFrame(() => this.flushMove());
  }

  private flushMove(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    const e = this.pendingMove;
    this.pendingMove = null;
    if (e) this.applyMove(e);
  }

  private applyMove(e: PointerEvent): void {
    const g = this.gesture;
    if (!g) return;
    const world = this.toWorld(e);
    const zoom = this.zoom;
    const tolerance = 6 / zoom;

    switch (g.type) {
      case 'pan': {
        const l = this.local(e);
        actions.setView(this.id, {
          ...g.startView,
          x: g.startView.x + l.x - g.startLocal.x,
          y: g.startView.y + l.y - g.startLocal.y,
        });
        return;
      }
      case 'marquee': {
        const box = normBox(g.start.x, g.start.y, world.x - g.start.x, world.y - g.start.y);
        const inside = ops.withGroups(this.board, ops.elementsInBox(this.board, box));
        actions.select(this.id, [...new Set([...g.base, ...inside])]);
        this.overlay({ marquee: box });
        return;
      }
      case 'move': {
        const l = this.local(e);
        if (!g.moved) {
          if (Math.hypot(l.x - this.downLocal.x, l.y - this.downLocal.y) < DRAG_THRESHOLD) return;
          g.moved = true;
          if (e.altKey) {
            // Alt-drag leaves the originals behind and moves a copy.
            const copy = ops.duplicate(g.before, g.ids, 0, 0);
            g.base = copy.board;
            g.ids = copy.ids;
            actions.select(this.id, copy.ids);
          }
        }
        let dx = world.x - g.start.x;
        let dy = world.y - g.start.y;
        if (e.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        let guides: Guide[] = [];
        if (g.base.snap && !e.ctrlKey) {
          dx += snapToGrid(g.box.x + dx) - (g.box.x + dx);
          dy += snapToGrid(g.box.y + dy) - (g.box.y + dy);
        } else if (!e.ctrlKey) {
          const snapped = alignToOthers({ ...g.box, x: g.box.x + dx, y: g.box.y + dy }, g.others, 6 / zoom);
          dx += snapped.dx;
          dy += snapped.dy;
          guides = snapped.guides;
        }
        actions.transient(this.id, ops.translate(g.base, g.ids, dx, dy));
        this.overlay({ guides });
        return;
      }
      case 'resizeOne': {
        const el = g.before.elements[g.target];
        if (!el) return;
        const p = snapPoint(world, g.before.snap && !e.ctrlKey && !el.angle);
        const box = resizeBox(normBox(el.x, el.y, el.w, el.h), el.angle, g.handle, p, {
          keepAspect: e.shiftKey,
          minSize: 12,
        });
        actions.transient(this.id, ops.patchElements(g.before, [g.target], (target) => ops.applyBox(target, box)));
        return;
      }
      case 'resizeMany': {
        const p = snapPoint(world, g.before.snap && !e.ctrlKey);
        const to = resizeBox(g.from, 0, g.handle, p, { keepAspect: true, minSize: 16 });
        actions.transient(this.id, ops.scaleElements(g.before, g.ids, g.from, to));
        return;
      }
      case 'rotate': {
        const angle = Math.atan2(world.y - g.pivot.y, world.x - g.pivot.x);
        let delta = ((angle - g.startAngle) * 180) / Math.PI;
        const single = g.ids.length === 1 ? g.before.elements[g.ids[0]] : null;
        if (e.shiftKey) {
          const baseAngle = single ? single.angle : 0;
          delta = Math.round((baseAngle + delta) / 15) * 15 - baseAngle;
        }
        actions.transient(this.id, ops.rotateElements(g.before, g.ids, g.pivot, delta));
        return;
      }
      case 'lineEnd': {
        const current = this.board.elements[g.target];
        if (current?.type !== 'line') return;
        const binding = g.bind && !e.ctrlKey ? this.bindingAt(world, this.board, tolerance, g.target) : null;
        // A line cannot attach both ends to the same element.
        const otherBinding = g.which === 'start' ? current.end : current.start;
        const usable = binding && binding.id !== otherBinding?.id ? binding : null;
        let p = snapPoint(world, this.board.snap && !e.ctrlKey && !usable);
        const resolved = resolveLine(current, this.board.elements);
        const fixed = g.which === 'start' ? resolved.end : resolved.start;
        if (e.shiftKey && !usable) {
          // Constrain to 45° steps around the other end.
          const angle = Math.round(Math.atan2(p.y - fixed.y, p.x - fixed.x) / (Math.PI / 4)) * (Math.PI / 4);
          const len = Math.hypot(p.x - fixed.x, p.y - fixed.y);
          p = { x: fixed.x + Math.cos(angle) * len, y: fixed.y + Math.sin(angle) * len };
        }
        const next: LineElement =
          g.which === 'start'
            ? { ...current, x: p.x, y: p.y, w: fixed.x - p.x, h: fixed.y - p.y, start: usable }
            : { ...current, x: fixed.x, y: fixed.y, w: p.x - fixed.x, h: p.y - fixed.y, end: usable };
        actions.transient(this.id, ops.patchElements(this.board, [g.target], () => next));
        this.overlay({ bindTarget: usable?.id ?? null });
        return;
      }
      case 'create': {
        const p = snapPoint(world, g.before.snap && !e.ctrlKey);
        let w = p.x - g.start.x;
        let h = p.y - g.start.y;
        if (!g.moved && Math.hypot(w, h) * zoom < DRAG_THRESHOLD) return;
        g.moved = true;
        if (e.shiftKey) {
          const side = Math.max(Math.abs(w), Math.abs(h));
          w = Math.sign(w || 1) * side;
          h = Math.sign(h || 1) * side;
        }
        const box = normBox(g.start.x, g.start.y, w, h);
        actions.transient(
          this.id,
          ops.patchElements(this.board, [g.target], (el) => ({ ...el, ...box, w: Math.max(1, box.w), h: Math.max(1, box.h) })),
        );
        return;
      }
      case 'draw': {
        const n = g.points.length;
        if (Math.hypot(world.x - g.points[n - 2], world.y - g.points[n - 1]) * zoom < 1.5) return;
        g.points.push(world.x, world.y);
        this.applyDraw(g.target, g.points);
        return;
      }
      case 'erase':
        this.eraseAt(world, tolerance);
        return;
      case 'place':
        return;
    }
  }

  /** Rebuilds a freehand element from absolute points. */
  private applyDraw(target: string, absolute: number[]): void {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < absolute.length; i += 2) {
      minX = Math.min(minX, absolute[i]);
      maxX = Math.max(maxX, absolute[i]);
      minY = Math.min(minY, absolute[i + 1]);
      maxY = Math.max(maxY, absolute[i + 1]);
    }
    const points = absolute.map((v, i) => Math.round((v - (i % 2 === 0 ? minX : minY)) * 10) / 10);
    actions.transient(
      this.id,
      ops.patchElements(this.board, [target], (el) =>
        el.type === 'draw' ? { ...el, x: minX, y: minY, w: maxX - minX, h: maxY - minY, points } : el,
      ),
    );
  }

  /* ── pointer up ───────────────────────────────────────────────────── */

  pointerUp(e: PointerEvent): void {
    this.flushMove();
    const g = this.gesture;
    this.gesture = null;
    const host = this.host();
    if (host?.hasPointerCapture(e.pointerId)) host.releasePointerCapture(e.pointerId);
    if (!g) return;
    useOverlay.setState({ marquee: null, guides: [], bindTarget: null, erasing: [], panning: false });

    switch (g.type) {
      case 'pan':
      case 'marquee':
        return;
      case 'move':
        if (!g.moved) {
          // A plain click on one item of a larger selection narrows the selection to it.
          if (!e.shiftKey && g.wasSelected && g.ids.length > g.clickedUnit.length) {
            actions.select(this.id, g.clickedUnit);
          }
          return;
        }
        actions.finishGesture(this.id, g.before);
        return;
      case 'resizeOne':
      case 'resizeMany':
      case 'rotate':
        actions.finishGesture(this.id, g.before);
        return;
      case 'lineEnd': {
        const line = this.board.elements[g.target];
        if (g.creating) {
          const resolved = line?.type === 'line' ? resolveLine(line, this.board.elements) : null;
          const length = resolved ? Math.hypot(resolved.end.x - resolved.start.x, resolved.end.y - resolved.start.y) : 0;
          if (length * this.zoom < 8) {
            actions.cancelGesture(this.id, g.before);
            return;
          }
          actions.setTool('select');
          actions.select(this.id, [g.target]);
        }
        actions.finishGesture(this.id, g.before);
        return;
      }
      case 'create': {
        if (!g.moved) {
          // A click drops a shape at a comfortable default size.
          const size = Object.values(SHAPE_TOOLS).find((s) => {
            const el = this.board.elements[g.target];
            return el?.type === 'shape' && el.shape === s!.shape;
          }) ?? { w: 160, h: 96 };
          actions.transient(
            this.id,
            ops.patchElements(this.board, [g.target], (el) => ({
              ...el,
              x: g.start.x - size.w / 2,
              y: g.start.y - size.h / 2,
              w: size.w,
              h: size.h,
            })),
          );
        }
        actions.setTool('select');
        actions.select(this.id, [g.target]);
        actions.finishGesture(this.id, g.before);
        return;
      }
      case 'draw': {
        const simplified = simplify(g.points, 0.7 / this.zoom);
        this.applyDraw(g.target, simplified);
        actions.finishGesture(this.id, g.before);
        return;
      }
      case 'erase':
        if (g.ids.size) actions.commit(this.id, ops.removeElements(g.before, g.ids), { selected: [] });
        return;
      case 'place': {
        const board = this.board;
        actions.setTool('select');
        if (g.tool === 'sticky') {
          const el = createSticky(g.world.x - 84, g.world.y - 84);
          actions.transient(this.id, ops.addElements(board, [el]));
          actions.beginTextEdit(this.id, el.id, board);
          return;
        }
        const hit = ops.hitTest(board, g.world, 6 / this.zoom);
        const existing = hit ? board.elements[hit] : null;
        if (existing && ops.hasText(existing)) actions.beginTextEdit(this.id, existing.id);
        else this.createTextAt(g.world, board);
        return;
      }
    }
  }

  /** Aborts the gesture in progress (Escape, lost pointer capture). */
  cancel(): boolean {
    this.pendingMove = null;
    const g = this.gesture;
    if (!g) return false;
    this.gesture = null;
    useOverlay.setState({ marquee: null, guides: [], bindTarget: null, erasing: [], panning: false });
    if ('before' in g) actions.cancelGesture(this.id, g.before);
    return true;
  }

  get busy(): boolean {
    return this.gesture !== null;
  }

  /* ── double click, wheel, keys ────────────────────────────────────── */

  doubleClick(e: MouseEvent): void {
    if (getState().tool !== 'select') return;
    const world = this.toWorld(e);
    const board = this.board;
    const hit = ops.hitTest(board, world, 6 / this.zoom);
    const el = hit ? board.elements[hit] : null;
    if (el) {
      if (ops.hasText(el)) actions.beginTextEdit(this.id, el.id);
      return;
    }
    this.createTextAt(world, board);
  }

  wheel(e: WheelEvent): void {
    e.preventDefault();
    const { view } = actions.getUi(this.id);
    if (e.ctrlKey || e.metaKey) {
      // Trackpad pinches arrive as small ctrl+wheel deltas; mouse wheels as large ones.
      const intensity = Math.abs(e.deltaY) < 40 ? 0.012 : 0.0022;
      actions.zoomAt(this.id, view.zoom * Math.exp(-e.deltaY * intensity), this.local(e));
      return;
    }
    const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
    actions.setView(this.id, { ...view, x: view.x - dx, y: view.y - dy });
  }

  setSpace(held: boolean): void {
    if (this.spaceHeld === held) return;
    this.spaceHeld = held;
    this.overlay({ spaceHeld: held });
  }
}
