export type Encoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252';
export type Eol = 'lf' | 'crlf';
export type MarkdownView = 'edit' | 'split' | 'preview';

/** A note or source file. Its text lives in the editor buffer, not here. */
export interface TextDoc {
  id: string;
  kind: 'text';
  name: string;
  /** Absolute path on disk, or null while the file only exists in the workspace. */
  path: string | null;
  languageId: string;
  /** True once the user picked a language by hand; detection stops overriding it. */
  languageLocked: boolean;
  encoding: Encoding;
  bom: boolean;
  eol: Eol;
  dirty: boolean;
  markdownView: MarkdownView;
}

/** A visual board. Its elements live in `boards[id]`. */
export interface BoardDoc {
  id: string;
  kind: 'board';
  name: string;
  dirty: boolean;
}

export type Doc = TextDoc | BoardDoc;

export type Mode = 'notes' | 'code' | 'board';

export interface RecentFile {
  path: string;
  name: string;
}

export const ENCODING_LABELS: Record<Encoding, string> = {
  'utf-8': 'UTF-8',
  'utf-16le': 'UTF-16 LE',
  'utf-16be': 'UTF-16 BE',
  'windows-1252': 'Windows-1252',
};
