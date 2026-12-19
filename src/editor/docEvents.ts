/** Lets views (such as the Markdown preview) follow edits to one document. */
const listeners = new Map<string, Set<() => void>>();

export function onDocumentChange(docId: string, listener: () => void): () => void {
  let set = listeners.get(docId);
  if (!set) {
    set = new Set();
    listeners.set(docId, set);
  }
  set.add(listener);
  return () => {
    set.delete(listener);
    if (!set.size) listeners.delete(docId);
  };
}

const anyListeners = new Set<(docId: string) => void>();

/** Follows edits to every document (used to keep drafts up to date). */
export function onAnyDocumentChange(listener: (docId: string) => void): () => void {
  anyListeners.add(listener);
  return () => anyListeners.delete(listener);
}

export function emitDocumentChange(docId: string): void {
  listeners.get(docId)?.forEach((l) => l());
  anyListeners.forEach((l) => l(docId));
}
