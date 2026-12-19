/**
 * Drafts: unsaved work is written to the app's data folder as you go, and
 * brought back the next time FlowOra starts — after a normal close, a crash or
 * a power cut alike. A draft goes away only when its document is saved, or
 * closed with "Close without saving".
 *
 * On disk there is one small `session.json` (which documents were open and how
 * they were arranged) plus one file per document that has something worth
 * keeping. A file that is saved and unchanged needs no draft: it is simply
 * reopened from where it lives.
 */
import { create } from 'zustand';
import { getBuffer, getText } from '@/editor/buffers';
import { onAnyDocumentChange } from '@/editor/docEvents';
import { draftClear, draftReadAll, draftRemove, draftWrite } from '@/files/fs';
import { FORMAT_ID, FORMAT_VERSION, parseProject } from '@/project/format';
import { getState, toast, useStore } from '@/state/store';
import { installWorkspace } from './actions';
import type { Doc } from './types';

const SESSION_FILE = 'session.json';
const SESSION_VERSION = 1;
const QUIET_MS = 900;
const MAX_WAIT_MS = 5000;

const fileFor = (id: string): string => `doc-${id.replace(/[^A-Za-z0-9_-]/g, '')}.json`;

export interface DraftStatus {
  /** Changes are waiting to be written. */
  pending: boolean;
  /** The last attempt to write drafts failed. */
  failed: boolean;
}

export const useDraftStatus = create<DraftStatus>()(() => ({ pending: false, failed: false }));

/* What was last written for each document, compared by identity: editor text and boards are immutable. */
const written = new Map<string, unknown[]>();
let sessionWritten = '';
let enabled = false;
let quietTimer: ReturnType<typeof setTimeout> | undefined;
let waitTimer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;
let again = false;
let stopListening: (() => void) | null = null;

const sameKey = (a: unknown[] | undefined, b: unknown[]): boolean => !!a && a.length === b.length && a.every((v, i) => v === b[i]);

/** Whether a document has content that exists nowhere but in this session. */
function needsDraft(doc: Doc): boolean {
  return doc.kind === 'board' || !doc.path || doc.dirty;
}

function describeSession(): string {
  const s = getState();
  return JSON.stringify({
    version: SESSION_VERSION,
    projectPath: s.project.path,
    structureDirty: s.project.structureDirty,
    workspace: { activeDocument: s.activeId, split: s.split, splitRatio: s.splitRatio },
    documents: s.order
      .map((id) => s.docs[id])
      .filter(Boolean)
      .map((doc) =>
        doc.kind === 'board'
          ? { id: doc.id, kind: 'board', name: doc.name, dirty: doc.dirty }
          : {
              id: doc.id,
              kind: 'text',
              name: doc.name,
              path: doc.path,
              language: doc.languageId,
              languageLocked: doc.languageLocked,
              encoding: doc.encoding,
              bom: doc.bom,
              eol: doc.eol,
              markdownView: doc.markdownView,
              dirty: doc.dirty,
            },
      ),
  });
}

async function writeChanges(): Promise<void> {
  const s = getState();
  const present = new Set<string>();

  for (const id of s.order) {
    const doc = s.docs[id];
    if (!doc) continue;
    present.add(id);
    if (!needsDraft(doc)) {
      if (written.has(id)) {
        await draftRemove(fileFor(id));
        written.delete(id);
      }
      continue;
    }
    if (doc.kind === 'board') {
      const board = s.boards[id];
      const view = s.boardUi[id]?.view;
      const key = [board, view];
      if (!board || sameKey(written.get(id), key)) continue;
      const payload = {
        board: {
          background: board.background,
          grid: board.grid,
          snap: board.snap,
          view: view ?? { x: 0, y: 0, zoom: 1 },
          elements: board.order.map((el) => board.elements[el]).filter(Boolean),
        },
      };
      await draftWrite(fileFor(id), JSON.stringify(payload));
      written.set(id, key);
    } else {
      const buffer = getBuffer(id);
      const key = [buffer?.state ? buffer.state.doc : buffer?.pending];
      if (sameKey(written.get(id), key)) continue;
      await draftWrite(fileFor(id), JSON.stringify({ content: getText(id) }));
      written.set(id, key);
    }
  }

  // Documents that were closed take their drafts with them.
  for (const id of [...written.keys()]) {
    if (!present.has(id)) {
      await draftRemove(fileFor(id));
      written.delete(id);
    }
  }

  // The session index goes last, so it never points at a draft that is not on disk yet.
  const session = describeSession();
  if (session !== sessionWritten) {
    await draftWrite(SESSION_FILE, session);
    sessionWritten = session;
  }
}

/** Writes everything that changed, now. Safe to call at any time; calls are queued, never overlapped. */
export function flushDrafts(): Promise<void> {
  if (!enabled) return running ?? Promise.resolve();
  clearTimeout(quietTimer);
  clearTimeout(waitTimer);
  waitTimer = undefined;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await writeChanges();
      } while (again);
      useDraftStatus.setState({ pending: false, failed: false });
    } catch (err) {
      console.error('Could not write drafts', err);
      useDraftStatus.setState({ pending: false, failed: true });
    } finally {
      running = null;
    }
  })();
  return running;
}

function schedule(): void {
  if (!enabled) return;
  if (!useDraftStatus.getState().pending) useDraftStatus.setState({ pending: true });
  clearTimeout(quietTimer);
  quietTimer = setTimeout(() => void flushDrafts(), QUIET_MS);
  // While something changes continuously (a long drag, steady typing) still write every few seconds.
  waitTimer ??= setTimeout(() => void flushDrafts(), MAX_WAIT_MS);
}

/** Starts keeping drafts. Call once the previous session has been restored. */
export function startDrafts(): void {
  if (enabled) return;
  enabled = true;
  const offStore = useStore.subscribe((state, previous) => {
    // Opening, closing or saving a document takes effect on disk straight away:
    // a document closed without saving must not come back after a crash a moment later.
    if (state.order !== previous.order || state.project !== previous.project) {
      void flushDrafts();
      return;
    }
    // Toasts, dialogs and settings are not part of the session.
    if (
      state.docs !== previous.docs ||
      state.boards !== previous.boards ||
      state.boardUi !== previous.boardUi ||
      state.activeId !== previous.activeId ||
      state.split !== previous.split ||
      state.splitRatio !== previous.splitRatio
    ) {
      schedule();
    }
  });
  const offDocs = onAnyDocumentChange(schedule);
  stopListening = () => {
    offStore();
    offDocs();
  };
  schedule();
}

export function stopDrafts(): void {
  enabled = false;
  clearTimeout(quietTimer);
  clearTimeout(waitTimer);
  waitTimer = undefined;
  stopListening?.();
  stopListening = null;
}

/** Forgets every draft, on disk and in memory. */
export async function clearDrafts(): Promise<void> {
  if (running) await running;
  written.clear();
  sessionWritten = '';
  await draftClear();
}

/** Test helper: forget what this module believes is on disk. */
export function resetDraftState(): void {
  stopDrafts();
  written.clear();
  sessionWritten = '';
  running = null;
  again = false;
  useDraftStatus.setState({ pending: false, failed: false });
}

function parseJson(text: string | undefined): Record<string, unknown> | null {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Brings back the last session: every document that was open, with unsaved
 * text and boards exactly as they were left. Returns how many unsaved drafts
 * were restored. Damaged draft files are skipped, never fatal.
 */
export async function restoreSession(): Promise<number> {
  let files: Map<string, string>;
  try {
    files = new Map((await draftReadAll()).map((f) => [f.name, f.content]));
  } catch (err) {
    console.error('Could not read drafts', err);
    return 0;
  }
  const session = parseJson(files.get(SESSION_FILE));
  if (!session || session.version !== SESSION_VERSION || !Array.isArray(session.documents) || !session.documents.length) return 0;

  const documents: Record<string, unknown>[] = [];
  const dirty: Record<string, boolean> = {};
  const omitted = new Set<string>();
  for (const entry of session.documents as unknown[]) {
    if (!entry || typeof entry !== 'object') continue;
    const doc = entry as Record<string, unknown>;
    if (typeof doc.id !== 'string' || !doc.id) continue;
    const draft = parseJson(files.get(fileFor(doc.id)));
    if (doc.kind === 'board') {
      if (!draft) continue; // A board lives only in its draft.
      documents.push({ ...doc, board: draft.board });
    } else {
      const hasText = !!draft && typeof draft.content === 'string';
      const linked = typeof doc.path === 'string' && !!doc.path;
      if (!hasText && !linked) continue; // An unfiled note with no draft has nothing to restore.
      if (!hasText) omitted.add(doc.id);
      // Without its draft, a linked file is simply reopened from disk.
      documents.push({ ...doc, content: hasText ? draft!.content : '', unsavedChanges: hasText && linked && doc.dirty === true });
    }
    dirty[doc.id] = doc.dirty === true;
  }
  if (!documents.length) return 0;

  try {
    const parsed = parseProject(JSON.stringify({ format: FORMAT_ID, version: FORMAT_VERSION, workspace: session.workspace, documents }));
    const notes = await installWorkspace(parsed, {
      projectPath: typeof session.projectPath === 'string' && session.projectPath ? session.projectPath : null,
      structureDirty: session.structureDirty === true,
      dirty,
      omitted,
    });
    for (const note of notes) toast('info', note);
  } catch (err) {
    console.error('Could not restore the last session', err);
    return 0;
  }
  return Object.values(getState().docs).filter((d) => d.dirty).length;
}
