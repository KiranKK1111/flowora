import { beforeEach, describe, expect, it, vi } from 'vitest';

/* In-memory stand-ins for the disk and for the app's drafts folder. */
const disk = new Map<string, { content: string; encoding: string; bom: boolean; eol: string }>();
const drafts = new Map<string, string>();
const draftWrites: string[] = [];
let failDraftWrites = false;
const key = (path: string) => path.toLowerCase();

vi.mock('@/files/fs', () => {
  class FsError extends Error {
    constructor(
      public kind: string,
      message: string,
    ) {
      super(message);
    }
  }
  return {
    FsError,
    hasNativeShell: () => true,
    readTextFile: async (path: string) => {
      const file = disk.get(key(path));
      if (!file) throw new FsError('notFound', `${path} no longer exists.`);
      return { path, ...file, size: file.content.length };
    },
    writeTextFile: async (path: string, content: string, format: { encoding: string; bom: boolean; eol: string }) => {
      disk.set(key(path), { content, ...format });
      return { encoding: format.encoding, bom: format.bom, size: content.length };
    },
    writeBinaryFile: async () => {},
    fileExists: async (path: string) => disk.has(key(path)),
    takeLaunchFiles: async () => [],
    pickFilesToOpen: async () => [],
    pickSavePath: async () => null,
    readClipboardText: async () => '',
    writeClipboardText: async () => {},
    dialogQueue: { open: () => {}, save: () => {} },
    draftWrite: async (name: string, content: string) => {
      if (failDraftWrites) throw new FsError('io', 'disk full');
      drafts.set(name, content);
      draftWrites.push(name);
    },
    draftReadAll: async () => [...drafts].map(([name, content]) => ({ name, content })),
    draftRemove: async (name: string) => void drafts.delete(name),
    draftClear: async () => drafts.clear(),
  };
});

import * as boardActions from '@/board/actions';
import { createLine, createShape } from '@/board/factory';
import { clearHistory } from '@/board/history';
import { setMeasure } from '@/board/text';
import { closeDoc, newBoard, newTextDoc, openPaths, saveDoc } from '@/documents/actions';
import { clearDrafts, flushDrafts, resetDraftState, restoreSession, startDrafts, useDraftStatus } from '@/documents/drafts';
import type { TextDoc } from '@/documents/types';
import { getText, resetBuffers } from '@/editor/buffers';
import { dispatchTo, ensureState } from '@/editor/setup';
import { getState, setState } from '@/state/store';

function type(docId: string, text: string): void {
  const state = ensureState(docId)!;
  dispatchTo(docId, { changes: { from: state.doc.length, insert: text } });
}

function answerNext(choice: string): void {
  const timer = setInterval(() => {
    const request = getState().confirm;
    if (request) {
      clearInterval(timer);
      request.resolve(choice);
    }
  }, 1);
  setTimeout(() => clearInterval(timer), 500);
}

/** Everything a real restart forgets: the store, the editor buffers and the drafts module's memory. Disk and drafts stay. */
function restart(): void {
  resetDraftState();
  resetBuffers();
  clearHistory();
  setState({
    docs: {},
    order: [],
    activeId: null,
    lastTextId: null,
    lastBoardId: null,
    boards: {},
    boardUi: {},
    split: false,
    project: { path: null, structureDirty: false },
    toasts: [],
    confirm: null,
  });
}

const names = () => getState().order.map((id) => getState().docs[id].name);
const docNamed = (name: string) => Object.values(getState().docs).find((d) => d.name === name)!;
const session = () => JSON.parse(drafts.get('session.json') ?? '{"documents":[]}') as { documents: { name: string; dirty: boolean }[] };

beforeEach(() => {
  disk.clear();
  drafts.clear();
  draftWrites.length = 0;
  failDraftWrites = false;
  setMeasure((text) => text.length * 8);
  restart();
  startDrafts();
});

describe('keeping drafts', () => {
  it('brings back an unsaved note after a restart', async () => {
    const id = newTextDoc('markdown');
    type(id, '# Ideas\n\n- never lose this');
    await flushDrafts();
    restart();
    expect(names()).toEqual([]);

    expect(await restoreSession()).toBe(1);
    expect(names()).toEqual(['Untitled-1.md']);
    const restored = docNamed('Untitled-1.md') as TextDoc;
    expect(getText(restored.id)).toBe('# Ideas\n\n- never lose this');
    expect(restored).toMatchObject({ dirty: true, path: null, languageId: 'markdown' });
  });

  it('brings back a board with its shapes, connections and view', async () => {
    const id = newBoard();
    const a = createShape('rounded', 0, 0, 120, 60, { text: 'API' });
    const b = createShape('cylinder', 300, 0, 100, 90, { text: 'DB' });
    const link = createLine(0, 0, 0, 0, { start: { id: a.id, side: 'auto' }, end: { id: b.id, side: 'auto' }, endHead: 'arrow' });
    boardActions.commit(id, { ...boardActions.getBoard(id), elements: { [a.id]: a, [b.id]: b, [link.id]: link }, order: [a.id, b.id, link.id] });
    boardActions.setView(id, { x: 30, y: -12, zoom: 1.5 });
    const before = boardActions.getBoard(id);
    await flushDrafts();
    restart();

    expect(await restoreSession()).toBe(1);
    const restored = docNamed('Board 1');
    expect(getState().boards[restored.id]).toEqual(before);
    expect(getState().boardUi[restored.id].view).toEqual({ x: 30, y: -12, zoom: 1.5 });
    expect(restored.dirty).toBe(true);
  });

  it('keeps unsaved edits to a file, without touching the file', async () => {
    disk.set(key('C:\\work\\main.py'), { content: 'print(1)\n', encoding: 'utf-8', bom: false, eol: 'lf' });
    await openPaths(['C:\\work\\main.py']);
    const id = getState().activeId!;
    type(id, 'print(2)\n');
    await flushDrafts();
    expect(disk.get(key('C:\\work\\main.py'))!.content).toBe('print(1)\n');
    restart();

    await restoreSession();
    const restored = docNamed('main.py') as TextDoc;
    expect(getText(restored.id)).toBe('print(1)\nprint(2)\n');
    expect(restored).toMatchObject({ path: 'C:\\work\\main.py', dirty: true, languageId: 'python' });
    // Saving now writes the restored edits to the original file.
    expect(await saveDoc(restored.id)).toBe(true);
    expect(disk.get(key('C:\\work\\main.py'))!.content).toBe('print(1)\nprint(2)\n');
  });

  it('stores no copy of a saved, unchanged file: it is reopened from disk', async () => {
    disk.set(key('C:\\work\\big.log'), { content: 'x'.repeat(5000), encoding: 'utf-8', bom: false, eol: 'lf' });
    await openPaths(['C:\\work\\big.log']);
    await flushDrafts();
    expect([...drafts.keys()]).toEqual(['session.json']);
    disk.get(key('C:\\work\\big.log'))!.content = 'changed on disk';
    restart();

    expect(await restoreSession()).toBe(0);
    const restored = docNamed('big.log') as TextDoc;
    expect(getText(restored.id)).toBe('changed on disk');
    expect(restored.dirty).toBe(false);
  });

  it('restores tab order, the focused tab and the split layout', async () => {
    const note = newTextDoc('markdown');
    type(note, 'a');
    const board = newBoard();
    const code = newTextDoc('rust');
    type(code, 'fn main() {}');
    setState({ split: true, splitRatio: 0.35, activeId: board, lastTextId: code, lastBoardId: board });
    await flushDrafts();
    restart();

    await restoreSession();
    expect(names()).toEqual(['Untitled-1.md', 'Board 1', 'Untitled-1.rs']);
    const s = getState();
    expect(s.docs[s.activeId!].name).toBe('Board 1');
    expect(s.split).toBe(true);
    expect(s.splitRatio).toBe(0.35);
  });
});

describe('when drafts go away', () => {
  it('drops the draft once the document is saved to a file', async () => {
    disk.set(key('C:\\work\\a.txt'), { content: 'one', encoding: 'utf-8', bom: false, eol: 'lf' });
    await openPaths(['C:\\work\\a.txt']);
    const id = getState().activeId!;
    type(id, ' two');
    await flushDrafts();
    expect([...drafts.keys()].some((name) => name.startsWith('doc-'))).toBe(true);

    await saveDoc(id);
    await flushDrafts();
    expect([...drafts.keys()]).toEqual(['session.json']);
    expect(session().documents).toEqual([expect.objectContaining({ name: 'a.txt', dirty: false })]);
  });

  it('drops the draft when a document is closed without saving', async () => {
    const keep = newTextDoc('markdown');
    type(keep, 'keep me');
    const toss = newTextDoc('plaintext');
    type(toss, 'throw me away');
    await flushDrafts();
    expect(drafts.size).toBe(3);

    answerNext('discard');
    expect(await closeDoc(toss)).toBe(true);
    await flushDrafts();
    expect(drafts.size).toBe(2);
    restart();

    await restoreSession();
    expect(names()).toEqual(['Untitled-1.md']);
    expect(getText(docNamed('Untitled-1.md').id)).toBe('keep me');
  });

  it('keeps the draft when closing is cancelled', async () => {
    const id = newTextDoc('plaintext');
    type(id, 'still here');
    answerNext('cancel');
    expect(await closeDoc(id)).toBe(false);
    await flushDrafts();
    restart();
    await restoreSession();
    expect(getText(docNamed('Untitled-1.txt').id)).toBe('still here');
  });

  it('starts empty after drafts are cleared', async () => {
    type(newTextDoc('markdown'), 'x');
    await flushDrafts();
    await clearDrafts();
    restart();
    expect(await restoreSession()).toBe(0);
    expect(names()).toEqual([]);
  });
});

describe('writing drafts efficiently and safely', () => {
  it('rewrites only what changed', async () => {
    const a = newTextDoc('markdown');
    const b = newTextDoc('plaintext');
    type(a, 'first');
    type(b, 'second');
    await flushDrafts();
    draftWrites.length = 0;

    await flushDrafts();
    expect(draftWrites).toEqual([]); // nothing changed, nothing written

    type(a, ' more');
    await flushDrafts();
    expect(draftWrites.filter((n) => n.startsWith('doc-'))).toHaveLength(1);
  });

  it('writes on its own shortly after a change', async () => {
    vi.useFakeTimers();
    try {
      const id = newTextDoc('markdown');
      type(id, 'typed and left alone');
      expect(useDraftStatus.getState().pending).toBe(true);
      await vi.advanceTimersByTimeAsync(1200);
      expect(useDraftStatus.getState().pending).toBe(false);
      expect([...drafts.values()].some((content) => content.includes('typed and left alone'))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports a failed write and recovers on the next one', async () => {
    const id = newTextDoc('markdown');
    type(id, 'important');
    failDraftWrites = true;
    await flushDrafts();
    expect(useDraftStatus.getState().failed).toBe(true);

    failDraftWrites = false;
    type(id, ' work');
    await flushDrafts();
    expect(useDraftStatus.getState().failed).toBe(false);
    expect([...drafts.values()].some((content) => content.includes('important work'))).toBe(true);
  });

  it('survives damaged draft files', async () => {
    const id = newTextDoc('markdown');
    type(id, 'good note');
    const board = newBoard();
    boardActions.commit(board, { ...boardActions.getBoard(board), elements: { s: createShape('rect', 0, 0, 10, 10) }, order: ['s'] });
    await flushDrafts();
    // Corrupt the board's draft and add junk.
    const boardFile = [...drafts.keys()].find((name) => name.includes(board.replace(/[^A-Za-z0-9_-]/g, '')))!;
    drafts.set(boardFile, '{"board": {"elements": [{"id": "ok", "type": "shape", "x": 0, "y": 0, "w": 50, "h": 50}, 42, {"type": "nonsense"}]');
    drafts.set('doc-unknown.json', 'not json');
    restart();

    await restoreSession();
    expect(names()).toEqual(['Untitled-1.md']); // the unreadable board is skipped, the note survives
    expect(getText(docNamed('Untitled-1.md').id)).toBe('good note');
  });

  it('ignores a session file it cannot understand', async () => {
    for (const bad of ['', 'garbage', '[]', '{"version": 99, "documents": [{}]}', '{"version": 1, "documents": "no"}', '{"version": 1, "documents": []}']) {
      drafts.clear();
      drafts.set('session.json', bad);
      restart();
      expect(await restoreSession(), bad).toBe(0);
      expect(names()).toEqual([]);
    }
  });

  it('skips a saved file that has since been deleted, and says so', async () => {
    disk.set(key('C:\\work\\gone.txt'), { content: 'x', encoding: 'utf-8', bom: false, eol: 'lf' });
    await openPaths(['C:\\work\\gone.txt']);
    type(newTextDoc('markdown'), 'note');
    await flushDrafts();
    disk.delete(key('C:\\work\\gone.txt'));
    restart();

    await restoreSession();
    expect(names()).toEqual(['Untitled-1.md']);
    expect(getState().toasts.some((t) => /gone\.txt could not be reopened/.test(t.message))).toBe(true);
  });
});
