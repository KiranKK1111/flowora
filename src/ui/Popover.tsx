import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export type Anchor = HTMLElement | { x: number; y: number };
export type Placement = 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end' | 'right-start' | 'left-start';

interface PopoverProps {
  anchor: Anchor | null;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  placement?: Placement;
  offset?: number;
  className?: string;
  style?: CSSProperties;
  /** Move keyboard focus into the popover when it opens (default true). */
  autoFocus?: boolean;
  role?: string;
  label?: string;
}

const MARGIN = 8;

function anchorRect(anchor: Anchor): DOMRect {
  return anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : new DOMRect(anchor.x, anchor.y, 0, 0);
}

/**
 * A floating surface anchored to an element or a point. Handles placement
 * with flipping, outside clicks, Escape, and returning focus to wherever it
 * was. It scales in from the side it is attached to.
 */
export function Popover({
  anchor,
  open,
  onClose,
  children,
  placement = 'bottom-start',
  offset = 6,
  className = '',
  style,
  autoFocus = true,
  role = 'dialog',
  label,
}: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!open || !el || !anchor) return;
    const a = anchorRect(anchor);
    const { width: w, height: h } = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let [side, align] = placement.split('-') as [string, string];
    let left = 0;
    let top = 0;
    if (side === 'bottom' && a.bottom + offset + h > vh - MARGIN && a.top - offset - h > MARGIN) side = 'top';
    else if (side === 'top' && a.top - offset - h < MARGIN) side = 'bottom';
    if (side === 'right' && a.right + offset + w > vw - MARGIN) side = 'left';
    else if (side === 'left' && a.left - offset - w < MARGIN) side = 'right';

    if (side === 'bottom' || side === 'top') {
      top = side === 'bottom' ? a.bottom + offset : a.top - offset - h;
      left = align === 'end' ? a.right - w : a.left;
    } else {
      left = side === 'right' ? a.right + offset : a.left - offset - w;
      top = a.top;
    }
    left = Math.max(MARGIN, Math.min(left, vw - w - MARGIN));
    top = Math.max(MARGIN, Math.min(top, vh - h - MARGIN));

    const originX = Math.max(0, Math.min(w, a.left + a.width / 2 - left));
    const originY = side === 'bottom' ? 0 : side === 'top' ? h : Math.max(0, Math.min(h, a.top - top));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
    el.style.transformOrigin = `${Math.round(originX)}px ${Math.round(originY)}px`;
    el.dataset.ready = 'true';
  });

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const el = ref.current;
    if (autoFocus && el) {
      const target = el.querySelector<HTMLElement>('[data-autofocus]') ?? el;
      target.focus({ preventScroll: true });
    }
    if (anchor instanceof HTMLElement) anchor.setAttribute('aria-expanded', 'true');

    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (el?.contains(t)) return;
      if (anchor instanceof HTMLElement && anchor.contains(t)) return;
      // Nested popovers (a colour picker inside a panel) keep their parent open.
      const other = (t as HTMLElement).closest?.<HTMLElement>('.fo-popover');
      if (other && Number(other.dataset.depth) > Number(el?.dataset.depth)) return;
      closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        closeRef.current();
      }
    };
    const onBlur = () => {
      // The system colour chooser is its own window; opening it must not dismiss the picker behind it.
      if (document.activeElement?.matches('input[type="color"]')) return;
      closeRef.current();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    el?.addEventListener('keydown', onKey);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onBlur);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      el?.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onBlur);
      if (anchor instanceof HTMLElement) anchor.removeAttribute('aria-expanded');
      if (autoFocus && previous?.isConnected && el?.contains(document.activeElement)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open, anchor, autoFocus]);

  if (!open || !anchor) return null;
  // Inside a modal <dialog> the popover has to live in the same top layer.
  const host =
    (anchor instanceof HTMLElement ? anchor.closest('dialog') : null) ?? document.body;
  const depth = anchor instanceof HTMLElement && anchor.closest('.fo-popover') ? 2 : 1;

  return createPortal(
    <div
      ref={ref}
      className={`fo-popover ${className}`}
      style={style}
      role={role}
      aria-label={label}
      tabIndex={-1}
      data-depth={depth}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </div>,
    host,
  );
}
