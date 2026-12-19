import { beforeEach, describe, expect, it, vi } from 'vitest';

/* An in-memory disk standing in for the native backend. */
interface FakeFile {
  content: string;
  encoding: string;
  bom: boolean;
  eol: string;
  readOnly?: boolean;
}

const disk = new Map<string, FakeFile>();
const writes: string[] = [];
const dialog = { save: [] as (string | null)[], open: [] as string[][] };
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
      if (file.encoding === 'binary') throw new FsError('binary', 'This looks like a binary file.');
      return { path, content: file.content, encoding: file.encoding, bom: file.bom, eol: file.eol, size: file.content.length };
    },
    writeTextFile: async (path: string, content: string, format: { encoding: string; bom: boolean; eol: string }) => {
      if (disk.get(key(path))?.readOnly) throw new FsError('permissionDenied', `${path} is read-only.`);
      disk.set(key(path), { content, ...format });
      writes.push(path);
      return { encoding: format.encoding, bom: format.bom, size: content.length };
    },
    writeBinaryFile: async () => {},
    fileExists: async (path: string) => disk.has(key(path)),
    takeLaunchFiles: async () => [],
    pickFilesToOpen: async () => dialog.open.shift() ?? [],
    pickSavePath: async () => (dialog.save.length ? dialog.save.shift()! : null),
    readClipboardText: async () => '',
    writeClipboardText: async () => {},
    dialogQueue: { open: () => {}, save: () => {} },
  };
});

import * as boardActions from '@/board/actions';
import { createShape } from '@/board/factory';
import { setMeasure } from '@/board/text';
import {
  closeDoc,
  closeProject,
  confirmDiscardAll,
  goToMode,
  newBoard,
  newTextDoc,
  openPaths,
  openProject,
  openWithDialog,
  redoActive,
  renameDoc,
  saveDoc,
  saveDocAs,
  saveProject,
  setLanguage,
  toggleSplit,
  undoActive,
} from '@/documents/actions';
import type { TextDoc } from '@/documents/types';
import { getText, resetBuffers } from '@/editor/buffers';
import { undo as undoCommand } from '@codemirror/commands';
import { applyHeadless, dispatchTo, ensureState } from '@/editor/setup';
import { getState, hasUnsavedWork, setState } from '@/state/store';

/** Answers the next confirmation dialog the app shows. */
function answerNext(choice: string): () => string[] {
  const seen: string[] = [];
  const timer = setInterval(() => {
    const request = getState().confirm;
    if (request) {
      seen.push(request.title);
      clearInterval(timer);
      request.resolve(choice);
    }
  }, 1);
  setTimeout(() => clearInterval(timer), 500);
  return () => seen;
}

function type(docId: string, text: string, at?: number): void {
  const state = ensureState(docId)!;
  dispatchTo(docId, { changes: { from: at ?? state.doc.length, insert: text } });
}

function undo(docId: string): void {
  undoCommand({ state: ensureState(docId)!, dispatch: (transaction) => applyHeadless(docId, transaction) });
}

const doc = (id: string) => getState().docs[id] as TextDoc;
const names = () => getState().order.map((id) => getState().docs[id].name);
const errors = () => getState().toasts.filter((t) => t.tone === 'error').map((t) => t.message);

beforeEach(() => {
  disk.clear();
  writes.length = 0;
  dialog.save.length = 0;
  dialog.open.length = 0;
  resetBuffers();
  setMeasure((text) => text.length * 8);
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
    recents: [],
    toasts: [],
    confirm: null,
  });
});

describe('opening files', () => {
  it('opens a file with its language, encoding and line endings', async () => {
    disk.set(key('C:\\work\\Server.py'), { content: 'print("hi")\n', encoding: 'utf-16le', bom: true, eol: 'crlf' });
    await openPaths(['C:\\work\\Server.py']);
    const id = getState().activeId!;
    expect(doc(id)).toMatchObject({ name: 'Server.py', path: 'C:\\work\\Server.py', languageId: 'python', encoding: 'utf-16le', bom: true, eol: 'crlf', dirty: false });
    expect(getText(id)).toBe('print("hi")\n');
    expect(getState().recents[0]).toEqual({ path: 'C:\\work\\Server.py', name: 'Server.py' });
    expect(writes).toEqual([]);
  });

  it('focuses the existing tab instead of opening a file twice', async () => {
    disk.set(key('C:\\a\\notes.txt'), { content: 'x', encoding: 'utf-8', bom: false, eol: 'lf' });
    await openPaths(['C:\\a\\notes.txt']);
    newTextDoc('markdown');
    await openPaths(['c:/a/NOTES.TXT']);
    expect(names()).toEqual(['notes.txt', 'Untitled-1.md']);
    expect(doc(getState().activeId!).name).toBe('notes.txt');
  });

  it('replaces an untouched empty note, like a fresh notepad would', async () => {
    newTextDoc('plaintext');
    disk.set(key('C:\\a\\real.json'), { content: '{}', encoding: 'utf-8', bom: false, eol: 'lf' });
    await openPaths(['C:\\a\\real.json']);
    expect(names()).toEqual(['real.json']);
  });

  it('reports missing and binary files without opening anything', async () => {
    disk.set(key('C:\\a\\photo.png'), { content: '', encoding: 'binary', bom: false, eol: 'lf' });
    await openPaths(['C:\\a\\gone.txt', 'C:\\a\\photo.png']);
    expect(names()).toEqual([]);
    expect(errors()).toHaveLength(2);
    expect(errors()[0]).toMatch(/Could not open gone\.txt/);
    expect(errors()[1]).toMatch(/binary/);
  });

  it('opens several files from the dialog', async () => {
    disk.set(key('C:\\a\\one.ts'), { content: '1', encoding: 'utf-8', bom: false, eol: 'lf' });
    disk.set(key('C:\\a\\two.rs'), { content: '2', encoding: 'utf-8', bom: false, eol: 'lf' });
    dialog.open.push(['C:\\a\\one.ts', 'C:\\a\\two.rs']);
    await openWithDialog();
    expect(names()).toEqual(['one.ts', 'two.rs']);
    expect(getState().order.map((id) => doc(id).languageId)).toEqual(['typescript', 'rust']);
  });
});

describe('editing and saving', () => {
  it('tracks unsaved changes exactly, including undo back to the saved text', async () => {
    disk.set(key('C:\\a\\a.txt'), { content: 'hello', encoding: 'utf-8', bom: false, eol: 'lf' });
    await openPaths(['C:\\a\\a.txt']);
    const id = getState().activeId!;
    expect(doc(id).dirty).toBe(false);
    type(id, ' world');
    expect(doc(id).dirty).toBe(true);
    expect(hasUnsavedWork(getState())).toBe(true);
    undo(id);
    expect(getText(id)).toBe('hello');
    expect(doc(id).dirty).toBe(false);
  });

  it('never writes to disk until the user saves', async () => {
    disk.set(key('C:\\a\\a.txt'), { content: 'original', encoding: 'utf-8', bom: false, eol: 'lf' });
    await openPaths(['C:\\a\\a.txt']);
    type(getState().activeId!, ' + edits');
    expect(disk.get(key('C:\\a\\a.txt'))!.content).toBe('original');
    expect(writes).toEqual([]);
  });

  it('saves in place with the original extension, encoding and line endings', async () => {
    disk.set(key('C:\\a\\legacy.txt'), { content: 'café', encoding: 'windows-1252', bom: false, eol: 'crlf' });
    await openPaths(['C:\\a\\legacy.txt']);
    const id = getState().activeId!;
    type(id, '\nmore');
    expect(await saveDoc(id)).toBe(true);
    expect(disk.get(key('C:\\a\\legacy.txt'))).toMatchObject({ content: 'café\nmore', encoding: 'windows-1252', bom: false, eol: 'crlf' });
    expect(doc(id).dirty).toBe(false);
    expect(writes).toEqual(['C:\\a\\legacy.txt']);
  });

  it('asks where to save a new file and takes on that name and language', async () => {
    const id = newTextDoc('plaintext');
    type(id, 'print(1)');
    dialog.save.push('C:\\out\\script.py');
    expect(await saveDoc(id)).toBe(true);
    expect(doc(id)).toMatchObject({ name: 'script.py', path: 'C:\\out\\script.py', languageId: 'python', dirty: false });
    expect(disk.get(key('C:\\out\\script.py'))!.content).toBe('print(1)');
  });

  it('keeps a hand-picked language when saving under a new name', async () => {
    const id = newTextDoc('plaintext');
    setLanguage(id, 'sql');
    type(id, 'select 1');
    dialog.save.push('C:\\out\\query.txt');
    await saveDocAs(id);
    expect(doc(id)).toMatchObject({ name: 'query.txt', languageId: 'sql', languageLocked: true });
  });

  it('does nothing when the save dialog is cancelled', async () => {
    const id = newTextDoc('plaintext');
    type(id, 'draft');
    expect(await saveDoc(id)).toBe(false);
    expect(doc(id)).toMatchObject({ path: null, dirty: true });
    expect(writes).toEqual([]);
  });

  it('keeps the document unsaved and says why when a save fails', async () => {
    disk.set(key('C:\\a\\locked.txt'), { content: 'keep', encoding: 'utf-8', bom: false, eol: 'lf', readOnly: true });
    await openPaths(['C:\\a\\locked.txt']);
    const id = getState().activeId!;
    type(id, '!');
    expect(await saveDoc(id)).toBe(false);
    expect(doc(id).dirty).toBe(true);
    expect(disk.get(key('C:\\a\\locked.txt'))!.content).toBe('keep');
    expect(errors()[0]).toMatch(/Could not save locked\.txt.*read-only/);
  });

  it('routes undo and redo to the active document', async () => {
    const id = newTextDoc('plaintext');
    type(id, 'abc');
    undoActive(); // no view is attached in this test, so the editor command is a no-op
    const board = newBoard();
    boardActions.commit(board, { ...boardActions.getBoard(board), elements: { s: createShape('rect', 0, 0, 10, 10) }, order: ['s'] });
    expect(boardActions.getBoard(board).order).toHaveLength(1);
    undoActive();
    expect(boardActions.getBoard(board).order).toHaveLength(0);
    redoActive();
    expect(boardActions.getBoard(board).order).toHaveLength(1);
  });
});

describe('closing', () => {
  it('closes clean documents without asking', async () => {
    const id = newTextDoc('plaintext');
    expect(await closeDoc(id)).toBe(true);
    expect(names()).toEqual([]);
    expect(getState().activeId).toBeNull();
  });

  it('asks before closing unsaved work, and Cancel keeps it', async () => {
    const id = newTextDoc('plaintext');
    type(id, 'precious');
    const asked = answerNext('cancel');
    expect(await closeDoc(id)).toBe(false);
    expect(asked()).toEqual([`Save changes to ${doc(id).name}?`]);
    expect(names()).toHaveLength(1);
  });

  it('saves first when asked to, and stays open if that save is abandoned', async () => {
    const id = newTextDoc('plaintext');
    type(id, 'precious');
    answerNext('save');
    expect(await closeDoc(id)).toBe(false); // the Save As dialog was cancelled
    expect(names()).toHaveLength(1);

    dialog.save.push('C:\\out\\precious.txt');
    answerNext('save');
    expect(await closeDoc(id)).toBe(true);
    expect(disk.get(key('C:\\out\\precious.txt'))!.content).toBe('precious');
    expect(names()).toEqual([]);
  });

  it('discards only when told to', async () => {
    const id = newTextDoc('plaintext');
    type(id, 'scratch');
    answerNext('discard');
    expect(await closeDoc(id)).toBe(true);
    expect(writes).toEqual([]);
  });

  it('moves focus to a neighbouring tab', async () => {
    const a = newTextDoc('plaintext');
    const b = newTextDoc('javascript');
    const c = newTextDoc('python');
    setState({ activeId: b });
    await closeDoc(b);
    expect(getState().activeId).toBe(c);
    await closeDoc(c);
    expect(getState().activeId).toBe(a);
  });

  it('guards the whole workspace when quitting', async () => {
    expect(await confirmDiscardAll('Quit')).toBe(true); // nothing open, nothing to ask
    const id = newTextDoc('plaintext');
    type(id, 'x');
    const asked = answerNext('cancel');
    expect(await confirmDiscardAll('Quit')).toBe(false);
    expect(asked()).toHaveLength(1);
    answerNext('discard');
    expect(await confirmDiscardAll('Quit')).toBe(true);
  });
});

describe('workspace', () => {
  it('numbers untitled documents and boards without clashes', () => {
    newTextDoc('markdown');
    newTextDoc('markdown');
    newTextDoc('python');
    newBoard();
    newBoard();
    expect(names()).toEqual(['Untitled-1.md', 'Untitled-2.md', 'Untitled-1.py', 'Board 1', 'Board 2']);
  });

  it('switches between Notes, Code and Board, creating what is missing', () => {
    const code = newTextDoc('rust');
    expect(goToMode('notes')).toBe(true);
    expect(doc(getState().activeId!).languageId).toBe('markdown');
    expect(goToMode('board')).toBe(true);
    expect(getState().docs[getState().activeId!].kind).toBe('board');
    expect(goToMode('code')).toBe(true);
    expect(getState().activeId).toBe(code);
  });

  it('asks the caller to offer a choice when there is no code file yet', () => {
    newTextDoc('markdown');
    expect(goToMode('code')).toBe(false);
  });

  it('split view pairs a document with a board, creating the missing half', () => {
    const note = newTextDoc('markdown');
    toggleSplit();
    const s = getState();
    expect(s.split).toBe(true);
    expect(s.lastTextId).toBe(note);
    expect(s.lastBoardId && s.docs[s.lastBoardId].kind).toBe('board');
    expect(s.activeId).toBe(note);
    toggleSplit();
    expect(getState().split).toBe(false);
  });

  it('renames boards and unfiled notes, re-detecting the language', () => {
    const note = newTextDoc('plaintext');
    renameDoc(note, 'query.sql');
    expect(doc(note)).toMatchObject({ name: 'query.sql', languageId: 'sql' });
    const board = newBoard();
    renameDoc(board, '  Login flow  ');
    expect(getState().docs[board].name).toBe('Login flow');
    renameDoc(board, '   ');
    expect(getState().docs[board].name).toBe('Login flow');
  });
});

describe('projects', () => {
  async function buildWorkspace() {
    disk.set(key('C:\\src\\main.go'), { content: 'package main\n', encoding: 'utf-8', bom: false, eol: 'lf' });
    await openPaths(['C:\\src\\main.go']);
    const code = getState().activeId!;
    const note = newTextDoc('markdown');
    type(note, '# Design\n');
    const board = newBoard();
    const a = createShape('rounded', 0, 0, 120, 60, { text: 'API' });
    const b = createShape('cylinder', 300, 0, 100, 90, { text: 'DB' });
    boardActions.insertElements(board, [a, b], { x: 200, y: 100 });
    boardActions.setView(board, { x: 40, y: 20, zoom: 0.75 });
    return { code, note, board };
  }

  it('saves the whole workspace to a .prismnote and clears the unsaved marks', async () => {
    const { note, board } = await buildWorkspace();
    dialog.save.push('C:\\projects\\design');
    expect(await saveProject()).toBe(true);

    expect(getState().project).toEqual({ path: 'C:\\projects\\design.prismnote', structureDirty: false });
    const saved = JSON.parse(disk.get(key('C:\\projects\\design.prismnote'))!.content);
    expect(saved).toMatchObject({ format: 'prismnote', version: 1 });
    expect(saved.documents.map((d: { name: string }) => d.name)).toEqual(['main.go', 'Untitled-1.md', 'Board 1']);
    expect(doc(note).dirty).toBe(false);
    expect(getState().docs[board].dirty).toBe(false);
    expect(hasUnsavedWork(getState())).toBe(false);
  });

  it('does not write linked source files when the project is saved', async () => {
    const { code } = await buildWorkspace();
    type(code, 'func main() {}\n');
    dialog.save.push('C:\\projects\\design.prismnote');
    await saveProject();
    expect(disk.get(key('C:\\src\\main.go'))!.content).toBe('package main\n');
    expect(doc(code).dirty).toBe(true);
    expect(writes).toEqual(['C:\\projects\\design.prismnote']);
  });

  it('reopens a project with documents, board objects, view and layout intact', async () => {
    const { board } = await buildWorkspace();
    toggleSplit();
    const before = boardActions.getBoard(board);
    dialog.save.push('C:\\projects\\design.prismnote');
    await saveProject();
    await closeProject();
    expect(names()).toEqual([]);

    expect(await openProject('C:\\projects\\design.prismnote')).toBe(true);
    expect(names()).toEqual(['main.go', 'Untitled-1.md', 'Board 1']);
    const s = getState();
    const boardId = s.order[2];
    expect(s.boards[boardId]).toEqual(before);
    expect(s.boardUi[boardId].view).toEqual({ x: 40, y: 20, zoom: 0.75 });
    expect(s.split).toBe(true);
    expect(getText(s.order[1])).toBe('# Design\n');
    expect(doc(s.order[0])).toMatchObject({ path: 'C:\\src\\main.go', languageId: 'go', dirty: false });
    expect(hasUnsavedWork(s)).toBe(false);
  });

  it('prefers the file on disk for linked documents, unless the project holds unsaved edits', async () => {
    const { code } = await buildWorkspace();
    dialog.save.push('C:\\projects\\p.prismnote');
    await saveProject();
    await closeProject();
    disk.get(key('C:\\src\\main.go'))!.content = 'package main // edited elsewhere\n';
    await openProject('C:\\projects\\p.prismnote');
    expect(getText(getState().order[0])).toBe('package main // edited elsewhere\n');
    void code;

    // Now leave an unsaved edit in the project and reopen.
    type(getState().order[0], '// local\n');
    await saveProject();
    answerNext('discard');
    await closeProject();
    await openProject('C:\\projects\\p.prismnote');
    const reopened = doc(getState().order[0]);
    expect(getText(reopened.id)).toContain('// local');
    expect(reopened.dirty).toBe(true);
    expect(disk.get(key('C:\\src\\main.go'))!.content).toBe('package main // edited elsewhere\n');
  });

  it('restores the embedded copy when a linked file has gone missing', async () => {
    await buildWorkspace();
    dialog.save.push('C:\\projects\\p.prismnote');
    await saveProject();
    await closeProject();
    disk.delete(key('C:\\src\\main.go'));
    await openProject('C:\\projects\\p.prismnote');
    const restored = doc(getState().order[0]);
    expect(getText(restored.id)).toBe('package main\n');
    expect(restored.dirty).toBe(true);
    expect(getState().toasts.some((t) => /was not found/.test(t.message))).toBe(true);
  });

  it('leaves the open workspace alone when a project file is damaged', async () => {
    const id = newTextDoc('plaintext');
    type(id, 'work in progress');
    disk.set(key('C:\\bad.prismnote'), { content: '{"format":"prismnote","version":1,"documents":[', encoding: 'utf-8', bom: false, eol: 'lf' });
    disk.set(key('C:\\other.prismnote'), { content: '{"hello":"world"}', encoding: 'utf-8', bom: false, eol: 'lf' });
    disk.set(key('C:\\future.prismnote'), { content: '{"format":"prismnote","version":999,"documents":[]}', encoding: 'utf-8', bom: false, eol: 'lf' });

    expect(await openProject('C:\\bad.prismnote')).toBe(false);
    expect(await openProject('C:\\other.prismnote')).toBe(false);
    expect(await openProject('C:\\future.prismnote')).toBe(false);
    expect(await openProject('C:\\missing.prismnote')).toBe(false);
    expect(errors()).toHaveLength(4);
    expect(names()).toEqual(['Untitled-1.txt']);
    expect(getText(id)).toBe('work in progress');
    expect(getState().confirm).toBeNull();
  });

  it('asks before a project replaces unsaved work', async () => {
    disk.set(key('C:\\p.prismnote'), { content: JSON.stringify({ format: 'prismnote', version: 1, documents: [{ id: 'n', kind: 'text', name: 'In project.md', content: 'x' }] }), encoding: 'utf-8', bom: false, eol: 'lf' });
    const id = newTextDoc('plaintext');
    type(id, 'unsaved');
    const asked = answerNext('cancel');
    expect(await openProject('C:\\p.prismnote')).toBe(false);
    expect(asked()).toHaveLength(1);
    expect(names()).toEqual(['Untitled-1.txt']);

    answerNext('discard');
    expect(await openProject('C:\\p.prismnote')).toBe(true);
    expect(names()).toEqual(['In project.md']);
  });

  it('asks before removing something that exists only in the project', async () => {
    const { code, note, board } = await buildWorkspace();
    dialog.save.push('C:\\projects\\p.prismnote');
    await saveProject();

    const asked = answerNext('cancel');
    expect(await closeDoc(board)).toBe(false);
    expect(asked()[0]).toMatch(/Remove Board 1 from the project/);
    expect(names()).toContain('Board 1');

    answerNext('remove');
    expect(await closeDoc(note)).toBe(true);
    expect(names()).not.toContain('Untitled-1.md');
    expect(getState().project.structureDirty).toBe(true);

    // A file on disk is safe to close: nothing is lost, so nothing is asked.
    expect(await closeDoc(code)).toBe(true);
    expect(getState().confirm).toBeNull();
  });

  it('marks the project as changed when its structure changes', async () => {
    await buildWorkspace();
    dialog.save.push('C:\\projects\\p.prismnote');
    await saveProject();
    expect(getState().project.structureDirty).toBe(false);
    newTextDoc('markdown');
    expect(getState().project.structureDirty).toBe(true);
    expect(hasUnsavedWork(getState())).toBe(true);
  });
});
