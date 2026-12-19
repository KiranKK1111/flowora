import { Suspense, lazy, useRef, type PointerEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { activate } from '@/documents/actions';
import { TextPane } from '@/editor/TextPane';
import { setState, useStore, visiblePanes } from '@/state/store';
import { Tabs } from './Tabs';
import { Welcome } from './Welcome';

// The board engine is only loaded when a board is first shown.
const Board = lazy(() => import('@/board/Board').then((m) => ({ default: m.Board })));

function Pane({ docId, focused, split, children, style }: { docId: string; focused: boolean; split: boolean; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div
      className={`pane${split && focused ? ' is-focused' : ''}`}
      style={style}
      data-pane={docId}
      onPointerDownCapture={() => !focused && activate(docId)}
      onFocusCapture={() => !focused && activate(docId)}
    >
      {children}
    </div>
  );
}

export function Workspace() {
  const { textId, boardId } = useStore(useShallow(visiblePanes));
  const activeId = useStore((s) => s.activeId);
  const ratio = useStore((s) => s.splitRatio);
  const hasDocs = useStore((s) => s.order.length > 0);
  const ready = useStore((s) => s.ready);
  const areaRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const split = !!textId && !!boardId;

  const onDividerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current || !areaRef.current) return;
    const rect = areaRef.current.getBoundingClientRect();
    setState({ splitRatio: Math.min(0.75, Math.max(0.25, (e.clientX - rect.left) / rect.width)) });
  };

  return (
    <main className="workspace">
      {hasDocs && <Tabs />}
      <div className="panes" ref={areaRef}>
        {ready && !textId && !boardId && <Welcome />}
        {textId && (
          <Pane docId={textId} focused={activeId === textId} split={split} style={split ? { flex: `0 0 calc(${ratio * 100}% - 3px)` } : undefined}>
            <TextPane docId={textId} />
          </Pane>
        )}
        {split && (
          <div
            className="pane-divider"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize panes"
            onPointerDown={(e) => {
              dragging.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={onDividerMove}
            onPointerUp={() => (dragging.current = false)}
            onPointerCancel={() => (dragging.current = false)}
            onDoubleClick={() => setState({ splitRatio: 0.5 })}
          />
        )}
        {boardId && (
          <Pane docId={boardId} focused={activeId === boardId} split={split}>
            <Suspense fallback={<div className="pane-loading" />}>
              <Board key={boardId} docId={boardId} />
            </Suspense>
          </Pane>
        )}
      </div>
    </main>
  );
}
