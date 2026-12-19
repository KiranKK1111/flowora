import { createCard, createLine, createShape, createSticky, createText, groupId } from '@/board/factory';
import { HUES, tint, type HueName } from '@/board/style';
import type { ArrowHead, BoardElement, CardVariant, Routing, Side, Style } from '@/board/types';

/**
 * A tiny drawing vocabulary for describing components and templates as code.
 * Everything it produces is an ordinary board element, so anything built with
 * it stays fully editable once it is on the canvas.
 */
export class Sketch {
  readonly elements: BoardElement[] = [];

  private add<T extends BoardElement>(el: T): string {
    this.elements.push(el);
    return el.id;
  }

  /** A labelled shape, optionally tinted with a hue and carrying a pictogram. */
  node(
    shape: string,
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    options: { hue?: HueName; icon?: string; style?: Partial<Style> } = {},
  ): string {
    const hue = options.hue ? HUES[options.hue] : null;
    return this.add(
      createShape(shape, x, y, w, h, {
        text,
        icon: options.icon ?? null,
        style: { ...(hue ? { stroke: hue, fill: tint(hue) } : {}), fontSize: 14, ...options.style },
      }),
    );
  }

  text(x: number, y: number, text: string, options: { size?: number; weight?: number; color?: string; width?: number; align?: Style['textAlign'] } = {}): string {
    return this.add(
      createText(
        x,
        y,
        text,
        { fontSize: options.size ?? 14, fontWeight: options.weight ?? 450, textColor: options.color ?? 'ink', textAlign: options.align ?? 'left' },
        options.width,
      ),
    );
  }

  card(variant: CardVariant, x: number, y: number, text: string, options: { w?: number; language?: string; title?: string } = {}): string {
    return this.add(createCard(variant, x, y, text, options));
  }

  sticky(x: number, y: number, text: string, color?: string, size?: number): string {
    return this.add(createSticky(x, y, text, color, size));
  }

  /** A connector attached to two elements. It follows them when they move. */
  link(
    from: string,
    to: string,
    options: {
      text?: string;
      routing?: Routing;
      sides?: [Side | 'auto', Side | 'auto'];
      startHead?: ArrowHead;
      endHead?: ArrowHead;
      dashed?: boolean;
      hue?: HueName;
    } = {},
  ): string {
    return this.add(
      createLine(0, 0, 0, 0, {
        routing: options.routing ?? 'elbow',
        start: { id: from, side: options.sides?.[0] ?? 'auto' },
        end: { id: to, side: options.sides?.[1] ?? 'auto' },
        startHead: options.startHead ?? 'none',
        endHead: options.endHead ?? 'arrow',
        text: options.text ?? '',
        style: {
          strokeStyle: options.dashed ? 'dashed' : 'solid',
          stroke: options.hue ? HUES[options.hue] : 'ink',
          fontSize: 12,
        },
      }),
    );
  }

  /** A free line between two points. */
  line(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    options: { text?: string; endHead?: ArrowHead; startHead?: ArrowHead; dashed?: boolean; hue?: HueName; routing?: Routing; width?: number } = {},
  ): string {
    return this.add(
      createLine(x1, y1, x2, y2, {
        routing: options.routing ?? 'straight',
        startHead: options.startHead ?? 'none',
        endHead: options.endHead ?? 'none',
        text: options.text ?? '',
        style: {
          strokeStyle: options.dashed ? 'dashed' : 'solid',
          stroke: options.hue ? HUES[options.hue] : 'ink',
          strokeWidth: options.width ?? 1.5,
          fontSize: 12,
        },
      }),
    );
  }

  /** Groups elements so they select and move together. */
  group(ids: string[]): void {
    const g = groupId();
    for (const el of this.elements) if (ids.includes(el.id)) el.groupId = g;
  }
}

export function sketch(build: (s: Sketch) => void): BoardElement[] {
  const s = new Sketch();
  build(s);
  return s.elements;
}
