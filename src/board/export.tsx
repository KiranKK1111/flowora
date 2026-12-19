/**
 * Board export: SVG, PNG and PDF. The SVG is produced by the same element
 * components the canvas uses, so an export always matches what is on screen.
 * This module is loaded on demand.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import sansFontUrl from '@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2?url';
import monoFontUrl from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url';
import type { ResolvedTheme } from '@/state/settings';
import { tokenize } from './code';
import { ElementLayer } from './ElementView';
import { boundsOf } from './ops';
import { buildPdf, deflate, rgbaToRgb } from './pdf';
import { boardTheme } from './style';
import type { BoardData } from './types';

export type ExportFormat = 'png' | 'svg' | 'pdf';

export interface ExportOptions {
  format: ExportFormat;
  /** Pixel density for PNG / PDF. */
  scale: number;
  /** Paint the canvas colour behind the drawing; otherwise leave it transparent. */
  background: boolean;
  /** Export only these elements; null for the whole board. */
  ids: string[] | null;
  theme: ResolvedTheme;
}

export interface RenderedSvg {
  svg: string;
  width: number;
  height: number;
  background: string;
}

const PADDING = 32;
const MAX_CANVAS_SIDE = 12000;
const MAX_CANVAS_AREA = 80_000_000;

const fontCache = new Map<string, Promise<string>>();

function fontDataUrl(url: string): Promise<string> {
  let pending = fontCache.get(url);
  if (!pending) {
    pending = fetch(url)
      .then((r) => r.blob())
      .then(
        (blob) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          }),
      );
    fontCache.set(url, pending);
  }
  return pending;
}

/** `@font-face` rules with the fonts inlined, so the file renders the same anywhere. */
async function embeddedFonts(needsMono: boolean): Promise<string> {
  try {
    const faces = [
      `@font-face{font-family:'Instrument Sans Variable';font-weight:400 700;src:url(${await fontDataUrl(sansFontUrl)}) format('woff2');}`,
    ];
    if (needsMono) {
      faces.push(
        `@font-face{font-family:'JetBrains Mono Variable';font-weight:100 800;src:url(${await fontDataUrl(monoFontUrl)}) format('woff2');}`,
      );
    }
    return faces.join('');
  } catch {
    return ''; // Fall back to system fonts rather than fail the export.
  }
}

export async function renderSvg(board: BoardData, options: Pick<ExportOptions, 'ids' | 'background' | 'theme'>): Promise<RenderedSvg | null> {
  const wanted = options.ids ? new Set(options.ids) : null;
  const order = board.order.filter((id) => board.elements[id] && (!wanted || wanted.has(id)));
  const box = boundsOf(board, order);
  if (!box || !order.length) return null;

  const theme = boardTheme(options.theme, board.background);
  const x = Math.floor(box.x - PADDING);
  const y = Math.floor(box.y - PADDING);
  const width = Math.ceil(box.w + PADDING * 2);
  const height = Math.ceil(box.h + PADDING * 2);

  // Highlighting is asynchronous; make sure every code card is ready first.
  const cards = order.map((id) => board.elements[id]).filter((el) => el.type === 'card' && el.variant === 'code');
  await Promise.all(cards.map((el) => (el.type === 'card' ? tokenize(el.language, el.text) : null)));
  const fonts = await embeddedFonts(cards.length > 0);

  const markup = renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={`${x} ${y} ${width} ${height}`}>
      <style dangerouslySetInnerHTML={{ __html: fonts }} />
      {options.background && <rect x={x} y={y} width={width} height={height} fill={theme.background} />}
      <ElementLayer elements={board.elements} order={order} theme={theme} />
    </svg>,
  );
  return { svg: `<?xml version="1.0" encoding="UTF-8"?>\n${markup}`, width, height, background: theme.background };
}

async function rasterize(rendered: RenderedSvg, scale: number): Promise<HTMLCanvasElement> {
  let s = scale;
  s = Math.min(s, MAX_CANVAS_SIDE / rendered.width, MAX_CANVAS_SIDE / rendered.height);
  s = Math.min(s, Math.sqrt(MAX_CANVAS_AREA / (rendered.width * rendered.height)));
  const url = URL.createObjectURL(new Blob([rendered.svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    image.decoding = 'sync';
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('The board could not be rendered for export.'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(rendered.width * s));
    canvas.height = Math.max(1, Math.round(rendered.height * s));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('The board could not be rendered for export.');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Produces the file contents for an export, or null when there is nothing to export. */
export async function exportBoard(board: BoardData, options: ExportOptions): Promise<Uint8Array | null> {
  // A PDF page is opaque, so it always carries its background.
  const background = options.format === 'pdf' ? true : options.background;
  const rendered = await renderSvg(board, { ...options, background });
  if (!rendered) return null;
  if (options.format === 'svg') return new TextEncoder().encode(rendered.svg);

  const canvas = await rasterize(rendered, options.scale);
  if (options.format === 'png') {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The board could not be encoded as PNG.');
    return new Uint8Array(await blob.arrayBuffer());
  }

  const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  const rgb = rgbaToRgb(pixels.data, hexToRgb(rendered.background));
  // CSS pixels are 1/96 inch, PDF points 1/72 inch.
  return buildPdf(await deflate(rgb), canvas.width, canvas.height, rendered.width * 0.75, rendered.height * 0.75);
}
