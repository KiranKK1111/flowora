import { useRef, useState, type ReactNode } from 'react';
import { Blocks, Download, Eraser, Hand, LayoutTemplate, MousePointer2, Pencil, StickyNote, Type } from 'lucide-react';
import { setOverlay, updateSettings, useStore } from '@/state/store';
import { IconButton } from '@/ui/controls';
import * as actions from './actions';
import { ExportPopover } from './ExportPopover';
import { ArrowIcon, ConnectorIcon, DiamondIcon, EllipseIcon, LineIcon, RectIcon, RoundedIcon } from './toolIcons';
import type { Tool } from './types';

const TOOLS: ({ tool: Tool; label: string; key: string; icon: ReactNode } | 'divider')[] = [
  { tool: 'select', label: 'Select', key: 'V', icon: <MousePointer2 size={17} /> },
  { tool: 'hand', label: 'Pan', key: 'H', icon: <Hand size={17} /> },
  'divider',
  { tool: 'rect', label: 'Rectangle', key: 'R', icon: <RectIcon /> },
  { tool: 'rounded', label: 'Rounded rectangle', key: 'U', icon: <RoundedIcon /> },
  { tool: 'ellipse', label: 'Ellipse', key: 'O', icon: <EllipseIcon /> },
  { tool: 'diamond', label: 'Diamond', key: 'D', icon: <DiamondIcon /> },
  'divider',
  { tool: 'line', label: 'Line', key: 'L', icon: <LineIcon /> },
  { tool: 'arrow', label: 'Arrow', key: 'A', icon: <ArrowIcon /> },
  { tool: 'connector', label: 'Connector', key: 'C', icon: <ConnectorIcon /> },
  'divider',
  { tool: 'draw', label: 'Draw', key: 'P', icon: <Pencil size={17} /> },
  { tool: 'text', label: 'Text', key: 'T', icon: <Type size={17} /> },
  { tool: 'sticky', label: 'Sticky note', key: 'S', icon: <StickyNote size={17} /> },
  { tool: 'eraser', label: 'Eraser', key: 'E', icon: <Eraser size={17} /> },
];

export function BoardToolbar({ docId, libraryOpen, compact }: { docId: string; libraryOpen: boolean; compact: boolean }) {
  const tool = useStore((s) => s.tool);
  const exportRef = useRef<HTMLButtonElement>(null);
  const [exporting, setExporting] = useState(false);

  return (
    <div className="board-toolbar" role="toolbar" aria-label="Drawing tools" data-shifted={libraryOpen}>
      {!compact && (
        <>
          <IconButton
            tip={libraryOpen ? 'Hide components' : 'Show components'}
            active={libraryOpen}
            onClick={() => updateSettings({ libraryOpen: !libraryOpen })}
          >
            <Blocks size={17} />
          </IconButton>
          <span className="fo-divider-v" />
        </>
      )}
      {TOOLS.map((t, i) =>
        t === 'divider' ? (
          <span key={i} className="fo-divider-v" />
        ) : (
          <IconButton
            key={t.tool}
            tip={t.label}
            tipKey={t.key}
            active={tool === t.tool}
            data-tool-button={t.tool}
            onClick={(e) => {
              actions.setTool(t.tool);
              // After a mouse click, hand the keyboard back to the canvas shortcuts.
              if (e.detail > 0) e.currentTarget.blur();
            }}
          >
            {t.icon}
          </IconButton>
        ),
      )}
      <span className="fo-divider-v" />
      <IconButton tip="Templates" data-testid="open-templates" onClick={() => setOverlay('templates')}>
        <LayoutTemplate size={17} />
      </IconButton>
      <IconButton ref={exportRef} tip="Export board" data-testid="open-export" onClick={() => setExporting((v) => !v)}>
        <Download size={17} />
      </IconButton>
      <ExportPopover docId={docId} anchor={exportRef.current} open={exporting} onClose={() => setExporting(false)} />
    </div>
  );
}
