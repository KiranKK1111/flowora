/**
 * The only module that talks to the native filesystem. Everything goes
 * through the Rust backend, which decodes text, preserves encodings and line
 * endings, and performs atomic writes.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Encoding, Eol } from '@/documents/types';

export interface TextFile {
  path: string;
  /** Line endings are always `\n` in memory. */
  content: string;
  encoding: Encoding;
  bom: boolean;
  eol: Eol;
  size: number;
}

export interface SaveResult {
  encoding: Encoding;
  bom: boolean;
  size: number;
}

export type FsErrorKind =
  | 'notFound'
  | 'permissionDenied'
  | 'tooLarge'
  | 'binary'
  | 'invalidData'
  | 'io'
  | 'unavailable';

export class FsError extends Error {
  constructor(
    public kind: FsErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'FsError';
  }
}

function toFsError(err: unknown): FsError {
  if (err instanceof FsError) return err;
  if (err && typeof err === 'object' && 'kind' in err && 'message' in err) {
    const e = err as { kind: FsErrorKind; message: string };
    return new FsError(e.kind, e.message);
  }
  return new FsError('io', typeof err === 'string' ? err : String((err as Error)?.message ?? err));
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    throw new FsError('unavailable', 'File access is only available in the FlowOra desktop app.');
  }
  try {
    return await invoke<T>(command, args);
  } catch (err) {
    throw toFsError(err);
  }
}

export const hasNativeShell = (): boolean => isTauri();

export function readTextFile(path: string): Promise<TextFile> {
  return call<TextFile>('read_text_file', { path });
}

export function writeTextFile(
  path: string,
  content: string,
  format: { encoding: Encoding; bom: boolean; eol: Eol },
): Promise<SaveResult> {
  return call<SaveResult>('write_text_file', { path, content, ...format });
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function writeBinaryFile(path: string, bytes: Uint8Array): Promise<void> {
  return call<void>('write_binary_file', { path, base64Data: toBase64(bytes) });
}

export async function fileExists(path: string): Promise<boolean> {
  try {
    return await call<boolean>('file_exists', { path });
  } catch {
    return false;
  }
}

/** Files handed to the app at launch, e.g. a double-clicked `.prismnote`. */
export async function takeLaunchFiles(): Promise<string[]> {
  try {
    return await call<string[]>('take_launch_files');
  } catch {
    return [];
  }
}

/* ── drafts ────────────────────────────────────────────────────────────── */

export interface DraftFile {
  name: string;
  content: string;
}

/** Stores a draft file in the app's data folder (atomic, like every other write). */
export function draftWrite(name: string, content: string): Promise<void> {
  return call<void>('draft_write', { name, content });
}

export async function draftReadAll(): Promise<DraftFile[]> {
  if (!isTauri()) return [];
  return call<DraftFile[]>('draft_read_all');
}

export function draftRemove(name: string): Promise<void> {
  return call<void>('draft_remove', { name });
}

export async function draftClear(): Promise<void> {
  if (isTauri()) await call<void>('draft_clear');
}

export interface FileFilter {
  name: string;
  extensions: string[];
}

/*
 * Native file dialogs cannot be driven by an automated test, so end-to-end
 * tests queue the answers they would have given. Nothing else uses this.
 */
const queuedOpens: string[][] = [];
const queuedSaves: (string | null)[] = [];

export const dialogQueue = {
  open: (paths: string[]) => void queuedOpens.push(paths),
  save: (path: string | null) => void queuedSaves.push(path),
};

export async function pickFilesToOpen(filters?: FileFilter[]): Promise<string[]> {
  if (queuedOpens.length) return queuedOpens.shift()!;
  if (!isTauri()) return [];
  const { open } = await import('@tauri-apps/plugin-dialog');
  const picked = await open({ multiple: true, directory: false, filters, title: 'Open' });
  if (!picked) return [];
  return Array.isArray(picked) ? picked : [picked];
}

export async function pickSavePath(options: {
  title?: string;
  defaultPath?: string;
  filters?: FileFilter[];
}): Promise<string | null> {
  if (queuedSaves.length) return queuedSaves.shift()!;
  if (!isTauri()) return null;
  const { save } = await import('@tauri-apps/plugin-dialog');
  return (await save(options)) ?? null;
}

export async function readClipboardText(): Promise<string> {
  if (isTauri()) {
    try {
      const { readText } = await import('@tauri-apps/plugin-clipboard-manager');
      return (await readText()) ?? '';
    } catch {
      return '';
    }
  }
  try {
    return await navigator.clipboard.readText();
  } catch {
    return '';
  }
}

export async function writeClipboardText(text: string): Promise<void> {
  try {
    if (isTauri()) {
      const { writeText } = await import('@tauri-apps/plugin-clipboard-manager');
      await writeText(text);
    } else {
      await navigator.clipboard.writeText(text);
    }
  } catch {
    /* clipboard unavailable — nothing sensible to do */
  }
}
