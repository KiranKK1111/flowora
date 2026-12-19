import { useRef, useState } from 'react';
import { WrapText } from 'lucide-react';
import { useDraftStatus } from '@/documents/drafts';
import { ENCODING_LABELS, type Encoding, type TextDoc } from '@/documents/types';
import { useEditorStatus } from '@/editor/status';
import { baseName, formatLabel } from '@/languages/detect';
import { languageById } from '@/languages/registry';
import { modeOf, patchDoc, selectActiveDoc, updateSettings, useStore } from '@/state/store';
import { showMenu } from '@/ui/Menu';
import { LanguageIcon } from './FileIcon';
import { LanguagePicker } from './LanguagePicker';

function TextStatus({ doc }: { doc: TextDoc }) {
  const { line, column, selected, lines } = useEditorStatus();
  const tabSize = useStore((s) => s.settings.tabSize);
  const wordWrap = useStore((s) => s.settings.wordWrap);
  const languageRef = useRef<HTMLButtonElement>(null);
  const [picking, setPicking] = useState(false);
  const language = languageById(doc.languageId);
  const isCode = language.kind === 'code';

  const encodings: { label: string; encoding: Encoding; bom: boolean }[] = [
    { label: 'UTF-8', encoding: 'utf-8', bom: false },
    { label: 'UTF-8 with BOM', encoding: 'utf-8', bom: true },
    { label: 'UTF-16 LE', encoding: 'utf-16le', bom: true },
    { label: 'UTF-16 BE', encoding: 'utf-16be', bom: true },
    { label: 'Windows-1252', encoding: 'windows-1252', bom: false },
  ];
  // Changing how a file is written is itself an unsaved change.
  const reformat = (patch: Partial<TextDoc>) => patchDoc(doc.id, { ...patch, dirty: true });

  return (
    <>
      <span className="st-item" data-testid="status-format" data-tip="File format">
        {formatLabel(doc.name, language)}
      </span>
      <button
        ref={languageRef}
        type="button"
        className="st-item st-button"
        data-testid="status-language"
        data-tip="Change language"
        data-tip-side="top"
        onClick={() => setPicking((v) => !v)}
      >
        <LanguageIcon languageId={language.id} size={14} />
        {language.name}
      </button>
      <LanguagePicker docId={doc.id} current={language.id} anchor={languageRef.current} open={picking} onClose={() => setPicking(false)} />

      <span className="st-spacer" />

      <span className="st-item num" data-testid="status-cursor">
        Ln {line}, Col {column}
        {selected > 0 && <em> ({selected} selected)</em>}
      </span>
      <span className="st-item num">{lines.toLocaleString()} lines</span>
      {isCode && (
        <button
          type="button"
          className="st-item st-button"
          data-tip="Indentation"
          data-tip-side="top"
          onClick={(e) =>
            showMenu(
              e.currentTarget,
              [2, 4, 8].map((size) => ({ label: `${size} spaces`, checked: tabSize === size, onSelect: () => updateSettings({ tabSize: size }) })),
              { placement: 'top-end' },
            )
          }
        >
          Spaces: {tabSize}
        </button>
      )}
      <button
        type="button"
        className="st-item st-button"
        data-testid="status-encoding"
        data-tip="Encoding used when saving"
        data-tip-side="top"
        onClick={(e) =>
          showMenu(
            e.currentTarget,
            encodings.map((option) => ({
              label: option.label,
              checked: doc.encoding === option.encoding && doc.bom === option.bom,
              onSelect: () => reformat({ encoding: option.encoding, bom: option.bom }),
            })),
            { placement: 'top-end' },
          )
        }
      >
        {ENCODING_LABELS[doc.encoding]}
        {doc.encoding === 'utf-8' && doc.bom ? ' BOM' : ''}
      </button>
      <button
        type="button"
        className="st-item st-button"
        data-testid="status-eol"
        data-tip="Line endings used when saving"
        data-tip-side="top"
        onClick={(e) =>
          showMenu(
            e.currentTarget,
            [
              { label: 'LF (Unix, macOS)', checked: doc.eol === 'lf', onSelect: () => reformat({ eol: 'lf' }) },
              { label: 'CRLF (Windows)', checked: doc.eol === 'crlf', onSelect: () => reformat({ eol: 'crlf' }) },
            ],
            { placement: 'top-end' },
          )
        }
      >
        {doc.eol.toUpperCase()}
      </button>
      {isCode && (
        <button
          type="button"
          className={`st-item st-button st-icon${wordWrap ? ' is-on' : ''}`}
          aria-pressed={wordWrap}
          aria-label="Word wrap"
          data-testid="status-wrap"
          data-tip={wordWrap ? 'Word wrap is on' : 'Word wrap is off'}
          data-tip-key="Alt+Z"
          data-tip-side="top"
          onClick={() => updateSettings({ wordWrap: !wordWrap })}
        >
          <WrapText size={14} />
        </button>
      )}
    </>
  );
}

function BoardStatus({ docId }: { docId: string }) {
  const count = useStore((s) => s.boards[docId]?.order.length ?? 0);
  const selected = useStore((s) => s.boardUi[docId]?.selected.length ?? 0);
  const zoom = useStore((s) => s.boardUi[docId]?.view.zoom ?? 1);
  const snap = useStore((s) => s.boards[docId]?.snap ?? false);
  return (
    <>
      <span className="st-item" data-testid="status-format">
        Board
      </span>
      <span className="st-item num" data-testid="status-count">
        {count} {count === 1 ? 'object' : 'objects'}
        {selected > 0 && <em> ({selected} selected)</em>}
      </span>
      <span className="st-spacer" />
      {snap && <span className="st-item">Snap to grid</span>}
      <span className="st-item num" data-testid="status-zoom" data-tip="Zoom level" data-tip-side="top">
        {Math.round(zoom * 100)}%
      </span>
    </>
  );
}

/** Tells the user their unsaved work is being kept, without them having to do anything. */
function DraftStatus() {
  const { pending, failed } = useDraftStatus();
  const label = failed ? 'Draft not saved' : pending ? 'Saving draft…' : 'Draft saved';
  return (
    <span
      className={`st-item st-draft${failed ? ' is-failed' : ''}`}
      data-testid="status-draft"
      data-tip={failed ? 'FlowOra could not write to its drafts folder. Save your work to a file.' : 'Unsaved work is kept as a draft until you save it or close it without saving.'}
      data-tip-side="top"
    >
      {label}
    </span>
  );
}

export function StatusBar() {
  const doc = useStore(selectActiveDoc);
  const projectPath = useStore((s) => s.project.path);
  const drafted = !!doc && (doc.dirty || (doc.kind === 'text' && !doc.path && !projectPath));
  return (
    <footer className="statusbar" data-mode={modeOf(doc)}>
      <span className="st-mode" />
      {!doc && <span className="st-item">Ready</span>}
      {doc?.kind === 'text' && <TextStatus doc={doc} />}
      {doc?.kind === 'board' && <BoardStatus docId={doc.id} />}
      {!doc && <span className="st-spacer" />}
      {drafted && <DraftStatus />}
      <span className="st-item st-project" data-tip={projectPath ?? 'Save a project to keep notes, code and boards together'} data-tip-side="top">
        {projectPath ? baseName(projectPath) : 'No project'}
      </span>
    </footer>
  );
}
