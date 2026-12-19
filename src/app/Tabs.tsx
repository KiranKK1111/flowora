import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { activate, closeDoc, moveTab, renameDoc, saveDoc, saveDocAs } from '@/documents/actions';
import type { Doc } from '@/documents/types';
import { writeClipboardText } from '@/files/fs';
import { getState, modeOf, useStore, visiblePanes } from '@/state/store';
import { showMenu } from '@/ui/Menu';
import { DocIcon } from './FileIcon';
import { openNewFileMenu } from './NewFileMenu';

async function closeMany(ids: string[]): Promise<void> {
  for (const id of ids) {
    if (!(await closeDoc(id))) return;
  }
}

function Tab({ doc, active, visible }: { doc: Doc; active: boolean; visible: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [renaming, setRenaming] = useState(false);
  const drag = useRef<{ x: number; moved: boolean } | null>(null);
  const canRename = doc.kind === 'board' || !doc.path;

  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button === 1) {
      e.preventDefault();
      void closeDoc(doc.id);
      return;
    }
    if (e.button !== 0 || renaming || (e.target as HTMLElement).closest('.tab-close')) return;
    activate(doc.id);
    drag.current = { x: e.clientX, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  // Dragging a tab past a neighbour's midpoint swaps their places.
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.x) < 8) return;
    d.moved = true;
    const tabs = [...(ref.current?.parentElement?.querySelectorAll<HTMLElement>('.tab') ?? [])];
    const order = getState().order;
    const from = order.indexOf(doc.id);
    const over = tabs.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right;
    });
    if (over === -1 || over === from) return;
    const r = tabs[over].getBoundingClientRect();
    const pastMiddle = over > from ? e.clientX > r.left + r.width / 2 : e.clientX < r.left + r.width / 2;
    if (pastMiddle) moveTab(doc.id, over);
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const { order } = getState();
    showMenu({ x: e.clientX, y: e.clientY }, [
      { label: 'Save', shortcut: 'Ctrl+S', onSelect: () => void saveDoc(doc.id) },
      { label: 'Save as…', shortcut: 'Ctrl+Shift+S', onSelect: () => void saveDocAs(doc.id) },
      { label: 'Rename', disabled: !canRename, onSelect: () => setRenaming(true) },
      ...(doc.kind === 'text' && doc.path
        ? [{ label: 'Copy path', onSelect: () => void writeClipboardText(doc.path!) }]
        : []),
      { separator: true as const },
      { label: 'Close', shortcut: 'Ctrl+W', onSelect: () => void closeDoc(doc.id) },
      { label: 'Close others', disabled: order.length < 2, onSelect: () => void closeMany(order.filter((id) => id !== doc.id)) },
      { label: 'Close all', onSelect: () => void closeMany([...order]) },
    ]);
  };

  return (
    <div
      ref={ref}
      role="tab"
      aria-selected={active}
      className={`tab${active ? ' is-active' : ''}${visible && !active ? ' is-visible' : ''}`}
      data-mode={modeOf(doc)}
      data-doc={doc.id}
      data-dirty={doc.dirty}
      title={doc.kind === 'text' && doc.path ? doc.path : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={() => canRename && setRenaming(true)}
      onContextMenu={onContextMenu}
    >
      <DocIcon doc={doc} />
      {renaming ? (
        <input
          className="tab-rename"
          autoFocus
          defaultValue={doc.name}
          aria-label="Rename"
          onFocus={(e) => e.target.select()}
          onPointerDown={(e) => e.stopPropagation()}
          onBlur={(e) => {
            renameDoc(doc.id, e.target.value);
            setRenaming(false);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') setRenaming(false);
          }}
        />
      ) : (
        <span className="tab-name">{doc.name}</span>
      )}
      <button
        type="button"
        className="tab-close"
        aria-label={`Close ${doc.name}`}
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
          void closeDoc(doc.id);
        }}
      >
        <span className="tab-dot" />
        <X size={13} />
      </button>
    </div>
  );
}

export function Tabs() {
  const order = useStore((s) => s.order);
  const docs = useStore((s) => s.docs);
  const activeId = useStore((s) => s.activeId);
  const panes = useStore(useShallow(visiblePanes));
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    // A vertical wheel scrolls the tab strip sideways.
    const onWheel = (e: WheelEvent) => {
      if (!e.deltaY || e.deltaX) return;
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div className="tabs" role="tablist" aria-label="Open documents">
      <div className="tabs-strip" ref={strip}>
        {order.map((id) => {
          const doc = docs[id];
          return doc ? <Tab key={id} doc={doc} active={id === activeId} visible={id === panes.textId || id === panes.boardId} /> : null;
        })}
      </div>
      <button type="button" className="fo-ib fo-ib-sm tabs-new" aria-label="New file" data-tip="New file" data-tip-key="Ctrl+Alt+N" onClick={(e) => openNewFileMenu(e.currentTarget)}>
        <Plus size={15} />
      </button>
    </div>
  );
}
