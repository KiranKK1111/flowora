/** Text measurement and wrapping for board elements (pure SVG text, no foreignObject). */

export const UI_FONT = "'Instrument Sans Variable', 'Segoe UI', system-ui, sans-serif";
export const MONO_FONT = "'JetBrains Mono Variable', 'Cascadia Code', Consolas, monospace";
export const LINE_HEIGHT = 1.38;

export type Measure = (text: string, font: string) => number;

let context: CanvasRenderingContext2D | null | undefined;

/** Rough metrics for environments without a canvas (unit tests). */
const estimate: Measure = (text, font) => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 14);
  const factor = font.includes('Mono') ? 0.6 : 0.52;
  return text.length * size * factor;
};

const canvasMeasure: Measure = (text, font) => {
  if (context === undefined) {
    try {
      context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    } catch {
      context = null;
    }
  }
  if (!context) return estimate(text, font);
  if (context.font !== font) context.font = font;
  return context.measureText(text).width;
};

let measure: Measure = canvasMeasure;
const cache = new Map<string, number>();

/** Swap the measurer (tests) — also clears the cache. */
export function setMeasure(fn: Measure | null): void {
  measure = fn ?? canvasMeasure;
  cache.clear();
}

/** Fonts finishing loading changes every width, so cached values must go. */
export function clearTextCache(): void {
  cache.clear();
}

export function fontOf(size: number, weight: number, mono = false): string {
  return `${weight} ${size}px ${mono ? MONO_FONT : UI_FONT}`;
}

export function textWidth(text: string, font: string): number {
  if (!text) return 0;
  const key = `${font}\u0000${text}`;
  let width = cache.get(key);
  if (width === undefined) {
    width = measure(text, font);
    if (cache.size > 6000) cache.clear();
    cache.set(key, width);
  }
  return width;
}

/** Splits a word that is wider than the available width. */
function breakWord(word: string, maxWidth: number, font: string): string[] {
  const parts: string[] = [];
  let current = '';
  for (const ch of word) {
    if (current && textWidth(current + ch, font) > maxWidth) {
      parts.push(current);
      current = ch;
    } else {
      current += ch;
    }
  }
  if (current) parts.push(current);
  return parts;
}

/** Wraps text to a width, keeping explicit line breaks. Never returns an empty array. */
export function wrapText(text: string, maxWidth: number, font: string): string[] {
  const out: string[] = [];
  const limit = Math.max(8, maxWidth);
  for (const paragraph of text.split('\n')) {
    if (!paragraph || textWidth(paragraph, font) <= limit) {
      out.push(paragraph);
      continue;
    }
    let line = '';
    for (const token of paragraph.split(/(\s+)/)) {
      if (!token) continue;
      if (textWidth(line + token, font) <= limit) {
        line += token;
        continue;
      }
      if (line.trim()) out.push(line.trimEnd());
      if (/^\s+$/.test(token)) {
        line = '';
      } else if (textWidth(token, font) > limit) {
        const pieces = breakWord(token, limit, font);
        out.push(...pieces.slice(0, -1));
        line = pieces[pieces.length - 1] ?? '';
      } else {
        line = token;
      }
    }
    out.push(line.trimEnd());
  }
  return out.length ? out : [''];
}

export function blockSize(lines: string[], font: string, fontSize: number): { w: number; h: number } {
  let w = 0;
  for (const line of lines) w = Math.max(w, textWidth(line, font));
  return { w, h: lines.length * fontSize * LINE_HEIGHT };
}
