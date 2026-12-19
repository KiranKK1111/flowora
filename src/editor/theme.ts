import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

/**
 * The editor theme is written entirely against CSS variables, so switching
 * between dark and light never touches CodeMirror — the page repaints and
 * that is all.
 */
export const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    color: 'var(--ink)',
    backgroundColor: 'transparent',
    fontSize: 'var(--editor-font-size, 14px)',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'var(--font-mono)',
    fontVariantLigatures: 'none',
    lineHeight: '1.6',
    overflow: 'auto',
  },
  '.cm-content': { padding: '14px 0 40vh', caretColor: 'var(--hue)' },
  '.cm-line': { padding: '0 20px 0 6px' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--hue)', borderLeftWidth: '2px' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
    { backgroundColor: 'var(--editor-selection)' },
  '.cm-activeLine': { backgroundColor: 'var(--editor-active-line)' },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    color: 'var(--ink-4)',
    border: 'none',
    paddingLeft: '8px',
    userSelect: 'none',
  },
  '.cm-lineNumbers .cm-gutterElement': {
    padding: '0 6px 0 8px',
    minWidth: '36px',
    fontVariantNumeric: 'tabular-nums',
  },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--ink-2)' },
  '.cm-foldGutter .cm-gutterElement': {
    width: '16px',
    padding: '0',
    textAlign: 'center',
    color: 'var(--ink-4)',
    cursor: 'pointer',
    transition: 'color 120ms',
  },
  '.cm-foldGutter .cm-gutterElement:hover': { color: 'var(--ink)' },
  '.cm-fold-marker': {
    display: 'inline-grid',
    placeItems: 'center',
    width: '16px',
    height: '100%',
    opacity: '0',
    transition: 'opacity 120ms',
  },
  '.cm-fold-marker:not(.is-open)': { opacity: '1', transform: 'rotate(-90deg)', color: 'var(--ink-2)' },
  '.cm-gutters:hover .cm-fold-marker': { opacity: '1' },
  '.cm-foldPlaceholder': {
    backgroundColor: 'var(--hover)',
    border: '1px solid var(--line-strong)',
    color: 'var(--ink-3)',
    borderRadius: '4px',
    padding: '0 6px',
    margin: '0 4px',
  },
  '&.cm-focused .cm-matchingBracket, .cm-matchingBracket': {
    backgroundColor: 'color-mix(in srgb, var(--hue) 22%, transparent)',
    outline: '1px solid color-mix(in srgb, var(--hue) 55%, transparent)',
    borderRadius: '2px',
    color: 'inherit',
  },
  '.cm-nonmatchingBracket': { color: 'var(--danger)' },
  '.cm-selectionMatch': {
    backgroundColor: 'color-mix(in srgb, var(--ink-3) 22%, transparent)',
    borderRadius: '2px',
  },
  '.cm-searchMatch': {
    backgroundColor: 'var(--editor-match)',
    borderRadius: '2px',
  },
  '.cm-searchMatch.cm-searchMatch-selected': {
    backgroundColor: 'color-mix(in srgb, var(--hue) 46%, transparent)',
    outline: '1px solid var(--hue)',
  },
  '.cm-panels': { backgroundColor: 'transparent', color: 'var(--ink)', border: 'none' },
  /* Find and replace sits in its own strip above the text, so it never covers what you are reading. */
  '.cm-panels.cm-panels-top': {
    backgroundColor: 'var(--panel)',
    borderBottom: '1px solid var(--line)',
  },
  '.cm-tooltip': {
    backgroundColor: 'var(--raised)',
    color: 'var(--ink)',
    border: 'none',
    borderRadius: 'var(--r-md)',
    boxShadow: 'var(--shadow-pop)',
    overflow: 'hidden',
  },
  '.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-mono)', fontSize: '12.5px', padding: '4px' },
  '.cm-tooltip-autocomplete > ul > li': { padding: '3px 8px', borderRadius: '5px' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
    backgroundColor: 'color-mix(in srgb, var(--hue) 24%, transparent)',
    color: 'var(--ink)',
  },

  /* Notes: the same full-width page as code, set in the reading typeface. */
  '&.fo-notes .cm-scroller': {
    fontFamily: 'var(--notes-font)',
    fontSize: 'var(--notes-font-size, 16px)',
    lineHeight: '1.7',
  },
  '&.fo-notes .cm-gutters': { fontFamily: 'var(--font-mono)', fontSize: '0.82em' },
  '&.fo-notes .cm-lineNumbers .cm-gutterElement': { lineHeight: 'calc(1.7em / 0.82)' },
  '&.fo-notes .cm-md-code': {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.86em',
    backgroundColor: 'var(--hover)',
  },
  '&.fo-notes .cm-md-code-first': { borderRadius: '8px 8px 0 0' },
  '&.fo-notes .cm-md-code-last': { borderRadius: '0 0 8px 8px' },
  '&.fo-notes .cm-md-code-first.cm-md-code-last': { borderRadius: '8px' },
});

const mono = { fontFamily: 'var(--font-mono)' };

export const highlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.moduleKeyword, t.modifier], color: 'var(--syn-keyword)' },
  { tag: [t.string, t.special(t.string), t.character, t.docString], color: 'var(--syn-string)' },
  { tag: [t.regexp, t.escape], color: 'var(--syn-constant)' },
  { tag: [t.number, t.integer, t.float], color: 'var(--syn-number)' },
  { tag: [t.bool, t.null, t.atom, t.self, t.constant(t.variableName), t.standard(t.variableName)], color: 'var(--syn-constant)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName)), t.macroName, t.labelName], color: 'var(--syn-function)' },
  { tag: [t.typeName, t.className, t.namespace, t.typeOperator, t.annotation], color: 'var(--syn-type)' },
  { tag: [t.propertyName, t.definition(t.propertyName)], color: 'var(--syn-property)' },
  { tag: [t.variableName, t.definition(t.variableName)], color: 'var(--ink)' },
  { tag: [t.operator, t.punctuation, t.separator, t.bracket, t.derefOperator], color: 'var(--syn-operator)' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: 'var(--syn-comment)', fontStyle: 'italic' },
  { tag: [t.tagName, t.angleBracket], color: 'var(--syn-tag)' },
  { tag: [t.attributeName], color: 'var(--syn-attribute)' },
  { tag: [t.attributeValue], color: 'var(--syn-string)' },
  { tag: [t.meta, t.processingInstruction, t.documentMeta], color: 'var(--syn-meta)' },
  { tag: [t.unit, t.color], color: 'var(--syn-number)' },
  { tag: t.invalid, color: 'var(--syn-invalid)' },

  /* Markdown reads like a formatted note while staying plain text. */
  { tag: t.heading1, fontSize: '1.5em', fontWeight: '700', color: 'var(--ink)', letterSpacing: '-0.015em' },
  { tag: t.heading2, fontSize: '1.28em', fontWeight: '680', color: 'var(--ink)', letterSpacing: '-0.01em' },
  { tag: t.heading3, fontSize: '1.12em', fontWeight: '650', color: 'var(--ink)' },
  { tag: [t.heading4, t.heading5, t.heading6], fontWeight: '650', color: 'var(--ink)' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through', color: 'var(--ink-3)' },
  { tag: [t.link, t.url], color: 'var(--syn-link)' },
  { tag: t.quote, color: 'var(--ink-2)', fontStyle: 'italic' },
  { tag: t.monospace, ...mono, fontSize: '0.92em', color: 'var(--syn-string)' },
  { tag: t.contentSeparator, color: 'var(--hue)' },
  { tag: t.processingInstruction, color: 'var(--ink-4)' },
]);

export const editorHighlighting = syntaxHighlighting(highlightStyle);
