import { useRef } from 'react';
import {
  ChevronDown,
  Code2,
  Columns2,
  FolderOpen,
  Keyboard,
  Moon,
  NotebookPen,
  PanelLeft,
  Plus,
  Redo2,
  Save,
  Search,
  Settings,
  Shapes,
  Sun,
  Undo2,
} from 'lucide-react';
import {
  closeProject,
  goToMode,
  openWithDialog,
  redoActive,
  saveDoc,
  saveDocAs,
  saveProject,
  toggleSplit,
  undoActive,
} from '@/documents/actions';
import type { Mode } from '@/documents/types';
import { openFind } from '@/editor/setup';
import { useEditorStatus } from '@/editor/status';
import { selectMode, setOverlay, updateSettings, useStore, visiblePanes } from '@/state/store';
import { Button, IconButton } from '@/ui/controls';
import { showMenu } from '@/ui/Menu';
import { Logo } from './Logo';
import { openNewFileMenu } from './NewFileMenu';
import { closeWindow, minimizeWindow, toggleMaximizeWindow } from './shell';

const MODES: { mode: Mode; label: string; icon: typeof Code2; key: string }[] = [
  { mode: 'notes', label: 'Notes', icon: NotebookPen, key: 'Ctrl+1' },
  { mode: 'code', label: 'Code', icon: Code2, key: 'Ctrl+2' },
  { mode: 'board', label: 'Board', icon: Shapes, key: 'Ctrl+3' },
];

function ModeSwitch() {
  const mode = useStore(selectMode);
  const hasDoc = useStore((s) => !!s.activeId);
  const ref = useRef<HTMLDivElement>(null);
  const index = MODES.findIndex((m) => m.mode === mode);
  return (
    <div ref={ref} className="modes" role="tablist" aria-label="Workspace" data-mode={mode} data-empty={!hasDoc}>
      <span className="modes-thumb" style={{ transform: `translateX(${index * 100}%)` }} />
      {MODES.map(({ mode: m, label, icon: Icon, key }) => (
        <button
          key={m}
          type="button"
          role="tab"
          aria-selected={hasDoc && m === mode}
          className="modes-item"
          data-mode={m}
          data-tip={`Switch to ${label}`}
          data-tip-key={key}
          onClick={(e) => {
            if (!goToMode(m)) openNewFileMenu(e.currentTarget);
          }}
        >
          <Icon size={15} />
          {label}
        </button>
      ))}
    </div>
  );
}

export function TitleBar({ maximized }: { maximized: boolean }) {
  const activeId = useStore((s) => s.activeId);
  const split = useStore((s) => s.split);
  const theme = useStore((s) => s.theme);
  const sidebarOpen = useStore((s) => s.settings.sidebarOpen);
  const hasProject = useStore((s) => !!s.project.path);
  const canUndo = useEditorStatus((s) => s.canUndo);
  const canRedo = useEditorStatus((s) => s.canRedo);
  // Find works on whichever note or code file is on screen, even while a board has focus.
  const textId = useStore((s) => visiblePanes(s).textId);

  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="titlebar-side" data-tauri-drag-region>
        <IconButton tip={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'} tipKey="Ctrl+." active={sidebarOpen} onClick={() => updateSettings({ sidebarOpen: !sidebarOpen })}>
          <PanelLeft size={17} />
        </IconButton>
        <div className="brand" data-tauri-drag-region>
          <Logo size={20} />
          <span data-tauri-drag-region>FlowOra</span>
        </div>
        <span className="fo-divider-v" />
        <Button tone="quiet" className="tb-btn" tip="New file" tipKey="Ctrl+Alt+N" data-testid="new-file" onClick={(e) => openNewFileMenu(e.currentTarget)}>
          <Plus size={16} />
          <span className="tb-label">New</span>
          <ChevronDown size={13} className="tb-caret" />
        </Button>
        <IconButton tip="Open files" tipKey="Ctrl+O" data-testid="open-file" onClick={() => void openWithDialog()}>
          <FolderOpen size={17} />
        </IconButton>
        <div className="tb-pair">
          <IconButton tip="Save" tipKey="Ctrl+S" data-testid="save" disabled={!activeId} onClick={() => activeId && void saveDoc(activeId)}>
            <Save size={17} />
          </IconButton>
          <IconButton
            tip="More ways to save"
            className="tb-more"
            data-testid="save-menu"
            onClick={(e) =>
              showMenu(e.currentTarget, [
                { label: 'Save', shortcut: 'Ctrl+S', disabled: !activeId, onSelect: () => activeId && void saveDoc(activeId) },
                { label: 'Save as…', shortcut: 'Ctrl+Shift+S', disabled: !activeId, onSelect: () => activeId && void saveDocAs(activeId) },
                { separator: true },
                { label: 'Save project', shortcut: 'Ctrl+Alt+S', onSelect: () => void saveProject() },
                { label: 'Save project as…', onSelect: () => void saveProject(true) },
                { label: 'Close project', disabled: !hasProject, onSelect: () => void closeProject() },
              ])
            }
          >
            <ChevronDown size={13} />
          </IconButton>
        </div>
        <span className="fo-divider-v" />
        <IconButton tip="Undo" tipKey="Ctrl+Z" data-testid="undo" disabled={!canUndo} onClick={undoActive}>
          <Undo2 size={17} />
        </IconButton>
        <IconButton tip="Redo" tipKey="Ctrl+Y" data-testid="redo" disabled={!canRedo} onClick={redoActive}>
          <Redo2 size={17} />
        </IconButton>
        <IconButton tip="Find and replace" tipKey="Ctrl+F" data-testid="find" disabled={!textId} onClick={() => textId && openFind(textId, true)}>
          <Search size={17} />
        </IconButton>
      </div>

      <ModeSwitch />

      <div className="titlebar-side is-end" data-tauri-drag-region>
        <IconButton tip={split ? 'Close split view' : 'Split view: document and board'} tipKey="Ctrl+\" active={split} data-testid="split" onClick={toggleSplit}>
          <Columns2 size={17} />
        </IconButton>
        <IconButton
          tip={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          data-testid="theme"
          onClick={() => updateSettings({ theme: theme === 'dark' ? 'light' : 'dark' })}
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </IconButton>
        <IconButton className="tb-optional" tip="Keyboard shortcuts" tipKey="F1" onClick={() => setOverlay('shortcuts')}>
          <Keyboard size={17} />
        </IconButton>
        <IconButton tip="Settings" tipKey="Ctrl+," data-testid="settings" onClick={() => setOverlay('settings')}>
          <Settings size={17} />
        </IconButton>
        <div className="wincontrols">
          <button type="button" aria-label="Minimize" onClick={() => void minimizeWindow()}>
            <svg width="10" height="10" viewBox="0 0 10 10">
              <path d="M0 5h10" stroke="currentColor" strokeWidth="1" />
            </svg>
          </button>
          <button type="button" aria-label={maximized ? 'Restore' : 'Maximize'} onClick={() => void toggleMaximizeWindow()}>
            {maximized ? (
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1">
                <path d="M2.500 2.500V.500h7v7h-2M.500 2.500h7v7h-7z" />
              </svg>
            ) : (
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1">
                <rect x=".5" y=".5" width="9" height="9" />
              </svg>
            )}
          </button>
          <button type="button" className="is-close" aria-label="Close" onClick={() => void closeWindow()}>
            <svg width="10" height="10" viewBox="0 0 10 10">
              <path d="M0 0l10 10M10 0L0 10" stroke="currentColor" strokeWidth="1" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
