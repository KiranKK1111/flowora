import { codeCardSize, fitElement } from './layout';
import { DEFAULT_STYLE, STICKY_COLORS, STICKY_INK } from './style';
import type {
  ArrowHead,
  Binding,
  CardElement,
  CardVariant,
  DrawElement,
  LineElement,
  Routing,
  ShapeElement,
  Style,
  TextElement,
} from './types';

let counter = 0;

export function elementId(): string {
  counter += 1;
  return `e${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const groupId = (): string => `g${elementId().slice(1)}`;

const base = (x: number, y: number, w: number, h: number, style?: Partial<Style>) => ({
  id: elementId(),
  x,
  y,
  w,
  h,
  angle: 0,
  groupId: null,
  style: { ...DEFAULT_STYLE, ...style },
});

export function createShape(
  shape: string,
  x: number,
  y: number,
  w: number,
  h: number,
  options: { text?: string; icon?: string | null; style?: Partial<Style> } = {},
): ShapeElement {
  return { ...base(x, y, w, h, options.style), type: 'shape', shape, text: options.text ?? '', icon: options.icon ?? null };
}

export function createSticky(x: number, y: number, text = '', color = STICKY_COLORS[0], size = 168): ShapeElement {
  return createShape('sticky', x, y, size, size, {
    text,
    style: { fill: color, stroke: 'none', textColor: STICKY_INK, fontSize: 15, fontWeight: 500, strokeWidth: 1 },
  });
}

export function createText(x: number, y: number, text: string, style?: Partial<Style>, width?: number): TextElement {
  const el: TextElement = {
    ...base(x, y, width ?? 12, 24, { textAlign: 'left', fontSize: 16, ...style }),
    type: 'text',
    text,
    autoWidth: width === undefined,
  };
  return fitElement(el);
}

export function createCard(
  variant: CardVariant,
  x: number,
  y: number,
  text: string,
  options: { w?: number; h?: number; language?: string | null; title?: string | null; style?: Partial<Style> } = {},
): CardElement {
  const isCode = variant === 'code';
  const size = isCode ? codeCardSize(text) : { w: 260, h: 60 };
  const el: CardElement = {
    ...base(x, y, options.w ?? size.w, options.h ?? size.h, {
      fill: 'surface',
      stroke: 'ink',
      strokeWidth: 1,
      fontSize: 13.5,
      textAlign: 'left',
      ...options.style,
    }),
    type: 'card',
    variant,
    text,
    language: options.language ?? null,
    title: options.title ?? null,
  };
  return fitElement(el);
}

export function createLine(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  options: {
    routing?: Routing;
    start?: Binding | null;
    end?: Binding | null;
    startHead?: ArrowHead;
    endHead?: ArrowHead;
    text?: string;
    style?: Partial<Style>;
  } = {},
): LineElement {
  return {
    ...base(x1, y1, x2 - x1, y2 - y1, { fontSize: 13, ...options.style }),
    type: 'line',
    routing: options.routing ?? 'straight',
    start: options.start ?? null,
    end: options.end ?? null,
    startHead: options.startHead ?? 'none',
    endHead: options.endHead ?? 'none',
    text: options.text ?? '',
  };
}

export function createDraw(x: number, y: number, points: number[], style?: Partial<Style>): DrawElement {
  return { ...base(x, y, 0, 0, { strokeWidth: 2.5, ...style }), type: 'draw', points };
}
