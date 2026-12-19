/** Application-wide keyboard shortcuts. Editor and canvas shortcuts live with those components. */
import {
  closeDoc,
  cycleTab,
  goToMode,
  newBoard,
  newTextDoc,
  openWithDialog,
  redoActive,
  saveDoc,
  saveDocAs,
  saveProject,
  sendSelectionToBoard,
  toggleSplit,
  undoActive,
} from '@/documents/actions';
import { FONT_SIZE_MAX, FONT_SIZE_MIN } from '@/state/settings';
import { getState, modeOf, setOverlay, updateSettings } from '@/state/store';

export interface Shortcut {
  keys: string;
  label: string;
  group: 'Files' | 'Workspace' | 'Editing' | 'Board';
}

/** Shown in the shortcuts dialog. Kept next to the handler so the two stay in step. */
export const SHORTCUTS: Shortcut[] = [
  { keys: 'Ctrl+N', label: 'New note', group: 'Files' },
  { keys: 'Ctrl+Shift+N', label: 'New board', group: 'Files' },
  { keys: 'Ctrl+O', label: 'Open files', group: 'Files' },
  { keys: 'Ctrl+S', label: 'Save', group: 'Files' },
  { keys: 'Ctrl+Shift+S', label: 'Save as', group: 'Files' },
  { keys: 'Ctrl+Alt+S', label: 'Save project', group: 'Files' },
  { keys: 'Ctrl+W', label: 'Close tab', group: 'Files' },
  { keys: 'Ctrl+1 / 2 / 3', label: 'Notes, Code, Board', group: 'Workspace' },
  { keys: 'Ctrl+Tab', label: 'Next tab', group: 'Workspace' },
  { keys: 'Ctrl+\\', label: 'Split view', group: 'Workspace' },
  { keys: 'Ctrl+.', label: 'Show or hide the sidebar', group: 'Workspace' },
  { keys: 'Ctrl+,', label: 'Settings', group: 'Workspace' },
  { keys: 'Ctrl+Z / Ctrl+Y', label: 'Undo, redo', group: 'Editing' },
  { keys: 'Ctrl+F / Ctrl+H', label: 'Find, replace', group: 'Editing' },
  { keys: 'F3 / Shift+F3', label: 'Next, previous match', group: 'Editing' },
  { keys: 'Ctrl+/', label: 'Toggle comment', group: 'Editing' },
  { keys: 'Alt+Z', label: 'Word wrap', group: 'Editing' },
  { keys: 'Ctrl+= / Ctrl+-', label: 'Text size (zoom on a board)', group: 'Editing' },
  { keys: 'Ctrl+Shift+B', label: 'Send selection to board', group: 'Editing' },
  { keys: 'V  H  P  E', label: 'Select, pan, draw, eraser', group: 'Board' },
  { keys: 'R  U  O  D', label: 'Rectangle, rounded, ellipse, diamond', group: 'Board' },
  { keys: 'L  A  C', label: 'Line, arrow, connector', group: 'Board' },
  { keys: 'T  S', label: 'Text, sticky note', group: 'Board' },
  { keys: 'Ctrl+G / Ctrl+Shift+G', label: 'Group, ungroup', group: 'Board' },
  { keys: 'Ctrl+D', label: 'Duplicate', group: 'Board' },
  { keys: 'Ctrl+] / Ctrl+[', label: 'Bring forward, send backward', group: 'Board' },
  { keys: 'Shift+1', label: 'Zoom to fit', group: 'Board' },
  { keys: 'Space + drag', label: 'Pan', group: 'Board' },
  { keys: 'Shift', label: 'Keep proportions, snap rotation', group: 'Board' },
];

function isPlainTextField(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el?.closest) return false;
  if (el.closest('.cm-editor')) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
}

function adjustFontSize(delta: number): void {
  const s = getState();
  const active = s.activeId ? s.docs[s.activeId] : null;
  if (!active || active.kind !== 'text') return;
  const key = modeOf(active) === 'notes' ? 'notesFontSize' : 'fontSize';
  const base = delta === 0 ? (key === 'notesFontSize' ? 16 : 14) : s.settings[key] + delta;
  updateSettings({ [key]: Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, base)) });
}

/** Handles a keydown. Returns true when the shortcut was used. */
export function handleGlobalKey(e: KeyboardEvent, openNewMenu: () => void): boolean {
  const s = getState();
  if (s.confirm) return false;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const activeId = s.activeId;
  const active = activeId ? s.docs[activeId] : null;

  if (e.key === 'F1') {
    setOverlay(s.overlay === 'shortcuts' ? null : 'shortcuts');
    return true;
  }
  if (e.altKey && !mod && key === 'z') {
    updateSettings({ wordWrap: !s.settings.wordWrap });
    return true;
  }
  if (!mod) return false;
  if (s.overlay && key !== ',') return false;

  if (e.altKey) {
    if (key === 's') return void saveProject(), true;
    if (key === 'n') return openNewMenu(), true;
    return false;
  }

  switch (key) {
    case 'n':
      if (e.shiftKey) newBoard();
      else newTextDoc('markdown');
      return true;
    case 'o':
      void openWithDialog();
      return true;
    case 's':
      if (activeId) void (e.shiftKey ? saveDocAs(activeId) : saveDoc(activeId));
      return true;
    case 'w':
      if (activeId) void closeDoc(activeId);
      return true;
    case 'Tab':
      cycleTab(e.shiftKey ? -1 : 1);
      return true;
    case '\\':
      toggleSplit();
      return true;
    case '.':
      updateSettings({ sidebarOpen: !s.settings.sidebarOpen });
      return true;
    case ',':
      setOverlay(s.overlay === 'settings' ? null : 'settings');
      return true;
    case 'b':
      if (e.shiftKey && activeId) return void sendSelectionToBoard(s.lastTextId ?? activeId), true;
      return false;
    case '1':
    case '2':
    case '3': {
      const mode = key === '1' ? 'notes' : key === '2' ? 'code' : 'board';
      if (!goToMode(mode)) openNewMenu();
      return true;
    }
    case 'z':
      if (isPlainTextField(e.target)) return false;
      if (e.shiftKey) redoActive();
      else undoActive();
      return true;
    case 'y':
      if (isPlainTextField(e.target)) return false;
      redoActive();
      return true;
    case '=':
    case '+':
      if (active?.kind !== 'text') return false;
      adjustFontSize(1);
      return true;
    case '-':
      if (active?.kind !== 'text') return false;
      adjustFontSize(-1);
      return true;
    case '0':
      if (active?.kind !== 'text') return false;
      adjustFontSize(0);
      return true;
    default:
      return false;
  }
}
