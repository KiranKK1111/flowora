import { Code2, FolderOpen, LayoutTemplate, NotebookPen, Shapes } from 'lucide-react';
import { newBoard, newTextDoc, openRecent, openWithDialog } from '@/documents/actions';
import { setOverlay, useStore } from '@/state/store';
import { PathIcon } from './FileIcon';
import { Logo } from './Logo';
import { openNewFileMenu } from './NewFileMenu';

/** Shown when nothing is open: the three ways to start, and a way back to recent work. */
export function Welcome() {
  const recents = useStore((s) => s.recents).slice(0, 6);
  return (
    <div className="welcome" data-testid="welcome">
      <div className="welcome-inner">
        <div className="welcome-logo">
          <Logo size={84} animated />
        </div>
        <h1>What are you working on?</h1>
        <div className="welcome-starts">
          <button type="button" data-mode="notes" data-testid="start-note" onClick={() => newTextDoc('markdown')}>
            <NotebookPen size={20} />
            <strong>Write a note</strong>
            <span>Markdown or plain text</span>
          </button>
          <button type="button" data-mode="code" data-testid="start-code" onClick={(e) => openNewFileMenu(e.currentTarget)}>
            <Code2 size={20} />
            <strong>Start a code file</strong>
            <span>Pick a language</span>
          </button>
          <button type="button" data-mode="board" data-testid="start-board" onClick={() => newBoard()}>
            <Shapes size={20} />
            <strong>Draw on a board</strong>
            <span>Diagrams and sketches</span>
          </button>
        </div>
        <div className="welcome-links">
          <button type="button" onClick={() => void openWithDialog()}>
            <FolderOpen size={15} />
            Open files or a project
          </button>
          <button type="button" onClick={() => setOverlay('templates')}>
            <LayoutTemplate size={15} />
            Start from a template
          </button>
        </div>
        {recents.length > 0 && (
          <div className="welcome-recent">
            <h2>Recent</h2>
            {recents.map((file) => (
              <button key={file.path} type="button" title={file.path} onClick={() => void openRecent(file.path)}>
                <PathIcon name={file.name} />
                <span>{file.name}</span>
                <small>{file.path}</small>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
