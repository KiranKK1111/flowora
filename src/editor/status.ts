import { create } from 'zustand';

/**
 * Fast-changing status for the focused document (cursor, undo availability).
 * Kept apart from the main store so typing only re-renders the status bar.
 */
export interface EditorStatus {
  line: number;
  column: number;
  selected: number;
  lines: number;
  canUndo: boolean;
  canRedo: boolean;
}

export const useEditorStatus = create<EditorStatus>()(() => ({
  line: 1,
  column: 1,
  selected: 0,
  lines: 1,
  canUndo: false,
  canRedo: false,
}));
