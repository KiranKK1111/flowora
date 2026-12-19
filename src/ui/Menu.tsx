import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { Popover, type Anchor, type Placement } from './Popover';

export type MenuItem =
  | {
      label: string;
      icon?: ReactNode;
      shortcut?: string;
      onSelect: () => void;
      disabled?: boolean;
      danger?: boolean;
      checked?: boolean;
    }
  | { separator: true }
  | { heading: string };

interface OpenMenu {
  anchor: Anchor;
  items: MenuItem[];
  placement: Placement;
  minWidth?: number;
}

/* A single menu is open at a time, so one tiny external store is enough. */
let current: OpenMenu | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Opens a menu at an element (dropdown) or a point (context menu). */
export function showMenu(
  anchor: Anchor,
  items: MenuItem[],
  options: { placement?: Placement; minWidth?: number } = {},
): void {
  current = { anchor, items, placement: options.placement ?? 'bottom-start', minWidth: options.minWidth };
  emit();
}

export function closeMenu(): void {
  if (current) {
    current = null;
    emit();
  }
}

const isAction = (item: MenuItem): item is Extract<MenuItem, { onSelect: () => void }> => 'onSelect' in item;

function MenuList({ menu }: { menu: OpenMenu }) {
  const listRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(-1);
  const selectable = menu.items.map((item, i) => (isAction(item) && !item.disabled ? i : -1)).filter((i) => i >= 0);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const move = (delta: number) => {
    if (!selectable.length) return;
    const at = selectable.indexOf(active);
    const next = at === -1 ? (delta > 0 ? 0 : selectable.length - 1) : (at + delta + selectable.length) % selectable.length;
    setActive(selectable[next]);
  };

  const choose = (index: number) => {
    const item = menu.items[index];
    if (!item || !isAction(item) || item.disabled) return;
    closeMenu();
    item.onSelect();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') move(1);
    else if (e.key === 'ArrowUp') move(-1);
    else if (e.key === 'Home') setActive(selectable[0] ?? -1);
    else if (e.key === 'End') setActive(selectable[selectable.length - 1] ?? -1);
    else if (e.key === 'Enter' || e.key === ' ') choose(active);
    else if (e.key === 'Tab') closeMenu();
    else if (e.key.length === 1) {
      const key = e.key.toLowerCase();
      const from = selectable.indexOf(active);
      const ordered = [...selectable.slice(from + 1), ...selectable.slice(0, from + 1)];
      const hit = ordered.find((i) => (menu.items[i] as { label: string }).label.toLowerCase().startsWith(key));
      if (hit !== undefined) setActive(hit);
      else return;
    } else return;
    e.preventDefault();
  };

  return (
    <div
      ref={listRef}
      className="fo-menu"
      role="menu"
      tabIndex={-1}
      data-autofocus
      style={{ minWidth: menu.minWidth }}
      onKeyDown={onKeyDown}
      onPointerLeave={() => setActive(-1)}
    >
      {menu.items.map((item, i) => {
        if ('separator' in item) return <div key={i} className="fo-menu-sep" role="separator" />;
        if ('heading' in item) return <div key={i} className="fo-menu-heading">{item.heading}</div>;
        return (
          <div
            key={i}
            role="menuitem"
            data-index={i}
            aria-disabled={item.disabled || undefined}
            className={`fo-menu-item${active === i ? ' is-active' : ''}${item.danger ? ' is-danger' : ''}`}
            onPointerMove={() => !item.disabled && active !== i && setActive(i)}
            onClick={() => choose(i)}
          >
            <span className="fo-menu-icon">{item.checked ? <Check size={14} strokeWidth={2.2} /> : item.icon}</span>
            <span className="fo-menu-label">{item.label}</span>
            {item.shortcut && <kbd className="fo-menu-kbd">{item.shortcut}</kbd>}
          </div>
        );
      })}
    </div>
  );
}

/** Mount once near the root of the app. */
export function MenuHost() {
  const menu = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  if (!menu) return null;
  return (
    <Popover anchor={menu.anchor} open onClose={closeMenu} placement={menu.placement} role="presentation">
      <MenuList menu={menu} />
    </Popover>
  );
}
