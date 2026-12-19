import { Suspense, lazy, type ReactNode } from 'react';
import {
  Bold,
  Code,
  Columns2,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  PanelRightOpen,
  PencilLine,
  Quote,
  SquareCode,
  Strikethrough,
} from 'lucide-react';
import type { EditorView } from '@codemirror/view';
import { sendSelectionToBoard } from '@/documents/actions';
import type { MarkdownView, TextDoc } from '@/documents/types';
import { languageById } from '@/languages/registry';
import { patchDoc, useStore } from '@/state/store';
import { IconButton, Segmented } from '@/ui/controls';
import { Editor } from './Editor';
import { insertBlock, insertLink, toggleInline, toggleLinePrefix } from './markdown';
import { viewFor } from './setup';
import './editor.css';

const MarkdownPreview = lazy(() => import('./MarkdownPreview'));

function MarkdownBar({ docId, view }: { docId: string; view: MarkdownView }) {
  const run = (command: (v: EditorView) => void) => () => {
    const editor = viewFor(docId);
    if (editor) command(editor);
  };
  const tools: ([string, ReactNode, (v: EditorView) => void, string?] | null)[] = [
    ['Bold', <Bold size={15} />, (v) => toggleInline(v, '**'), 'Ctrl+B'],
    ['Italic', <Italic size={15} />, (v) => toggleInline(v, '*'), 'Ctrl+I'],
    ['Strikethrough', <Strikethrough size={15} />, (v) => toggleInline(v, '~~')],
    ['Inline code', <Code size={15} />, (v) => toggleInline(v, '`')],
    null,
    ['Heading 1', <Heading1 size={16} />, (v) => toggleLinePrefix(v, '# ')],
    ['Heading 2', <Heading2 size={16} />, (v) => toggleLinePrefix(v, '## ')],
    ['Heading 3', <Heading3 size={16} />, (v) => toggleLinePrefix(v, '### ')],
    null,
    ['Bulleted list', <List size={16} />, (v) => toggleLinePrefix(v, '- ')],
    ['Numbered list', <ListOrdered size={16} />, (v) => toggleLinePrefix(v, '1. ')],
    ['Checklist', <ListChecks size={16} />, (v) => toggleLinePrefix(v, '- [ ] ')],
    ['Quote', <Quote size={14} />, (v) => toggleLinePrefix(v, '> ')],
    null,
    ['Link', <Link size={15} />, insertLink],
    ['Code block', <SquareCode size={15} />, (v) => insertBlock(v, '```\n\n```', 4)],
    ['Divider', <Minus size={15} />, (v) => insertBlock(v, '---')],
  ];
  return (
    <div className="md-bar" role="toolbar" aria-label="Formatting">
      <div className="md-bar-tools" data-disabled={view === 'preview'}>
        {tools.map((tool, i) =>
          tool ? (
            <IconButton key={tool[0]} className="fo-ib-sm" tip={tool[0]} tipKey={tool[3]} disabled={view === 'preview'} onClick={run(tool[2])}>
              {tool[1]}
            </IconButton>
          ) : (
            <span key={i} className="fo-divider-v" />
          ),
        )}
        <span className="fo-divider-v" />
        <IconButton className="fo-ib-sm" tip="Send selection to board" tipKey="Ctrl+Shift+B" disabled={view === 'preview'} onClick={() => void sendSelectionToBoard(docId)}>
          <PanelRightOpen size={15} />
        </IconButton>
      </div>
      <Segmented<MarkdownView>
        label="Markdown view"
        size="sm"
        value={view}
        onChange={(markdownView) => patchDoc(docId, { markdownView } as Partial<TextDoc>)}
        options={[
          { value: 'edit', icon: <PencilLine size={14} />, tip: 'Write' },
          { value: 'split', icon: <Columns2 size={14} />, tip: 'Write and preview' },
          { value: 'preview', icon: <Eye size={14} />, tip: 'Preview' },
        ]}
      />
    </div>
  );
}

/** A note or code document: the editor plus, for Markdown, formatting tools and a preview. */
export function TextPane({ docId }: { docId: string }) {
  const doc = useStore((s) => s.docs[docId]) as TextDoc | undefined;
  if (!doc || doc.kind !== 'text') return null;
  const language = languageById(doc.languageId);
  const isMarkdown = language.id === 'markdown';
  const view: MarkdownView = isMarkdown ? doc.markdownView : 'edit';

  return (
    <div className="text-pane" data-mode={language.kind === 'note' ? 'notes' : 'code'}>
      {isMarkdown && <MarkdownBar docId={docId} view={view} />}
      <div className="text-pane-body" data-view={view}>
        <div className="text-pane-editor">
          <Editor docId={docId} />
        </div>
        {view !== 'edit' && (
          <Suspense fallback={<div className="md-preview" />}>
            <MarkdownPreview docId={docId} />
          </Suspense>
        )}
      </div>
    </div>
  );
}
