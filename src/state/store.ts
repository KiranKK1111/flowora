import { create } from 'zustand';
import type { Doc, Mode, RecentFile } from '@/documents/types';
import type { BoardData, BoardUi, Style, Tool } from '@/board/types';
import { languageById } from '@/languages/registry';
import {
  loadRecents,
  loadSettings,
  resolveTheme,
  saveSettings,
  type ResolvedTheme,
  type Settings,
} from './settings';

export interface ConfirmAction {
  id: string;
  label: string;
  tone?: 'primary' | 'danger' | 'quiet';
}

export interface ConfirmRequest {
  title: string;
  message: string;
  /** Optional list shown under the message, e.g. names of unsaved files. */
  items?: string[];
  actions: ConfirmAction[];
  resolve: (actionId: string) => void;
}

export interface Toast {
  id: number;
  tone: 'info' | 'success' | 'error';
  message: string;
}

export type Overlay = null | 'settings' | 'templates' | 'shortcuts';

export interface AppState {
  /** False until the previous session has been restored, so the start screen does not flash first. */
  ready: boolean;
  /** Every open document, keyed by id. */
  docs: Record<string, Doc>;
  /** Tab order. */
  order: string[];
  /** The focused document. */
  activeId: string | null;
  lastTextId: string | null;
  lastBoardId: string | null;
  /** Split view: a text document on the left, a board on the right. */
  split: boolean;
  splitRatio: number;

  project: {
    /** Path of the open `.prismnote`, or null when there is none yet. */
    path: string | null;
    /** Documents were added, removed or reordered since the last project save. */
    structureDirty: boolean;
  };

  boards: Record<string, BoardData>;
  boardUi: Record<string, BoardUi>;
  tool: Tool;
  /** Style applied to the next drawn element; follows the user's last choices. */
  toolStyle: Partial<Style>;

  settings: Settings;
  theme: ResolvedTheme;
  recents: RecentFile[];

  overlay: Overlay;
  confirm: ConfirmRequest | null;
  toasts: Toast[];
}

const settings = loadSettings();

export const useStore = create<AppState>()(() => ({
  ready: false,
  docs: {},
  order: [],
  activeId: null,
  lastTextId: null,
  lastBoardId: null,
  split: false,
  splitRatio: 0.5,
  project: { path: null, structureDirty: false },
  boards: {},
  boardUi: {},
  tool: 'select',
  toolStyle: {},
  settings,
  theme: resolveTheme(settings.theme),
  recents: loadRecents(),
  overlay: null,
  confirm: null,
  toasts: [],
}));

export const getState = useStore.getState;
export const setState = useStore.setState;

/* ── selectors ─────────────────────────────────────────────────────────── */

export function modeOf(doc: Doc | null | undefined): Mode {
  if (!doc) return 'notes';
  if (doc.kind === 'board') return 'board';
  return languageById(doc.languageId).kind === 'note' ? 'notes' : 'code';
}

export const selectActiveDoc = (s: AppState): Doc | null =>
  (s.activeId && s.docs[s.activeId]) || null;

export const selectMode = (s: AppState): Mode => modeOf(selectActiveDoc(s));

/** Which documents are on screen. In split view both ids are set. */
export function visiblePanes(s: AppState): { textId: string | null; boardId: string | null } {
  const active = selectActiveDoc(s);
  if (s.split) {
    const textId = s.lastTextId && s.docs[s.lastTextId] ? s.lastTextId : null;
    const boardId = s.lastBoardId && s.docs[s.lastBoardId] ? s.lastBoardId : null;
    if (textId && boardId) return { textId, boardId };
  }
  if (!active) return { textId: null, boardId: null };
  return active.kind === 'board'
    ? { textId: null, boardId: active.id }
    : { textId: active.id, boardId: null };
}

export function hasUnsavedWork(s: AppState): boolean {
  return (
    Object.values(s.docs).some((d) => d.dirty) || (!!s.project.path && s.project.structureDirty)
  );
}

/* ── small actions shared across modules ───────────────────────────────── */

let toastId = 0;

export function toast(tone: Toast['tone'], message: string): void {
  const id = ++toastId;
  setState((s) => ({ toasts: [...s.toasts.slice(-3), { id, tone, message }] }));
  setTimeout(() => dismissToast(id), tone === 'error' ? 7000 : 3200);
}

export function dismissToast(id: number): void {
  setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

/** Shows a modal question and resolves with the id of the chosen action (`cancel` on Esc). */
export function ask(request: Omit<ConfirmRequest, 'resolve'>): Promise<string> {
  return new Promise((resolve) => {
    setState({
      confirm: {
        ...request,
        resolve: (id) => {
          setState({ confirm: null });
          resolve(id);
        },
      },
    });
  });
}

export function updateSettings(patch: Partial<Settings>): void {
  setState((s) => {
    const next = { ...s.settings, ...patch };
    saveSettings(next);
    return { settings: next, theme: resolveTheme(next.theme) };
  });
}

export function setOverlay(overlay: Overlay): void {
  setState({ overlay });
}

export function patchDoc(id: string, patch: Partial<Doc>): void {
  setState((s) => {
    const doc = s.docs[id];
    if (!doc) return s;
    return { docs: { ...s.docs, [id]: { ...doc, ...patch } as Doc } };
  });
}

let idCounter = 0;
/** Short unique id, stable inside a saved project. */
export function newId(prefix = ''): string {
  idCounter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36)}${rand}`;
}
