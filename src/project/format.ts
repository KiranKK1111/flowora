/**
 * The `.prismnote` project format — see docs/prismnote-format.md.
 *
 * A project is a single UTF-8 JSON file. Reading is defensive: every value is
 * checked and repaired or dropped, so a damaged or hand-edited file can at
 * worst lose the broken parts, never crash the app.
 */
import { DEFAULT_STYLE } from '@/board/style';
import type {
  ArrowHead,
  Binding,
  BoardData,
  BoardElement,
  CardVariant,
  Routing,
  Side,
  StrokeStyle,
  Style,
  TextAlign,
  Viewport,
} from '@/board/types';
import type { Doc, Encoding, Eol, MarkdownView } from '@/documents/types';

export const FORMAT_ID = 'prismnote';
export const FORMAT_VERSION = 1;
export const APP_VERSION = '1.0.0';

export interface ProjectTextDocument {
  id: string;
  kind: 'text';
  name: string;
  /** Linked file on disk, if the document was opened from or saved to one. */
  path: string | null;
  language: string;
  languageLocked: boolean;
  encoding: Encoding;
  bom: boolean;
  eol: Eol;
  markdownView: MarkdownView;
  content: string;
  /** True when `content` had edits that were not yet written to `path`. */
  unsavedChanges: boolean;
}

export interface ProjectBoardDocument {
  id: string;
  kind: 'board';
  name: string;
  board: {
    background: string;
    grid: boolean;
    snap: boolean;
    view: Viewport;
    /** Back-to-front. */
    elements: BoardElement[];
  };
}

export type ProjectDocument = ProjectTextDocument | ProjectBoardDocument;

export interface ProjectFile {
  format: typeof FORMAT_ID;
  version: number;
  app: string;
  savedAt: string;
  workspace: {
    activeDocument: string | null;
    split: boolean;
    splitRatio: number;
  };
  documents: ProjectDocument[];
  /** Reserved for embedded binary assets, keyed by id. */
  assets: Record<string, unknown>;
}

export type ProjectErrorKind = 'notJson' | 'notProject' | 'newerVersion';

export class ProjectError extends Error {
  constructor(
    public kind: ProjectErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'ProjectError';
  }
}

/* ── writing ───────────────────────────────────────────────────────────── */

export interface WorkspaceSnapshot {
  docs: Doc[];
  activeId: string | null;
  split: boolean;
  splitRatio: number;
  boards: Record<string, BoardData>;
  views: Record<string, Viewport | undefined>;
  textOf: (id: string) => string;
}

export function buildProject(snapshot: WorkspaceSnapshot, now = new Date()): ProjectFile {
  return {
    format: FORMAT_ID,
    version: FORMAT_VERSION,
    app: `FlowOra ${APP_VERSION}`,
    savedAt: now.toISOString(),
    workspace: { activeDocument: snapshot.activeId, split: snapshot.split, splitRatio: snapshot.splitRatio },
    documents: snapshot.docs.map((doc): ProjectDocument => {
      if (doc.kind === 'board') {
        const board = snapshot.boards[doc.id];
        return {
          id: doc.id,
          kind: 'board',
          name: doc.name,
          board: {
            background: board?.background ?? 'default',
            grid: board?.grid ?? true,
            snap: board?.snap ?? false,
            view: snapshot.views[doc.id] ?? { x: 0, y: 0, zoom: 1 },
            elements: board ? board.order.map((id) => board.elements[id]).filter(Boolean) : [],
          },
        };
      }
      return {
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
        content: snapshot.textOf(doc.id),
        unsavedChanges: !!doc.path && doc.dirty,
      };
    }),
    assets: {},
  };
}

export function serializeProject(snapshot: WorkspaceSnapshot, now?: Date): string {
  return `${JSON.stringify(buildProject(snapshot, now), null, 1)}\n`;
}

/* ── reading ───────────────────────────────────────────────────────────── */

type Raw = Record<string, unknown>;

const isObject = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, fallback: string): string => (typeof v === 'string' ? v : fallback);
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const num = (v: unknown, fallback: number, min = -1e7, max = 1e7): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;

const COLOR = /^(ink|surface|none|#[0-9a-f]{6}([0-9a-f]{2})?)$/i;
const color = (v: unknown, fallback: string): string => (typeof v === 'string' && COLOR.test(v) ? v : fallback);

const SIDES = ['top', 'right', 'bottom', 'left', 'auto'] as const;
const HEADS: readonly ArrowHead[] = ['none', 'arrow', 'triangle', 'dot', 'diamond'];
const ROUTINGS: readonly Routing[] = ['straight', 'elbow', 'curve'];
const VARIANTS: readonly CardVariant[] = ['info', 'note', 'warning', 'code'];
const ENCODINGS: readonly Encoding[] = ['utf-8', 'utf-16le', 'utf-16be', 'windows-1252'];
const MAX_TEXT = 2_000_000;

function sanitizeStyle(raw: unknown): Style {
  const r = isObject(raw) ? raw : {};
  return {
    stroke: color(r.stroke, DEFAULT_STYLE.stroke),
    fill: color(r.fill, DEFAULT_STYLE.fill),
    strokeWidth: num(r.strokeWidth, DEFAULT_STYLE.strokeWidth, 0.5, 24),
    strokeStyle: oneOf<StrokeStyle>(r.strokeStyle, ['solid', 'dashed', 'dotted'], 'solid'),
    opacity: num(r.opacity, 1, 0.05, 1),
    fontSize: num(r.fontSize, DEFAULT_STYLE.fontSize, 6, 200),
    fontWeight: num(r.fontWeight, DEFAULT_STYLE.fontWeight, 100, 900),
    textAlign: oneOf<TextAlign>(r.textAlign, ['left', 'center', 'right'], 'center'),
    textColor: color(r.textColor, DEFAULT_STYLE.textColor),
  };
}

function sanitizeBinding(raw: unknown): Binding | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || !raw.id) return null;
  return { id: raw.id, side: oneOf<Side | 'auto'>(raw.side, SIDES, 'auto') };
}

/** Returns a valid element, or null when the data cannot be made into one. */
export function sanitizeElement(raw: unknown): BoardElement | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || !raw.id) return null;
  const base = {
    id: raw.id,
    x: num(raw.x, 0),
    y: num(raw.y, 0),
    w: num(raw.w, 0),
    h: num(raw.h, 0),
    angle: num(raw.angle, 0, -360, 360),
    groupId: typeof raw.groupId === 'string' && raw.groupId ? raw.groupId : null,
    style: sanitizeStyle(raw.style),
  };
  const text = str(raw.text, '').slice(0, MAX_TEXT);
  switch (raw.type) {
    case 'shape':
      return {
        ...base,
        w: Math.max(1, Math.abs(base.w)),
        h: Math.max(1, Math.abs(base.h)),
        type: 'shape',
        shape: str(raw.shape, 'rect'),
        text,
        icon: typeof raw.icon === 'string' ? raw.icon : null,
      };
    case 'text':
      return { ...base, w: Math.max(4, Math.abs(base.w)), h: Math.max(4, Math.abs(base.h)), type: 'text', text, autoWidth: bool(raw.autoWidth, true) };
    case 'card':
      return {
        ...base,
        w: Math.max(40, Math.abs(base.w)),
        h: Math.max(24, Math.abs(base.h)),
        type: 'card',
        variant: oneOf<CardVariant>(raw.variant, VARIANTS, 'info'),
        text,
        language: typeof raw.language === 'string' ? raw.language : null,
        title: typeof raw.title === 'string' ? raw.title : null,
      };
    case 'draw': {
      if (!Array.isArray(raw.points)) return null;
      const points = raw.points.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (points.length < 2) return null;
      if (points.length % 2) points.pop();
      return { ...base, w: Math.abs(base.w), h: Math.abs(base.h), type: 'draw', points };
    }
    case 'line':
      return {
        ...base,
        angle: 0,
        type: 'line',
        routing: oneOf<Routing>(raw.routing, ROUTINGS, 'straight'),
        start: sanitizeBinding(raw.start),
        end: sanitizeBinding(raw.end),
        startHead: oneOf<ArrowHead>(raw.startHead, HEADS, 'none'),
        endHead: oneOf<ArrowHead>(raw.endHead, HEADS, 'none'),
        text: text.slice(0, 400),
      };
    default:
      return null;
  }
}

function sanitizeBoard(raw: unknown, warnings: string[], name: string): { board: BoardData; view: Viewport } {
  const r = isObject(raw) ? raw : {};
  const elements: Record<string, BoardElement> = {};
  const order: string[] = [];
  let dropped = 0;
  for (const item of Array.isArray(r.elements) ? r.elements : []) {
    const el = sanitizeElement(item);
    if (!el || elements[el.id]) {
      dropped += 1;
      continue;
    }
    elements[el.id] = el;
    order.push(el.id);
  }
  // Attachments must point at an existing, attachable element.
  for (const id of order) {
    const el = elements[id];
    if (el.type !== 'line') continue;
    const valid = (b: Binding | null) => (b && elements[b.id] && elements[b.id].type !== 'line' && b.id !== id ? b : null);
    elements[id] = { ...el, start: valid(el.start), end: valid(el.end) };
  }
  if (dropped) warnings.push(`${dropped} damaged item${dropped === 1 ? ' was' : 's were'} skipped in “${name}”.`);
  const view = isObject(r.view) ? r.view : {};
  const background = typeof r.background === 'string' && (r.background === 'default' || /^#[0-9a-f]{6}$/i.test(r.background)) ? r.background : 'default';
  return {
    board: { elements, order, background, grid: bool(r.grid, true), snap: bool(r.snap, false) },
    view: { x: num(view.x, 0), y: num(view.y, 0), zoom: num(view.zoom, 1, 0.1, 8) },
  };
}

export interface ParsedTextDocument extends Omit<ProjectTextDocument, 'language'> {
  languageId: string;
}

export interface ParsedBoardDocument {
  id: string;
  kind: 'board';
  name: string;
  board: BoardData;
  view: Viewport;
}

export interface ParsedProject {
  version: number;
  documents: (ParsedTextDocument | ParsedBoardDocument)[];
  activeId: string | null;
  split: boolean;
  splitRatio: number;
  /** Human-readable notes about anything that had to be repaired. */
  warnings: string[];
}

/**
 * Upgrade steps, keyed by the version they upgrade *from*. To change the
 * format: bump FORMAT_VERSION and add `[oldVersion]: (file) => upgradedFile`.
 */
export const MIGRATIONS: Record<number, (file: Raw) => Raw> = {};

export function migrate(file: Raw): Raw {
  let current = file;
  let version = num(current.version, 1, 1, 1e6);
  while (version < FORMAT_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) break;
    current = step(current);
    version += 1;
    current.version = version;
  }
  return current;
}

export function parseProject(json: string): ParsedProject {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new ProjectError('notJson', 'This file is damaged and could not be read as a FlowOra project.');
  }
  if (!isObject(raw) || raw.format !== FORMAT_ID || !Array.isArray(raw.documents)) {
    throw new ProjectError('notProject', 'This file is not a FlowOra project.');
  }
  const version = num(raw.version, 0, 0, 1e6);
  if (version > FORMAT_VERSION) {
    throw new ProjectError(
      'newerVersion',
      'This project was saved by a newer version of FlowOra. Update FlowOra to open it.',
    );
  }
  const file = migrate(raw);

  const warnings: string[] = [];
  const documents: ParsedProject['documents'] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const item of file.documents as unknown[]) {
    if (!isObject(item) || typeof item.id !== 'string' || !item.id || seen.has(item.id)) {
      skipped += 1;
      continue;
    }
    const name = str(item.name, 'Untitled').slice(0, 260) || 'Untitled';
    if (item.kind === 'board') {
      const { board, view } = sanitizeBoard(item.board, warnings, name);
      documents.push({ id: item.id, kind: 'board', name, board, view });
    } else if (item.kind === 'text') {
      documents.push({
        id: item.id,
        kind: 'text',
        name,
        path: typeof item.path === 'string' && item.path ? item.path : null,
        languageId: str(item.language, 'plaintext'),
        languageLocked: bool(item.languageLocked, false),
        encoding: oneOf<Encoding>(item.encoding, ENCODINGS, 'utf-8'),
        bom: bool(item.bom, false),
        eol: oneOf<Eol>(item.eol, ['lf', 'crlf'], 'lf'),
        markdownView: oneOf<MarkdownView>(item.markdownView, ['edit', 'split', 'preview'], 'edit'),
        content: str(item.content, '').replace(/\r\n?/g, '\n'),
        unsavedChanges: bool(item.unsavedChanges, false),
      });
    } else {
      skipped += 1;
      continue;
    }
    seen.add(item.id);
  }
  if (skipped) warnings.push(`${skipped} unreadable document${skipped === 1 ? ' was' : 's were'} skipped.`);

  const workspace = isObject(file.workspace) ? file.workspace : {};
  const activeId = typeof workspace.activeDocument === 'string' && seen.has(workspace.activeDocument) ? workspace.activeDocument : (documents[0]?.id ?? null);
  return {
    version,
    documents,
    activeId,
    split: bool(workspace.split, false),
    splitRatio: num(workspace.splitRatio, 0.5, 0.2, 0.8),
    warnings,
  };
}
