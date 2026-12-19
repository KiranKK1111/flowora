import type { LanguageSupport, StreamParser } from '@codemirror/language';

/**
 * Language registry.
 *
 * Every language FlowOra understands is one entry in this file. Adding a
 * language means adding an entry (or calling `registerLanguage` at runtime) —
 * nothing else in the application needs to change. Grammar packages are only
 * imported the first time a language is actually used.
 */

export type LanguageKind = 'note' | 'code';

export interface LanguageDef {
  id: string;
  name: string;
  /** Notes get the writing layout; code gets the editor layout. */
  kind: LanguageKind;
  /** Lower-case extensions without the dot. The first is used for new files. */
  extensions: string[];
  /** Exact file names (lower-case) such as `dockerfile`. */
  filenames?: string[];
  /** Interpreter names found in a `#!` line. */
  shebangs?: string[];
  /** Other names accepted in Markdown code fences. */
  aliases?: string[];
  /** Key into `languageIcons`. */
  icon: string;
  /** Loads CodeMirror support on demand. Omit for plain text. */
  load?: () => Promise<LanguageSupport>;
  /** Shown in the "New file" menu. */
  common?: boolean;
}

async function legacy(mode: Promise<StreamParser<unknown>>): Promise<LanguageSupport> {
  const [{ StreamLanguage, LanguageSupport }, parser] = await Promise.all([
    import('@codemirror/language'),
    mode,
  ]);
  return new LanguageSupport(StreamLanguage.define(parser));
}

const clike = () => import('@codemirror/legacy-modes/mode/clike');
const js = (config: { jsx?: boolean; typescript?: boolean }) => () =>
  import('@codemirror/lang-javascript').then((m) => m.javascript(config));

const builtin: LanguageDef[] = [
  { id: 'plaintext', name: 'Plain text', kind: 'note', extensions: ['txt', 'text'], icon: 'document', common: true },
  {
    id: 'markdown',
    name: 'Markdown',
    kind: 'note',
    extensions: ['md', 'markdown', 'mdown', 'mkd'],
    aliases: ['md'],
    icon: 'markdown',
    common: true,
    load: async () => {
      const [{ markdown, markdownLanguage }, { fenceLanguages }, { codeBlockLines }, { LanguageSupport }] = await Promise.all([
        import('@codemirror/lang-markdown'),
        import('./fences'),
        import('@/editor/markdownDecor'),
        import('@codemirror/language'),
      ]);
      const support = markdown({ base: markdownLanguage, codeLanguages: fenceLanguages() });
      return new LanguageSupport(support.language, [support.support, codeBlockLines]);
    },
  },
  { id: 'javascript', name: 'JavaScript', kind: 'code', extensions: ['js', 'mjs', 'cjs'], aliases: ['js', 'node'], shebangs: ['node'], icon: 'javascript', common: true, load: js({}) },
  { id: 'typescript', name: 'TypeScript', kind: 'code', extensions: ['ts', 'mts', 'cts'], aliases: ['ts'], icon: 'typescript', common: true, load: js({ typescript: true }) },
  { id: 'jsx', name: 'JavaScript React', kind: 'code', extensions: ['jsx'], icon: 'react', common: true, load: js({ jsx: true }) },
  { id: 'tsx', name: 'TypeScript React', kind: 'code', extensions: ['tsx'], icon: 'reactTs', common: true, load: js({ jsx: true, typescript: true }) },
  { id: 'python', name: 'Python', kind: 'code', extensions: ['py', 'pyw', 'pyi'], aliases: ['py'], shebangs: ['python', 'python3'], icon: 'python', common: true, load: () => import('@codemirror/lang-python').then((m) => m.python()) },
  { id: 'java', name: 'Java', kind: 'code', extensions: ['java'], icon: 'java', common: true, load: () => import('@codemirror/lang-java').then((m) => m.java()) },
  { id: 'kotlin', name: 'Kotlin', kind: 'code', extensions: ['kt', 'kts'], aliases: ['kt'], icon: 'kotlin', common: true, load: () => legacy(clike().then((m) => m.kotlin)) },
  { id: 'c', name: 'C', kind: 'code', extensions: ['c'], icon: 'c', common: true, load: () => import('@codemirror/lang-cpp').then((m) => m.cpp()) },
  { id: 'cheader', name: 'C/C++ header', kind: 'code', extensions: ['h', 'hpp', 'hh', 'hxx'], icon: 'h', load: () => import('@codemirror/lang-cpp').then((m) => m.cpp()) },
  { id: 'cpp', name: 'C++', kind: 'code', extensions: ['cpp', 'cc', 'cxx', 'c++'], aliases: ['c++'], icon: 'cpp', common: true, load: () => import('@codemirror/lang-cpp').then((m) => m.cpp()) },
  { id: 'csharp', name: 'C#', kind: 'code', extensions: ['cs', 'csx'], aliases: ['cs', 'c#'], icon: 'csharp', common: true, load: () => legacy(clike().then((m) => m.csharp)) },
  { id: 'go', name: 'Go', kind: 'code', extensions: ['go'], aliases: ['golang'], icon: 'go', common: true, load: () => import('@codemirror/lang-go').then((m) => m.go()) },
  { id: 'rust', name: 'Rust', kind: 'code', extensions: ['rs'], aliases: ['rs'], icon: 'rust', common: true, load: () => import('@codemirror/lang-rust').then((m) => m.rust()) },
  { id: 'php', name: 'PHP', kind: 'code', extensions: ['php', 'phtml'], shebangs: ['php'], icon: 'php', common: true, load: () => import('@codemirror/lang-php').then((m) => m.php()) },
  { id: 'ruby', name: 'Ruby', kind: 'code', extensions: ['rb', 'rake', 'gemspec'], filenames: ['gemfile', 'rakefile'], aliases: ['rb'], shebangs: ['ruby'], icon: 'ruby', common: true, load: () => legacy(import('@codemirror/legacy-modes/mode/ruby').then((m) => m.ruby)) },
  { id: 'swift', name: 'Swift', kind: 'code', extensions: ['swift'], icon: 'swift', common: true, load: () => legacy(import('@codemirror/legacy-modes/mode/swift').then((m) => m.swift)) },
  { id: 'dart', name: 'Dart', kind: 'code', extensions: ['dart'], icon: 'dart', common: true, load: () => legacy(clike().then((m) => m.dart)) },
  { id: 'html', name: 'HTML', kind: 'code', extensions: ['html', 'htm', 'xhtml'], icon: 'html', common: true, load: () => import('@codemirror/lang-html').then((m) => m.html()) },
  { id: 'css', name: 'CSS', kind: 'code', extensions: ['css'], icon: 'css', common: true, load: () => import('@codemirror/lang-css').then((m) => m.css()) },
  { id: 'scss', name: 'SCSS', kind: 'code', extensions: ['scss'], icon: 'sass', common: true, load: () => import('@codemirror/lang-sass').then((m) => m.sass()) },
  { id: 'sass', name: 'Sass', kind: 'code', extensions: ['sass'], icon: 'sass', load: () => import('@codemirror/lang-sass').then((m) => m.sass({ indented: true })) },
  { id: 'less', name: 'Less', kind: 'code', extensions: ['less'], icon: 'less', load: () => legacy(import('@codemirror/legacy-modes/mode/css').then((m) => m.less)) },
  { id: 'json', name: 'JSON', kind: 'code', extensions: ['json', 'jsonc', 'json5', 'webmanifest', 'prismnote'], filenames: ['.prettierrc', '.eslintrc', '.babelrc'], icon: 'json', common: true, load: () => import('@codemirror/lang-json').then((m) => m.json()) },
  { id: 'xml', name: 'XML', kind: 'code', extensions: ['xml', 'xsd', 'xsl', 'xslt', 'plist', 'csproj', 'xaml', 'rss'], icon: 'xml', common: true, load: () => import('@codemirror/lang-xml').then((m) => m.xml()) },
  { id: 'svg', name: 'SVG', kind: 'code', extensions: ['svg'], icon: 'svg', load: () => import('@codemirror/lang-xml').then((m) => m.xml()) },
  { id: 'vue', name: 'Vue', kind: 'code', extensions: ['vue'], icon: 'vue', load: () => import('@codemirror/lang-html').then((m) => m.html()) },
  { id: 'sql', name: 'SQL', kind: 'code', extensions: ['sql', 'ddl', 'dml', 'psql'], icon: 'database', common: true, load: () => import('@codemirror/lang-sql').then((m) => m.sql()) },
  { id: 'yaml', name: 'YAML', kind: 'code', extensions: ['yaml', 'yml'], aliases: ['yml'], icon: 'yaml', common: true, load: () => import('@codemirror/lang-yaml').then((m) => m.yaml()) },
  { id: 'toml', name: 'TOML', kind: 'code', extensions: ['toml'], filenames: ['cargo.lock'], icon: 'toml', common: true, load: () => legacy(import('@codemirror/legacy-modes/mode/toml').then((m) => m.toml)) },
  { id: 'shell', name: 'Shell script', kind: 'code', extensions: ['sh', 'bash', 'zsh', 'fish', 'ksh'], filenames: ['.bashrc', '.zshrc', '.profile', '.bash_profile'], aliases: ['sh', 'bash', 'zsh'], shebangs: ['sh', 'bash', 'zsh', 'ksh', 'dash'], icon: 'console', common: true, load: () => legacy(import('@codemirror/legacy-modes/mode/shell').then((m) => m.shell)) },
  { id: 'powershell', name: 'PowerShell', kind: 'code', extensions: ['ps1', 'psm1', 'psd1'], aliases: ['ps1', 'pwsh'], shebangs: ['pwsh'], icon: 'powershell', common: true, load: () => legacy(import('@codemirror/legacy-modes/mode/powershell').then((m) => m.powerShell)) },
  { id: 'batch', name: 'Batch file', kind: 'code', extensions: ['bat', 'cmd'], icon: 'console' },
  { id: 'lua', name: 'Lua', kind: 'code', extensions: ['lua'], shebangs: ['lua'], icon: 'lua', load: () => legacy(import('@codemirror/legacy-modes/mode/lua').then((m) => m.lua)) },
  { id: 'r', name: 'R', kind: 'code', extensions: ['r'], shebangs: ['rscript'], icon: 'r', load: () => legacy(import('@codemirror/legacy-modes/mode/r').then((m) => m.r)) },
  { id: 'perl', name: 'Perl', kind: 'code', extensions: ['pl', 'pm'], shebangs: ['perl'], icon: 'perl', load: () => legacy(import('@codemirror/legacy-modes/mode/perl').then((m) => m.perl)) },
  { id: 'scala', name: 'Scala', kind: 'code', extensions: ['scala', 'sc'], icon: 'scala', load: () => legacy(clike().then((m) => m.scala)) },
  { id: 'groovy', name: 'Groovy', kind: 'code', extensions: ['groovy', 'gradle'], filenames: ['jenkinsfile'], icon: 'groovy', load: () => legacy(import('@codemirror/legacy-modes/mode/groovy').then((m) => m.groovy)) },
  { id: 'objectivec', name: 'Objective-C', kind: 'code', extensions: ['m', 'mm'], aliases: ['objc'], icon: 'objectiveC', load: () => legacy(clike().then((m) => m.objectiveC)) },
  { id: 'haskell', name: 'Haskell', kind: 'code', extensions: ['hs'], icon: 'haskell', load: () => legacy(import('@codemirror/legacy-modes/mode/haskell').then((m) => m.haskell)) },
  { id: 'clojure', name: 'Clojure', kind: 'code', extensions: ['clj', 'cljs', 'cljc', 'edn'], icon: 'clojure', load: () => legacy(import('@codemirror/legacy-modes/mode/clojure').then((m) => m.clojure)) },
  { id: 'erlang', name: 'Erlang', kind: 'code', extensions: ['erl', 'hrl'], icon: 'erlang', load: () => legacy(import('@codemirror/legacy-modes/mode/erlang').then((m) => m.erlang)) },
  { id: 'julia', name: 'Julia', kind: 'code', extensions: ['jl'], icon: 'julia', load: () => legacy(import('@codemirror/legacy-modes/mode/julia').then((m) => m.julia)) },
  { id: 'dockerfile', name: 'Dockerfile', kind: 'code', extensions: ['dockerfile'], filenames: ['dockerfile', 'containerfile'], aliases: ['docker'], icon: 'docker', load: () => legacy(import('@codemirror/legacy-modes/mode/dockerfile').then((m) => m.dockerFile)) },
  { id: 'makefile', name: 'Makefile', kind: 'code', extensions: ['mk', 'mak'], filenames: ['makefile', 'gnumakefile'], aliases: ['make'], icon: 'makefile', load: () => legacy(import('@codemirror/legacy-modes/mode/shell').then((m) => m.shell)) },
  { id: 'cmake', name: 'CMake', kind: 'code', extensions: ['cmake'], filenames: ['cmakelists.txt'], icon: 'cmake', load: () => legacy(import('@codemirror/legacy-modes/mode/cmake').then((m) => m.cmake)) },
  { id: 'nginx', name: 'Nginx', kind: 'code', extensions: ['nginx'], filenames: ['nginx.conf'], icon: 'nginx', load: () => legacy(import('@codemirror/legacy-modes/mode/nginx').then((m) => m.nginx)) },
  { id: 'protobuf', name: 'Protocol Buffers', kind: 'code', extensions: ['proto'], aliases: ['proto'], icon: 'proto', load: () => legacy(import('@codemirror/legacy-modes/mode/protobuf').then((m) => m.protobuf)) },
  { id: 'latex', name: 'LaTeX', kind: 'code', extensions: ['tex', 'sty', 'cls', 'bib'], aliases: ['tex'], icon: 'tex', load: () => legacy(import('@codemirror/legacy-modes/mode/stex').then((m) => m.stex)) },
  { id: 'diff', name: 'Diff', kind: 'code', extensions: ['diff', 'patch'], icon: 'diff', load: () => legacy(import('@codemirror/legacy-modes/mode/diff').then((m) => m.diff)) },
  { id: 'ini', name: 'INI', kind: 'code', extensions: ['ini', 'cfg', 'conf', 'properties', 'editorconfig'], filenames: ['.editorconfig', '.npmrc'], icon: 'settings', load: () => legacy(import('@codemirror/legacy-modes/mode/properties').then((m) => m.properties)) },
  { id: 'dotenv', name: 'Environment', kind: 'code', extensions: ['env'], filenames: ['.env', '.env.local', '.env.development', '.env.production'], icon: 'tune', load: () => legacy(import('@codemirror/legacy-modes/mode/properties').then((m) => m.properties)) },
  { id: 'gitconfig', name: 'Git config', kind: 'code', extensions: ['gitignore', 'gitattributes', 'gitmodules'], filenames: ['.gitignore', '.gitattributes', '.gitmodules', '.gitconfig'], icon: 'git', load: () => legacy(import('@codemirror/legacy-modes/mode/properties').then((m) => m.properties)) },
  { id: 'csv', name: 'CSV', kind: 'code', extensions: ['csv', 'tsv'], icon: 'table' },
  { id: 'log', name: 'Log', kind: 'code', extensions: ['log'], icon: 'log' },
];

const byId = new Map<string, LanguageDef>();
const byExtension = new Map<string, LanguageDef>();
const byFilename = new Map<string, LanguageDef>();
const supportCache = new Map<string, Promise<LanguageSupport | null>>();

/** Adds (or replaces) a language. Later registrations win on conflicts. */
export function registerLanguage(def: LanguageDef): void {
  byId.set(def.id, def);
  for (const ext of def.extensions) byExtension.set(ext.toLowerCase(), def);
  for (const name of def.filenames ?? []) byFilename.set(name.toLowerCase(), def);
  supportCache.delete(def.id);
}

builtin.forEach(registerLanguage);
// `.json`-style ownership: the first entry that lists an extension keeps it.
for (const def of [...builtin].reverse()) {
  for (const ext of def.extensions) byExtension.set(ext, def);
}

export const PLAIN_TEXT = byId.get('plaintext')!;

export function allLanguages(): LanguageDef[] {
  return [...byId.values()];
}

export function commonLanguages(): LanguageDef[] {
  return allLanguages().filter((l) => l.common);
}

export function languageById(id: string | null | undefined): LanguageDef {
  return (id && byId.get(id)) || PLAIN_TEXT;
}

export function languageByExtension(ext: string): LanguageDef | undefined {
  return byExtension.get(ext.toLowerCase());
}

export function languageByFilename(name: string): LanguageDef | undefined {
  return byFilename.get(name.toLowerCase());
}

/** Finds a language by id, alias, extension or display name (Markdown fences). */
export function languageByAlias(name: string): LanguageDef | undefined {
  const key = name.trim().toLowerCase();
  if (!key) return undefined;
  return (
    byId.get(key) ??
    allLanguages().find((l) => l.aliases?.includes(key)) ??
    byExtension.get(key) ??
    allLanguages().find((l) => l.name.toLowerCase() === key)
  );
}

/** Loads CodeMirror support for a language, once. Resolves to null for plain text. */
export function loadLanguageSupport(id: string): Promise<LanguageSupport | null> {
  let pending = supportCache.get(id);
  if (!pending) {
    const def = byId.get(id);
    pending = def?.load
      ? def.load().catch((err) => {
          console.error(`Could not load ${id} language support`, err);
          supportCache.delete(id);
          return null;
        })
      : Promise.resolve(null);
    supportCache.set(id, pending);
  }
  return pending;
}
