import { shapeDef } from './shapes';
import { LINE_HEIGHT, blockSize, fontOf, textWidth, wrapText } from './text';
import type { BoardElement, CardElement, ShapeElement, TextElement } from './types';

/** One laid-out line of text in an element's local coordinates. `y` is the line's vertical centre. */
export interface PlacedLine {
  text: string;
  x: number;
  y: number;
}

export interface TextBlock {
  lines: PlacedLine[];
  anchor: 'start' | 'middle' | 'end';
}

export const TEXT_PAD = 4;
export const ICON_SIZE = 26;
const ICON_GAP = 6;

function place(lines: string[], left: number, width: number, top: number, lineHeight: number, align: string): TextBlock {
  const anchor = align === 'left' ? 'start' : align === 'right' ? 'end' : 'middle';
  const x = anchor === 'start' ? left : anchor === 'end' ? left + width : left + width / 2;
  return { anchor, lines: lines.map((text, i) => ({ text, x, y: top + (i + 0.5) * lineHeight })) };
}

/** Label (and optional icon) placement inside a shape. */
export function shapeLayout(el: ShapeElement): { text: TextBlock; icon: { x: number; y: number; size: number } | null } {
  const def = shapeDef(el.shape);
  const [l, t, r, b] = def.inset ? def.inset(el.w, el.h) : [10, 6, 10, 6];
  const width = Math.max(10, el.w - l - r);
  const height = Math.max(0, el.h - t - b);
  const { fontSize, fontWeight, textAlign } = el.style;
  const lineHeight = fontSize * LINE_HEIGHT;
  const lines = el.text ? wrapText(el.text, width, fontOf(fontSize, fontWeight)) : [];
  const textH = lines.length * lineHeight;
  const iconH = el.icon ? ICON_SIZE + (lines.length ? ICON_GAP : 0) : 0;
  const top = t + (height - textH - iconH) / 2;
  return {
    text: place(lines, l, width, top + iconH, lineHeight, textAlign),
    icon: el.icon ? { x: l + (width - ICON_SIZE) / 2, y: top, size: ICON_SIZE } : null,
  };
}

function textLines(el: TextElement): string[] {
  const font = fontOf(el.style.fontSize, el.style.fontWeight);
  return el.autoWidth ? el.text.split('\n') : wrapText(el.text, el.w - TEXT_PAD * 2, font);
}

export function textLayout(el: TextElement): TextBlock {
  const lineHeight = el.style.fontSize * LINE_HEIGHT;
  return place(textLines(el), TEXT_PAD, Math.max(0, el.w - TEXT_PAD * 2), TEXT_PAD, lineHeight, el.style.textAlign);
}

/* ── Cards ─────────────────────────────────────────────────────────────── */

export const CARD = {
  pad: 14,
  bar: 4,
  iconSize: 16,
  iconGap: 8,
  titleGap: 6,
  codeHeader: 30,
  codePad: 12,
  codeFont: 12.5,
  codeLine: 12.5 * 1.55,
  maxCodeWidth: 640,
};

export interface CardLayout {
  title: TextBlock;
  body: TextBlock;
  titleSize: number;
  bodySize: number;
  /** Height the content needs. */
  contentHeight: number;
}

export function cardTitleBody(text: string): [string, string] {
  const cut = text.indexOf('\n');
  return cut === -1 ? [text, ''] : [text.slice(0, cut), text.slice(cut + 1)];
}

export function cardLayout(el: CardElement): CardLayout {
  const [title, body] = cardTitleBody(el.text);
  const bodySize = el.style.fontSize;
  const titleSize = bodySize + 1;
  const left = CARD.bar + CARD.pad;
  const titleLeft = left + CARD.iconSize + CARD.iconGap;
  const width = Math.max(20, el.w - left - CARD.pad);
  const titleLines = wrapText(title, Math.max(20, el.w - titleLeft - CARD.pad), fontOf(titleSize, 650));
  const titleLH = titleSize * LINE_HEIGHT;
  const bodyLines = body ? wrapText(body, width, fontOf(bodySize, 450)) : [];
  const bodyLH = bodySize * LINE_HEIGHT;
  const titleBlock = place(titleLines, titleLeft, 0, CARD.pad, titleLH, 'left');
  const bodyTop = CARD.pad + titleLines.length * titleLH + (bodyLines.length ? CARD.titleGap : 0);
  return {
    title: titleBlock,
    body: place(bodyLines, left, 0, bodyTop, bodyLH, 'left'),
    titleSize,
    bodySize,
    contentHeight: bodyTop + bodyLines.length * bodyLH + CARD.pad,
  };
}

export function codeCardSize(code: string): { w: number; h: number } {
  const lines = code.split('\n');
  const { w } = blockSize(lines, fontOf(CARD.codeFont, 450, true), CARD.codeFont);
  return {
    w: Math.min(CARD.maxCodeWidth, Math.max(220, Math.ceil(w) + CARD.codePad * 2 + 4)),
    h: Math.ceil(CARD.codeHeader + lines.length * CARD.codeLine + CARD.codePad * 2),
  };
}

/**
 * Re-derives the size of elements whose box depends on their text. Call this
 * whenever text, font or width changes; other elements pass through untouched.
 */
export function fitElement<T extends BoardElement>(el: T): T {
  if (el.type === 'text') {
    const font = fontOf(el.style.fontSize, el.style.fontWeight);
    const lines = textLines(el);
    const size = blockSize(lines, font, el.style.fontSize);
    const w = el.autoWidth ? Math.max(12, Math.ceil(size.w) + TEXT_PAD * 2 + 2) : el.w;
    const h = Math.ceil(size.h) + TEXT_PAD * 2;
    if (w === el.w && h === el.h) return el;
    // Auto-width text grows away from its alignment edge so centred text stays centred.
    const dx = el.autoWidth ? (el.style.textAlign === 'center' ? (el.w - w) / 2 : el.style.textAlign === 'right' ? el.w - w : 0) : 0;
    return { ...el, x: el.x + dx, w, h };
  }
  if (el.type === 'card') {
    if (el.variant === 'code') {
      const need = codeCardSize(el.text);
      const h = Math.max(el.h, need.h);
      return h === el.h ? el : { ...el, h };
    }
    const need = Math.ceil(cardLayout(el).contentHeight);
    return need > el.h ? { ...el, h: need } : el;
  }
  return el;
}

/** Smallest box an element can be resized to. */
export function minSize(el: BoardElement): { w: number; h: number } {
  if (el.type === 'text') return { w: 24, h: el.h };
  if (el.type === 'card') return { w: 140, h: el.variant === 'code' ? CARD.codeHeader + 30 : 44 };
  if (el.type === 'draw') return { w: 4, h: 4 };
  return { w: 12, h: 12 };
}

export const labelWidth = (text: string, fontSize: number, weight: number): number =>
  textWidth(text, fontOf(fontSize, weight));
