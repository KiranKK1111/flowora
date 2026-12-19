import { useState } from 'react';
import { FsError, pickSavePath, writeBinaryFile } from '@/files/fs';
import { getState, toast, useStore } from '@/state/store';
import { Button, Segmented, Switch } from '@/ui/controls';
import { Popover } from '@/ui/Popover';
import { baseName } from '@/languages/detect';
import * as actions from './actions';
import type { ExportFormat } from './export';

interface Props {
  docId: string;
  anchor: HTMLElement | null;
  open: boolean;
  onClose: () => void;
}

const FILTERS: Record<ExportFormat, { name: string; extensions: string[] }> = {
  png: { name: 'PNG image', extensions: ['png'] },
  svg: { name: 'SVG vector image', extensions: ['svg'] },
  pdf: { name: 'PDF document', extensions: ['pdf'] },
};

export function ExportPopover({ docId, anchor, open, onClose }: Props) {
  const selectedCount = useStore((s) => s.boardUi[docId]?.selected.length ?? 0);
  const [format, setFormat] = useState<ExportFormat>('png');
  const [scale, setScale] = useState('2');
  const [background, setBackground] = useState(true);
  const [selectionOnly, setSelectionOnly] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    const state = getState();
    const board = actions.getBoard(docId);
    const ids = selectionOnly && selectedCount ? actions.getUi(docId).selected : null;
    if (!board.order.length) {
      toast('info', 'This board is empty — there is nothing to export yet.');
      return;
    }
    const name = (state.docs[docId]?.name ?? 'Board').replace(/[\\/:*?"<>|]/g, '-');
    const path = await pickSavePath({
      title: 'Export board',
      defaultPath: `${name}.${format}`,
      filters: [FILTERS[format]],
    });
    if (!path) return;
    setBusy(true);
    try {
      const { exportBoard } = await import('./export');
      const bytes = await exportBoard(board, { format, scale: Number(scale), background, ids, theme: state.theme });
      if (!bytes) {
        toast('info', 'There is nothing to export.');
        return;
      }
      await writeBinaryFile(path, bytes);
      toast('success', `Exported ${baseName(path)}`);
      onClose();
    } catch (err) {
      toast('error', err instanceof FsError ? `Export failed. ${err.message}` : `Export failed. ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popover anchor={anchor} open={open} onClose={onClose} placement="bottom-end" label="Export board">
      <div className="board-pop export-pop" data-testid="export-popover">
        <div className="sp-label">Format</div>
        <Segmented<ExportFormat>
          label="Export format"
          value={format}
          onChange={setFormat}
          options={[
            { value: 'png', label: 'PNG' },
            { value: 'svg', label: 'SVG' },
            { value: 'pdf', label: 'PDF' },
          ]}
        />
        {format !== 'svg' && (
          <>
            <div className="sp-label">Resolution</div>
            <Segmented
              label="Resolution"
              value={scale}
              onChange={setScale}
              options={[
                { value: '1', label: '1×' },
                { value: '2', label: '2×' },
                { value: '3', label: '3×' },
                { value: '4', label: '4×' },
              ]}
            />
          </>
        )}
        {format !== 'pdf' && (
          <label className="export-row">
            <span>Canvas background</span>
            <Switch checked={background} onChange={setBackground} label="Include the canvas background" />
          </label>
        )}
        {selectedCount > 0 && (
          <label className="export-row">
            <span>Selection only</span>
            <Switch checked={selectionOnly} onChange={setSelectionOnly} label="Export the selection only" />
          </label>
        )}
        <Button tone="primary" disabled={busy} onClick={run} data-testid="export-run">
          {busy ? 'Exporting…' : `Export ${format.toUpperCase()}`}
        </Button>
      </div>
    </Popover>
  );
}
