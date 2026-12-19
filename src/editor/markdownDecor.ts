import { syntaxTree } from '@codemirror/language';
import { RangeSetBuilder } from '@codemirror/state';
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from '@codemirror/view';

const middle = Decoration.line({ class: 'cm-md-code' });
const first = Decoration.line({ class: 'cm-md-code cm-md-code-first' });
const last = Decoration.line({ class: 'cm-md-code cm-md-code-last' });
const only = Decoration.line({ class: 'cm-md-code cm-md-code-first cm-md-code-last' });

function build(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const { doc } = view.state;
  const tree = syntaxTree(view.state);
  let done = 0; // last line number already decorated
  for (const { from, to } of view.visibleRanges) {
    tree.iterate({
      from,
      to,
      enter: (node) => {
        if (node.name !== 'FencedCode' && node.name !== 'CodeBlock') return;
        const start = doc.lineAt(node.from).number;
        const end = doc.lineAt(node.to).number;
        for (let n = Math.max(start, done + 1); n <= end; n++) {
          const line = doc.line(n);
          if (line.from > to) break;
          if (line.to >= from) {
            builder.add(line.from, line.from, start === end ? only : n === start ? first : n === end ? last : middle);
          }
          done = n;
        }
        return false;
      },
    });
  }
  return builder.finish();
}

/** Gives Markdown code blocks a monospaced, tinted block so they read as code inside a note. */
export const codeBlockLines = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = build(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
        this.decorations = build(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);
