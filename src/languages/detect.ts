import {
  PLAIN_TEXT,
  allLanguages,
  languageByExtension,
  languageByFilename,
  type LanguageDef,
} from './registry';

/** `C:\a\b\main.test.ts` → `main.test.ts` */
export function baseName(path: string): string {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return cut >= 0 ? path.slice(cut + 1) : path;
}

/** `main.test.ts` → `ts`; `Dockerfile` and `.gitignore` → `` */
export function extensionOf(path: string): string {
  const name = baseName(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function languageFromShebang(firstLine: string): LanguageDef | undefined {
  const match = /^#!\s*(\S+)(?:\s+(\S+))?/.exec(firstLine);
  if (!match) return undefined;
  const program = baseName(match[1]);
  // `#!/usr/bin/env python3` names the interpreter in the second word.
  const interpreter = (program === 'env' && match[2] ? match[2] : program).toLowerCase();
  const stripped = interpreter.replace(/[\d.]+$/, '');
  return allLanguages().find(
    (l) => l.shebangs?.includes(interpreter) || l.shebangs?.includes(stripped),
  );
}

/**
 * Works out the language of a file from its name, falling back to a `#!` line
 * and finally to plain text. Never throws.
 */
export function detectLanguage(fileName: string, content?: string): LanguageDef {
  const name = baseName(fileName || '');
  const byName = languageByFilename(name);
  if (byName) return byName;

  const ext = extensionOf(name);
  const byExt = ext ? languageByExtension(ext) : undefined;
  if (byExt) return byExt;

  if (content) {
    const newline = content.indexOf('\n');
    const first = newline === -1 ? content.slice(0, 200) : content.slice(0, Math.min(newline, 200));
    const fromShebang = languageFromShebang(first);
    if (fromShebang) return fromShebang;
  }
  return PLAIN_TEXT;
}

/** A short label for the status bar: `TSX`, `Dockerfile`, `Plain text`. */
export function formatLabel(fileName: string, language: LanguageDef): string {
  const ext = extensionOf(fileName);
  if (ext) return ext.toUpperCase();
  return language.id === 'plaintext' ? 'Text' : language.name;
}
