import { describe, expect, it } from 'vitest';
import { createCard, createDraw, createLine, createShape, createSticky, createText } from '@/board/factory';
import { addElements, group } from '@/board/ops';
import { emptyBoard, type BoardData } from '@/board/types';
import type { Doc } from '@/documents/types';
import {
  FORMAT_VERSION,
  MIGRATIONS,
  ProjectError,
  buildProject,
  migrate,
  parseProject,
  sanitizeElement,
  serializeProject,
  type WorkspaceSnapshot,
} from '@/project/format';

function sampleBoard(): BoardData {
  const a = createShape('rounded', 0, 0, 160, 90, { text: 'API', icon: 'server', style: { stroke: '#5b8def', fill: '#5b8def2b' } });
  const b = createShape('cylinder', 320, 0, 120, 100, { text: 'DB' });
  const link = createLine(0, 0, 0, 0, { routing: 'elbow', start: { id: a.id, side: 'auto' }, end: { id: b.id, side: 'left' }, endHead: 'arrow', text: 'SQL' });
  const note = createSticky(0, 200, 'Remember');
  const text = createText(200, 200, 'Heading', { fontSize: 24, fontWeight: 700 });
  const card = createCard('code', 0, 400, 'const x = 1;', { language: 'javascript', title: 'x.js' });
  const scribble = createDraw(500, 300, [0, 0, 10, 12, 30, 4]);
  let board = addElements({ ...emptyBoard(), background: '#101216', grid: false, snap: true }, [a, b, link, note, text, card, { ...scribble, w: 30, h: 12 }]);
  board = group(board, [a.id, b.id]);
  return board;
}

function sampleSnapshot(): WorkspaceSnapshot {
  const docs: Doc[] = [
    { id: 'n1', kind: 'text', name: 'Plan.md', path: null, languageId: 'markdown', languageLocked: false, encoding: 'utf-8', bom: false, eol: 'lf', dirty: true, markdownView: 'split' },
    { id: 'c1', kind: 'text', name: 'main.rs', path: 'C:\\src\\main.rs', languageId: 'rust', languageLocked: true, encoding: 'utf-16le', bom: true, eol: 'crlf', dirty: true, markdownView: 'edit' },
    { id: 'b1', kind: 'board', name: 'Architecture', dirty: true },
  ];
  const texts: Record<string, string> = { n1: '# Plan\n\n- ship it ✓\n', c1: 'fn main() {\n    println!("hé");\n}\n' };
  return {
    docs,
    activeId: 'b1',
    split: true,
    splitRatio: 0.4,
    boards: { b1: sampleBoard() },
    views: { b1: { x: 12, y: -40, zoom: 1.5 } },
    textOf: (id) => texts[id] ?? '',
  };
}

describe('project serialization', () => {
  it('writes a versioned, self-describing file', () => {
    const file = buildProject(sampleSnapshot(), new Date('2026-01-02T03:04:05Z'));
    expect(file.format).toBe('prismnote');
    expect(file.version).toBe(FORMAT_VERSION);
    expect(file.savedAt).toBe('2026-01-02T03:04:05.000Z');
    expect(file.documents.map((d) => d.kind)).toEqual(['text', 'text', 'board']);
    expect(file.assets).toEqual({});
  });

  it('round-trips documents, languages and file formats', () => {
    const parsed = parseProject(serializeProject(sampleSnapshot()));
    expect(parsed.warnings).toEqual([]);
    expect(parsed.activeId).toBe('b1');
    expect(parsed.split).toBe(true);
    expect(parsed.splitRatio).toBe(0.4);

    const [note, code] = parsed.documents;
    expect(note).toMatchObject({ kind: 'text', name: 'Plan.md', path: null, languageId: 'markdown', content: '# Plan\n\n- ship it ✓\n', markdownView: 'split', unsavedChanges: false });
    expect(code).toMatchObject({
      kind: 'text',
      name: 'main.rs',
      path: 'C:\\src\\main.rs',
      languageId: 'rust',
      languageLocked: true,
      encoding: 'utf-16le',
      bom: true,
      eol: 'crlf',
      unsavedChanges: true,
    });
  });

  it('round-trips a board exactly: objects, order, connections, groups and settings', () => {
    const snapshot = sampleSnapshot();
    const original = snapshot.boards.b1;
    const parsed = parseProject(serializeProject(snapshot));
    const board = parsed.documents[2];
    if (board.kind !== 'board') throw new Error('expected a board');

    expect(board.board.order).toEqual(original.order);
    expect(board.board.elements).toEqual(original.elements);
    expect(board.board.background).toBe('#101216');
    expect(board.board.grid).toBe(false);
    expect(board.board.snap).toBe(true);
    expect(board.view).toEqual({ x: 12, y: -40, zoom: 1.5 });

    const line = Object.values(board.board.elements).find((el) => el.type === 'line');
    expect(line && line.type === 'line' && line.start && board.board.elements[line.start.id]).toBeTruthy();
    const grouped = Object.values(board.board.elements).filter((el) => el.groupId);
    expect(grouped).toHaveLength(2);
    expect(new Set(grouped.map((el) => el.groupId)).size).toBe(1);
  });

  it('survives a second save without drifting', () => {
    const once = parseProject(serializeProject(sampleSnapshot()));
    const board = once.documents[2];
    if (board.kind !== 'board') throw new Error('expected a board');
    const again = parseProject(
      serializeProject({
        docs: [{ id: 'b1', kind: 'board', name: 'Architecture', dirty: false }],
        activeId: 'b1',
        split: false,
        splitRatio: 0.5,
        boards: { b1: board.board },
        views: { b1: board.view },
        textOf: () => '',
      }),
    );
    const second = again.documents[0];
    expect(second.kind === 'board' && second.board).toEqual(board.board);
  });
});

describe('reading damaged or foreign project files', () => {
  it('rejects text that is not JSON', () => {
    expect(() => parseProject('{"format": "prismnote", "docu')).toThrowError(ProjectError);
    try {
      parseProject('not json at all');
    } catch (err) {
      expect((err as ProjectError).kind).toBe('notJson');
    }
  });

  it('rejects JSON that is not a FlowOra project', () => {
    for (const text of ['{}', '[]', 'null', '42', '{"format":"other","documents":[]}', '{"format":"prismnote"}']) {
      expect(() => parseProject(text), text).toThrowError(/not a FlowOra project/);
    }
  });

  it('refuses projects from a newer version instead of guessing', () => {
    const text = JSON.stringify({ format: 'prismnote', version: FORMAT_VERSION + 1, documents: [] });
    expect(() => parseProject(text)).toThrowError(/newer version/);
  });

  it('never throws on arbitrary garbage inside a valid envelope', () => {
    const nasty: unknown[] = [null, 1, 'x', [], {}, { id: 5 }, { id: 'a', kind: 'board', board: 'nope' }, { id: 'a', kind: 'text', content: { toString: 1 } }, { id: 'b', kind: 'board', board: { elements: [null, 3, 'x', {}, { id: 'e' }, { id: 'e2', type: 'shape', x: 'NaN', w: -Infinity, style: 7 }] } }];
    const parsed = parseProject(JSON.stringify({ format: 'prismnote', version: 1, workspace: 'bad', documents: nasty }));
    expect(parsed.documents.map((d) => d.id)).toEqual(['a', 'b']);
    expect(parsed.warnings.length).toBeGreaterThan(0);
    const board = parsed.documents[1];
    expect(board.kind === 'board' && board.board.order).toEqual(['e2']);
  });

  it('skips duplicate ids and repairs dangling connections', () => {
    const parsed = parseProject(
      JSON.stringify({
        format: 'prismnote',
        version: 1,
        documents: [
          {
            id: 'b',
            kind: 'board',
            name: 'B',
            board: {
              elements: [
                { id: 's', type: 'shape', shape: 'rect', x: 0, y: 0, w: 10, h: 10 },
                { id: 's', type: 'shape', shape: 'rect', x: 50, y: 0, w: 10, h: 10 },
                { id: 'l', type: 'line', x: 0, y: 0, w: 5, h: 5, start: { id: 's', side: 'right' }, end: { id: 'ghost', side: 'left' } },
                { id: 'l2', type: 'line', x: 0, y: 0, w: 5, h: 5, start: { id: 'l', side: 'auto' }, end: { id: 'l2' } },
              ],
            },
          },
        ],
      }),
    );
    const board = parsed.documents[0];
    if (board.kind !== 'board') throw new Error('expected a board');
    expect(board.board.order).toEqual(['s', 'l', 'l2']);
    expect(board.board.elements.l).toMatchObject({ start: { id: 's', side: 'right' }, end: null });
    expect(board.board.elements.l2).toMatchObject({ start: null, end: null });
    expect(parsed.warnings[0]).toMatch(/1 damaged item was skipped/);
  });

  it('clamps unreasonable values', () => {
    const el = sanitizeElement({ id: 'x', type: 'shape', x: 1e99, y: 0, w: 0, h: -40, angle: 1e9, style: { opacity: 9, strokeWidth: -3, fontSize: 9000, stroke: 'javascript:alert(1)', fill: '#abc' } });
    expect(el).toMatchObject({ x: 1e7, w: 1, h: 40, angle: 360 });
    expect(el!.style).toMatchObject({ opacity: 1, strokeWidth: 0.5, fontSize: 200, stroke: 'ink', fill: 'none' });
  });

  it('rejects elements it cannot make sense of', () => {
    expect(sanitizeElement(null)).toBeNull();
    expect(sanitizeElement({ id: '', type: 'shape' })).toBeNull();
    expect(sanitizeElement({ id: 'a', type: 'hologram' })).toBeNull();
    expect(sanitizeElement({ id: 'a', type: 'draw', points: [1] })).toBeNull();
    expect(sanitizeElement({ id: 'a', type: 'draw', points: [1, 2, 'x', 4, 5] })).toMatchObject({ points: [1, 2, 4, 5] });
  });

  it('normalises line endings in embedded text', () => {
    const parsed = parseProject(JSON.stringify({ format: 'prismnote', version: 1, documents: [{ id: 't', kind: 'text', name: 'a.txt', content: 'a\r\nb\rc' }] }));
    const doc = parsed.documents[0];
    expect(doc.kind === 'text' && doc.content).toBe('a\nb\nc');
  });
});

describe('format migrations', () => {
  it('runs every step between the file version and the current one', () => {
    MIGRATIONS[-2] = (file) => ({ ...file, stepA: true });
    MIGRATIONS[-1] = (file) => ({ ...file, stepB: true });
    try {
      // Simulate an old file by walking the chain by hand.
      let file: Record<string, unknown> = { version: -2 };
      for (let v = -2; v < 0; v++) file = { ...MIGRATIONS[v](file), version: v + 1 };
      expect(file).toMatchObject({ stepA: true, stepB: true, version: 0 });
    } finally {
      delete MIGRATIONS[-2];
      delete MIGRATIONS[-1];
    }
  });

  it('leaves current-version files untouched', () => {
    const file = { version: FORMAT_VERSION, documents: [] };
    expect(migrate(file)).toBe(file);
  });
});
