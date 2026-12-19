import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildPdf, deflate, rgbaToRgb } from '@/board/pdf';
import { DEFAULT_SETTINGS, addRecent, sanitizeSettings } from '@/state/settings';
import { allComponents, buildComponent } from '@/library/components';
import { allTemplates, buildTemplate } from '@/library/templates';
import { elementBounds } from '@/board/ops';
import { resolveLine } from '@/board/lines';
import { setMeasure } from '@/board/text';
import { parseProject, serializeProject } from '@/project/format';
import { emptyBoard, type BoardElement } from '@/board/types';
import { addElements } from '@/board/ops';

const latin1 = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');

describe('PDF export', () => {
  it('flattens transparent pixels onto the page colour', () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0, 0, 0, 255, 128]);
    expect([...rgbaToRgb(rgba, [255, 255, 255])]).toEqual([255, 0, 0, 255, 255, 255, 127, 127, 255]);
  });

  it('compresses image data as a zlib stream', async () => {
    const data = new Uint8Array(3000).map((_, i) => i % 7);
    const packed = await deflate(data);
    expect(packed.length).toBeLessThan(data.length);
    expect([...inflateSync(packed)]).toEqual([...data]);
  });

  it('writes a structurally valid single-page PDF', async () => {
    const image = await deflate(new Uint8Array(2 * 2 * 3).fill(200));
    const pdf = buildPdf(image, 2, 2, 150, 75);
    const text = latin1(pdf);

    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/MediaBox [0 0 150.00 75.00]');
    expect(text).toContain('/Width 2 /Height 2');
    expect(text).toContain(`/Length ${image.length}`);

    // Every cross-reference offset must point at the object it names.
    const xrefAt = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(xrefAt, xrefAt + 4)).toBe('xref');
    const offsets = [...text.slice(xrefAt).matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
    expect(offsets).toHaveLength(6);
    offsets.forEach((offset, i) => expect(text.slice(offset, offset + 7)).toBe(`${i + 1} 0 obj`));
  });
});

describe('settings', () => {
  it('keeps valid values and replaces invalid ones with defaults', () => {
    expect(sanitizeSettings({ theme: 'light', fontSize: 18, tabSize: 4, wordWrap: true })).toMatchObject({ theme: 'light', fontSize: 18, tabSize: 4, wordWrap: true });
    expect(sanitizeSettings({ theme: 'neon', fontSize: 999, tabSize: 3, wordWrap: 'yes', sidebarWidth: 5 })).toMatchObject({
      theme: DEFAULT_SETTINGS.theme,
      fontSize: 28,
      tabSize: DEFAULT_SETTINGS.tabSize,
      wordWrap: DEFAULT_SETTINGS.wordWrap,
      sidebarWidth: 180,
    });
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('junk')).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps recent files unique, newest first, and bounded', () => {
    let recents = addRecent([], { path: 'C:\\a.txt', name: 'a.txt' });
    recents = addRecent(recents, { path: 'C:\\b.txt', name: 'b.txt' });
    recents = addRecent(recents, { path: 'c:\\A.TXT', name: 'a.txt' });
    expect(recents.map((r) => r.name)).toEqual(['a.txt', 'b.txt']);
    for (let i = 0; i < 40; i++) recents = addRecent(recents, { path: `C:\\f${i}.txt`, name: `f${i}.txt` });
    expect(recents.length).toBeLessThanOrEqual(14);
    expect(recents[0].name).toBe('f39.txt');
  });
});

describe('components and templates', () => {
  setMeasure((text) => text.length * 7);

  const expectSound = (elements: BoardElement[], label: string) => {
    const lookup = Object.fromEntries(elements.map((el) => [el.id, el]));
    expect(new Set(elements.map((el) => el.id)).size, `${label}: unique ids`).toBe(elements.length);
    for (const el of elements) {
      const box = elementBounds(el, lookup);
      expect(Number.isFinite(box.x + box.y + box.w + box.h), `${label}: finite bounds`).toBe(true);
      if (el.type === 'line') {
        // Every connector end must point at something that exists in the same recipe.
        for (const end of [el.start, el.end]) if (end) expect(lookup[end.id], `${label}: dangling connector`).toBeTruthy();
        const resolved = resolveLine(el, lookup);
        expect(Math.hypot(resolved.end.x - resolved.start.x, resolved.end.y - resolved.start.y), `${label}: zero-length line`).toBeGreaterThan(4);
      }
    }
  };

  it('provides every component the brief lists', () => {
    const names = allComponents().map((c) => `${c.category}:${c.name}`);
    for (const name of [
      'flowchart:Start', 'flowchart:End', 'flowchart:Process', 'flowchart:Decision', 'flowchart:Input', 'flowchart:Output',
      'flowchart:Database', 'flowchart:Document', 'flowchart:Connector', 'flowchart:Subprocess',
      'architecture:Frontend', 'architecture:Backend service', 'architecture:API gateway', 'architecture:Microservice',
      'architecture:Database', 'architecture:Cache', 'architecture:Message broker', 'architecture:External service',
      'architecture:Cloud', 'architecture:User / client',
      'explain:Code snippet', 'explain:Information', 'explain:Heading & description', 'explain:Note', 'explain:Warning',
      'explain:Comparison', 'explain:Label', 'explain:Annotation',
    ]) {
      expect(names, name).toContain(name);
    }
  });

  it('builds real, self-consistent elements for every component', () => {
    for (const def of allComponents()) {
      const elements = buildComponent(def);
      expect(elements.length, def.id).toBeGreaterThan(0);
      expectSound(elements, def.id);
    }
  });

  it('gives each build its own ids so a component can be placed many times', () => {
    const def = allComponents()[0];
    expect(buildComponent(def)[0].id).not.toBe(buildComponent(def)[0].id);
  });

  it('provides the ten templates, each a sound diagram', () => {
    const templates = allTemplates();
    expect(templates.map((t) => t.id)).toEqual(['flowchart', 'architecture', 'microservices', 'database', 'api-lifecycle', 'sequence', 'decision', 'mindmap', 'learning', 'blank']);
    for (const template of templates) {
      const elements = buildTemplate(template);
      if (template.id === 'blank') {
        expect(elements).toEqual([]);
        continue;
      }
      expect(elements.length, template.id).toBeGreaterThanOrEqual(7);
      expect(elements.some((el) => el.type === 'line'), `${template.id}: has connections`).toBe(true);
      expectSound(elements, template.id);
    }
  });

  it('templates survive being saved in a project and reopened', () => {
    for (const template of allTemplates()) {
      const board = addElements(emptyBoard(), buildTemplate(template));
      const text = serializeProject({
        docs: [{ id: 'b', kind: 'board', name: template.name, dirty: false }],
        activeId: 'b',
        split: false,
        splitRatio: 0.5,
        boards: { b: board },
        views: {},
        textOf: () => '',
      });
      const parsed = parseProject(text);
      const doc = parsed.documents[0];
      expect(parsed.warnings, template.id).toEqual([]);
      expect(doc.kind === 'board' && doc.board.elements, template.id).toEqual(board.elements);
    }
  });
});
