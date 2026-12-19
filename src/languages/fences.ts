import { LanguageDescription, LanguageSupport } from '@codemirror/language';
import { allLanguages, loadLanguageSupport } from './registry';

let cached: LanguageDescription[] | null = null;

/** Languages available inside Markdown code fences, loaded lazily per fence. */
export function fenceLanguages(): LanguageDescription[] {
  cached ??= allLanguages()
    .filter((l) => l.load && l.id !== 'markdown')
    .map((l) =>
      LanguageDescription.of({
        name: l.name,
        alias: [l.id, ...(l.aliases ?? [])],
        extensions: l.extensions,
        load: async () => {
          const support = await loadLanguageSupport(l.id);
          if (!support) throw new Error(`No grammar for ${l.id}`);
          return support as LanguageSupport;
        },
      }),
    );
  return cached;
}
