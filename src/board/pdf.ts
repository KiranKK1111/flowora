/**
 * A minimal single-page PDF writer. The board is embedded as one losslessly
 * compressed image that fills the page, which keeps every font, colour and
 * curve exactly as drawn without shipping a PDF library.
 */

const encoder = new TextEncoder();

/** Compresses bytes into a zlib stream (what PDF calls FlateDecode). */
export async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Drops the alpha channel from RGBA pixels, compositing onto an opaque colour. */
export function rgbaToRgb(rgba: Uint8ClampedArray | Uint8Array, matte: [number, number, number] = [255, 255, 255]): Uint8Array {
  const rgb = new Uint8Array((rgba.length / 4) * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    const a = rgba[i + 3] / 255;
    rgb[j] = Math.round(rgba[i] * a + matte[0] * (1 - a));
    rgb[j + 1] = Math.round(rgba[i + 1] * a + matte[1] * (1 - a));
    rgb[j + 2] = Math.round(rgba[i + 2] * a + matte[2] * (1 - a));
  }
  return rgb;
}

/**
 * Builds the PDF file around an already-deflated RGB image.
 * `pageWidth` / `pageHeight` are in PDF points (1/72 inch).
 */
export function buildPdf(image: Uint8Array, pixelWidth: number, pixelHeight: number, pageWidth: number, pageHeight: number): Uint8Array {
  const w = pageWidth.toFixed(2);
  const h = pageHeight.toFixed(2);
  const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
  const objects: (string | Uint8Array)[][] = [
    ['<< /Type /Catalog /Pages 2 0 R >>'],
    ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`],
    [
      `<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${image.length} >>\nstream\n`,
      image,
      '\nendstream',
    ],
    [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`],
    ['<< /Producer (FlowOra) /Creator (FlowOra) >>'],
  ];

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };

  push('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
  objects.forEach((parts, i) => {
    offsets.push(length);
    push(`${i + 1} 0 obj\n`);
    parts.forEach(push);
    push('\nendobj\n');
  });
  const xref = length;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const offset of offsets) push(`${String(offset).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}
