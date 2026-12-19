import { useSyncExternalStore } from 'react';
import { newBoard, newTextDoc } from '@/documents/actions';
import { commonLanguages } from '@/languages/registry';
import { Popover, type Anchor } from '@/ui/Popover';
import { BoardIcon, LanguageIcon } from './FileIcon';

/* The menu can be opened from several places (title bar, tab strip, a shortcut). */
let anchor: Anchor | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function openNewFileMenu(at: Anchor): void {
  anchor = at;
  emit();
}

function close(): void {
  anchor = null;
  emit();
}

export function NewFileMenu() {
  const at = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => anchor,
  );
  const create = (action: () => void) => () => {
    close();
    action();
  };
  const code = commonLanguages().filter((l) => l.kind === 'code');

  return (
    <Popover anchor={at} open={!!at} onClose={close} label="New file">
      <div className="newfile" data-testid="new-file-menu">
        <div className="newfile-primary">
          <button type="button" data-autofocus data-new="markdown" onClick={create(() => newTextDoc('markdown'))}>
            <LanguageIcon languageId="markdown" size={20} />
            <span>
              <strong>Note</strong>
              <small>Markdown</small>
            </span>
          </button>
          <button type="button" data-new="plaintext" onClick={create(() => newTextDoc('plaintext'))}>
            <LanguageIcon languageId="plaintext" size={20} />
            <span>
              <strong>Plain text</strong>
              <small>.txt</small>
            </span>
          </button>
          <button type="button" data-new="board" onClick={create(() => newBoard())}>
            <BoardIcon size={20} />
            <span>
              <strong>Board</strong>
              <small>Diagram</small>
            </span>
          </button>
        </div>
        <div className="newfile-heading">Code file</div>
        <div className="newfile-grid">
          {code.map((language) => (
            <button key={language.id} type="button" data-new={language.id} onClick={create(() => newTextDoc(language.id))}>
              <LanguageIcon languageId={language.id} />
              {language.name}
            </button>
          ))}
        </div>
      </div>
    </Popover>
  );
}
