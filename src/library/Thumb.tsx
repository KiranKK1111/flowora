import { memo, useMemo } from 'react';
import { ElementLayer } from '@/board/ElementView';
import { elementBounds } from '@/board/ops';
import { unionBoxes } from '@/board/geometry';
import { boardTheme } from '@/board/style';
import type { BoardElement } from '@/board/types';
import { useStore } from '@/state/store';

/** A small live preview of some elements, drawn with the real board renderer. */
export const Thumb = memo(function Thumb({ elements, width, height, pad = 6 }: { elements: BoardElement[]; width: number; height: number; pad?: number }) {
  const appTheme = useStore((s) => s.theme);
  const theme = useMemo(() => boardTheme(appTheme, 'default'), [appTheme]);
  const { lookup, order, viewBox } = useMemo(() => {
    const map: Record<string, BoardElement> = Object.fromEntries(elements.map((el) => [el.id, el]));
    const box = unionBoxes(elements.map((el) => elementBounds(el, map))) ?? { x: 0, y: 0, w: 10, h: 10 };
    // Never enlarge small components past their natural size.
    const scale = Math.min((width - pad * 2) / Math.max(box.w, 1), (height - pad * 2) / Math.max(box.h, 1), 1);
    const vw = width / scale;
    const vh = height / scale;
    return {
      lookup: map,
      order: elements.map((el) => el.id),
      viewBox: `${box.x - (vw - box.w) / 2} ${box.y - (vh - box.h) / 2} ${vw} ${vh}`,
    };
  }, [elements, width, height, pad]);

  return (
    <svg width={width} height={height} viewBox={viewBox} aria-hidden>
      <ElementLayer elements={lookup} order={order} theme={theme} />
    </svg>
  );
});
