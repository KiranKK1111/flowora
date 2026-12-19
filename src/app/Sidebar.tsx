import { useRef, type PointerEvent, type ReactNode } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { activate, closeDoc, forgetRecent, openRecent } from '@/documents/actions';
import { baseName } from '@/languages/detect';
import { modeOf, updateSettings, useStore } from '@/state/store';
import { DocIcon, PathIcon, ProjectIcon } from './FileIcon';

function Section({ title, count, open, onToggle, children }: { title: string; count: number; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className="sb-section">
      <button type="button" className="sb-heading" aria-expanded={open} onClick={onToggle}>
        <ChevronRight size={13} className="sb-chevron" />
        <span>{title}</span>
        {count > 0 && <span className="sb-count num">{count}</span>}
      </button>
      {open && <div className="sb-list">{children}</div>}
    </section>
  );
}

/** Folder a file lives in, shortened for display: `C:\Users\me\src\app` → `src\app`. */
function folderHint(path: string): string {
  const parts = path.replace(/\//g, '\\').split('\\').slice(0, -1);
  return parts.slice(-2).join('\\');
}

export function Sidebar() {
  const order = useStore((s) => s.order);
  const docs = useStore((s) => s.docs);
  const activeId = useStore((s) => s.activeId);
  const recents = useStore((s) => s.recents);
  const projectPath = useStore((s) => s.project.path);
  const projectDirty = useStore((s) => !!s.project.path && s.project.structureDirty);
  const { sidebarWidth, showOpenSection, showRecentSection } = useStore((s) => s.settings);
  const drag = useRef<{ x: number; width: number } | null>(null);

  const openPaths = new Set(
    Object.values(docs)
      .map((d) => (d.kind === 'text' ? d.path?.toLowerCase() : null))
      .filter(Boolean),
  );
  const recentList = recents.filter((r) => !openPaths.has(r.path.toLowerCase()) && r.path.toLowerCase() !== projectPath?.toLowerCase());

  const onResizeStart = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = { x: e.clientX, width: sidebarWidth };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onResizeMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    updateSettings({ sidebarWidth: Math.min(420, Math.max(180, drag.current.width + e.clientX - drag.current.x)) });
  };

  return (
    <aside className="sidebar" style={{ width: sidebarWidth }} aria-label="Files" data-testid="sidebar">
      <div className="sb-project" data-testid="project-name">
        <ProjectIcon />
        <span className="sb-project-name">{projectPath ? baseName(projectPath) : 'Workspace'}</span>
        {projectDirty && <span className="sb-dot" data-tip="The project has unsaved changes" />}
      </div>

      <div className="sb-scroll">
        <Section title="Open" count={order.length} open={showOpenSection} onToggle={() => updateSettings({ showOpenSection: !showOpenSection })}>
          {order.map((id) => {
            const doc = docs[id];
            if (!doc) return null;
            return (
              <div
                key={id}
                role="button"
                tabIndex={0}
                className={`sb-item${id === activeId ? ' is-active' : ''}`}
                data-doc={id}
                data-mode={modeOf(doc)}
                title={doc.kind === 'text' && doc.path ? doc.path : undefined}
                onClick={() => activate(id)}
                onKeyDown={(e) => e.key === 'Enter' && activate(id)}
                onAuxClick={(e) => e.button === 1 && void closeDoc(id)}
              >
                <DocIcon doc={doc} />
                <span className="sb-name">{doc.name}</span>
                {doc.dirty && <span className="sb-dot" />}
                <button
                  type="button"
                  className="sb-x"
                  aria-label={`Close ${doc.name}`}
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    void closeDoc(id);
                  }}
                >
                  <X size={13} />
                </button>
              </div>
            );
          })}
          {!order.length && <p className="sb-empty">Nothing open yet.</p>}
        </Section>

        <Section title="Recent" count={recentList.length} open={showRecentSection} onToggle={() => updateSettings({ showRecentSection: !showRecentSection })}>
          {recentList.map((file) => (
            <div
              key={file.path}
              role="button"
              tabIndex={0}
              className="sb-item"
              title={file.path}
              data-recent={file.path}
              onClick={() => void openRecent(file.path)}
              onKeyDown={(e) => e.key === 'Enter' && void openRecent(file.path)}
            >
              <PathIcon name={file.name} />
              <span className="sb-name">
                {file.name}
                <small>{folderHint(file.path)}</small>
              </span>
              <button
                type="button"
                className="sb-x"
                aria-label={`Remove ${file.name} from recent files`}
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  forgetRecent(file.path);
                }}
              >
                <X size={13} />
              </button>
            </div>
          ))}
          {!recentList.length && <p className="sb-empty">Files you open or save show up here.</p>}
        </Section>
      </div>

      <div
        className="sb-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
        onPointerDown={onResizeStart}
        onPointerMove={onResizeMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onDoubleClick={() => updateSettings({ sidebarWidth: 232 })}
      />
    </aside>
  );
}
