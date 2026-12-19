import { memo, useRef, type ReactNode } from 'react';
import { AlignCenter, AlignLeft, AlignRight, BringToFront, SendToBack } from 'lucide-react';
import { useStore } from '@/state/store';
import { IconButton, Segmented } from '@/ui/controls';
import * as actions from './actions';
import { ColorSwatches } from './ColorSwatches';
import * as ops from './ops';
import {
  DEFAULT_STYLE,
  FILL_SWATCHES,
  FONT_SIZES,
  STICKY_COLORS,
  STROKE_SWATCHES,
  STROKE_WIDTHS,
  TEXT_SWATCHES,
} from './style';
import { CurveIcon, ElbowIcon, HeadIcon, StraightIcon, StrokeStyleIcon, StrokeWidthIcon } from './toolIcons';
import type { ArrowHead, BoardData, BoardElement, Routing, StrokeStyle, Style, TextAlign, Tool } from './types';

type Kind = 'shape' | 'text' | 'card' | 'line' | 'draw';

const TOOL_KIND: Partial<Record<Tool, Kind>> = {
  rect: 'shape',
  rounded: 'shape',
  ellipse: 'shape',
  diamond: 'shape',
  line: 'line',
  arrow: 'line',
  connector: 'line',
  draw: 'draw',
  text: 'text',
};

const HEADS: ArrowHead[] = ['none', 'arrow', 'triangle', 'dot', 'diamond'];

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="sp-section">
      <div className="sp-label">{label}</div>
      {children}
    </div>
  );
}

interface Props {
  docId: string;
  board: BoardData;
  selected: string[];
  tool: Tool;
}

/** Contextual styling for the selection, or for the next element a tool will draw. */
export const StylePanel = memo(function StylePanel({ docId, board, selected, tool }: Props) {
  const toolStyle = useStore((s) => s.toolStyle);
  const dragBefore = useRef<BoardData | null>(null);
  const elements = selected.map((id) => board.elements[id]).filter((el): el is BoardElement => !!el);
  const kinds = new Set<Kind>(elements.map((el) => el.type));
  if (!elements.length && TOOL_KIND[tool]) kinds.add(TOOL_KIND[tool]!);
  if (!kinds.size) return null;

  const first = elements[0];
  const style: Style = first ? first.style : { ...DEFAULT_STYLE, ...toolStyle };
  const line = elements.find((el) => el.type === 'line');
  const has = (...k: Kind[]) => k.some((x) => kinds.has(x));
  const isSticky = elements.length > 0 && elements.every((el) => el.type === 'shape' && el.shape === 'sticky');
  const set = (patch: Partial<Style>) => actions.styleSelection(docId, patch);
  const setLine = (patch: { routing?: Routing; startHead?: ArrowHead; endHead?: ArrowHead }) =>
    actions.patchSelection(docId, (el) => (el.type === 'line' ? { ...el, ...patch } : el));

  // Sliders preview live but land as a single undo step.
  const previewOpacity = (opacity: number) => {
    dragBefore.current ??= actions.getBoard(docId);
    actions.transient(
      docId,
      ops.patchElements(actions.getBoard(docId), selected, (el) => ({ ...el, style: { ...el.style, opacity } })),
    );
  };
  const commitOpacity = (opacity: number) => {
    if (dragBefore.current) {
      actions.finishGesture(docId, dragBefore.current);
      dragBefore.current = null;
    }
    useStore.setState((s) => ({ toolStyle: { ...s.toolStyle, opacity } }));
  };

  return (
    <aside className="style-panel" aria-label="Style" data-testid="style-panel" onPointerDown={(e) => e.stopPropagation()}>
      {has('shape', 'line', 'draw', 'card') && (
        <Section label={has('line', 'draw') && !has('shape', 'card') ? 'Colour' : 'Border'}>
          <ColorSwatches value={style.stroke} options={isSticky ? ['none', ...STROKE_SWATCHES] : STROKE_SWATCHES} custom onPick={(stroke) => set({ stroke })} />
        </Section>
      )}
      {has('shape', 'card') && (
        <Section label="Fill">
          <ColorSwatches value={style.fill} options={isSticky ? STICKY_COLORS : FILL_SWATCHES} custom onPick={(fill) => set({ fill })} />
        </Section>
      )}
      {has('shape', 'line', 'draw') && (
        <Section label="Thickness">
          <Segmented
            label="Border thickness"
            size="sm"
            value={String(STROKE_WIDTHS.reduce((best, w) => (Math.abs(w - style.strokeWidth) < Math.abs(best - style.strokeWidth) ? w : best))) as string}
            onChange={(v) => set({ strokeWidth: Number(v) })}
            options={STROKE_WIDTHS.map((w) => ({ value: String(w), icon: <StrokeWidthIcon width={w} />, tip: `${w}px` }))}
          />
        </Section>
      )}
      {has('shape', 'line') && (
        <Section label="Line style">
          <Segmented<StrokeStyle>
            label="Line style"
            size="sm"
            value={style.strokeStyle}
            onChange={(strokeStyle) => set({ strokeStyle })}
            options={(['solid', 'dashed', 'dotted'] as StrokeStyle[]).map((v) => ({ value: v, icon: <StrokeStyleIcon kind={v} />, tip: v[0].toUpperCase() + v.slice(1) }))}
          />
        </Section>
      )}
      {line?.type === 'line' && (
        <>
          <Section label="Path">
            <Segmented<Routing>
              label="Line path"
              size="sm"
              value={line.routing}
              onChange={(routing) => setLine({ routing })}
              options={[
                { value: 'straight', icon: <StraightIcon />, tip: 'Straight' },
                { value: 'elbow', icon: <ElbowIcon />, tip: 'Right angles' },
                { value: 'curve', icon: <CurveIcon />, tip: 'Curved' },
              ]}
            />
          </Section>
          <Section label="Start">
            <Segmented<ArrowHead>
              label="Start arrowhead"
              size="sm"
              value={line.startHead}
              onChange={(startHead) => setLine({ startHead })}
              options={HEADS.map((h) => ({ value: h, icon: <HeadIcon kind={h} flip />, tip: h[0].toUpperCase() + h.slice(1) }))}
            />
          </Section>
          <Section label="End">
            <Segmented<ArrowHead>
              label="End arrowhead"
              size="sm"
              value={line.endHead}
              onChange={(endHead) => setLine({ endHead })}
              options={HEADS.map((h) => ({ value: h, icon: <HeadIcon kind={h} />, tip: h[0].toUpperCase() + h.slice(1) }))}
            />
          </Section>
        </>
      )}
      {has('shape', 'text', 'card', 'line') && (
        <Section label="Text">
          <div className="sp-row">
            <Segmented
              label="Font size"
              size="sm"
              value={String(FONT_SIZES.reduce((best, f) => (Math.abs(f - style.fontSize) < Math.abs(best - style.fontSize) ? f : best)))}
              onChange={(v) => set({ fontSize: Number(v) })}
              options={FONT_SIZES.map((f, i) => ({ value: String(f), label: ['S', 'M', 'L', 'XL', '2X'][i], tip: `${f}px` }))}
            />
          </div>
          {has('shape', 'text') && (
            <div className="sp-row">
              <Segmented
                label="Font weight"
                size="sm"
                value={style.fontWeight >= 650 ? 'bold' : style.fontWeight >= 500 ? 'medium' : 'regular'}
                onChange={(v) => set({ fontWeight: v === 'bold' ? 700 : v === 'medium' ? 500 : 400 })}
                options={[
                  { value: 'regular', label: 'Regular' },
                  { value: 'medium', label: 'Medium' },
                  { value: 'bold', label: 'Bold' },
                ]}
              />
            </div>
          )}
          {has('shape', 'text') && (
            <div className="sp-row">
              <Segmented<TextAlign>
                label="Text alignment"
                size="sm"
                value={style.textAlign}
                onChange={(textAlign) => set({ textAlign })}
                options={[
                  { value: 'left', icon: <AlignLeft size={15} />, tip: 'Align left' },
                  { value: 'center', icon: <AlignCenter size={15} />, tip: 'Align centre' },
                  { value: 'right', icon: <AlignRight size={15} />, tip: 'Align right' },
                ]}
              />
            </div>
          )}
          <ColorSwatches value={style.textColor} options={TEXT_SWATCHES} custom onPick={(textColor) => set({ textColor })} />
        </Section>
      )}
      <Section label="Opacity">
        <div className="sp-slider">
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            aria-label="Opacity"
            value={Math.round(style.opacity * 100)}
            onChange={(e) => previewOpacity(Number(e.target.value) / 100)}
            onPointerUp={(e) => commitOpacity(Number(e.currentTarget.value) / 100)}
            onKeyUp={(e) => commitOpacity(Number(e.currentTarget.value) / 100)}
            onBlur={(e) => commitOpacity(Number(e.currentTarget.value) / 100)}
          />
          <span className="num">{Math.round(style.opacity * 100)}%</span>
        </div>
      </Section>
      {elements.length > 0 && (
        <Section label="Arrange">
          <div className="sp-row">
            <IconButton className="fo-ib-sm" tip="Bring to front" tipSide="top" onClick={() => actions.reorderSelection(docId, 'front')}>
              <BringToFront size={15} />
            </IconButton>
            <IconButton className="fo-ib-sm" tip="Send to back" tipSide="top" onClick={() => actions.reorderSelection(docId, 'back')}>
              <SendToBack size={15} />
            </IconButton>
          </div>
        </Section>
      )}
    </aside>
  );
});
