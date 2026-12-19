import { useMemo, useRef, useState, type PointerEvent } from 'react';
import { LayoutTemplate } from 'lucide-react';
import * as actions from '@/board/actions';
import { controllerFor, viewportOf } from '@/board/registry';
import { setOverlay } from '@/state/store';
import { Button, Segmented } from '@/ui/controls';
import { CATEGORY_LABELS, allComponents, buildComponent, type ComponentCategory, type ComponentDef } from './components';
import { Thumb } from './Thumb';

function Item({ def, onDrop }: { def: ComponentDef; onDrop: (def: ComponentDef, at: { clientX: number; clientY: number } | null) => void }) {
  const preview = useMemo(() => buildComponent(def), [def]);
  const drag = useRef<{ x: number; y: number; ghost: HTMLElement | null } | null>(null);

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, ghost: null };
  };
  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.ghost && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
      d.ghost = document.createElement('div');
      d.ghost.className = 'library-ghost';
      d.ghost.textContent = def.name;
      document.body.append(d.ghost);
    }
    if (d.ghost) d.ghost.style.transform = `translate(${e.clientX + 12}px, ${e.clientY + 12}px)`;
  };
  const end = (e: PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const dragged = !!d.ghost;
    d.ghost?.remove();
    if (cancelled) return;
    // Hand the keyboard back to the canvas so Enter, Delete and the tool keys act on the new shape.
    e.currentTarget.blur();
    onDrop(def, dragged ? { clientX: e.clientX, clientY: e.clientY } : null);
  };

  return (
    <button
      type="button"
      className="library-item"
      data-component={def.id}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => end(e, false)}
      onPointerCancel={(e) => end(e, true)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onDrop(def, null)}
    >
      <Thumb elements={preview} width={92} height={54} />
      {def.name}
    </button>
  );
}

/** Reusable components: click to add at the centre, or drag onto the canvas. */
export function LibraryPanel({ docId }: { docId: string }) {
  const [category, setCategory] = useState<ComponentCategory>('flowchart');
  const [query, setQuery] = useState('');
  const placed = useRef(0);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allComponents().filter((c) =>
      q ? `${c.name} ${c.keywords ?? ''} ${CATEGORY_LABELS[c.category]}`.toLowerCase().includes(q) : c.category === category,
    );
  }, [category, query]);

  const drop = (def: ComponentDef, at: { clientX: number; clientY: number } | null) => {
    const controller = controllerFor(docId);
    let point;
    if (at) {
      const target = document.elementFromPoint(at.clientX, at.clientY);
      if (!controller || !target?.closest('[data-testid="board-canvas"]')) return;
      point = controller.toWorld(at);
    } else {
      // Clicking repeatedly fans the new components out instead of stacking them.
      const centre = actions.viewCenter(docId, viewportOf(docId));
      const step = (placed.current++ % 6) * 24;
      point = { x: centre.x + step, y: centre.y + step };
    }
    actions.insertElements(docId, buildComponent(def), point);
    actions.setTool('select');
  };

  return (
    <aside className="library" aria-label="Components" data-testid="library">
      <div className="library-head">
        <input
          className="fo-input"
          type="search"
          placeholder="Search components"
          aria-label="Search components"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {!query && (
          <Segmented<ComponentCategory>
            label="Component category"
            size="sm"
            value={category}
            onChange={setCategory}
            options={(Object.keys(CATEGORY_LABELS) as ComponentCategory[]).map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
          />
        )}
      </div>
      <div className="library-list">
        {items.map((def) => (
          <Item key={def.id} def={def} onDrop={drop} />
        ))}
        {!items.length && <div className="library-empty">No components match “{query}”.</div>}
      </div>
      <div className="library-foot">
        <Button tone="quiet" onClick={() => setOverlay('templates')}>
          <LayoutTemplate size={15} />
          Browse templates
        </Button>
      </div>
    </aside>
  );
}
