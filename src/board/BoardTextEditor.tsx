import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import * as actions from './actions';
import { CARD, ICON_SIZE, TEXT_PAD } from './layout';
import { midpoint, resolveLine } from './lines';
import { shapeDef } from './shapes';
import { resolveColor, type BoardTheme } from './style';
import { LINE_HEIGHT, MONO_FONT, UI_FONT } from './text';
import type { BoardData, BoardElement, Viewport } from './types';

interface Props {
  boardId: string;
  board: BoardData;
  el: BoardElement;
  view: Viewport;
  theme: BoardTheme;
}

/**
 * Inline text editing. An editable block is laid over the element with the
 * same font, padding, rotation and zoom, so typing happens "in place".
 */
export function BoardTextEditor({ boardId, board, el, view, theme }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.textContent = 'text' in el ? el.text : '';
    node.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    // Only when the editor first opens — the element changes while typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el.id]);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    const text = (ref.current?.innerText ?? '').replace(/\u00a0/g, ' ').replace(/\n$/, '');
    actions.endTextEdit(boardId, text);
  };

  const s = el.style;
  const color = resolveColor(s.textColor, theme);
  const isLine = el.type === 'line';
  const isCode = el.type === 'card' && el.variant === 'code';

  let frame: CSSProperties;
  let box: CSSProperties = {};
  let text: CSSProperties = {
    fontFamily: UI_FONT,
    fontSize: s.fontSize,
    fontWeight: s.fontWeight,
    lineHeight: LINE_HEIGHT,
    color,
    textAlign: s.textAlign,
    caretColor: color,
  };

  if (isLine) {
    const m = midpoint(resolveLine(el, board.elements));
    frame = {
      transform: `translate(${m.x * view.zoom + view.x}px, ${m.y * view.zoom + view.y}px) scale(${view.zoom}) translate(-50%, -50%)`,
    };
    box = { background: theme.background, borderRadius: 6, padding: '2px 7px', minWidth: 28 };
    text = { ...text, fontWeight: 550, textAlign: 'center', whiteSpace: 'pre' };
  } else {
    frame = {
      width: el.w,
      height: el.h,
      transform:
        `translate(${el.x * view.zoom + view.x}px, ${el.y * view.zoom + view.y}px) scale(${view.zoom}) ` +
        `translate(${el.w / 2}px, ${el.h / 2}px) rotate(${el.angle}deg) translate(${-el.w / 2}px, ${-el.h / 2}px)`,
    };
    if (el.type === 'shape') {
      const def = shapeDef(el.shape);
      const [l, t, r, b] = def.inset ? def.inset(el.w, el.h) : [10, 6, 10, 6];
      box = {
        display: 'flex',
        alignItems: 'center',
        padding: `${t + (el.icon ? ICON_SIZE + 6 : 0)}px ${r}px ${b}px ${l}px`,
        width: '100%',
        height: '100%',
      };
      text = { ...text, width: '100%' };
    } else if (el.type === 'text') {
      box = { padding: TEXT_PAD, width: el.autoWidth ? 'max-content' : '100%', minWidth: 8 };
      text = { ...text, whiteSpace: el.autoWidth ? 'pre' : 'pre-wrap', minWidth: 4 };
    } else if (isCode) {
      box = { padding: `${CARD.codeHeader + CARD.codePad}px ${CARD.codePad}px ${CARD.codePad}px`, width: '100%', height: '100%', overflow: 'hidden' };
      text = {
        ...text,
        fontFamily: MONO_FONT,
        fontSize: CARD.codeFont,
        fontWeight: 450,
        lineHeight: `${CARD.codeLine}px`,
        textAlign: 'left',
        whiteSpace: 'pre',
        fontVariantLigatures: 'none',
        tabSize: 2,
        minHeight: '100%',
      };
    } else {
      box = { padding: `${CARD.pad}px ${CARD.pad}px ${CARD.pad}px ${CARD.bar + CARD.pad}px`, width: '100%' };
      text = { ...text, fontWeight: 450, textAlign: 'left', textIndent: CARD.iconSize + CARD.iconGap };
    }
  }

  return (
    <div className="board-editor" style={frame}>
      <div style={box}>
        <div
          ref={ref}
          className={`board-editor-text${el.type === 'card' && !isCode ? ' is-card' : ''}`}
          contentEditable="plaintext-only"
          suppressContentEditableWarning
          spellCheck={false}
          style={text}
          onBlur={finish}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey || isLine))) {
              e.preventDefault();
              (e.currentTarget as HTMLElement).blur();
            } else if (e.key === 'Tab' && isCode) {
              e.preventDefault();
              document.execCommand('insertText', false, '  ');
            }
          }}
        />
      </div>
    </div>
  );
}
