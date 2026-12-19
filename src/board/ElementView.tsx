import { memo } from 'react';
import { languageById } from '@/languages/registry';
import { useTokens } from './code';
import { CARD, cardLayout, shapeLayout, textLayout, type TextBlock } from './layout';
import { endAngle, linePath, midpoint, resolveLine, type ResolvedLine } from './lines';
import { CARD_ACCENTS, PICTOGRAMS } from './pictograms';
import { roundedRectPath, shapeDef } from './shapes';
import { dashArray, resolveColor, type BoardTheme } from './style';
import { smoothPath } from './geometry';
import { LINE_HEIGHT, MONO_FONT, UI_FONT, fontOf, textWidth } from './text';
import type {
  ArrowHead,
  BoardElement,
  CardElement,
  DrawElement,
  LineElement,
  ShapeElement,
  TextElement,
} from './types';

interface ElementProps {
  el: BoardElement;
  theme: BoardTheme;
  /** Elements a line is attached to. Passed separately so lines re-render when they move. */
  startEl?: BoardElement;
  endEl?: BoardElement;
  /** Hide the element's own text while the inline editor is open on it. */
  editing?: boolean;
  dimmed?: boolean;
  /**
   * Text smaller than this (in canvas units) is left out. When the canvas is
   * zoomed far out such text is a few illegible pixels, yet it is the most
   * expensive thing to paint — skipping it keeps large boards fluid.
   */
  hideTextBelow?: number;
}

const placement = (el: BoardElement) =>
  `translate(${el.x} ${el.y})${el.angle ? ` rotate(${el.angle} ${el.w / 2} ${el.h / 2})` : ''}`;

function Lines({
  block,
  size,
  weight,
  fill,
  opacity,
  mono,
}: {
  block: TextBlock;
  size: number;
  weight: number;
  fill: string;
  opacity?: number;
  mono?: boolean;
}) {
  if (!block.lines.length) return null;
  return (
    <text
      fontFamily={mono ? MONO_FONT : UI_FONT}
      fontSize={size}
      fontWeight={weight}
      fill={fill}
      fillOpacity={opacity}
      textAnchor={block.anchor}
      dominantBaseline="central"
      xmlSpace="preserve"
      style={{ whiteSpace: 'pre' }}
    >
      {block.lines.map((line, i) => (
        <tspan key={i} x={line.x} y={line.y}>
          {line.text}
        </tspan>
      ))}
    </text>
  );
}

function Pictogram({ name, x, y, size, color, width = 1.6 }: { name: string; x: number; y: number; size: number; color: string; width?: number }) {
  const d = PICTOGRAMS[name];
  if (!d) return null;
  return (
    <path
      d={d}
      transform={`translate(${x} ${y}) scale(${size / 24})`}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function ShapeView({ el, theme, editing, plain }: { el: ShapeElement; theme: BoardTheme; editing?: boolean; plain: boolean }) {
  const def = shapeDef(el.shape);
  const s = el.style;
  const stroke = resolveColor(s.stroke, theme);
  const layout = shapeLayout(el);
  const textColor = resolveColor(s.textColor, theme);
  return (
    <>
      <path
        d={def.path(el.w, el.h)}
        fill={resolveColor(s.fill, theme)}
        stroke={stroke}
        strokeWidth={s.strokeWidth}
        strokeDasharray={dashArray(s)}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {def.detail &&
        (def.detailFill ? (
          <path d={def.detail(el.w, el.h)} fill={def.detailFill} />
        ) : (
          <path d={def.detail(el.w, el.h)} fill="none" stroke={stroke} strokeWidth={s.strokeWidth} strokeLinecap="round" />
        ))}
      {!plain && layout.icon && el.icon && (
        <Pictogram
          name={el.icon}
          x={layout.icon.x}
          y={layout.icon.y}
          size={layout.icon.size}
          color={stroke === 'none' ? textColor : stroke}
        />
      )}
      {!editing && !plain && <Lines block={layout.text} size={s.fontSize} weight={s.fontWeight} fill={textColor} />}
    </>
  );
}

function TextView({ el, theme, editing }: { el: TextElement; theme: BoardTheme; editing?: boolean }) {
  if (editing) return null;
  return (
    <Lines
      block={textLayout(el)}
      size={el.style.fontSize}
      weight={el.style.fontWeight}
      fill={resolveColor(el.style.textColor, theme)}
    />
  );
}

function CodeLines({ el, theme }: { el: CardElement; theme: BoardTheme }) {
  const tokens = useTokens(el.language, el.text);
  const x = CARD.codePad;
  const top = CARD.codeHeader + CARD.codePad;
  // Only draw the lines that fit; a card can hold a long file.
  const visible = Math.max(0, Math.ceil((el.h - top) / CARD.codeLine));
  return (
    <text
      fontFamily={MONO_FONT}
      fontSize={CARD.codeFont}
      fontWeight={450}
      fill={theme.ink}
      dominantBaseline="central"
      xmlSpace="preserve"
      style={{ whiteSpace: 'pre', fontVariantLigatures: 'none' }}
    >
      {tokens.slice(0, visible).map((line, i) => (
        <tspan key={i} x={x} y={top + (i + 0.5) * CARD.codeLine}>
          {line.length
            ? line.map((token, j) => (
                <tspan key={j} fill={token.kind ? theme.syntax[token.kind] : undefined}>
                  {token.text}
                </tspan>
              ))
            : ' '}
        </tspan>
      ))}
    </text>
  );
}

function CardView({ el, theme, editing, plain }: { el: CardElement; theme: BoardTheme; editing?: boolean; plain: boolean }) {
  const s = el.style;
  const accent = CARD_ACCENTS[el.variant];
  const outline = roundedRectPath(el.w, el.h, 10);
  const clip = `clip-${el.id}`;
  const stroke = resolveColor(s.stroke, theme);
  const body = (
    <path
      d={outline}
      fill={resolveColor(s.fill, theme)}
      stroke={stroke}
      strokeOpacity={s.stroke === 'ink' ? 0.16 : 1}
      strokeWidth={s.strokeWidth}
      strokeDasharray={dashArray(s)}
    />
  );
  const textColor = resolveColor(s.textColor, theme);

  if (el.variant === 'code') {
    const language = el.language ? languageById(el.language).name : 'Code';
    return (
      <>
        <clipPath id={clip}>
          <path d={outline} />
        </clipPath>
        {body}
        <g clipPath={`url(#${clip})`}>
          <rect width={el.w} height={CARD.codeHeader} fill={theme.ink} fillOpacity={0.055} />
          <rect y={CARD.codeHeader} width={el.w} height={1} fill={theme.ink} fillOpacity={0.08} />
          <circle cx={16} cy={CARD.codeHeader / 2} r={3.5} fill={accent.color} />
          <text
            x={27}
            y={CARD.codeHeader / 2}
            dominantBaseline="central"
            fontFamily={UI_FONT}
            fontSize={11.5}
            fontWeight={600}
            fill={theme.muted}
          >
            {el.title ? `${el.title}` : language}
          </text>
          {el.title && (
            <text
              x={el.w - 12}
              y={CARD.codeHeader / 2}
              textAnchor="end"
              dominantBaseline="central"
              fontFamily={UI_FONT}
              fontSize={11}
              fontWeight={500}
              fill={theme.muted}
              fillOpacity={0.8}
            >
              {language}
            </text>
          )}
          {!editing && !plain && <CodeLines el={el} theme={theme} />}
        </g>
      </>
    );
  }

  const layout = cardLayout(el);
  return (
    <>
      <clipPath id={clip}>
        <path d={outline} />
      </clipPath>
      {body}
      <rect width={CARD.bar} height={el.h} fill={accent.color} clipPath={`url(#${clip})`} />
      <Pictogram
        name={accent.icon}
        x={CARD.bar + CARD.pad}
        y={CARD.pad + (layout.titleSize * LINE_HEIGHT - CARD.iconSize) / 2}
        size={CARD.iconSize}
        color={accent.color}
        width={1.9}
      />
      {!editing && !plain && (
        <>
          <Lines block={layout.title} size={layout.titleSize} weight={650} fill={textColor} />
          <Lines block={layout.body} size={layout.bodySize} weight={450} fill={textColor} opacity={0.82} />
        </>
      )}
    </>
  );
}

function DrawView({ el, theme }: { el: DrawElement; theme: BoardTheme }) {
  return (
    <path
      d={smoothPath(el.points)}
      fill="none"
      stroke={resolveColor(el.style.stroke, theme)}
      strokeWidth={el.style.strokeWidth}
      strokeDasharray={dashArray(el.style)}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function Head({ kind, at, angle, size, color, background }: { kind: ArrowHead; at: { x: number; y: number }; angle: number; size: number; color: string; background: string }) {
  if (kind === 'none') return null;
  const transform = `translate(${at.x} ${at.y}) rotate(${angle})`;
  const s = size;
  if (kind === 'arrow') {
    return (
      <path
        d={`M${-s} ${-s * 0.52}L0 0L${-s} ${s * 0.52}`}
        transform={transform}
        fill="none"
        stroke={color}
        strokeWidth={Math.max(1.5, size / 6)}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }
  if (kind === 'triangle') {
    return <path d={`M0 0L${-s} ${-s * 0.5}L${-s} ${s * 0.5}Z`} transform={transform} fill={color} stroke={color} strokeWidth={1} strokeLinejoin="round" />;
  }
  if (kind === 'dot') {
    return <circle cx={-s * 0.38} cy={0} r={s * 0.38} transform={transform} fill={color} />;
  }
  return (
    <path
      d={`M0 0L${-s * 0.6} ${-s * 0.42}L${-s * 1.2} 0L${-s * 0.6} ${s * 0.42}Z`}
      transform={transform}
      fill={background}
      stroke={color}
      strokeWidth={1.5}
      strokeLinejoin="round"
    />
  );
}

export function LineBody({ el, line, theme, editing }: { el: LineElement; line: ResolvedLine; theme: BoardTheme; editing?: boolean }) {
  const s = el.style;
  const color = resolveColor(s.stroke, theme);
  const headSize = 7 + s.strokeWidth * 2.2;
  const mid = el.text && !editing ? midpoint(line) : null;
  const labelW = el.text ? textWidth(el.text, fontOf(s.fontSize, 550)) + 14 : 0;
  const labelH = s.fontSize * LINE_HEIGHT + 4;
  return (
    <>
      <path
        d={linePath(line)}
        fill="none"
        stroke={color}
        strokeWidth={s.strokeWidth}
        strokeDasharray={dashArray(s)}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Head kind={el.startHead} at={line.start} angle={endAngle(line, 'start')} size={headSize} color={color} background={theme.background} />
      <Head kind={el.endHead} at={line.end} angle={endAngle(line, 'end')} size={headSize} color={color} background={theme.background} />
      {mid && (
        <>
          <rect x={mid.x - labelW / 2} y={mid.y - labelH / 2} width={labelW} height={labelH} rx={6} fill={theme.background} />
          <text
            x={mid.x}
            y={mid.y}
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily={UI_FONT}
            fontSize={s.fontSize}
            fontWeight={550}
            fill={resolveColor(s.textColor, theme)}
          >
            {el.text}
          </text>
        </>
      )}
    </>
  );
}

/** One board element as SVG. Memoised: it re-renders only when its own data changes. */
export const ElementView = memo(function ElementView({ el, theme, startEl, endEl, editing, dimmed, hideTextBelow = 0 }: ElementProps) {
  const opacity = (el.style.opacity ?? 1) * (dimmed ? 0.25 : 1);
  const plain = el.style.fontSize < hideTextBelow;
  if (el.type === 'line') {
    const line = resolveLine(el, (id) => (id === startEl?.id ? startEl : id === endEl?.id ? endEl : undefined));
    return (
      <g data-id={el.id} opacity={opacity}>
        <LineBody el={el} line={line} theme={theme} editing={editing || plain} />
      </g>
    );
  }
  return (
    <g data-id={el.id} transform={placement(el)} opacity={opacity}>
      {el.type === 'shape' && <ShapeView el={el} theme={theme} editing={editing} plain={plain} />}
      {el.type === 'text' && <TextView el={el} theme={theme} editing={editing || plain} />}
      {el.type === 'card' && <CardView el={el} theme={theme} editing={editing} plain={plain} />}
      {el.type === 'draw' && <DrawView el={el} theme={theme} />}
    </g>
  );
});

/** Every element of a board, in drawing order. Shared by the canvas, thumbnails and export. */
export function ElementLayer({
  elements,
  order,
  theme,
  editingId,
  dimmed,
  hideTextBelow,
}: {
  elements: Record<string, BoardElement>;
  order: string[];
  theme: BoardTheme;
  editingId?: string | null;
  dimmed?: string[];
  hideTextBelow?: number;
}) {
  return (
    <>
      {order.map((id) => {
        const el = elements[id];
        if (!el) return null;
        const isLine = el.type === 'line';
        return (
          <ElementView
            key={id}
            el={el}
            theme={theme}
            startEl={isLine && el.start ? elements[el.start.id] : undefined}
            endEl={isLine && el.end ? elements[el.end.id] : undefined}
            editing={editingId === id}
            dimmed={dimmed?.includes(id)}
            hideTextBelow={hideTextBelow}
          />
        );
      })}
    </>
  );
}
