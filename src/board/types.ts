/**
 * Board data model. Plain JSON-serialisable objects — this is exactly what a
 * `.prismnote` file stores for a board.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
export type TextAlign = 'left' | 'center' | 'right';
export type ArrowHead = 'none' | 'arrow' | 'triangle' | 'dot' | 'diamond';
export type Routing = 'straight' | 'elbow' | 'curve';
export type Side = 'top' | 'right' | 'bottom' | 'left';

/**
 * Colours are CSS hex strings, or one of the theme-aware keywords:
 * `ink` (the theme's foreground), `surface` (the theme's card colour) and
 * `none` (no paint).
 */
export interface Style {
  stroke: string;
  fill: string;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  /** 0–1 */
  opacity: number;
  fontSize: number;
  fontWeight: number;
  textAlign: TextAlign;
  textColor: string;
}

interface BaseElement {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rotation in degrees around the element's centre. */
  angle: number;
  groupId: string | null;
  style: Style;
}

/** Any closed outline with an optional label; the outline comes from the shape registry. */
export interface ShapeElement extends BaseElement {
  type: 'shape';
  shape: string;
  text: string;
  /** Optional pictogram from the board icon set, drawn above the label. */
  icon: string | null;
}

export interface TextElement extends BaseElement {
  type: 'text';
  text: string;
  /** While true the box hugs the text; resizing the width turns on wrapping. */
  autoWidth: boolean;
}

export type CardVariant = 'info' | 'note' | 'warning' | 'code';

/** A titled card. The first line of `text` is the title (except for code cards). */
export interface CardElement extends BaseElement {
  type: 'card';
  variant: CardVariant;
  text: string;
  /** Code cards: language id from the language registry. */
  language: string | null;
  /** Code cards: caption shown in the header, e.g. a file name. */
  title: string | null;
}

/** Freehand stroke. Points are relative to (x, y) and lie inside w × h. */
export interface DrawElement extends BaseElement {
  type: 'draw';
  points: number[];
}

export interface Binding {
  /** Element this end is attached to. */
  id: string;
  /** `auto` picks the best side as elements move. */
  side: Side | 'auto';
}

/**
 * Line, arrow or connector. The free end points are (x, y) and (x+w, y+h);
 * a bound end ignores its free point and follows its element instead.
 */
export interface LineElement extends BaseElement {
  type: 'line';
  routing: Routing;
  start: Binding | null;
  end: Binding | null;
  startHead: ArrowHead;
  endHead: ArrowHead;
  text: string;
}

export type BoardElement = ShapeElement | TextElement | CardElement | DrawElement | LineElement;
export type ElementType = BoardElement['type'];

export interface BoardData {
  elements: Record<string, BoardElement>;
  /** Back-to-front drawing order. */
  order: string[];
  /** `default` follows the theme; otherwise a hex colour. */
  background: string;
  grid: boolean;
  snap: boolean;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

/** Per-board interface state. Not part of undo history. */
export interface BoardUi {
  selected: string[];
  view: Viewport;
  editingId: string | null;
}

export type Tool =
  | 'select'
  | 'hand'
  | 'draw'
  | 'rect'
  | 'rounded'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'connector'
  | 'text'
  | 'sticky'
  | 'eraser';

export const GRID_SIZE = 20;
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;

export function emptyBoard(): BoardData {
  return { elements: {}, order: [], background: 'default', grid: true, snap: false };
}

export function emptyBoardUi(): BoardUi {
  return { selected: [], view: { x: 0, y: 0, zoom: 1 }, editingId: null };
}
