import { useEffect, useRef } from 'react';

/**
 * One tooltip for the whole app, driven by `data-tip` (and optional
 * `data-tip-key` for a shortcut) attributes. The first tooltip waits; moving
 * to a neighbouring control afterwards shows the next one immediately.
 */
export function TooltipHost() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tip = ref.current!;
    let timer = 0;
    let target: HTMLElement | null = null;
    let lastHidden = 0;

    const hide = () => {
      clearTimeout(timer);
      if (target) lastHidden = performance.now();
      target = null;
      tip.dataset.show = 'false';
    };

    const show = (el: HTMLElement, instant: boolean) => {
      const text = el.dataset.tip;
      if (!text || !el.isConnected) return;
      const key = el.dataset.tipKey;
      tip.replaceChildren(text);
      if (key) {
        const kbd = document.createElement('kbd');
        kbd.textContent = key;
        tip.append(kbd);
      }
      // Tooltips must sit in the same top layer as a modal dialog.
      const host = el.closest('dialog') ?? document.body;
      if (tip.parentElement !== host) host.append(tip);

      tip.dataset.instant = String(instant);
      tip.style.left = '0px';
      tip.style.top = '0px';
      const r = el.getBoundingClientRect();
      const t = tip.getBoundingClientRect();
      const side = el.dataset.tipSide ?? 'bottom';
      let left = r.left + r.width / 2 - t.width / 2;
      let top = r.bottom + 7;
      if (side === 'right') {
        left = r.right + 8;
        top = r.top + r.height / 2 - t.height / 2;
      } else if (side === 'left') {
        left = r.left - t.width - 8;
        top = r.top + r.height / 2 - t.height / 2;
      } else if (side === 'top' || top + t.height > window.innerHeight - 6) {
        top = r.top - t.height - 7;
      }
      left = Math.max(6, Math.min(left, window.innerWidth - t.width - 6));
      tip.style.left = `${Math.round(left)}px`;
      tip.style.top = `${Math.round(Math.max(6, top))}px`;
      tip.dataset.show = 'true';
    };

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const el = (e.target as HTMLElement).closest?.<HTMLElement>('[data-tip]') ?? null;
      if (el === target) return;
      hide();
      if (!el) return;
      target = el;
      const instant = performance.now() - lastHidden < 350;
      timer = window.setTimeout(() => target === el && show(el, instant), instant ? 0 : 480);
    };

    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('keydown', hide, true);
    document.addEventListener('wheel', hide, { capture: true, passive: true });
    window.addEventListener('blur', hide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('keydown', hide, true);
      document.removeEventListener('wheel', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, []);

  return <div ref={ref} className="fo-tooltip" role="tooltip" data-show="false" />;
}
