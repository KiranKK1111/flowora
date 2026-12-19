import { memo } from 'react';
import { corners, sideAnchor } from './geometry';
import { resolveLine } from './lines';
import { boundsOf } from './ops';
import type { OverlayState } from './controller';
import type { BoardData, BoardElement, BoardUi, Box, Point, Side } from './types';

const HANDLE_DIRECTIONS: Record<string, number> = { n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315 };
const CURSORS = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'];
/** Above this many selected objects only the overall frame is drawn. */
const MAX_OUTLINES = 80;
const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

function cursorFor(handle: string, angle: number): string {
  const a = (((HANDLE_DIRECTIONS[handle] + angle) % 180) + 180) % 180;
  return CURSORS[Math.round(a / 45) % 4];
}

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function Corner({ at, handle, angle }: { at: Point; handle: string; angle: number }) {
  return (
    <rect
      className="sel-handle"
      data-handle={handle}
      x={at.x - 4.5}
      y={at.y - 4.5}
      width={9}
      height={9}
      rx={2.5}
      style={{ cursor: cursorFor(handle, angle) }}
      transform={angle ? `rotate(${angle} ${at.x} ${at.y})` : undefined}
    />
  );
}

function Edge({ a, b, handle, angle }: { a: Point; b: Point; handle: string; angle: number }) {
  return <line className="sel-edge" data-handle={handle} x1={a.x} y1={a.y} x2={b.x} y2={b.y} style={{ cursor: cursorFor(handle, angle) }} />;
}

function RotateHandle({ top, center }: { top: Point; center: Point }) {
  const dx = top.x - center.x;
  const dy = top.y - center.y;
  const len = Math.hypot(dx, dy) || 1;
  const at = { x: top.x + (dx / len) * 22, y: top.y + (dy / len) * 22 };
  return (
    <>
      <line className="sel-stem" x1={top.x} y1={top.y} x2={at.x} y2={at.y} />
      <circle className="sel-handle sel-rotate" data-handle="rotate" cx={at.x} cy={at.y} r={5} />
    </>
  );
}

interface Props {
  board: BoardData;
  ui: BoardUi;
  overlay: OverlayState | null;
}

/** Selection outlines, handles, marquee and guides — drawn in screen space so they never scale. */
export const SelectionLayer = memo(function SelectionLayer({ board, ui, overlay }: Props) {
  const { view } = ui;
  const S = (p: Point): Point => ({ x: p.x * view.zoom + view.x, y: p.y * view.zoom + view.y });
  const SB = (b: Box): Box => ({ x: b.x * view.zoom + view.x, y: b.y * view.zoom + view.y, w: b.w * view.zoom, h: b.h * view.zoom });
  const selected = ui.selected.map((id) => board.elements[id]).filter((el): el is BoardElement => !!el);
  const editing = !!ui.editingId;
  const single = selected.length === 1 ? selected[0] : null;
  const bindTarget = overlay?.bindTarget ? board.elements[overlay.bindTarget] : null;

  const outline = (el: BoardElement) => {
    if (el.type === 'line') return null;
    const pts = corners(el).map(S);
    return <polygon key={el.id} className="sel-outline is-soft" points={pts.map((p) => `${p.x},${p.y}`).join(' ')} />;
  };

  let content = null;
  if (!editing && single) {
    if (single.type === 'line') {
      const line = resolveLine(single, board.elements);
      const a = S(line.start);
      const b = S(line.end);
      content = (
        <>
          <circle className={`sel-handle sel-end ${single.start ? 'is-bound' : ''}`} data-handle="line-start" cx={a.x} cy={a.y} r={5.5} />
          <circle className={`sel-handle sel-end ${single.end ? 'is-bound' : ''}`} data-handle="line-end" cx={b.x} cy={b.y} r={5.5} />
        </>
      );
    } else {
      const [nw, ne, se, sw] = corners(single).map(S);
      const center = S({ x: single.x + single.w / 2, y: single.y + single.h / 2 });
      const widthOnly = single.type === 'text';
      const tiny = single.w * view.zoom < 26 || single.h * view.zoom < 26;
      content = (
        <>
          <polygon className="sel-outline" points={[nw, ne, se, sw].map((p) => `${p.x},${p.y}`).join(' ')} />
          <Edge a={ne} b={se} handle="e" angle={single.angle} />
          <Edge a={nw} b={sw} handle="w" angle={single.angle} />
          {!widthOnly && (
            <>
              <Edge a={nw} b={ne} handle="n" angle={single.angle} />
              <Edge a={sw} b={se} handle="s" angle={single.angle} />
              {!tiny && <Corner at={nw} handle="nw" angle={single.angle} />}
              {!tiny && <Corner at={ne} handle="ne" angle={single.angle} />}
              {!tiny && <Corner at={sw} handle="sw" angle={single.angle} />}
              <Corner at={se} handle="se" angle={single.angle} />
            </>
          )}
          {widthOnly && (
            <>
              <Corner at={mid(ne, se)} handle="e" angle={single.angle} />
              <Corner at={mid(nw, sw)} handle="w" angle={single.angle} />
            </>
          )}
          <RotateHandle top={mid(nw, ne)} center={center} />
        </>
      );
    }
  } else if (!editing && selected.length > 1) {
    const world = boundsOf(board, ui.selected);
    if (world) {
      const b = SB(world);
      const nw = { x: b.x - 4, y: b.y - 4 };
      const ne = { x: b.x + b.w + 4, y: b.y - 4 };
      const se = { x: b.x + b.w + 4, y: b.y + b.h + 4 };
      const sw = { x: b.x - 4, y: b.y + b.h + 4 };
      content = (
        <>
          {selected.length <= MAX_OUTLINES && selected.map(outline)}
          <rect className="sel-outline is-group" x={nw.x} y={nw.y} width={b.w + 8} height={b.h + 8} rx={4} />
          <Corner at={nw} handle="nw" angle={0} />
          <Corner at={ne} handle="ne" angle={0} />
          <Corner at={sw} handle="sw" angle={0} />
          <Corner at={se} handle="se" angle={0} />
          <RotateHandle top={mid(nw, ne)} center={{ x: b.x + b.w / 2, y: b.y + b.h / 2 }} />
        </>
      );
    }
  }

  const marquee = overlay?.marquee ? SB(overlay.marquee) : null;

  return (
    <svg className="board-overlay" width="100%" height="100%">
      {content}
      {bindTarget && bindTarget.type !== 'line' && (
        <>
          <polygon className="sel-bind" points={corners(bindTarget).map(S).map((p) => `${p.x},${p.y}`).join(' ')} />
          {SIDES.map((side) => {
            const p = S(sideAnchor(bindTarget, side));
            return <circle key={side} className="sel-anchor" cx={p.x} cy={p.y} r={4} />;
          })}
        </>
      )}
      {overlay?.guides.map((g, i) => {
        const a = S(g.axis === 'v' ? { x: g.position, y: g.from } : { x: g.from, y: g.position });
        const b = S(g.axis === 'v' ? { x: g.position, y: g.to } : { x: g.to, y: g.position });
        return <line key={i} className="sel-guide" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
      })}
      {marquee && <rect className="sel-marquee" x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h} rx={2} />}
    </svg>
  );
});
