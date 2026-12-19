import { useEffect, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { getText, textLength } from './buffers';
import { onDocumentChange } from './docEvents';

const PREVIEW_LIMIT = 600_000;

marked.setOptions({ gfm: true, breaks: false });

function render(docId: string): string {
  if (textLength(docId) > PREVIEW_LIMIT) {
    return '<p class="md-note">This note is too long to preview. Keep writing in the editor.</p>';
  }
  const html = marked.parse(getText(docId), { async: false }) as string;
  // Notes can come from anywhere; nothing in them may run script or load remote content.
  return DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'iframe'], FORBID_ATTR: ['style', 'srcset'] });
}

/** A live, sanitised rendering of a Markdown note. Loaded only when a preview is opened. */
export default function MarkdownPreview({ docId }: { docId: string }) {
  const [html, setHtml] = useState(() => render(docId));
  const timer = useRef(0);

  useEffect(() => {
    setHtml(render(docId));
    const stop = onDocumentChange(docId, () => {
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setHtml(render(docId)), 140);
    });
    return () => {
      clearTimeout(timer.current);
      stop();
    };
  }, [docId]);

  return (
    <div className="md-preview" data-testid="markdown-preview">
      <article
        className="md-body"
        // Links must never navigate the app window away from FlowOra.
        onClick={(e) => (e.target as HTMLElement).closest('a') && e.preventDefault()}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
