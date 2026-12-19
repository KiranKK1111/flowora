import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  /** Hide the close button for questions that need an explicit answer. */
  dismissable?: boolean;
  className?: string;
}

/** Modal dialog built on the native <dialog>: focus trap, Escape and inert page for free. */
export function Dialog({ open, onClose, title, children, footer, width = 440, dismissable = true, className = '' }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      // Start on the action that was marked as the default, not on the close button.
      (el.querySelector<HTMLElement>('[data-autofocus]') ?? el.querySelector<HTMLElement>('.fo-dialog-body'))?.focus();
    }
    if (!open && el.open) el.close();
  }, [open]);

  if (!open) return null;
  return (
    <dialog
      ref={ref}
      className={`fo-dialog ${className}`}
      style={{ width }}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        if (e.target === ref.current && dismissable) onClose();
      }}
    >
      <div className="fo-dialog-body" tabIndex={-1}>
        <header className="fo-dialog-head">
          <h2>{title}</h2>
          {dismissable && (
            <button className="fo-ib" onClick={onClose} aria-label="Close">
              <X size={16} />
            </button>
          )}
        </header>
        <div className="fo-dialog-content">{children}</div>
        {footer && <footer className="fo-dialog-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}
