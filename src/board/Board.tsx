import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  BringToFront,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Group,
  Pencil,
  Scissors,
  SendToBack,
  Trash2,
  Ungroup,
} from 'lucide-react';
import { getState, useStore } from '@/state/store';
import { showMenu, type MenuItem } from '@/ui/Menu';
import * as actions from './actions';
import { BoardTextEditor } from './BoardTextEditor';
import { BoardToolbar } from './BoardToolbar';
import { BoardController, useOverlay } from './controller';
import { ElementLayer } from './ElementView';
import * as ops from './ops';
import { registerController } from './registry';
import { SelectionLayer } from './SelectionLayer';
import { boardTheme } from './style';
import { StylePanel } from './StylePanel';
import { clearTextCache } from './text';
import { GRID_SIZE, emptyBoard, emptyBoardUi, type Tool } from './types';
import { ZoomControls } from './ZoomControls';
import { LibraryPanel } from '@/library/LibraryPanel';
import './board.css';

const TOOL_KEYS: Record<string, Tool> = {
  v: 'select',
  h: 'hand',
  p: 'draw',
  r: 'rect',
  u: 'rounded',
  o: 'ellipse',
  d: 'diamond',
  l: 'line',
  a: 'arrow',
  c: 'connector',
  t: 'text',
  s: 'sticky',
  e: 'eraser',
};

const EMPTY_BOARD = emptyBoard();
const EMPTY_UI = emptyBoardUi();

export function Board({ docId }: { docId: string }) {
  const board = useStore((s) => s.boards[docId]) ?? EMPTY_BOARD;
  const ui = useStore((s) => s.boardUi[docId]) ?? EMPTY_UI;
  const tool = useStore((s) => s.tool);
  const appTheme = useStore((s) => s.theme);
  const libraryOpen = useStore((s) => s.settings.libraryOpen);
  const isActive = useStore((s) => s.activeId === docId);
  const overlayState = useOverlay();
  const overlay = overlayState.boardId === docId ? overlayState : null;

  const hostRef = useRef<HTMLDivElement>(null);
  const lastPointer = useRef<{ clientX: number; clientY: number } | null>(null);
  const controller = useMemo(() => new BoardController(docId, () => hostRef.current), [docId]);
  const theme = useMemo(() => boardTheme(appTheme, board.background), [appTheme, board.background]);
  const [narrow, setNarrow] = useState(false);
  const [, setFontEpoch] = useState(0);

  useEffect(() => registerController(docId, controller), [docId, controller]);

  // Text is measured with the real fonts; re-measure once they have loaded.
  useEffect(() => {
    let alive = true;
    void document.fonts?.ready.then(() => {
      if (!alive) return;
      clearTextCache();
      setFontEpoch((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const onWheel = (e: WheelEvent) => controller.wheel(e);
    host.addEventListener('wheel', onWheel, { passive: false });
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 760));
    observer.observe(host);
    return () => {
      host.removeEventListener('wheel', onWheel);
      observer.disconnect();
    };
  }, [controller]);

  // Shortcuts work whenever this board is the active document — not only while
  // the canvas itself has focus — unless the user is typing somewhere.
  useEffect(() => {
    if (!isActive) return;
    const typing = (target: EventTarget | null) =>
      !!(target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable], .cm-editor, dialog, .fo-popover');

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || typing(e.target) || getState().overlay || getState().confirm) return;
      const board = actions.getBoard(docId);
      const ui = actions.getUi(docId);
      if (ui.editingId) return;
      const tool = getState().tool;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const onButton = !!(e.target as HTMLElement).closest?.('button');
      if (onButton && (key === ' ' || key === 'Enter')) return;
      const frame = controller.viewportSize();
      let handled = true;

      if (key === ' ') controller.setSpace(true);
      else if (key === 'Escape') {
        if (!controller.cancel()) {
          if (tool !== 'select') actions.setTool('select');
          else actions.select(docId, []);
        }
      } else if (key === 'Delete' || key === 'Backspace') actions.deleteSelection(docId);
      else if (key === 'Enter' && ui.selected.length === 1) {
        const el = board.elements[ui.selected[0]];
        if (el && ops.hasText(el)) actions.beginTextEdit(docId, el.id);
      } else if (key.startsWith('Arrow') && ui.selected.length) {
        const step = e.shiftKey ? 10 : board.snap ? GRID_SIZE : 1;
        actions.nudgeSelection(
          docId,
          key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0,
          key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0,
        );
      } else if (mod && !e.altKey) {
        if (key === 'a') actions.selectAll(docId);
        else if (key === 'c') actions.copySelection(docId);
        else if (key === 'x') actions.cutSelection(docId);
        else if (key === 'v') actions.paste(docId, lastPointer.current ? controller.toWorld(lastPointer.current) : undefined);
        else if (key === 'd') actions.duplicateSelection(docId);
        else if (key === 'g') e.shiftKey ? actions.ungroupSelection(docId) : actions.groupSelection(docId);
        else if (key === ']') actions.reorderSelection(docId, e.shiftKey ? 'front' : 'forward');
        else if (key === '[') actions.reorderSelection(docId, e.shiftKey ? 'back' : 'backward');
        else if (key === '0') actions.zoomAt(docId, 1, actions.frameCenter(frame));
        else if (key === '=' || key === '+') actions.zoomStep(docId, 1, frame);
        else if (key === '-') actions.zoomStep(docId, -1, frame);
        else handled = false;
      } else if (!mod && !e.altKey && e.shiftKey && (e.code === 'Digit1' || key === '!')) actions.zoomToFit(docId, frame);
      else if (!mod && !e.altKey && !e.shiftKey && TOOL_KEYS[key]) actions.setTool(TOOL_KEYS[key]);
      else handled = false;

      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') controller.setSpace(false);
    };
    // Capture phase: the canvas gets first refusal before app-wide shortcuts.
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      controller.setSpace(false);
    };
  }, [isActive, docId, controller]);

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    if (ui.editingId) return;
    const world = controller.toWorld(e);
    const hit = ops.hitTest(board, world, 6 / ui.view.zoom);
    let selected = ui.selected;
    if (hit && !selected.includes(hit)) {
      selected = ops.withGroups(board, [hit]);
      actions.select(docId, selected);
    } else if (!hit && selected.length) {
      selected = [];
      actions.select(docId, []);
    }
    const some = selected.length > 0;
    const many = selected.length > 1;
    const first = some ? board.elements[selected[0]] : null;
    const items: MenuItem[] = [];
    if (selected.length === 1 && first && ops.hasText(first)) {
      items.push({ label: 'Edit text', icon: <Pencil size={15} />, shortcut: 'Enter', onSelect: () => actions.beginTextEdit(docId, first.id) }, { separator: true });
    }
    items.push(
      { label: 'Cut', icon: <Scissors size={15} />, shortcut: 'Ctrl+X', disabled: !some, onSelect: () => actions.cutSelection(docId) },
      { label: 'Copy', icon: <Copy size={15} />, shortcut: 'Ctrl+C', disabled: !some, onSelect: () => actions.copySelection(docId) },
      { label: 'Paste here', icon: <ClipboardPaste size={15} />, shortcut: 'Ctrl+V', disabled: !actions.hasClipboard(), onSelect: () => actions.paste(docId, world) },
      { label: 'Duplicate', icon: <CopyPlus size={15} />, shortcut: 'Ctrl+D', disabled: !some, onSelect: () => actions.duplicateSelection(docId) },
    );
    if (some) {
      items.push(
        { separator: true },
        { label: 'Bring to front', icon: <BringToFront size={15} />, shortcut: 'Ctrl+Shift+]', onSelect: () => actions.reorderSelection(docId, 'front') },
        { label: 'Bring forward', shortcut: 'Ctrl+]', onSelect: () => actions.reorderSelection(docId, 'forward') },
        { label: 'Send backward', shortcut: 'Ctrl+[', onSelect: () => actions.reorderSelection(docId, 'backward') },
        { label: 'Send to back', icon: <SendToBack size={15} />, shortcut: 'Ctrl+Shift+[', onSelect: () => actions.reorderSelection(docId, 'back') },
      );
    }
    if (many) {
      items.push(
        { separator: true },
        { label: 'Group', icon: <Group size={15} />, shortcut: 'Ctrl+G', onSelect: () => actions.groupSelection(docId) },
      );
    }
    if (some && ops.isGrouped(board, selected)) {
      if (!many) items.push({ separator: true });
      items.push({ label: 'Ungroup', icon: <Ungroup size={15} />, shortcut: 'Ctrl+Shift+G', onSelect: () => actions.ungroupSelection(docId) });
    }
    if (many) {
      items.push(
        { separator: true },
        { heading: 'Align' },
        { label: 'Left edges', icon: <AlignStartVertical size={15} />, onSelect: () => actions.alignSelection(docId, 'left') },
        { label: 'Centers horizontally', icon: <AlignCenterVertical size={15} />, onSelect: () => actions.alignSelection(docId, 'center') },
        { label: 'Right edges', icon: <AlignEndVertical size={15} />, onSelect: () => actions.alignSelection(docId, 'right') },
        { label: 'Top edges', icon: <AlignStartHorizontal size={15} />, onSelect: () => actions.alignSelection(docId, 'top') },
        { label: 'Centers vertically', icon: <AlignCenterHorizontal size={15} />, onSelect: () => actions.alignSelection(docId, 'middle') },
        { label: 'Bottom edges', icon: <AlignEndHorizontal size={15} />, onSelect: () => actions.alignSelection(docId, 'bottom') },
      );
    }
    if (some) {
      items.push({ separator: true }, { label: 'Delete', icon: <Trash2 size={15} />, shortcut: 'Del', danger: true, onSelect: () => actions.deleteSelection(docId) });
    } else {
      items.push(
        { separator: true },
        { label: 'Select all', shortcut: 'Ctrl+A', disabled: !board.order.length, onSelect: () => actions.selectAll(docId) },
        { label: 'Zoom to fit', shortcut: 'Shift+1', disabled: !board.order.length, onSelect: () => actions.zoomToFit(docId, controller.viewportSize()) },
      );
    }
    showMenu({ x: e.clientX, y: e.clientY }, items);
  };

  const { view } = ui;
  // The dot grid is a CSS background: free to pan and zoom, nothing to render.
  const step = GRID_SIZE * view.zoom * (view.zoom < 0.45 ? 5 : 1);
  const grid = board.grid
    ? {
        backgroundImage: `radial-gradient(circle, ${theme.dot} ${Math.max(0.8, Math.min(1.4, view.zoom))}px, transparent ${Math.max(0.8, Math.min(1.4, view.zoom)) + 0.5}px)`,
        backgroundSize: `${step}px ${step}px`,
        backgroundPosition: `${view.x - step / 2}px ${view.y - step / 2}px`,
      }
    : null;
  const editingEl = ui.editingId ? board.elements[ui.editingId] : null;
  // Below ~3 screen pixels text is noise; the threshold moves in steps so zooming does not re-render every frame.
  const hideTextBelow = view.zoom >= 0.4 ? 0 : Math.ceil(3 / view.zoom / 4) * 4;
  const cursor = overlay?.panning ? 'grabbing' : overlay?.spaceHeld || tool === 'hand' ? 'grab' : undefined;
  const showLibrary = libraryOpen && !narrow;
  controller.insets = { left: showLibrary ? 260 : 0, top: 60, right: 0, bottom: 44 };
  const swatchVars = { '--sw-ink': theme.ink, '--sw-surface': theme.surface, '--sw-canvas': theme.background } as CSSProperties;

  return (
    <div className="board" data-mode="board" data-library={showLibrary} style={swatchVars}>
      <div
        ref={hostRef}
        className="board-canvas"
        tabIndex={0}
        role="application"
        aria-label="Board canvas"
        data-tool={tool}
        data-testid="board-canvas"
        style={{ backgroundColor: theme.background, cursor, ...grid }}
        onPointerDown={(e) => controller.pointerDown(e.nativeEvent)}
        onPointerMove={(e) => {
          lastPointer.current = { clientX: e.clientX, clientY: e.clientY };
          controller.pointerMove(e.nativeEvent);
        }}
        onPointerUp={(e) => controller.pointerUp(e.nativeEvent)}
        onPointerCancel={() => controller.cancel()}
        onDoubleClick={(e) => controller.doubleClick(e.nativeEvent)}
        onContextMenu={onContextMenu}
      >
        <svg className="board-svg" width="100%" height="100%">
          <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
            <ElementLayer
              elements={board.elements}
              order={board.order}
              theme={theme}
              editingId={ui.editingId}
              dimmed={overlay?.erasing}
              hideTextBelow={hideTextBelow}
            />
          </g>
        </svg>
        <SelectionLayer board={board} ui={ui} overlay={overlay} />
        {editingEl && <BoardTextEditor key={editingEl.id} boardId={docId} board={board} el={editingEl} view={view} theme={theme} />}
        {!board.order.length && !ui.editingId && (
          <div className="board-empty">
            <p>Pick a tool and draw, or double-click anywhere to type.</p>
            <span>Components and templates give you a head start.</span>
          </div>
        )}
      </div>

      <BoardToolbar docId={docId} libraryOpen={showLibrary} compact={narrow} />
      {showLibrary && <LibraryPanel docId={docId} />}
      <StylePanel docId={docId} board={board} selected={ui.selected} tool={tool} />
      <ZoomControls docId={docId} zoom={view.zoom} grid={board.grid} snap={board.snap} shifted={showLibrary} />
    </div>
  );
}
