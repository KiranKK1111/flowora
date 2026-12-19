import { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { setLanguage } from '@/documents/actions';
import { allLanguages } from '@/languages/registry';
import { Popover } from '@/ui/Popover';
import { LanguageIcon } from './FileIcon';

interface Props {
  docId: string;
  current: string;
  anchor: HTMLElement | null;
  open: boolean;
  onClose: () => void;
}

/** Searchable list for overriding a document's detected language. */
export function LanguagePicker({ docId, current, anchor, open, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const languages = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = allLanguages().sort((a, b) => a.name.localeCompare(b.name));
    if (!q) return all;
    return all.filter((l) => `${l.name} ${l.id} ${l.extensions.join(' ')} ${(l.aliases ?? []).join(' ')}`.toLowerCase().includes(q));
  }, [query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
    }
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (id: string) => {
    setLanguage(docId, id);
    onClose();
  };

  return (
    <Popover anchor={anchor} open={open} onClose={onClose} placement="top-start" label="Change language">
      <div className="langpick" data-testid="language-picker">
        <input
          className="fo-input"
          data-autofocus
          placeholder="Search languages"
          aria-label="Search languages"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActive((i) => Math.min(languages.length - 1, i + 1));
            else if (e.key === 'ArrowUp') setActive((i) => Math.max(0, i - 1));
            else if (e.key === 'Enter' && languages[active]) choose(languages[active].id);
            else return;
            e.preventDefault();
          }}
        />
        <div className="langpick-list" ref={listRef} role="listbox" aria-label="Languages">
          {languages.map((language, i) => (
            <div
              key={language.id}
              role="option"
              aria-selected={language.id === current}
              data-index={i}
              data-language={language.id}
              className={`fo-menu-item${i === active ? ' is-active' : ''}`}
              onPointerMove={() => active !== i && setActive(i)}
              onClick={() => choose(language.id)}
            >
              <span className="fo-menu-icon">
                <LanguageIcon languageId={language.id} />
              </span>
              <span className="fo-menu-label">{language.name}</span>
              {language.id === current && <Check size={14} />}
            </div>
          ))}
          {!languages.length && <div className="langpick-empty">No language matches “{query}”.</div>}
        </div>
      </div>
    </Popover>
  );
}
