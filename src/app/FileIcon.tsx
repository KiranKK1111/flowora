import type { Doc } from '@/documents/types';
import { detectLanguage } from '@/languages/detect';
import { iconUrl } from '@/languages/icons';
import { languageById } from '@/languages/registry';

export function BoardIcon({ size = 16 }: { size?: number }) {
  return (
    <svg className="fo-file-icon" width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2.5" stroke="var(--hue-board)" strokeWidth="1.5" />
      <circle cx="5.4" cy="6.4" r="1.3" fill="var(--hue-board)" />
      <path d="M7.5 10.4h3.300M9.150 6.400h1.650" stroke="var(--hue-board)" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function ProjectIcon({ size = 16 }: { size?: number }) {
  return (
    <svg className="fo-file-icon" width={size} height={size} viewBox="0 0 16 16" fill="none" strokeLinecap="round" aria-hidden>
      <path d="M3 8C6.500 8 7 4.500 12.500 4.500" stroke="var(--hue-notes)" strokeWidth="1.7" />
      <path d="M3 8C6.500 8 7 11.500 12.500 11.500" stroke="var(--hue-board)" strokeWidth="1.7" />
      <path d="M3 8h9.500" stroke="var(--hue-code)" strokeWidth="1.7" />
    </svg>
  );
}

export function LanguageIcon({ languageId, size = 16 }: { languageId: string; size?: number }) {
  return <img className="fo-file-icon" src={iconUrl(languageById(languageId).icon)} width={size} height={size} alt="" draggable={false} />;
}

/** The icon for an open document. */
export function DocIcon({ doc, size = 16 }: { doc: Doc; size?: number }) {
  return doc.kind === 'board' ? <BoardIcon size={size} /> : <LanguageIcon languageId={doc.languageId} size={size} />;
}

/** The icon for a file known only by name (recent files). */
export function PathIcon({ name, size = 16 }: { name: string; size?: number }) {
  if (name.toLowerCase().endsWith('.prismnote')) return <ProjectIcon size={size} />;
  return <LanguageIcon languageId={detectLanguage(name).id} size={size} />;
}
