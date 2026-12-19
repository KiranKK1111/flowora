import type { EditorState, Text } from '@codemirror/state';

/**
 * Text buffers live outside React and outside the store: a CodeMirror state
 * per document, created the first time the document is shown. Keeping whole
 * states (not just strings) is what makes switching tabs instant and keeps
 * each document's undo history, selection and folds.
 */
interface Buffer {
  /** Text waiting for its first editor state. Null once the state exists. */
  pending: string | null;
  /** Whether `pending` matches what is saved. */
  pendingClean: boolean;
  state: EditorState | null;
  /** Document as last saved, for exact "is it modified?" checks. */
  saved: Text | null;
  /** Opaque scroll position to restore when the document is shown again. */
  scroll: unknown;
  /** Describes the layout options the state was last configured with. */
  layoutKey: string;
}

const buffers = new Map<string, Buffer>();

export function createBuffer(id: string, text: string, clean = true): void {
  buffers.set(id, { pending: text, pendingClean: clean, state: null, saved: null, scroll: null, layoutKey: '' });
}

export function hasBuffer(id: string): boolean {
  return buffers.has(id);
}

export function getBuffer(id: string): Buffer | undefined {
  return buffers.get(id);
}

export function disposeBuffer(id: string): void {
  buffers.delete(id);
}

export function getText(id: string): string {
  const buffer = buffers.get(id);
  if (!buffer) return '';
  return buffer.state ? buffer.state.doc.toString() : (buffer.pending ?? '');
}

export function textLength(id: string): number {
  const buffer = buffers.get(id);
  if (!buffer) return 0;
  return buffer.state ? buffer.state.doc.length : (buffer.pending?.length ?? 0);
}

/** Called by the editor when it builds the first state for a buffer. */
export function adoptState(id: string, state: EditorState): void {
  const buffer = buffers.get(id);
  if (!buffer) return;
  buffer.saved = buffer.pendingClean ? state.doc : null;
  buffer.pending = null;
  buffer.state = state;
}

export function storeState(id: string, state: EditorState): void {
  const buffer = buffers.get(id);
  if (buffer) buffer.state = state;
}

/** Records the current text as the saved version. */
export function markSaved(id: string): void {
  const buffer = buffers.get(id);
  if (!buffer) return;
  if (buffer.state) buffer.saved = buffer.state.doc;
  else buffer.pendingClean = true;
}

/** True when the given document equals the last saved version. */
export function matchesSaved(id: string, doc: Text): boolean {
  const saved = buffers.get(id)?.saved;
  return !!saved && saved.length === doc.length && saved.eq(doc);
}

/** Test helper. */
export function resetBuffers(): void {
  buffers.clear();
}
