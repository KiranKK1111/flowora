import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { resolveTheme } from '@/state/settings';
import { selectActiveDoc, selectMode, setState, useStore } from '@/state/store';
import { MenuHost } from '@/ui/Menu';
import { TooltipHost } from '@/ui/Tooltip';
import { handleGlobalKey } from './commands';
import { ConfirmDialog, SettingsDialog, ShortcutsDialog, Toasts } from './Dialogs';
import { NewFileMenu, openNewFileMenu } from './NewFileMenu';
import { initShell, setWindowTitle } from './shell';
import { Sidebar } from './Sidebar';
import { StatusBar } from './StatusBar';
import { TitleBar } from './TitleBar';
import { Workspace } from './Workspace';
import './app.css';

const TemplateGallery = lazy(() => import('@/library/TemplateGallery'));

const NOTES_FONTS = { sans: 'var(--font-ui)', serif: 'var(--font-serif)', mono: 'var(--font-mono)' };

/** Browser shortcuts that would reload, print or search the app shell itself. */
function isBrowserShortcut(e: KeyboardEvent): boolean {
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (e.key === 'F5' || e.key === 'F7' || e.key === 'F3') return true;
  return mod && ['r', 'p', 'j', 'u', 'g', 'f', 'e'].includes(key) && !e.altKey;
}

export function App() {
  const theme = useStore((s) => s.theme);
  const themeChoice = useStore((s) => s.settings.theme);
  const mode = useStore(selectMode);
  const sidebarOpen = useStore((s) => s.settings.sidebarOpen);
  const fontSize = useStore((s) => s.settings.fontSize);
  const notesFontSize = useStore((s) => s.settings.notesFontSize);
  const notesFont = useStore((s) => s.settings.notesFont);
  const activeDoc = useStore(selectActiveDoc);
  const showTemplates = useStore((s) => s.overlay === 'templates');
  const [maximized, setMaximized] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Theme and the active experience's hue are plain attributes on <html>.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    document.documentElement.dataset.mode = mode;
  }, [mode]);
  useEffect(() => {
    const style = document.documentElement.style;
    style.setProperty('--editor-font-size', `${fontSize}px`);
    style.setProperty('--notes-font-size', `${notesFontSize}px`);
    style.setProperty('--notes-font', NOTES_FONTS[notesFont]);
  }, [fontSize, notesFontSize, notesFont]);

  // Follow the system theme while "System" is selected.
  useEffect(() => {
    if (themeChoice !== 'system') return;
    const query = matchMedia('(prefers-color-scheme: light)');
    const onChange = () => setState({ theme: resolveTheme('system') });
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [themeChoice]);

  useEffect(() => {
    const dirty = activeDoc?.dirty ? '● ' : '';
    void setWindowTitle(activeDoc ? `${dirty}${activeDoc.name} — FlowOra` : 'FlowOra');
  }, [activeDoc?.name, activeDoc?.dirty, activeDoc]);

  useEffect(() => {
    let dispose = () => {};
    let cancelled = false;
    void initShell(setMaximized).then((stop) => {
      if (cancelled) stop();
      else dispose = stop;
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const anchor = () => openNewFileMenu(document.querySelector<HTMLElement>('[data-testid="new-file"]') ?? { x: 120, y: 44 });
      if (handleGlobalKey(e, anchor)) {
        e.preventDefault();
        return;
      }
      if (isBrowserShortcut(e)) e.preventDefault();
    };
    // The app draws its own menus; the browser's would offer "Reload" and "Inspect".
    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!(target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('contextmenu', onContextMenu);
    return () => {
      cancelled = true;
      dispose();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('contextmenu', onContextMenu);
    };
  }, []);

  return (
    <div className="app" ref={rootRef} data-maximized={maximized}>
      <TitleBar maximized={maximized} />
      <div className="app-body">
        {sidebarOpen && <Sidebar />}
        <Workspace />
      </div>
      <StatusBar />
      <NewFileMenu />
      <MenuHost />
      <SettingsDialog />
      <ShortcutsDialog />
      {showTemplates && (
        <Suspense fallback={null}>
          <TemplateGallery />
        </Suspense>
      )}
      <ConfirmDialog />
      <Toasts />
      <TooltipHost />
    </div>
  );
}
