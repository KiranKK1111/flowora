/**
 * Document management: creating, opening, saving and closing documents and
 * projects. Every path through here follows two rules — nothing is written
 * without an explicit save, and nothing unsaved is dropped without asking.
 */
import * as boardActions from '@/board/actions';
import { createCard } from '@/board/factory';
import { clearHistory, canRedo, canUndo } from '@/board/history';
import { viewportOf, whenMounted } from '@/board/registry';
import { emptyBoard, emptyBoardUi, type BoardData, type BoardUi } from '@/board/types';
import { createBuffer, disposeBuffer, getBuffer, getText, markSaved, matchesSaved, resetBuffers } from '@/editor/buffers';
import { editorRedo, editorSelection, editorUndo, forgetDocument, publishStatus } from '@/editor/setup';
import { useEditorStatus } from '@/editor/status';
import {
  FsError,
  fileExists,
  pickFilesToOpen,
  pickSavePath,
  readTextFile,
  writeTextFile,
  type FileFilter,
} from '@/files/fs';
import { baseName, detectLanguage, extensionOf } from '@/languages/detect';
import { languageById } from '@/languages/registry';
import { ProjectError, parseProject, serializeProject, type ParsedProject } from '@/project/format';
import { addRecent, saveRecents } from '@/state/settings';
import { ask, getState, hasUnsavedWork, modeOf, newId, patchDoc, setState, toast, type AppState } from '@/state/store';
import type { BoardDoc, Doc, Mode, TextDoc } from './types';

export const PROJECT_EXTENSION = 'prismnote';
const PROJECT_FILTER: FileFilter = { name: 'FlowOra project', extensions: [PROJECT_EXTENSION] };

const samePath = (a: string | null, b: string | null): boolean =>
  !!a && !!b && a.replace(/\//g, '\\').toLowerCase() === b.replace(/\//g, '\\').toLowerCase();

/** Width the board's style panel takes on the right when something is selected. */
const STYLE_PANEL_WIDTH = 220;

const lastByMode: Partial<Record<Mode, string>> = {};

function describe(err: unknown): string {
  if (err instanceof FsError || err instanceof ProjectError) return err.message;
  return err instanceof Error ? err.message : String(err);
}

function rememberRecent(path: string): void {
  setState((s) => {
    const recents = addRecent(s.recents, { path, name: baseName(path) });
    saveRecents(recents);
    return { recents };
  });
}

export function forgetRecent(path: string): void {
  setState((s) => {
    const recents = s.recents.filter((r) => !samePath(r.path, path));
    saveRecents(recents);
    return { recents };
  });
}

function touchStructure(s: AppState): AppState['project'] {
  return s.project.path ? { ...s.project, structureDirty: true } : s.project;
}

/* ── creating ──────────────────────────────────────────────────────────── */

function untitledName(extension: string): string {
  const taken = new Set(Object.values(getState().docs).map((d) => d.name.toLowerCase()));
  for (let n = 1; ; n++) {
    const name = `Untitled-${n}.${extension}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

function addDoc(doc: Doc, extra?: Partial<AppState>): void {
  setState((s) => ({
    docs: { ...s.docs, [doc.id]: doc },
    order: [...s.order, doc.id],
    project: touchStructure(s),
    ...extra,
  }));
}

export function newTextDoc(languageId = 'markdown', content = '', options: { activate?: boolean } = {}): string {
  const language = languageById(languageId);
  const id = newId('d');
  const doc: TextDoc = {
    id,
    kind: 'text',
    name: untitledName(language.extensions[0] ?? 'txt'),
    path: null,
    languageId: language.id,
    languageLocked: false,
    encoding: 'utf-8',
    bom: false,
    eol: 'crlf',
    dirty: content.length > 0,
    markdownView: 'edit',
  };
  createBuffer(id, content, content.length === 0);
  addDoc(doc);
  if (options.activate !== false) activate(id);
  return id;
}

export function newBoard(options: { activate?: boolean; data?: BoardData; ui?: Partial<BoardUi>; name?: string } = {}): string {
  const id = newId('b');
  const count = Object.values(getState().docs).filter((d) => d.kind === 'board').length;
  const taken = new Set(Object.values(getState().docs).map((d) => d.name));
  let name = options.name ?? `Board ${count + 1}`;
  for (let n = count + 2; taken.has(name); n++) name = `Board ${n}`;
  const doc: BoardDoc = { id, kind: 'board', name, dirty: false };
  setState((s) => ({
    boards: { ...s.boards, [id]: options.data ?? emptyBoard() },
    boardUi: { ...s.boardUi, [id]: { ...emptyBoardUi(), ...options.ui } },
  }));
  addDoc(doc);
  if (options.activate !== false) activate(id);
  return id;
}

/* ── navigation ────────────────────────────────────────────────────────── */

function publishActiveStatus(id: string | null): void {
  const doc = id ? getState().docs[id] : null;
  if (!doc) {
    useEditorStatus.setState({ canUndo: false, canRedo: false, line: 1, column: 1, selected: 0, lines: 1 });
  } else if (doc.kind === 'board') {
    useEditorStatus.setState({ canUndo: canUndo(doc.id), canRedo: canRedo(doc.id) });
  } else {
    const state = getBuffer(doc.id)?.state;
    if (state) publishStatus(state);
    else useEditorStatus.setState({ canUndo: false, canRedo: false, line: 1, column: 1, selected: 0, lines: 1 });
  }
}

export function activate(id: string): void {
  const doc = getState().docs[id];
  if (!doc) return;
  lastByMode[modeOf(doc)] = id;
  setState((s) => ({
    activeId: id,
    lastTextId: doc.kind === 'text' ? id : s.lastTextId,
    lastBoardId: doc.kind === 'board' ? id : s.lastBoardId,
  }));
  publishActiveStatus(id);
}

/** Switches to the most recent document of an experience, creating one if needed. Returns false when there is none and the caller should offer a choice. */
export function goToMode(mode: Mode): boolean {
  const s = getState();
  const remembered = lastByMode[mode];
  const target =
    (remembered && s.docs[remembered] && modeOf(s.docs[remembered]) === mode && remembered) ||
    [...s.order].reverse().find((id) => modeOf(s.docs[id]) === mode);
  if (target) {
    activate(target);
    return true;
  }
  if (mode === 'notes') newTextDoc('markdown');
  else if (mode === 'board') newBoard();
  else return false;
  return true;
}

export function cycleTab(direction: 1 | -1): void {
  const { order, activeId } = getState();
  if (order.length < 2) return;
  const at = Math.max(0, order.indexOf(activeId ?? ''));
  activate(order[(at + direction + order.length) % order.length]);
}

export function moveTab(id: string, toIndex: number): void {
  setState((s) => {
    const from = s.order.indexOf(id);
    if (from === -1 || from === toIndex) return s;
    const order = s.order.filter((x) => x !== id);
    order.splice(Math.max(0, Math.min(order.length, toIndex)), 0, id);
    return { order, project: touchStructure(s) };
  });
}

/** Shows a text document and a board side by side (or goes back to one pane). */
export function toggleSplit(): void {
  const s = getState();
  if (s.split) {
    setState({ split: false });
    return;
  }
  const active = s.activeId;
  const hasText = Object.values(s.docs).some((d) => d.kind === 'text');
  const hasBoard = Object.values(s.docs).some((d) => d.kind === 'board');
  if (!hasText) newTextDoc('markdown', '', { activate: false });
  if (!hasBoard) newBoard({ activate: false });
  setState((now) => {
    const ids = now.order;
    const lastTextId = (now.lastTextId && now.docs[now.lastTextId] ? now.lastTextId : null) ?? ids.find((id) => now.docs[id].kind === 'text') ?? null;
    const lastBoardId = (now.lastBoardId && now.docs[now.lastBoardId] ? now.lastBoardId : null) ?? ids.find((id) => now.docs[id].kind === 'board') ?? null;
    return { split: true, lastTextId, lastBoardId, activeId: active ?? lastTextId };
  });
  publishActiveStatus(getState().activeId);
}

/* ── opening ───────────────────────────────────────────────────────────── */

/** An untouched, empty, never-saved note — safe to replace when a file is opened. */
function disposablePlaceholder(): string | null {
  const s = getState();
  if (s.order.length !== 1) return null;
  const doc = s.docs[s.order[0]];
  return doc.kind === 'text' && !doc.path && !doc.dirty && getText(doc.id) === '' ? doc.id : null;
}

async function openTextFile(path: string): Promise<boolean> {
  const existing = Object.values(getState().docs).find((d) => d.kind === 'text' && samePath(d.path, path));
  if (existing) {
    activate(existing.id);
    return true;
  }
  try {
    const file = await readTextFile(path);
    const placeholder = disposablePlaceholder();
    const id = newId('d');
    const name = baseName(file.path);
    const doc: TextDoc = {
      id,
      kind: 'text',
      name,
      path: file.path,
      languageId: detectLanguage(name, file.content.slice(0, 256)).id,
      languageLocked: false,
      encoding: file.encoding,
      bom: file.bom,
      eol: file.eol,
      dirty: false,
      markdownView: 'edit',
    };
    createBuffer(id, file.content, true);
    addDoc(doc);
    if (placeholder) removeDoc(placeholder);
    activate(id);
    rememberRecent(file.path);
    return true;
  } catch (err) {
    if (err instanceof FsError && err.kind === 'notFound') forgetRecent(path);
    toast('error', `Could not open ${baseName(path)}. ${describe(err)}`);
    return false;
  }
}

/** Opens files by path. `.prismnote` files open as projects. */
export async function openPaths(paths: string[]): Promise<void> {
  for (const path of paths) {
    if (extensionOf(path) === PROJECT_EXTENSION) await openProject(path);
    else await openTextFile(path);
  }
}

export async function openWithDialog(): Promise<void> {
  const paths = await pickFilesToOpen();
  if (paths.length) await openPaths(paths);
}

export async function openRecent(path: string): Promise<void> {
  if (!(await fileExists(path))) {
    forgetRecent(path);
    toast('error', `${baseName(path)} is no longer at ${path}.`);
    return;
  }
  await openPaths([path]);
}

/* ── saving ────────────────────────────────────────────────────────────── */

function saveFilters(doc: TextDoc): FileFilter[] {
  const language = languageById(doc.languageId);
  const current = extensionOf(doc.name);
  const extensions = [...new Set([current, ...language.extensions].filter(Boolean))];
  const filters: FileFilter[] = [];
  if (extensions.length) filters.push({ name: language.name, extensions });
  filters.push({ name: 'All files', extensions: ['*'] });
  return filters;
}

async function writeDoc(doc: TextDoc, path: string): Promise<boolean> {
  // Capture exactly what is being written; typing can continue while the write runs.
  const snapshot = getBuffer(doc.id)?.state?.doc ?? null;
  const content = snapshot ? snapshot.toString() : getText(doc.id);
  try {
    const result = await writeTextFile(path, content, { encoding: doc.encoding, bom: doc.bom, eol: doc.eol });
    const buffer = getBuffer(doc.id);
    if (buffer?.state && snapshot) buffer.saved = snapshot;
    else markSaved(doc.id);
    const stillClean = buffer?.state ? matchesSaved(doc.id, buffer.state.doc) : true;
    const name = baseName(path);
    const moved = !samePath(doc.path, path);
    const language = moved && !doc.languageLocked ? detectLanguage(name, content.slice(0, 256)).id : doc.languageId;
    setState((s) => ({
      docs: {
        ...s.docs,
        [doc.id]: { ...(s.docs[doc.id] as TextDoc), path, name, languageId: language, dirty: !stillClean, encoding: result.encoding, bom: result.bom },
      },
      project: moved ? touchStructure(s) : s.project,
    }));
    if (result.encoding !== doc.encoding) {
      toast('info', `${name} contains characters ${doc.encoding} cannot store, so it was saved as UTF-8.`);
    }
    rememberRecent(path);
    return true;
  } catch (err) {
    toast('error', `Could not save ${baseName(path)}. ${describe(err)}`);
    return false;
  }
}

export async function saveDocAs(id: string): Promise<boolean> {
  const doc = getState().docs[id];
  if (!doc) return false;
  if (doc.kind === 'board') return saveProject(true);
  const path = await pickSavePath({ title: 'Save as', defaultPath: doc.path ?? doc.name, filters: saveFilters(doc) });
  if (!path) return false;
  return writeDoc(doc, path);
}

/** Save: files go to their file, boards and unfiled notes go to the project. */
export async function saveDoc(id: string): Promise<boolean> {
  const doc = getState().docs[id];
  if (!doc) return false;
  if (doc.kind === 'board') return saveProject();
  if (doc.path) return writeDoc(doc, doc.path);
  if (getState().project.path) return saveProject();
  return saveDocAs(id);
}

export async function saveProject(saveAs = false): Promise<boolean> {
  const s = getState();
  let path = s.project.path;
  if (!path || saveAs) {
    path = await pickSavePath({
      title: 'Save project',
      defaultPath: s.project.path ?? `Untitled.${PROJECT_EXTENSION}`,
      filters: [PROJECT_FILTER],
    });
    if (!path) return false;
    if (extensionOf(path) !== PROJECT_EXTENSION) path = `${path}.${PROJECT_EXTENSION}`;
  }
  const now = getState();
  const docs = now.order.map((id) => now.docs[id]);
  const json = serializeProject({
    docs,
    activeId: now.activeId,
    split: now.split,
    splitRatio: now.splitRatio,
    boards: now.boards,
    views: Object.fromEntries(Object.entries(now.boardUi).map(([id, ui]) => [id, ui.view])),
    textOf: getText,
  });
  try {
    await writeTextFile(path, json, { encoding: 'utf-8', bom: false, eol: 'lf' });
  } catch (err) {
    toast('error', `Could not save the project. ${describe(err)}`);
    return false;
  }
  // Boards and notes without a file of their own now live in the project.
  for (const doc of docs) if (doc.kind === 'text' && !doc.path) markSaved(doc.id);
  setState((state) => {
    const next = { ...state.docs };
    for (const doc of docs) {
      const current = next[doc.id];
      if (!current) continue;
      if (current.kind === 'board') next[doc.id] = { ...current, dirty: false };
      else if (!current.path) {
        const buffer = getBuffer(current.id);
        next[doc.id] = { ...current, dirty: buffer?.state ? !matchesSaved(current.id, buffer.state.doc) : false };
      }
    }
    return { docs: next, project: { path, structureDirty: false } };
  });
  rememberRecent(path);
  toast('success', `Saved ${baseName(path)}`);
  return true;
}

/* ── projects ──────────────────────────────────────────────────────────── */

function clearWorkspace(): void {
  for (const id of getState().order) forgetDocument(id);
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
  });
}

export interface InstallOptions {
  projectPath: string | null;
  structureDirty: boolean;
  /** Unsaved state per document id, when restoring a session. */
  dirty?: Record<string, boolean>;
  /** Documents whose text was not stored because their file on disk has it. */
  omitted?: Set<string>;
}

/**
 * Replaces the workspace with a parsed project or session. Returns notes for
 * the user about anything that could not be brought back as it was.
 */
export async function installWorkspace(parsed: ParsedProject, options: InstallOptions): Promise<string[]> {
  clearWorkspace();
  const docs: Record<string, Doc> = {};
  const order: string[] = [];
  const boards: Record<string, BoardData> = {};
  const boardUi: Record<string, BoardUi> = {};
  const notes: string[] = [...parsed.warnings];

  for (const item of parsed.documents) {
    if (item.kind === 'board') {
      order.push(item.id);
      docs[item.id] = { id: item.id, kind: 'board', name: item.name, dirty: options.dirty?.[item.id] ?? false };
      boards[item.id] = item.board;
      boardUi[item.id] = { ...emptyBoardUi(), view: item.view };
      continue;
    }
    let content = item.content;
    let dirty = !item.path && (options.dirty?.[item.id] ?? false);
    let format = { encoding: item.encoding, bom: item.bom, eol: item.eol };
    if (item.path) {
      if (item.unsavedChanges) {
        dirty = true; // Edits the file on disk never received.
      } else {
        try {
          // The file on disk is the source of truth for linked documents.
          const disk = await readTextFile(item.path);
          content = disk.content;
          format = { encoding: disk.encoding, bom: disk.bom, eol: disk.eol };
        } catch {
          if (options.omitted?.has(item.id)) {
            notes.push(`${item.name} could not be reopened because it is no longer at ${item.path}.`);
            continue;
          }
          dirty = true;
          notes.push(`${item.name} was not found at its saved location, so the copy stored in the project was restored.`);
        }
      }
    }
    order.push(item.id);
    docs[item.id] = {
      id: item.id,
      kind: 'text',
      name: item.name,
      path: item.path,
      languageId: languageById(item.languageId).id,
      languageLocked: item.languageLocked,
      ...format,
      dirty,
      markdownView: item.markdownView,
    };
    createBuffer(item.id, content, !dirty);
  }

  const firstOf = (kind: Doc['kind']) => order.find((id) => docs[id].kind === kind) ?? null;
  setState({
    docs,
    order,
    boards,
    boardUi,
    activeId: null,
    lastTextId: firstOf('text'),
    lastBoardId: firstOf('board'),
    split: parsed.split && !!firstOf('text') && !!firstOf('board'),
    splitRatio: parsed.splitRatio,
    project: { path: options.projectPath, structureDirty: options.structureDirty },
  });
  const active = parsed.activeId && docs[parsed.activeId] ? parsed.activeId : order[0];
  if (active) activate(active);
  return notes;
}

export async function openProject(path: string): Promise<boolean> {
  if (samePath(getState().project.path, path)) return true;
  let parsed;
  try {
    const file = await readTextFile(path);
    parsed = parseProject(file.content);
  } catch (err) {
    if (err instanceof FsError && err.kind === 'notFound') forgetRecent(path);
    toast('error', `Could not open ${baseName(path)}. ${describe(err)}`);
    return false;
  }
  // Only now — with a project that is known to be readable — touch the workspace.
  if (!(await confirmDiscardAll('Open project'))) return false;
  const notes = await installWorkspace(parsed, { projectPath: path, structureDirty: false });
  rememberRecent(path);
  for (const note of notes) toast('info', note);
  return true;
}

/* ── closing ───────────────────────────────────────────────────────────── */

function removeDoc(id: string): void {
  forgetDocument(id);
  disposeBuffer(id);
  clearHistory(id);
  setState((s) => {
    if (!s.docs[id]) return s;
    const docs = { ...s.docs };
    const boards = { ...s.boards };
    const boardUi = { ...s.boardUi };
    delete docs[id];
    delete boards[id];
    delete boardUi[id];
    const at = s.order.indexOf(id);
    const order = s.order.filter((x) => x !== id);
    const lastOf = (kind: Doc['kind'], current: string | null) =>
      current && current !== id && docs[current] ? current : (order.find((x) => docs[x].kind === kind) ?? null);
    const lastTextId = lastOf('text', s.lastTextId);
    const lastBoardId = lastOf('board', s.lastBoardId);
    let activeId = s.activeId;
    if (activeId === id) {
      const closedKind = s.docs[id].kind;
      // In split view focus stays on the same side when it still has a document.
      const sameSide = s.split ? (closedKind === 'text' ? lastTextId : lastBoardId) : null;
      activeId = sameSide ?? order[Math.min(at, order.length - 1)] ?? null;
    }
    return {
      docs,
      boards,
      boardUi,
      order,
      activeId,
      lastTextId,
      lastBoardId,
      split: s.split && !!lastTextId && !!lastBoardId,
      project: touchStructure(s),
    };
  });
  const active = getState().activeId;
  if (active) activate(active);
  else publishActiveStatus(null);
}

export async function closeDoc(id: string): Promise<boolean> {
  const doc = getState().docs[id];
  if (!doc) return true;
  const projectPath = getState().project.path;
  const livesInProject = !!projectPath && (doc.kind === 'board' || !doc.path);
  const hasContent = doc.kind === 'board' ? (getState().boards[id]?.order.length ?? 0) > 0 : getText(id).length > 0;
  if (!doc.dirty && livesInProject && hasContent) {
    // Unlike a file on disk, this exists nowhere else: closing it takes it out of the project.
    const answer = await ask({
      title: `Remove ${doc.name} from the project?`,
      message: `It is stored only in ${baseName(projectPath)}. Once the project is saved without it, it cannot be brought back.`,
      actions: [
        { id: 'cancel', label: 'Keep it', tone: 'quiet' },
        { id: 'remove', label: 'Remove', tone: 'danger' },
      ],
    });
    if (answer !== 'remove') return false;
  }
  if (doc.dirty) {
    const inProject = doc.kind === 'board' || (!doc.path && !!getState().project.path);
    const answer = await ask({
      title: `Save changes to ${doc.name}?`,
      message: inProject
        ? 'This lives in your project. Closing it without saving the project loses the changes.'
        : 'Your changes will be lost if you close it without saving.',
      actions: [
        { id: 'cancel', label: 'Cancel', tone: 'quiet' },
        { id: 'discard', label: 'Close without saving', tone: 'danger' },
        { id: 'save', label: inProject ? 'Save project' : 'Save', tone: 'primary' },
      ],
    });
    if (answer === 'cancel') return false;
    if (answer === 'save' && !(await saveDoc(id))) return false;
  }
  removeDoc(id);
  return true;
}

/** Saves everything that has somewhere to go, asking for locations where needed. */
async function saveEverything(): Promise<boolean> {
  for (const id of [...getState().order]) {
    const doc = getState().docs[id];
    if (doc?.kind === 'text' && doc.dirty && doc.path && !(await writeDoc(doc, doc.path))) return false;
  }
  const s = getState();
  const projectWork =
    Object.values(s.docs).some((d) => d.dirty && d.kind === 'board') ||
    (!!s.project.path && (s.project.structureDirty || Object.values(s.docs).some((d) => d.dirty && d.kind === 'text' && !d.path)));
  if (projectWork && !(await saveProject())) return false;
  for (const id of [...getState().order]) {
    const doc = getState().docs[id];
    if (doc?.kind === 'text' && doc.dirty && !doc.path && !(await saveDocAs(id))) return false;
  }
  return true;
}

/** Asks about unsaved work before something replaces or closes the whole workspace. */
export async function confirmDiscardAll(reason: string): Promise<boolean> {
  const s = getState();
  if (!hasUnsavedWork(s)) return true;
  const names = s.order.map((id) => s.docs[id]).filter((d) => d.dirty).map((d) => d.name);
  const answer = await ask({
    title: 'Save your changes first?',
    message: names.length
      ? `${names.length === 1 ? 'This has' : 'These have'} unsaved changes:`
      : 'The project has unsaved changes.',
    items: names,
    actions: [
      { id: 'cancel', label: 'Cancel', tone: 'quiet' },
      { id: 'discard', label: reason === 'Quit' ? 'Quit without saving' : "Don't save", tone: 'danger' },
      { id: 'save', label: 'Save all', tone: 'primary' },
    ],
  });
  if (answer === 'cancel') return false;
  if (answer === 'save') return saveEverything();
  return true;
}

export async function closeProject(): Promise<void> {
  if (await confirmDiscardAll('Close project')) clearWorkspace();
}

/* ── editing helpers ───────────────────────────────────────────────────── */

export function setLanguage(id: string, languageId: string): void {
  patchDoc(id, { languageId, languageLocked: true } as Partial<TextDoc>);
  setState((s) => ({ project: touchStructure(s) }));
}

export function renameDoc(id: string, name: string): void {
  const doc = getState().docs[id];
  const clean = name.trim().replace(/[\\/:*?"<>|]/g, '');
  if (!doc || !clean || clean === doc.name) return;
  if (doc.kind === 'text') {
    if (doc.path) return; // Files on disk are renamed with Save As.
    const language = doc.languageLocked ? doc.languageId : detectLanguage(clean).id;
    patchDoc(id, { name: clean, languageId: language } as Partial<TextDoc>);
  } else {
    patchDoc(id, { name: clean });
  }
  setState((s) => ({ project: touchStructure(s) }));
}

export function undoActive(): void {
  const s = getState();
  const doc = s.activeId ? s.docs[s.activeId] : null;
  if (!doc) return;
  if (doc.kind === 'board') boardActions.undoBoard(doc.id);
  else editorUndo(doc.id);
}

export function redoActive(): void {
  const s = getState();
  const doc = s.activeId ? s.docs[s.activeId] : null;
  if (!doc) return;
  if (doc.kind === 'board') boardActions.redoBoard(doc.id);
  else editorRedo(doc.id);
}

/**
 * Puts the selected text of a document onto a board as a syntax-highlighted
 * code card, opening the board beside the document.
 */
export async function sendSelectionToBoard(docId: string): Promise<void> {
  const doc = getState().docs[docId];
  if (!doc || doc.kind !== 'text') return;
  const code = editorSelection(docId).replace(/\s+$/, '');
  if (!code.trim()) {
    toast('info', 'Select some text first, then send it to the board.');
    return;
  }
  const s = getState();
  const boardId = s.lastBoardId && s.docs[s.lastBoardId] ? s.lastBoardId : newBoard({ activate: false });
  const language = languageById(doc.languageId);
  // Strip common indentation so a nested snippet sits flush in its card.
  const lines = code.split('\n');
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)![0].length));
  const card = createCard('code', 0, 0, lines.map((l) => l.slice(indent)).join('\n'), {
    language: language.load ? language.id : null,
    title: doc.name,
  });
  // Open the board beside the document first, so the card lands where it can be seen.
  setState({ lastBoardId: boardId, lastTextId: docId, split: true });
  await whenMounted(boardId);
  const centre = boardActions.viewCenter(boardId, viewportOf(boardId));
  const ids = boardActions.insertElements(boardId, [card], centre);
  boardActions.setTool('select');
  // The new card is selected, which opens the style panel over the right edge.
  boardActions.reveal(boardId, ids, { ...viewportOf(boardId), right: STYLE_PANEL_WIDTH });
  toast('success', `Added to ${getState().docs[boardId].name}`);
}

/** Inserts a template into the active board, or into a new one. */
export async function insertTemplate(templateId: string): Promise<void> {
  const { templateById, buildTemplate } = await import('@/library/templates');
  const template = templateById(templateId);
  if (!template) return;
  const s = getState();
  const active = s.activeId ? s.docs[s.activeId] : null;
  const elements = buildTemplate(template);
  const current = active?.kind === 'board' ? active.id : s.split && s.lastBoardId && s.docs[s.lastBoardId] ? s.lastBoardId : null;
  const reuse = current && elements.length > 0;
  const boardId = reuse ? current : newBoard({ name: elements.length ? template.name : undefined });
  if (!elements.length) return;
  const wasEmpty = boardActions.getBoard(boardId).order.length === 0;
  await whenMounted(boardId);
  const viewport = viewportOf(boardId);
  const ids = boardActions.insertElements(boardId, elements, boardActions.viewCenter(boardId, viewport));
  boardActions.setTool('select');
  boardActions.select(boardId, []);
  boardActions.zoomToFit(boardId, viewport, wasEmpty ? undefined : ids);
}
