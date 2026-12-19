import { useEffect, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { selectAll } from '@codemirror/commands';
import type { StateEffect } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { ClipboardPaste, Copy, PanelRightOpen, Scissors, Search, TextSelect } from 'lucide-react';
import { sendSelectionToBoard } from '@/documents/actions';
import type { TextDoc } from '@/documents/types';
import { readClipboardText, writeClipboardText } from '@/files/fs';
import { useStore } from '@/state/store';
import { showMenu } from '@/ui/Menu';
import { getBuffer } from './buffers';
import { applyLanguage, attachView, detachView, ensureState, openFind, publishStatus, syncLayout } from './setup';

/**
 * The text editor. One CodeMirror view is kept for the lifetime of the pane;
 * switching documents swaps in that document's saved state, which is why tabs
 * change instantly and keep their own undo history, selection and scroll.
 */
export function Editor({ docId }: { docId: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const shownRef = useRef<string | null>(null);

  const languageId = useStore((s) => (s.docs[docId] as TextDoc | undefined)?.languageId);
  const wordWrap = useStore((s) => s.settings.wordWrap);
  const lineNumbers = useStore((s) => s.settings.lineNumbers);
  const tabSize = useStore((s) => s.settings.tabSize);
  const isActive = useStore((s) => s.activeId === docId);
  const blocked = useStore((s) => !!s.overlay || !!s.confirm);

  useLayoutEffect(() => {
    const state = ensureState(docId);
    const host = hostRef.current;
    if (!state || !host) return;
    let view = viewRef.current;
    if (!view) {
      view = new EditorView({ state, parent: host });
      viewRef.current = view;
    } else if (shownRef.current !== docId) {
      const previous = shownRef.current;
      if (previous) {
        const buffer = getBuffer(previous);
        if (buffer) buffer.scroll = view.scrollSnapshot();
        detachView(previous, view);
      }
      view.setState(state);
    }
    shownRef.current = docId;
    attachView(docId, view);
    const scroll = getBuffer(docId)?.scroll as StateEffect<unknown> | null | undefined;
    if (scroll) view.dispatch({ effects: scroll });
  }, [docId]);

  useEffect(() => {
    return () => {
      const view = viewRef.current;
      const shown = shownRef.current;
      if (view && shown) {
        const buffer = getBuffer(shown);
        if (buffer) buffer.scroll = view.scrollSnapshot();
        detachView(shown, view);
      }
      view?.destroy();
      viewRef.current = null;
      shownRef.current = null;
    };
  }, []);

  useEffect(() => {
    syncLayout(docId);
    applyLanguage(docId);
  }, [docId, languageId, wordWrap, lineNumbers, tabSize]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !isActive) return;
    publishStatus(view.state);
    if (!blocked && !view.hasFocus) view.focus();
  }, [isActive, docId, blocked]);

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    const view = viewRef.current;
    if (!view) return;
    const hasSelection = view.state.selection.ranges.some((r) => !r.empty);
    const selected = () =>
      view.state.selection.ranges.map((r) => view.state.sliceDoc(r.from, r.to)).join('\n');
    showMenu({ x: e.clientX, y: e.clientY }, [
      {
        label: 'Cut',
        icon: <Scissors size={15} />,
        shortcut: 'Ctrl+X',
        disabled: !hasSelection,
        onSelect: () => {
          void writeClipboardText(selected());
          view.dispatch(view.state.replaceSelection(''), { userEvent: 'delete.cut' });
          view.focus();
        },
      },
      {
        label: 'Copy',
        icon: <Copy size={15} />,
        shortcut: 'Ctrl+C',
        disabled: !hasSelection,
        onSelect: () => {
          void writeClipboardText(selected());
          view.focus();
        },
      },
      {
        label: 'Paste',
        icon: <ClipboardPaste size={15} />,
        shortcut: 'Ctrl+V',
        onSelect: async () => {
          const text = await readClipboardText();
          if (text) view.dispatch(view.state.replaceSelection(text.replace(/\r\n?/g, '\n')), { userEvent: 'input.paste', scrollIntoView: true });
          view.focus();
        },
      },
      {
        label: 'Select all',
        icon: <TextSelect size={15} />,
        shortcut: 'Ctrl+A',
        onSelect: () => {
          selectAll(view);
          view.focus();
        },
      },
      { separator: true },
      { label: 'Find', icon: <Search size={15} />, shortcut: 'Ctrl+F', onSelect: () => openFind(docId) },
      { label: 'Replace', shortcut: 'Ctrl+H', onSelect: () => openFind(docId, true) },
      { separator: true },
      {
        label: 'Send selection to board',
        icon: <PanelRightOpen size={15} />,
        shortcut: 'Ctrl+Shift+B',
        disabled: !hasSelection,
        onSelect: () => void sendSelectionToBoard(docId),
      },
    ]);
  };

  return <div ref={hostRef} className="editor-host" data-testid="editor" onContextMenu={onContextMenu} />;
}
