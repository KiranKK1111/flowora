import { EditorSelection, type ChangeSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

/** Wraps each selection in a marker (bold, italic, code) or removes it when already wrapped. */
export function toggleInline(view: EditorView, marker: string): void {
  const { state } = view;
  const tr = state.changeByRange((range) => {
    const text = state.sliceDoc(range.from, range.to);
    const len = marker.length;
    const before = state.sliceDoc(Math.max(0, range.from - len), range.from);
    const after = state.sliceDoc(range.to, range.to + len);
    if (before === marker && after === marker) {
      return {
        changes: [
          { from: range.from - len, to: range.from },
          { from: range.to, to: range.to + len },
        ],
        range: EditorSelection.range(range.from - len, range.to - len),
      };
    }
    if (text.length >= len * 2 && text.startsWith(marker) && text.endsWith(marker)) {
      return {
        changes: { from: range.from, to: range.to, insert: text.slice(len, -len) },
        range: EditorSelection.range(range.from, range.to - len * 2),
      };
    }
    return {
      changes: [
        { from: range.from, insert: marker },
        { from: range.to, insert: marker },
      ],
      range: EditorSelection.range(range.from + len, range.to + len),
    };
  });
  view.dispatch(tr, { scrollIntoView: true, userEvent: 'input' });
  view.focus();
}

const PREFIX = /^(\s*)(#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)?/;

/** Sets (or clears, when already set) a line prefix such as `# `, `- ` or `> ` on the selected lines. */
export function toggleLinePrefix(view: EditorView, prefix: string): void {
  const { state } = view;
  const lines = new Set<number>();
  for (const range of state.selection.ranges) {
    for (let n = state.doc.lineAt(range.from).number; n <= state.doc.lineAt(range.to).number; n++) lines.add(n);
  }
  const numbered = prefix === '1. ';
  const all = [...lines].map((n) => state.doc.line(n));
  const present = all.every((line) => {
    const existing = PREFIX.exec(line.text)?.[2] ?? '';
    return numbered ? /^\d+[.)]\s+$/.test(existing) : existing === prefix;
  });
  const changes: ChangeSpec[] = all.map((line, i) => {
    const match = PREFIX.exec(line.text)!;
    const from = line.from + match[1].length;
    const to = from + (match[2]?.length ?? 0);
    return { from, to, insert: present ? '' : numbered ? `${i + 1}. ` : prefix };
  });
  view.dispatch({ changes, scrollIntoView: true, userEvent: 'input' });
  view.focus();
}

export function insertLink(view: EditorView): void {
  const { state } = view;
  const range = state.selection.main;
  const text = state.sliceDoc(range.from, range.to) || 'link text';
  const insert = `[${text}](https://)`;
  const urlStart = range.from + text.length + 3;
  view.dispatch({
    changes: { from: range.from, to: range.to, insert },
    selection: EditorSelection.range(urlStart, urlStart + 8),
    scrollIntoView: true,
    userEvent: 'input',
  });
  view.focus();
}

export function insertBlock(view: EditorView, block: string, cursorOffset?: number): void {
  const { state } = view;
  const line = state.doc.lineAt(state.selection.main.head);
  const lead = line.text.trim() ? '\n\n' : line.number > 1 && state.doc.line(line.number - 1).text.trim() ? '\n' : '';
  const at = line.to;
  const insert = `${lead}${block}\n`;
  view.dispatch({
    changes: { from: at, insert },
    selection: EditorSelection.cursor(at + lead.length + (cursorOffset ?? block.length)),
    scrollIntoView: true,
    userEvent: 'input',
  });
  view.focus();
}
