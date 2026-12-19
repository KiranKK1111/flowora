import type { ResolvedTheme } from '@/state/settings';
import type { Style } from './types';

/** Board hues: mid-tone so they read on both the dark and the light canvas. */
export const HUES = {
  graphite: '#8a93a3',
  rose: '#f0708e',
  coral: '#f2895c',
  amber: '#eaa93b',
  lime: '#94c34a',
  mint: '#3fc39a',
  aqua: '#3db4dc',
  blue: '#5b8def',
  iris: '#9b7bff',
  orchid: '#d072cf',
} as const;

export type HueName = keyof typeof HUES;

/** A translucent wash of a hue — the default FlowOra shape fill. */
export const tint = (hex: string, alpha = 0.17): string =>
  `${hex}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`;

export const STROKE_SWATCHES: string[] = ['ink', ...Object.values(HUES)];
export const FILL_SWATCHES: string[] = ['none', 'surface', ...Object.values(HUES).map((h) => tint(h))];
export const TEXT_SWATCHES: string[] = ['ink', ...Object.values(HUES)];

export const STICKY_COLORS = ['#ffe08a', '#ffc4d2', '#bfe6ff', '#c8efc4', '#dfd0ff', '#ffd3ab'];
export const STICKY_INK = '#1f232b';

export const BACKGROUND_SWATCHES: string[] = [
  'default',
  '#ffffff',
  '#f4f1ea',
  '#eef3fb',
  '#eef6f0',
  '#1b1d23',
  '#101216',
  '#161b2a',
];

export const DEFAULT_STYLE: Style = {
  stroke: 'ink',
  fill: 'none',
  strokeWidth: 1.5,
  strokeStyle: 'solid',
  opacity: 1,
  fontSize: 15,
  fontWeight: 500,
  textAlign: 'center',
  textColor: 'ink',
};

export const STROKE_WIDTHS = [1, 1.5, 2.5, 4];
export const FONT_SIZES = [12, 15, 20, 28, 40];

export interface BoardTheme {
  theme: ResolvedTheme;
  /** Resolved canvas colour. */
  background: string;
  ink: string;
  surface: string;
  muted: string;
  dot: string;
  syntax: Record<string, string>;
}

const SYNTAX: Record<ResolvedTheme, Record<string, string>> = {
  dark: {
    keyword: '#b7a6ff',
    string: '#86dcae',
    number: '#f4b860',
    function: '#6fcdee',
    type: '#ecd08d',
    comment: '#6c7484',
    property: '#a3b9ea',
    operator: '#b9c0cd',
    tag: '#f38fab',
    attribute: '#f0bb78',
    constant: '#f59f7c',
    meta: '#8f98a8',
  },
  light: {
    keyword: '#6a4bd8',
    string: '#1c8558',
    number: '#b35c00',
    function: '#0b7ba6',
    type: '#8d6200',
    comment: '#8a93a3',
    property: '#3557a5',
    operator: '#4f5868',
    tag: '#c22f5a',
    attribute: '#a65a00',
    constant: '#c2410c',
    meta: '#6b7484',
  },
};

const CANVAS: Record<ResolvedTheme, string> = { dark: '#17191e', light: '#f8f9fb' };

export function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})/i.exec(hex);
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/**
 * Works out the colours the theme-aware keywords stand for. They follow the
 * canvas, not the app theme, so a white canvas in dark mode still gets dark ink.
 */
export function boardTheme(theme: ResolvedTheme, background: string): BoardTheme {
  const bg = background === 'default' || !/^#[0-9a-f]{6}$/i.test(background) ? CANVAS[theme] : background;
  const lightCanvas = luminance(bg) > 0.4;
  const tone: ResolvedTheme = lightCanvas ? 'light' : 'dark';
  return {
    theme: tone,
    background: bg,
    ink: lightCanvas ? '#1b1f27' : '#e8eaef',
    surface: lightCanvas ? '#ffffff' : '#20242c',
    muted: lightCanvas ? '#7b8494' : '#7c8594',
    dot: lightCanvas ? 'rgba(22,28,40,0.15)' : 'rgba(255,255,255,0.11)',
    syntax: SYNTAX[tone],
  };
}

export function resolveColor(color: string, theme: BoardTheme): string {
  if (color === 'ink') return theme.ink;
  if (color === 'surface') return theme.surface;
  if (color === 'none' || !color) return 'none';
  return color;
}

export function dashArray(style: Style): string | undefined {
  const w = Math.max(1, style.strokeWidth);
  if (style.strokeStyle === 'dashed') return `${w * 4.5} ${w * 3.5}`;
  if (style.strokeStyle === 'dotted') return `0.1 ${w * 2.6}`;
  return undefined;
}

export const isHexColor = (value: string): boolean => /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(value);
