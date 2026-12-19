import type { BoardData } from './types';

/**
 * Undo history per board. Boards are immutable, so a snapshot is just a
 * reference — unchanged elements are shared between snapshots.
 */
interface Stack {
  past: BoardData[];
  future: BoardData[];
}

const LIMIT = 200;
const stacks = new Map<string, Stack>();

function stack(id: string): Stack {
  let s = stacks.get(id);
  if (!s) {
    s = { past: [], future: [] };
    stacks.set(id, s);
  }
  return s;
}

/** Remembers `previous` as the state to return to. Clears redo. */
export function record(id: string, previous: BoardData): void {
  const s = stack(id);
  if (s.past[s.past.length - 1] === previous) return;
  s.past.push(previous);
  if (s.past.length > LIMIT) s.past.shift();
  s.future.length = 0;
}

export function undo(id: string, current: BoardData): BoardData | null {
  const s = stack(id);
  const previous = s.past.pop();
  if (!previous) return null;
  s.future.push(current);
  return previous;
}

export function redo(id: string, current: BoardData): BoardData | null {
  const s = stack(id);
  const next = s.future.pop();
  if (!next) return null;
  s.past.push(current);
  return next;
}

export const canUndo = (id: string): boolean => (stacks.get(id)?.past.length ?? 0) > 0;
export const canRedo = (id: string): boolean => (stacks.get(id)?.future.length ?? 0) > 0;

export function clearHistory(id?: string): void {
  if (id) stacks.delete(id);
  else stacks.clear();
}
