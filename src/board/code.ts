/** Syntax highlighting for code cards: turns source text into coloured tokens per line. */
import { highlightTree, tagHighlighter, tags as t } from '@lezer/highlight';
import { useEffect, useState } from 'react';
import { loadLanguageSupport } from '@/languages/registry';

export interface Token {
  text: string;
  /** Key into `BoardTheme.syntax`, or null for plain text. */
  kind: string | null;
}

const highlighter = tagHighlighter([
  { tag: [t.keyword, t.modifier, t.operatorKeyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword], class: 'keyword' },
  { tag: [t.string, t.special(t.string), t.character, t.attributeValue], class: 'string' },
  { tag: [t.number], class: 'number' },
  { tag: [t.bool, t.null, t.atom, t.self, t.regexp, t.escape], class: 'constant' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], class: 'function' },
  { tag: [t.typeName, t.className, t.namespace], class: 'type' },
  { tag: [t.propertyName], class: 'property' },
  { tag: [t.comment], class: 'comment' },
  { tag: [t.tagName, t.angleBracket], class: 'tag' },
  { tag: [t.attributeName], class: 'attribute' },
  { tag: [t.operator, t.punctuation, t.bracket], class: 'operator' },
  { tag: [t.meta, t.processingInstruction], class: 'meta' },
]);

const cache = new Map<string, Token[][]>();
const keyOf = (language: string | null, code: string) => `${language ?? ''}\u0000${code}`;

export function plainTokens(code: string): Token[][] {
  return code.split('\n').map((line) => [{ text: line.replace(/\t/g, '  '), kind: null }]);
}

export function cachedTokens(language: string | null, code: string): Token[][] | undefined {
  return cache.get(keyOf(language, code));
}

export async function tokenize(language: string | null, code: string): Promise<Token[][]> {
  const key = keyOf(language, code);
  const hit = cache.get(key);
  if (hit) return hit;

  let lines = plainTokens(code);
  const support = language ? await loadLanguageSupport(language) : null;
  if (support && code.length < 200_000) {
    try {
      const tree = support.language.parser.parse(code);
      const out: Token[][] = [[]];
      let pos = 0;
      const push = (text: string, kind: string | null) => {
        const parts = text.split('\n');
        parts.forEach((part, i) => {
          if (i > 0) out.push([]);
          if (part) out[out.length - 1].push({ text: part.replace(/\t/g, '  '), kind });
        });
      };
      highlightTree(tree, highlighter, (from, to, classes) => {
        if (from > pos) push(code.slice(pos, from), null);
        push(code.slice(from, to), classes.split(' ')[0] || null);
        pos = to;
      });
      if (pos < code.length) push(code.slice(pos), null);
      lines = out;
    } catch (err) {
      console.warn('Could not highlight code card', err);
    }
  }
  if (cache.size > 300) cache.clear();
  cache.set(key, lines);
  return lines;
}

/** Tokens for a code card; plain text until the grammar has loaded. */
export function useTokens(language: string | null, code: string): Token[][] {
  const [tokens, setTokens] = useState(() => cachedTokens(language, code) ?? plainTokens(code));
  useEffect(() => {
    let alive = true;
    const hit = cachedTokens(language, code);
    if (hit) {
      setTokens(hit);
    } else {
      setTokens(plainTokens(code));
      void tokenize(language, code).then((result) => alive && setTokens(result));
    }
    return () => {
      alive = false;
    };
  }, [language, code]);
  return tokens;
}
