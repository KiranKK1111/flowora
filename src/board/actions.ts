/** Store-bound board actions: the bridge between pure `ops` and the app state. */
import { getState, setState } from '@/state/store';
import { useEditorStatus } from '@/editor/status';
import * as history from './history';
import { fitElement } from './layout';
import * as ops from './ops';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  emptyBoard,
  emptyBoardUi,
  type BoardData,
  type BoardElement,
  type BoardUi,
  type Point,
  type Style,
  type Tool,
  type Viewport,
} from './types';

/** A board's visible area, with the space its floating panels cover. */
export interface Frame {
  w: number;
  h: number;
  left?: number;
  top?: number;
  right?: number;
  bottom?: number;
}

/** The centre of the part of the canvas that is not under a panel. */
export function frameCenter(frame: Frame): Point {
  const left = frame.left ?? 0;
  const top = frame.top ?? 0;
  return {
    x: left + (frame.w - left - (frame.right ?? 0)) / 2,
    y: top + (frame.h - top - (frame.bottom ?? 0)) / 2,
  };
}

export const getBoard = (id: string): BoardData => getState().boards[id] ?? emptyBoard();
export const getUi = (id: string): BoardUi => getState().boardUi[id] ?? emptyBoardUi();

function publishHistory(id: string): void {
  if (getState().activeId === id) {
    useEditorStatus.setState({ canUndo: history.canUndo(id), canRedo: history.canRedo(id) });
  }
}

function write(id: string, board: BoardData, ui?: Partial<BoardUi>): void {
  setState((s) => {
    const doc = s.docs[id];
    const changed = s.boards[id] !== board;
    return {
      boards: changed ? { ...s.boards, [id]: board } : s.boards,
      boardUi: ui ? { ...s.boardUi, [id]: { ...(s.boardUi[id] ?? emptyBoardUi()), ...ui } } : s.boardUi,
      docs: changed && doc && !doc.dirty ? { ...s.docs, [id]: { ...doc, dirty: true } } : s.docs,
    };
  });
}

/** Applies a finished change and makes it undoable. */
export function commit(id: string, next: BoardData, ui?: Partial<BoardUi>): void {
  const current = getBoard(id);
  if (next === current) {
    if (ui) patchUi(id, ui);
    return;
  }
  history.record(id, current);
  write(id, next, ui);
  publishHistory(id);
}

/** Applies an in-progress change (a drag). Call `finishGesture` when it ends. */
export function transient(id: string, next: BoardData, ui?: Partial<BoardUi>): void {
  write(id, next, ui);
}

/** Ends a drag that started from `before`, turning it into one undo step. */
export function finishGesture(id: string, before: BoardData): void {
  if (getBoard(id) === before) return;
  history.record(id, before);
  publishHistory(id);
}

/** Abandons a drag and puts the board back as it was. */
export function cancelGesture(id: string, before: BoardData): void {
  if (getBoard(id) !== before) write(id, before);
}

function keepExisting(board: BoardData, ids: string[]): string[] {
  return ids.filter((sel) => board.elements[sel]);
}

export function undoBoard(id: string): void {
  const previous = history.undo(id, getBoard(id));
  if (!previous) return;
  write(id, previous, { selected: keepExisting(previous, getUi(id).selected), editingId: null });
  publishHistory(id);
}

export function redoBoard(id: string): void {
  const next = history.redo(id, getBoard(id));
  if (!next) return;
  write(id, next, { selected: keepExisting(next, getUi(id).selected), editingId: null });
  publishHistory(id);
}

export function patchUi(id: string, patch: Partial<BoardUi>): void {
  setState((s) => ({ boardUi: { ...s.boardUi, [id]: { ...(s.boardUi[id] ?? emptyBoardUi()), ...patch } } }));
}

export function select(id: string, ids: string[]): void {
  const current = getUi(id).selected;
  if (current.length === ids.length && current.every((v, i) => v === ids[i])) return;
  patchUi(id, { selected: ids });
}

export function setTool(tool: Tool): void {
  if (getState().tool !== tool) setState({ tool });
}

/* ── view ──────────────────────────────────────────────────────────────── */

export const clampZoom = (zoom: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

export function setView(id: string, view: Viewport): void {
  patchUi(id, { view });
}

/** Zooms around a screen point (relative to the canvas) so that point stays put. */
export function zoomAt(id: string, zoom: number, anchor: Point): void {
  const { view } = getUi(id);
  const next = clampZoom(zoom);
  if (next === view.zoom) return;
  const wx = (anchor.x - view.x) / view.zoom;
  const wy = (anchor.y - view.y) / view.zoom;
  setView(id, { zoom: next, x: anchor.x - wx * next, y: anchor.y - wy * next });
}

const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];

export function zoomStep(id: string, direction: 1 | -1, viewport: Frame): void {
  const { zoom } = getUi(id).view;
  const next =
    direction > 0
      ? (ZOOM_STEPS.find((z) => z > zoom + 0.001) ?? MAX_ZOOM)
      : ([...ZOOM_STEPS].reverse().find((z) => z < zoom - 0.001) ?? MIN_ZOOM);
  zoomAt(id, next, frameCenter(viewport));
}

export function zoomToFit(id: string, viewport: Frame, ids?: string[]): void {
  const board = getBoard(id);
  const box = ops.boundsOf(board, ids ?? board.order);
  if (!box || !viewport.w || !viewport.h) {
    setView(id, { x: 0, y: 0, zoom: 1 });
    return;
  }
  const pad = 48;
  const availW = viewport.w - (viewport.left ?? 0) - (viewport.right ?? 0) - pad * 2;
  const availH = viewport.h - (viewport.top ?? 0) - (viewport.bottom ?? 0) - pad * 2;
  const zoom = clampZoom(Math.min(availW / Math.max(box.w, 1), availH / Math.max(box.h, 1), 1.25));
  const centre = frameCenter(viewport);
  setView(id, {
    zoom,
    x: centre.x - (box.x + box.w / 2) * zoom,
    y: centre.y - (box.y + box.h / 2) * zoom,
  });
}

/** Pans (and only if it must, zooms out) so the given elements sit inside the visible area. */
export function reveal(id: string, ids: string[], viewport: Frame): void {
  const box = ops.boundsOf(getBoard(id), ids);
  if (!box) return;
  const { view } = getUi(id);
  const pad = 24;
  const left = (viewport.left ?? 0) + pad;
  const top = (viewport.top ?? 0) + pad;
  const right = viewport.w - (viewport.right ?? 0) - pad;
  const bottom = viewport.h - (viewport.bottom ?? 0) - pad;
  if (box.w * view.zoom > right - left || box.h * view.zoom > bottom - top) {
    zoomToFit(id, viewport, ids);
    return;
  }
  const x1 = box.x * view.zoom + view.x;
  const y1 = box.y * view.zoom + view.y;
  const x2 = x1 + box.w * view.zoom;
  const y2 = y1 + box.h * view.zoom;
  const dx = x1 < left ? left - x1 : x2 > right ? right - x2 : 0;
  const dy = y1 < top ? top - y1 : y2 > bottom ? bottom - y2 : 0;
  if (dx || dy) setView(id, { ...view, x: view.x + dx, y: view.y + dy });
}

/* ── editing ───────────────────────────────────────────────────────────── */

export function deleteSelection(id: string): void {
  const { selected } = getUi(id);
  if (!selected.length) return;
  commit(id, ops.removeElements(getBoard(id), selected), { selected: [], editingId: null });
}

export function selectAll(id: string): void {
  select(id, [...getBoard(id).order]);
}

let clipboard: BoardElement[] = [];
let pasteCount = 0;

export function copySelection(id: string): boolean {
  const { selected } = getUi(id);
  if (!selected.length) return false;
  clipboard = ops.copyElements(getBoard(id), selected);
  pasteCount = 0;
  return true;
}

export function cutSelection(id: string): void {
  if (copySelection(id)) deleteSelection(id);
}

export const hasClipboard = (): boolean => clipboard.length > 0;

/** Pastes at a world point, or stepped away from the original when none is given. */
export function paste(id: string, at?: Point): void {
  if (!clipboard.length) return;
  const board = getBoard(id);
  if (at) {
    const result = ops.insertCentered(board, clipboard, at);
    commit(id, result.board, { selected: result.ids });
    return;
  }
  pasteCount += 1;
  const clones = ops.cloneElements(clipboard, 24 * pasteCount, 24 * pasteCount);
  commit(id, ops.addElements(board, clones), { selected: clones.map((c) => c.id) });
}

export function duplicateSelection(id: string): void {
  const { selected } = getUi(id);
  if (!selected.length) return;
  const result = ops.duplicate(getBoard(id), selected);
  commit(id, result.board, { selected: result.ids });
}

export function groupSelection(id: string): void {
  const { selected } = getUi(id);
  commit(id, ops.group(getBoard(id), selected));
}

export function ungroupSelection(id: string): void {
  const { selected } = getUi(id);
  commit(id, ops.ungroup(getBoard(id), selected));
}

export function reorderSelection(id: string, move: ops.OrderMove): void {
  commit(id, ops.reorder(getBoard(id), getUi(id).selected, move));
}

export function alignSelection(id: string, mode: ops.AlignMode): void {
  commit(id, ops.align(getBoard(id), getUi(id).selected, mode));
}

export function nudgeSelection(id: string, dx: number, dy: number): void {
  const { selected } = getUi(id);
  if (selected.length) commit(id, ops.translate(getBoard(id), selected, dx, dy));
}

/** Changes style on the selection and remembers it for the next element drawn. */
export function styleSelection(id: string, patch: Partial<Style>): void {
  setState((s) => ({ toolStyle: { ...s.toolStyle, ...patch } }));
  const { selected } = getUi(id);
  if (!selected.length) return;
  commit(
    id,
    ops.patchElements(getBoard(id), selected, (el) => fitElement({ ...el, style: { ...el.style, ...patch } })),
  );
}

export function patchSelection(id: string, patch: (el: BoardElement) => BoardElement): void {
  commit(id, ops.patchElements(getBoard(id), getUi(id).selected, patch));
}

export function setBoardOption(id: string, patch: Partial<Pick<BoardData, 'background' | 'grid' | 'snap'>>): void {
  commit(id, { ...getBoard(id), ...patch });
}

/** Adds elements centred on a point and selects them. */
export function insertElements(id: string, elements: BoardElement[], at: Point): string[] {
  const result = ops.insertCentered(getBoard(id), elements, at);
  commit(id, result.board, { selected: result.ids });
  return result.ids;
}

/** The world point at the centre of a board's visible area. */
export function viewCenter(id: string, viewport: Frame): Point {
  const { view } = getUi(id);
  const centre = frameCenter(viewport);
  return { x: (centre.x - view.x) / view.zoom, y: (centre.y - view.y) / view.zoom };
}

/* ── text editing ──────────────────────────────────────────────────────── */

/** The board as it was before each in-progress text edit, for a single undo step. */
const editSessions = new Map<string, BoardData>();

/**
 * Opens the inline text editor on an element. Pass `before` when the element
 * was just created for this edit, so that undo removes it in one step.
 */
export function beginTextEdit(id: string, target: string, before: BoardData = getBoard(id)): void {
  editSessions.set(id, before);
  patchUi(id, { editingId: target, selected: [target] });
}

/** Finishes text editing: stores the text, or removes an element left empty. */
export function endTextEdit(id: string, text: string): void {
  const target = getUi(id).editingId;
  const before = editSessions.get(id) ?? getBoard(id);
  editSessions.delete(id);
  if (!target) return;
  const board = getBoard(id);
  const el = board.elements[target];
  if (!el) {
    patchUi(id, { editingId: null });
    return;
  }
  const discard = !text.trim() && (el.type === 'text' || (el.type === 'card' && el.variant === 'code'));
  let next = board;
  if (discard) {
    next = before.elements[el.id] ? ops.removeElements(board, [el.id]) : before;
  } else if ('text' in el && el.text !== text) {
    next = ops.patchElements(board, [el.id], (e) => fitElement({ ...e, text } as BoardElement));
  }
  if (next !== before) history.record(id, before);
  write(id, next, { editingId: null, selected: discard ? [] : getUi(id).selected });
  publishHistory(id);
}
