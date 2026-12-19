import type { RecentFile } from '@/documents/types';

export type ThemeChoice = 'system' | 'dark' | 'light';
export type ResolvedTheme = 'dark' | 'light';
export type NotesFont = 'sans' | 'serif' | 'mono';

export interface Settings {
  theme: ThemeChoice;
  /** Code editor font size in px. */
  fontSize: number;
  notesFontSize: number;
  notesFont: NotesFont;
  /** Word wrap for code. Notes always wrap. */
  wordWrap: boolean;
  tabSize: number;
  lineNumbers: boolean;
  sidebarOpen: boolean;
  sidebarWidth: number;
  libraryOpen: boolean;
  showOpenSection: boolean;
  showRecentSection: boolean;
  /** Keep unsaved work as drafts when the app closes, and bring it back next time. */
  keepDrafts: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  fontSize: 14,
  notesFontSize: 16,
  notesFont: 'sans',
  wordWrap: false,
  tabSize: 2,
  lineNumbers: true,
  sidebarOpen: true,
  sidebarWidth: 232,
  libraryOpen: true,
  showOpenSection: true,
  showRecentSection: true,
  keepDrafts: true,
};

export const FONT_SIZE_MIN = 10;
export const FONT_SIZE_MAX = 28;

const SETTINGS_KEY = 'flowora.settings';
const RECENTS_KEY = 'flowora.recents';
const MAX_RECENTS = 14;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Merges untrusted stored values over the defaults, dropping anything invalid. */
export function sanitizeSettings(raw: unknown): Settings {
  const s = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Record<string, unknown>;
  if (r.theme === 'system' || r.theme === 'dark' || r.theme === 'light') s.theme = r.theme;
  if (typeof r.fontSize === 'number') s.fontSize = clamp(Math.round(r.fontSize), FONT_SIZE_MIN, FONT_SIZE_MAX);
  if (typeof r.notesFontSize === 'number') s.notesFontSize = clamp(Math.round(r.notesFontSize), FONT_SIZE_MIN, FONT_SIZE_MAX);
  if (r.notesFont === 'sans' || r.notesFont === 'serif' || r.notesFont === 'mono') s.notesFont = r.notesFont;
  if (r.tabSize === 2 || r.tabSize === 4 || r.tabSize === 8) s.tabSize = r.tabSize;
  if (typeof r.sidebarWidth === 'number') s.sidebarWidth = clamp(Math.round(r.sidebarWidth), 180, 420);
  for (const key of ['wordWrap', 'lineNumbers', 'sidebarOpen', 'libraryOpen', 'showOpenSection', 'showRecentSection', 'keepDrafts'] as const) {
    if (typeof r[key] === 'boolean') s[key] = r[key] as boolean;
  }
  return s;
}

export function loadSettings(): Settings {
  try {
    return sanitizeSettings(JSON.parse(storage()?.getItem(SETTINGS_KEY) ?? 'null'));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    storage()?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* storage full or blocked — preferences just won't persist */
  }
}

export function loadRecents(): RecentFile[] {
  try {
    const raw = JSON.parse(storage()?.getItem(RECENTS_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((r): r is RecentFile => !!r && typeof r.path === 'string' && typeof r.name === 'string')
      .slice(0, MAX_RECENTS);
  } catch {
    return [];
  }
}

export function saveRecents(recents: RecentFile[]): void {
  try {
    storage()?.setItem(RECENTS_KEY, JSON.stringify(recents));
  } catch {
    /* ignore */
  }
}

export function addRecent(recents: RecentFile[], file: RecentFile): RecentFile[] {
  const key = file.path.toLowerCase();
  return [file, ...recents.filter((r) => r.path.toLowerCase() !== key)].slice(0, MAX_RECENTS);
}

export function resolveTheme(choice: ThemeChoice): ResolvedTheme {
  if (choice !== 'system') return choice;
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: light)').matches
    ? 'light'
    : 'dark';
}
