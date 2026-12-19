import { describe, expect, it } from 'vitest';
import { baseName, detectLanguage, extensionOf, formatLabel } from '@/languages/detect';
import { languageIcons } from '@/languages/icons';
import {
  allLanguages,
  commonLanguages,
  languageByAlias,
  languageById,
  loadLanguageSupport,
  registerLanguage,
} from '@/languages/registry';

describe('language detection', () => {
  const cases: [string, string][] = [
    ['notes.txt', 'plaintext'],
    ['README.md', 'markdown'],
    ['package.json', 'json'],
    ['layout.xml', 'xml'],
    ['index.html', 'html'],
    ['site.css', 'css'],
    ['theme.scss', 'scss'],
    ['app.js', 'javascript'],
    ['app.ts', 'typescript'],
    ['App.jsx', 'jsx'],
    ['App.tsx', 'tsx'],
    ['train.py', 'python'],
    ['Main.java', 'java'],
    ['Main.kt', 'kotlin'],
    ['main.c', 'c'],
    ['main.cpp', 'cpp'],
    ['Program.cs', 'csharp'],
    ['main.go', 'go'],
    ['lib.rs', 'rust'],
    ['index.php', 'php'],
    ['app.rb', 'ruby'],
    ['App.swift', 'swift'],
    ['main.dart', 'dart'],
    ['schema.sql', 'sql'],
    ['config.yaml', 'yaml'],
    ['config.yml', 'yaml'],
    ['Cargo.toml', 'toml'],
    ['deploy.sh', 'shell'],
    ['build.ps1', 'powershell'],
  ];

  it.each(cases)('%s is detected as %s', (file, id) => {
    expect(detectLanguage(file).id).toBe(id);
  });

  it('ignores case and folders in the path', () => {
    expect(detectLanguage('C:\\Work\\Project\\SERVER.PY').id).toBe('python');
    expect(detectLanguage('/home/me/src/index.TSX').id).toBe('tsx');
  });

  it('uses the last extension of a multi-dot name', () => {
    expect(detectLanguage('component.test.tsx').id).toBe('tsx');
    expect(detectLanguage('archive.tar.unknown').id).toBe('plaintext');
  });

  it('recognises well-known file names without an extension', () => {
    expect(detectLanguage('Dockerfile').id).toBe('dockerfile');
    expect(detectLanguage('Makefile').id).toBe('makefile');
    expect(detectLanguage('.gitignore').id).toBe('gitconfig');
    expect(detectLanguage('CMakeLists.txt').id).toBe('cmake');
  });

  it('falls back to a shebang line when the name says nothing', () => {
    expect(detectLanguage('run', '#!/usr/bin/env python3\nprint(1)').id).toBe('python');
    expect(detectLanguage('run', '#!/bin/bash\necho hi').id).toBe('shell');
    expect(detectLanguage('run', '#!/usr/bin/node\n').id).toBe('javascript');
  });

  it('falls back to plain text for anything unknown', () => {
    expect(detectLanguage('mystery.xyz').id).toBe('plaintext');
    expect(detectLanguage('').id).toBe('plaintext');
    expect(detectLanguage('no-extension', 'just some words').id).toBe('plaintext');
  });

  it('splits names and extensions', () => {
    expect(baseName('C:\\a\\b\\file.txt')).toBe('file.txt');
    expect(baseName('/a/b/file.txt')).toBe('file.txt');
    expect(extensionOf('a.b.C')).toBe('c');
    expect(extensionOf('.gitignore')).toBe('');
    expect(extensionOf('Dockerfile')).toBe('');
  });

  it('labels the file format for the status bar', () => {
    expect(formatLabel('App.tsx', languageById('tsx'))).toBe('TSX');
    expect(formatLabel('Dockerfile', languageById('dockerfile'))).toBe('Dockerfile');
    expect(formatLabel('Untitled', languageById('plaintext'))).toBe('Text');
  });
});

describe('language registry', () => {
  it('gives every language an icon that exists', () => {
    for (const language of allLanguages()) {
      expect(languageIcons[language.icon], `${language.id} → ${language.icon}`).toBeTruthy();
    }
  });

  it('uses distinct, fitting icons for the languages named in the brief', () => {
    expect(languageById('python').icon).toBe('python');
    expect(languageById('java').icon).toBe('java');
    expect(languageById('tsx').icon).toBe('reactTs');
    expect(languageById('json').icon).toBe('json');
    expect(languageById('markdown').icon).toBe('markdown');
  });

  it('separates notes from code', () => {
    expect(languageById('markdown').kind).toBe('note');
    expect(languageById('plaintext').kind).toBe('note');
    expect(languageById('rust').kind).toBe('code');
  });

  it('offers the common languages in the new-file menu', () => {
    const ids = commonLanguages().map((l) => l.id);
    for (const id of ['python', 'java', 'kotlin', 'csharp', 'go', 'rust', 'php', 'ruby', 'swift', 'dart', 'sql', 'yaml', 'toml', 'shell', 'powershell']) {
      expect(ids).toContain(id);
    }
  });

  it('resolves unknown ids to plain text', () => {
    expect(languageById('klingon').id).toBe('plaintext');
    expect(languageById(null).id).toBe('plaintext');
  });

  it('finds languages by alias for Markdown code fences', () => {
    expect(languageByAlias('ts')?.id).toBe('typescript');
    expect(languageByAlias('py')?.id).toBe('python');
    expect(languageByAlias('C#')?.id).toBe('csharp');
    expect(languageByAlias('bash')?.id).toBe('shell');
    expect(languageByAlias('nope')).toBeUndefined();
  });

  it('loads a grammar for every language that declares one', async () => {
    const withGrammar = allLanguages().filter((l) => l.load);
    expect(withGrammar.length).toBeGreaterThan(40);
    for (const language of withGrammar) {
      const support = await loadLanguageSupport(language.id);
      expect(support, `${language.id} failed to load`).not.toBeNull();
      // The parser must actually run.
      expect(support!.language.parser.parse('x = 1').length).toBe(5);
    }
  }, 30_000);

  it('returns no grammar for plain text', async () => {
    expect(await loadLanguageSupport('plaintext')).toBeNull();
  });

  it('can be extended without touching the application', () => {
    registerLanguage({ id: 'zig', name: 'Zig', kind: 'code', extensions: ['zig'], icon: 'document' });
    expect(detectLanguage('main.zig').id).toBe('zig');
    expect(languageById('zig').name).toBe('Zig');
    expect(allLanguages().some((l) => l.id === 'zig')).toBe(true);
  });
});
