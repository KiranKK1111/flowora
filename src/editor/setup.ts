/**
 * CodeMirror wiring: builds an editor state per document, loads languages on
 * demand, and keeps the app store informed about edits and the cursor.
 */
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab, redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { bracketMatching, foldGutter, foldKeymap, indentOnInput, indentUnit } from '@codemirror/language';
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState, type Extension, type Transaction, type TransactionSpec } from '@codemirror/state';
import {
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
  type ViewUpdate,
} from '@codemirror/view';
import type { TextDoc } from '@/documents/types';
import { languageById, loadLanguageSupport } from '@/languages/registry';
import { getState, patchDoc } from '@/state/store';
import type { Settings } from '@/state/settings';
import { adoptState, getBuffer, matchesSaved, storeState } from './buffers';
import { emitDocumentChange } from './docEvents';
import { toggleInline } from './markdown';
import { createSearchPanel, requestReplace } from './SearchPanel';
import { useEditorStatus } from './status';
import { editorHighlighting, editorTheme } from './theme';

const languageConf = new Compartment();
const layoutConf = new Compartment();
const indentConf = new Compartment();

/** Views currently showing a document, so background work can reach the right place. */
const views = new Map<string, EditorView>();

export const viewFor = (docId: string): EditorView | undefined => views.get(docId);

export function attachView(docId: string, view: EditorView): void {
  views.set(docId, view);
}

export function detachView(docId: string, view: EditorView): void {
  if (views.get(docId) === view) views.delete(docId);
}

/** Applies a change to a document whether or not it is on screen. */
export function dispatchTo(docId: string, spec: TransactionSpec): void {
  const view = views.get(docId);
  if (view) {
    view.dispatch(spec);
    return;
  }
  const buffer = getBuffer(docId);
  if (buffer?.state) applyHeadless(docId, buffer.state.update(spec));
}

/** Applies a transaction to a document that has no view attached. */
export function applyHeadless(docId: string, transaction: Transaction): void {
  storeState(docId, transaction.state);
  if (transaction.docChanged) noteDocumentChange(docId, transaction.state);
}

function isNote(doc: TextDoc): boolean {
  return languageById(doc.languageId).kind === 'note';
}

function layoutKey(doc: TextDoc, s: Settings): string {
  return isNote(doc) ? `note:${s.lineNumbers}` : `code:${s.wordWrap}:${s.lineNumbers}`;
}

function layoutExtension(doc: TextDoc, s: Settings): Extension {
  const gutters = [s.lineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : [], foldGutter({ markerDOM: foldMarker })];
  if (isNote(doc)) {
    // Notes use the full width like code does; prose always wraps.
    return [gutters, EditorView.lineWrapping, EditorView.editorAttributes.of({ class: 'fo-notes' })];
  }
  return [
    gutters,
    s.wordWrap ? EditorView.lineWrapping : [],
    EditorView.editorAttributes.of({ class: 'fo-code' }),
  ];
}

const CHEVRON = '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 3.75 5 6.25l2.5-2.5"/></svg>';

function foldMarker(open: boolean): HTMLElement {
  const marker = document.createElement('span');
  marker.className = `cm-fold-marker${open ? ' is-open' : ''}`;
  marker.title = open ? 'Fold' : 'Unfold';
  marker.innerHTML = CHEVRON;
  return marker;
}

const indentExtension = (size: number): Extension => [EditorState.tabSize.of(size), indentUnit.of(' '.repeat(size))];

export function publishStatus(state: EditorState): void {
  const range = state.selection.main;
  const line = state.doc.lineAt(range.head);
  const next = {
    line: line.number,
    column: range.head - line.from + 1,
    selected: state.selection.ranges.reduce((n, r) => n + (r.to - r.from), 0),
    lines: state.doc.lines,
    canUndo: undoDepth(state) > 0,
    canRedo: redoDepth(state) > 0,
  };
  const prev = useEditorStatus.getState();
  if ((Object.keys(next) as (keyof typeof next)[]).some((k) => prev[k] !== next[k])) {
    useEditorStatus.setState(next);
  }
}

/** Keeps the "unsaved" mark exact: it clears again when the text returns to what was saved. */
function noteDocumentChange(docId: string, state: EditorState): void {
  const doc = getState().docs[docId];
  const dirty = !matchesSaved(docId, state.doc);
  if (doc && doc.dirty !== dirty) patchDoc(docId, { dirty });
  emitDocumentChange(docId);
}

function onUpdate(docId: string, update: ViewUpdate): void {
  storeState(docId, update.state);
  if (update.docChanged) noteDocumentChange(docId, update.state);
  if ((update.docChanged || update.selectionSet) && getState().activeId === docId) {
    publishStatus(update.state);
  }
}

function isMarkdown(view: EditorView): boolean {
  for (const [docId, candidate] of views) {
    if (candidate === view) {
      const doc = getState().docs[docId];
      return doc?.kind === 'text' && doc.languageId === 'markdown';
    }
  }
  return false;
}

const baseKeymap = keymap.of([
  ...closeBracketsKeymap,
  { key: 'Mod-b', run: (view) => isMarkdown(view) && (toggleInline(view, '**'), true) },
  { key: 'Mod-i', run: (view) => isMarkdown(view) && (toggleInline(view, '*'), true) },
  { key: 'Mod-h', run: (view) => (requestReplace(), openSearchPanel(view)), preventDefault: true },
  ...searchKeymap.filter((b) => b.key !== 'Mod-Alt-g' && b.key !== 'Alt-g'),
  ...defaultKeymap,
  ...historyKeymap,
  ...foldKeymap,
  indentWithTab,
]);

function extensionsFor(docId: string, doc: TextDoc): Extension[] {
  const s = getState().settings;
  return [
    highlightSpecialChars(),
    history(),
    drawSelection(),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    rectangularSelection(),
    crosshairCursor(),
    highlightActiveLine(),
    highlightSelectionMatches({ minSelectionLength: 2 }),
    search({ top: true, createPanel: createSearchPanel }),
    baseKeymap,
    editorTheme,
    editorHighlighting,
    languageConf.of([]),
    layoutConf.of(layoutExtension(doc, s)),
    indentConf.of(indentExtension(s.tabSize)),
    EditorView.updateListener.of((update) => onUpdate(docId, update)),
  ];
}

/** Returns the editor state for a document, creating it on first use. */
export function ensureState(docId: string): EditorState | null {
  const buffer = getBuffer(docId);
  const doc = getState().docs[docId];
  if (!buffer || !doc || doc.kind !== 'text') return null;
  if (buffer.state) return buffer.state;
  const state = EditorState.create({ doc: buffer.pending ?? '', extensions: extensionsFor(docId, doc) });
  adoptState(docId, state);
  buffer.layoutKey = `${layoutKey(doc, getState().settings)}:${getState().settings.tabSize}`;
  applyLanguage(docId);
  return state;
}

const loadedLanguage = new Map<string, string>();

/** Loads (if needed) and installs the grammar for a document's current language. */
export function applyLanguage(docId: string): void {
  const doc = getState().docs[docId];
  if (!doc || doc.kind !== 'text') return;
  const wanted = doc.languageId;
  if (loadedLanguage.get(docId) === wanted) return;
  void loadLanguageSupport(wanted).then((support) => {
    const current = getState().docs[docId];
    if (!current || current.kind !== 'text' || current.languageId !== wanted) return;
    loadedLanguage.set(docId, wanted);
    dispatchTo(docId, { effects: languageConf.reconfigure(support ?? []) });
  });
}

/** Brings a document's layout options in line with the current settings. */
export function syncLayout(docId: string): void {
  const buffer = getBuffer(docId);
  const doc = getState().docs[docId];
  if (!buffer?.state || !doc || doc.kind !== 'text') return;
  const s = getState().settings;
  const key = `${layoutKey(doc, s)}:${s.tabSize}`;
  if (buffer.layoutKey === key) return;
  buffer.layoutKey = key;
  dispatchTo(docId, {
    effects: [layoutConf.reconfigure(layoutExtension(doc, s)), indentConf.reconfigure(indentExtension(s.tabSize))],
  });
}

export function forgetDocument(docId: string): void {
  loadedLanguage.delete(docId);
  views.delete(docId);
}

/* ── commands used by the rest of the app ──────────────────────────────── */

export function editorUndo(docId: string): void {
  const view = views.get(docId);
  if (view) undo(view);
}

export function editorRedo(docId: string): void {
  const view = views.get(docId);
  if (view) redo(view);
}

export function editorSelection(docId: string): string {
  const state = views.get(docId)?.state ?? getBuffer(docId)?.state;
  if (!state) return '';
  return state.selection.ranges
    .filter((r) => !r.empty)
    .map((r) => state.sliceDoc(r.from, r.to))
    .join('\n');
}

export function focusEditor(docId: string): void {
  views.get(docId)?.focus();
}

export function openFind(docId: string, replace = false): void {
  const view = views.get(docId);
  if (!view) return;
  if (replace) requestReplace();
  openSearchPanel(view);
}
