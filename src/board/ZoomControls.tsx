import { useRef, useState } from 'react';
import { Grid3x3, Magnet, Maximize, Minus, PaintBucket, Plus } from 'lucide-react';
import { IconButton } from '@/ui/controls';
import { Popover } from '@/ui/Popover';
import * as actions from './actions';
import { ColorSwatches } from './ColorSwatches';
import { viewportOf } from './registry';
import { BACKGROUND_SWATCHES } from './style';

interface Props {
  docId: string;
  zoom: number;
  grid: boolean;
  snap: boolean;
  shifted: boolean;
}

export function ZoomControls({ docId, zoom, grid, snap, shifted }: Props) {
  const bgRef = useRef<HTMLButtonElement>(null);
  const [bgOpen, setBgOpen] = useState(false);
  const background = actions.getBoard(docId).background;
  const size = () => viewportOf(docId);

  return (
    <div className="board-zoom" data-shifted={shifted}>
      <IconButton className="fo-ib-sm" tip="Zoom out" tipKey="Ctrl+-" tipSide="top" onClick={() => actions.zoomStep(docId, -1, size())}>
        <Minus size={15} />
      </IconButton>
      <button
        className="board-zoom-value num"
        data-tip="Reset zoom"
        data-tip-key="Ctrl+0"
        data-tip-side="top"
        data-testid="zoom-value"
        onClick={() => actions.zoomAt(docId, 1, actions.frameCenter(size()))}
      >
        {Math.round(zoom * 100)}%
      </button>
      <IconButton className="fo-ib-sm" tip="Zoom in" tipKey="Ctrl+=" tipSide="top" onClick={() => actions.zoomStep(docId, 1, size())}>
        <Plus size={15} />
      </IconButton>
      <IconButton className="fo-ib-sm" tip="Zoom to fit" tipKey="Shift+1" tipSide="top" onClick={() => actions.zoomToFit(docId, size())}>
        <Maximize size={14} />
      </IconButton>
      <span className="fo-divider-v" />
      <IconButton className="fo-ib-sm" tip="Grid" tipSide="top" active={grid} onClick={() => actions.setBoardOption(docId, { grid: !grid })}>
        <Grid3x3 size={14} />
      </IconButton>
      <IconButton className="fo-ib-sm" tip="Snap to grid" tipSide="top" active={snap} onClick={() => actions.setBoardOption(docId, { snap: !snap })}>
        <Magnet size={14} />
      </IconButton>
      <IconButton ref={bgRef} className="fo-ib-sm" tip="Canvas colour" tipSide="top" onClick={() => setBgOpen((v) => !v)}>
        <PaintBucket size={14} />
      </IconButton>
      <Popover anchor={bgRef.current} open={bgOpen} onClose={() => setBgOpen(false)} placement="top-start" label="Canvas colour">
        <div className="board-pop">
          <div className="sp-label">Canvas colour</div>
          <ColorSwatches
            value={background}
            options={BACKGROUND_SWATCHES}
            custom
            onPick={(color) => actions.setBoardOption(docId, { background: color })}
          />
        </div>
      </Popover>
    </div>
  );
}
